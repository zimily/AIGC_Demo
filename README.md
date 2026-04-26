# AIGC Image Editor — 对话式图像编辑系统

通过自然语言指令编辑图像，支持 **添加物体、修改特征、替换内容**三类操作，编辑前后非编辑区域像素**位精确一致**。

---

## 1. 问题定义

### 1.1 核心问题

现有的图像编辑工具（Photoshop、GIMP）需要用户精通专业操作，而生成式 AI 工具（Midjourney、SD WebUI）虽然能生成高质量图像，但存在两个关键缺陷：

| 缺陷 | 表现 | 影响 |
|------|------|------|
| **全局性生成** | 整张图重新生成，背景和无关区域也会变化 | 无法用于局部精修 |
| **像素不一致** | 即使是局部编辑，VAE 重建误差也会导致非编辑区域像素偏移 | 编辑前后无法精确对比，多轮迭代后退化严重 |

### 1.2 解决方案

本项目提供**两套生成后端**，按需切换（`settings.generation_backend`）：

---

#### 方案 A：Wan2.7-image-pro API — 云端直调（默认）

> 适用于 **无 GPU / 免部署** 场景，调用 DashScope 多模态生成 API。

- 将原图 + 指令作为多模态消息发送给云端模型
- **不涉及 mask 传入**：即使前端传了 mask，Wan2.7 API 也不会按 mask 边界约束生成区域
- 自动模式下：VLM 分析 → 目标检测 → 生成描述 prompt → 调用 API 文生图，**等价于直接让模型看图+文字修改**
- 像素对齐**无保证**：非编辑区域依赖模型本身的一致性，不是 bit-exact

```
用户原图 + 指令 → VLM 分析目标 → 生成 prompt → DashScope API → 结果图
                     (无逐 step 替换，无像素对齐)
```

#### 方案 B：ControlNetInpaintPipeline 本地推理（备选）

> 适用于 **NVIDIA GPU**、数据隐私或**需要精确像素对齐**的场景。

采用 **ControlNet + step-wise latent 替换机制**，只在 mask 区域内让模型自由生成，非编辑区域保持位精确一致：

1. 原图 VAE 编码 → `init_latents`
2. 每个去噪 step t: init_latents 加噪到 t → 作为 UNet 初始值
3. UNet + ControlNet 预测噪声 → 去噪 → `denoised_latent`
4. **关键替换**：`latent = mask × denoised + (1 - mask) × init_latents[t]`
5. Mask 后处理（凸包 + 膨胀 + 高斯模糊）消除拼接痕迹

```
用户原图 + 指令 → VLM 分析目标 → 目标检测 → mask 生成 → ↓
                         ControlNetInpaintPipeline (逐 step latent 替换) → 结果图
                                                     ↑
                                             非编辑区域 bit-exact
```

**自动模式下 ControlNetInpaintPipeline 是否发挥作用？** 取决于当前使用的后端：
| 后端 | 自动模式下是否使用 ControlNetInpaintPipeline |
|------|-----------------------------------------------|
| **Wan2.7 API** | ❌ 不使用。调用的只是多模态文生图 API，mask 不会传给云端 |
| **ControlNet 本地** | ✅ 使用。VLM → 检测 → mask → 传给 ControlNetInpaintPipeline 做区域约束生成 |

所以在 Wan2.7 API 后端下，自动模式和直接调用文生图大模型的效果一样；只有切换到本地 ControlNet 后端时，自动模式才有真正的 mask 约束 + 像素对齐。

#### 方案对比

| 维度 | Wan2.7 API（默认） | ControlNet 本地（备选） |
|------|-------------------|----------------------|
| 硬件要求 | 无需 GPU | NVIDIA GPU（≥6GB VRAM） |
| 像素对齐 | ❌ 无保证 | ✅ **bit-exact** |
| Mask 约束 | ❌ API 不支持 | ✅ 精确区域控制 |
| 部署方式 | 零部署，调云端 API | 本地安装 PyTorch + diffusers |
| 生成速度 | 依赖网络，10-30 秒 | 本地 GPU，5-15 秒 |
| 离线可用 | ❌ | ✅ |
| 数据隐私 | 图片上传至云端 | ✅ 本地处理 |

### 1.3 目标用户与场景

| 场景 | 示例指令 | 适用模式 |
|------|---------|---------|
| 商品图精修 | "在咖啡杯中加入一个金色勺子" | 自动模式 |
| 人像修饰 | "去掉女生身上全部的纹身" | 自动模式 / 手动模式 |
| 创意设计 | "给小猫带一个紫色的帽子" | 手动模式 |
| 批量迭代 | "把图片添加上色彩" → "将人物的卷发换成直发" | 多轮对话 |

---

## 2. 数据流与数据结构设计

### 2.1 完整数据流

```
用户上传图片
    │
    ▼
  ┌──────────────────────────────────────────────────────┐
  │  POST /api/v1/upload                                 │
  │  保存原图到 outputs/{task_id}_original.png           │
  │  存入 Redis: task:{task_id} (含 image_base64)       │
  └──────────┬───────────────────────────────────────────┘
             ▼
  ┌──────────────────────────────────────────────────────┐
  │  用户输入指令 "在咖啡杯中加入一个金色勺子"              │
  │                                                      │
  │  Step 1 — POST /api/v1/analyze                      │
  │  VLM 场景理解 → target_object, bbox, description     │
  │                                                      │
  │  Step 2 — POST /api/v1/detect                       │
  │  GroundingDINO + SAM → 精确检测目标物体               │
  │                                                      │
  │  Step 3 — POST /api/v1/mask/generate                │
  │  自动生成 scribble + mask 或 用户手动绘制              │
  │                                                      │
  │  Step 4 — POST /api/v1/generate (异步)              │
  │  ControlNetInpaintPipeline / Wan2.7 API              │
  │  → WebSocket 推送进度                                │
  │  → 保存结果图 (task_id_{timestamp}.png)              │
  │  → 写入历史记录 + 对话记录                            │
  └──────────┬───────────────────────────────────────────┘
             ▼
        编辑完成：非编辑区域像素不变，编辑区域生成新内容
```

### 2.2 前端数据结构

四个 Zustand store 管理全部前端状态：

**ImageStore** — 图像数据

| 字段 | 类型 | 说明 |
|------|------|------|
| `imageUrl` | `string \| null` | 服务端原图路径 |
| `originalImage` | `string \| null` | 原图 base64（VLM 调用用） |
| `resultImage` | `string \| null` | 编辑结果 URL |
| `width, height` | `number` | 图片尺寸 |

**EditorStore** — 编辑器状态

| 字段 | 类型 | 说明 |
|------|------|------|
| `instruction` | `string` | 用户当前指令 |
| `maskMode` | `"auto" \| "manual"` | Mask 生成模式 |
| `sceneInfo` | `object \| null` | VLM 分析结果 |
| `targetMask` | `string \| null` | 目标检测 mask |
| `editMask` | `string \| null` | 编辑区域 mask |
| `referenceImageSource` | `"original" \| "result" \| "custom"` | 参考图来源 |
| `customReferenceImage` | `string \| null` | 自定义参考图 base64 |
| `showCompare` | `boolean` | 是否显示对比 |

**TaskStore** — 后台任务状态

| 字段 | 类型 | 说明 |
|------|------|------|
| `status` | `"idle" \| "pending" \| "running" \| "success" \| "failed" \| "cancelled"` | 任务状态 |
| `progress` | `number` | 进度 0-100 |
| `stage` | `string` | 当前阶段描述 |
| `error` | `string \| null` | 错误信息 |
| `reconnectKey` | `number` | WS 重连计数器 |

**ConversationStore** — 对话历史

| 字段 | 类型 | 说明 |
|------|------|------|
| `id` | `string` | 消息 ID（`msg_N`） |
| `role` | `"user" \| "assistant"` | 角色 |
| `content` | `string` | 文本内容 |
| `imageUrl` | `string \| undefined` | 结果图片 URL |
| `status` | `"pending" \| "success" \| "failed"` | 消息状态 |

### 2.3 后端数据结构

**Redis 任务数据**（`task:{task_id}`）

```json
{
  "task_id": "uuid",
  "status": "uploaded | pending | running | success | failed | cancelled",
  "progress": 0,
  "stage": "",
  "image_base64": "...",
  "image_url": "/outputs/{task_id}_original.png",
  "instruction": "在咖啡杯中加入一个金色勺子",
  "mask_mode": "auto | manual",
  "reference_image": null,
  "width": 1024,
  "height": 768,
  "result_url": "/outputs/{task_id}_{timestamp}.png",
  "user_mask": null,
  "error": null
}
```

**Pydantic Schema**（`schemas/generate.py`）

```python
class GenerateRequest(BaseModel):
    task_id: str
    instruction: str          # 编辑指令
    mask_mode: str            # "auto" | "manual"
    params: GenerationParams  # steps, guidance_scale, controlnet_scale, seed
    reference_image: Optional[str]  # 参考图 base64

class AnalyzeResponse(BaseModel):
    target_object: str        # "咖啡杯"
    target_bbox: list[float]  # [x1, y1, x2, y2] 归一化坐标
    new_object: str           # "金色的勺子"
    description: str          # 生成用 prompt
    spatial_relation: str     # "从杯口右侧以45度角伸出"
```

**文件型历史记录**（`task_history.json` / `conversation_history.json`）

```json
// task_history.json — 单条记录
{
  "task_id": "uuid",
  "instruction": "...",
  "image_url": "...",
  "result_url": "...",
  "status": "success",
  "updated_at": "2026-04-26T13:50:20"
}

// conversation_history.json — 每条 task_id 对应一个消息数组
{
  "{task_id}": [
    { "id": "msg_1", "role": "user", "content": "去掉纹身", "status": "pending" },
    { "id": "msg_2", "role": "assistant", "content": "生成完成",
      "status": "success", "imageUrl": "/outputs/{task_id}_1712345678.png" }
  ]
}
```

### 2.4 后端 API 设计

| 方法 | 路径 | 说明 |
|------|------|------|
| `POST` | `/api/v1/upload` | 上传原图，返回 task_id |
| `POST` | `/api/v1/analyze` | VLM 场景理解 |
| `POST` | `/api/v1/detect` | GroundingDINO + SAM 目标检测 |
| `POST` | `/api/v1/mask/generate` | 自动生成 mask + scribble |
| `POST` | `/api/v1/mask/update` | 更新用户手动 mask |
| `POST` | `/api/v1/generate` | 启动生成任务（异步） |
| `GET` | `/api/v1/task/{id}` | 查询任务状态 |
| `GET` | `/api/v1/history` | 历史记录列表 |
| `GET` | `/api/v1/history/{id}/conversation` | 对话记录 |
| `WS` | `/api/v1/task/{id}/ws` | WebSocket 进度推送 |

---

## 3. 调研与选型结论

### 3.1 核心方案选型

经过对三个方案的调研对比，选择 **方案三（ControlNet + 条件注入）**：

| 方案 | 对齐机制 | 优势 | 劣势 |
|------|---------|------|------|
| **方案一：纯 Inpainting** | 单次 mask 替换 | 最简单 | VAE 编码/解码有损，首次就有像素偏移 |
| **方案二：双模型拼接** | 两图外接矩形对齐 | 无 VAE 误差 | 拼接区域过渡不自然，GPU 显存翻倍 |
| **✅ 方案三：ControlNetInpaint** | **Step-wise latent 替换** | bit-exact 对齐，自然过渡 | 仅限 SD1.5 系的 Inpaint 模型 |

### 3.2 像素对齐核心机制

```
每个去噪 step t:
  1. 原图 VAE 编码 → init_latents
  2. init_latents 加噪到 t → noisy_latent
  3. UNet + ControlNet 预测噪声 → noise_pred
  4. 去噪 → denoised_latent
  5. ★ 关键：latent = mask * denoised + (1 - mask) * init_latents[t]
     (非编辑区域在每个 step 强制替换回原图 latent)
```

- 非编辑区域走完全相同的 latent 轨迹 + VAE 解码 → **位精确一致**
- ControlNet 只控制 mask 区域内生成的内容
- Mask 后处理（凸包 + 膨胀 + 高斯模糊）消除拼接痕迹

### 3.3 技术选型

| 层 | 选型 | 理由 |
|------|------|------|
| 前端框架 | React 18 + TypeScript | 类型安全，生态成熟 |
| UI 系统 | Figma-inspired CSS tokens | 设计师友好的视觉语言 |
| 状态管理 | Zustand | 轻量 (< 2KB)，无 boilerplate，TS 友好 |
| 后端框架 | FastAPI | 异步原生，Pydantic 集成，高性能 |
| 存储 | Redis（主） + 文件（历史/对话） | Redis 持久化任务状态 + 文件实现长期历史 |
| 生成后端 | **Wan2.7-image-pro (DashScope)**（默认） / **ControlNet 本地推理**（备选） | 云端 API 免 GPU 依赖，本地推理保隐私 |
| VLM | GPT-4o / Qwen-VL-Plus / Claude | 多供应商，按需切换 |
| 检测分割 | GroundingDINO + SAM | 开放词汇检测 + 任意物体精确分割 |
| 异步任务 | asyncio.create_task + 线程池 | 轻量，无需 Celery 基础设施 |

### 3.4 与同类项目的对比

| 维度 | 本项目 | Diffree | Add-it (NVIDIA) | ControlnetOverMask |
|------|--------|---------|-----------------|-------------------|
| 像素对齐 | ✅ **bit-exact** | ⚠️ 无保证 | ⚠️ 无保证 | ✅ **bit-exact** |
| 交互方式 | 对话 + 可选手动 mask | 纯文本 | 纯文本 | 手动 mask |
| Mask 来源 | VLM 自动 / 用户绘制 | 文本隐式引导 | Attention 引导 | 用户手绘 |
| 参考图 | ✅ 支持三种来源 | ❌ | ❌ | ❌ |
| 生成后端 | Wan2.7 API / 本地 ControlNet | SD 本地 | SD 本地 | SD 本地 |
| 对话历史 | ✅ 多轮 + 回溯 | ❌ | ❌ | ❌ |

---

## 4. 特色功能与加分项思考

### 4.1 参考图引导

支持三种来源的参考图，在生成时作为额外 image 输入 Wan2.7 多模态 API：

- **原始原图**：使用上传的原图作为风格参考
- **上一轮结果图**：在迭代编辑中保持风格连贯
- **自定义上传**：用户上传外部参考图（JPG/PNG，上限 10MB）

API 层面将参考图编码为 base64，作为第二个 `{"image": "data:..."}` 消息发送给模型：
```
content = [
  {"image": "data:image/png;base64,{主图}"},
  {"image": "data:image/png;base64,{参考图}"},  // 条件性
  {"text": instruction},
]
```

### 4.2 对话式历史管理

- **实时保存**：每次生成后对话自动保存到后端 JSON 文件
- **页面恢复**：刷新后自动从后端加载任务数据和对话记录
- **多轮回溯**：支持选中历史对话中的任意一条结果，在画布和预览区域展示
- **缓存破坏**：选中历史结果时追加 `?_=msgId` 参数，防止浏览器缓存
- **唯一文件名**：每次生成使用 `{task_id}_{timestamp}.png` 文件名，确保历史记录中每条消息指向独立的文件

### 4.3 双生成后端

| 后端 | 方式 | 适用场景 |
|------|------|---------|
| **Wan2.7-image-pro** | DashScope API 调用 | 默认；免 GPU、免部署、高质量 |
| **ControlNet 本地推理** | diffusers + torch | 备选；数据隐私、离线使用、自定义模型 |

通过 `settings.generation_backend = "wan2.7" | "local"` 一键切换。

### 4.4 存储层降级策略

```
Redis 可用 ──→ 持久化存储（Docker 环境）
     ↓ 不可用
进程内 dict ──→ 零依赖运行（开发环境）
```

`memory_store` 封装了统一的 `get/set` 接口，`_AsyncRedisCompat` 伪装 Redis 客户端使 async 代码零改动运行。

### 4.5 观察到的优化空间

| 方向 | 问题 | 思路 |
|------|------|------|
| **VLM 空间推理** | 纯文本 VLM 输出坐标不精确 | VLM 只负责关系描述，坐标由 GroundingDINO + SAM 校准 |
| **自动 mask 生成** | 当前只支持勺子等几何基元 | 扩展为调用 ControlNet Scribble / IP-Adapter + prompt 生成复杂形状 |
| **多轮累积偏差** | 多次编辑后质量下降 | 每轮用原图重采，而非编辑图叠加编辑 |
| **图片上传支持** | 仅支持 /outputs 路径 | 扩展支持异步 URL / base64 直传 / 粘贴上传 |
| **任务队列** | 当前用 asyncio.create_task | 高并发下可升级为 Celery / Redis Stream |

---

## 5. 快速启动

```bash
# 后端
cd backend
python -m venv .venv
source .venv/bin/activate  # Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000

# 前端（新终端）
cd frontend
npm install
npm run dev  # 端口 3000，自动代理到 8000

# Redis（可选，不启动回退到内存存储）
docker run -d -p 6379:6379 redis:7-alpine
```

### 环境变量（`.env`）

```bash
# VLM 供应商
VLM_PROVIDER=openai
OPENAI_API_KEY=sk-xxx
OPENAI_MODEL=gpt-4o

# Wan2.7 生成后端
QWEN_API_KEY=sk-xxx
GENERATION_BACKEND=wan2.7

# 或 ControlNet 本地后端
GENERATION_BACKEND=local
```

---

## 6. 项目结构

```
aigc-demo/
├── frontend/                          # React 18 + TypeScript
│   └── src/
│       ├── components/editor/         # ImageCanvas, MaskEditor, BeforeAfter, ConversationPanel
│       ├── pages/                     # HomePage, EditPage, HistoryPage
│       ├── features/                  # image-store, editor-store, task-store, conversation-store
│       ├── api/client.ts              # REST + WebSocket 客户端
│       └── hooks/                     # useMaskEditor, useTaskProgress
├── backend/
│   └── app/
│       ├── main.py                    # FastAPI 入口 + 上传 + 定时清理
│       ├── api/v1/                    # analyze, detect, mask, generate, task, history
│       ├── core/                      # config, redis (双后端), history (文件)
│       ├── models/                    # vlm, detector, segmenter, controlnet, loader
│       ├── services/                  # analyze, detect, mask, generate
│       ├── tasks/                     # generation, wan_generation (管线实现)
│       ├── schemas/                   # Pydantic 模型定义
│       └── utils/                     # image_utils, mask_utils (CV 后处理)
├── 方案三.md                          # ControlNet 方案调研
└── 需求分析.md                        # 完整需求与技术方案
```
