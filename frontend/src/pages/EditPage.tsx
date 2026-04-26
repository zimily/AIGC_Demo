import { useEffect, useRef, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useImageStore } from "features/image-store";
import { useEditorStore } from "features/editor-store";
import { useTaskStore } from "features/task-store";
import { useConversationStore } from "features/conversation-store";
import { useTaskProgress } from "hooks/useTaskProgress";
import {
  analyzeScene,
  cancelTask,
  detectTarget,
  generateMask,
  getTaskInfo,
  getConversation,
  saveConversation,
  startGeneration,
} from "api/client";
import { ImageCanvas } from "components/editor/ImageCanvas";
import { MaskEditor } from "components/editor/MaskEditor";
import { BeforeAfter } from "components/editor/BeforeAfter";
import { Button } from "components/common/Button";
import { ConversationPanel } from "components/editor/ConversationPanel";

export function EditPage() {
  const { taskId } = useParams<{ taskId: string }>();
  const navigate = useNavigate();

  const { imageUrl, originalImage, resultImage, width, height } = useImageStore();
  const { setImageUrl, setResultImage, setDimensions } = useImageStore();
  const { setStatus } = useTaskStore();

  // 切换任务时清理旧状态
  const prevTaskId = useRef(taskId);
  useEffect(() => {
    if (taskId !== prevTaskId.current) {
      useTaskStore.getState().reset();
      useConversationStore.getState().clearMessages();
      useEditorStore.getState().reset();
      setResultImage(null);
      prevTaskId.current = taskId;
    }
  }, [taskId, setResultImage]);

  // 页面刷新恢复：从后端加载任务数据、结果图、对话记录
  useEffect(() => {
    if (!taskId) return;
    if (imageUrl || originalImage) return; // 已有数据，不需要恢复

    getTaskInfo(taskId).then((info) => {
      if (info.image_url) {
        setImageUrl(info.image_url);
        setDimensions(info.width, info.height);
      }
      if (info.result_url) {
        setResultImage(info.result_url);
        useEditorStore.getState().setShowCompare(true);
      }
    }).catch(() => {
      // task not found, stay on page but show "请先上传图片"
    });

    // 恢复对话记录
    getConversation(taskId).then((data) => {
      if (data.messages?.length) {
        useConversationStore.getState().clearMessages();
        data.messages.forEach((m: any) => {
          useConversationStore.getState().addMessage({
            role: m.role,
            content: m.content,
            status: m.status || "success",
            imageUrl: m.imageUrl,
          });
        });
      }
    }).catch(() => {});
  }, [taskId]);

  const {
    maskMode,
    instruction,
    targetMask,
    editMask,
    showCompare,
    isGenerating,
    referenceImageSource,
    customReferenceImage,
    setMaskMode,
    setInstruction,
    setSceneInfo,
    setTargetMask,
    setEditMask,
    setIsGenerating,
    setShowCompare,
    setReferenceImageSource,
    setCustomReferenceImage,
  } = useEditorStore();
  const { status, progress, stage, error } = useTaskStore();

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isDetecting, setIsDetecting] = useState(false);
  const [selectedMsgId, setSelectedMsgId] = useState<string | null>(null);

  const handleSelectHistoryImage = (msgId: string) => {
    const msgs = useConversationStore.getState().messages;
    const msg = msgs.find((m) => m.id === msgId);
    if (msg?.imageUrl) {
      setResultImage(msg.imageUrl);
      setShowCompare(true);
    }
    setSelectedMsgId(msgId);
  };

  /** 用于 canvas 和左侧结果展示的当前结果 URL，选中历史图时追加缓存破坏参数 */
  const displayResultUrl = (() => {
    if (!resultImage) return null;
    if (selectedMsgId) {
      // 选中历史图片时，即使 URL 相同也强制浏览器重新加载
      return `${resultImage}?_=${selectedMsgId.replace("msg_", "")}`;
    }
    return resultImage;
  })();

  // 监听生成本身
  useTaskProgress(taskId ?? null);

  const { addMessage, updateMessage } = useConversationStore();
  const messages = useConversationStore((s) => s.messages);

  // 生成完成时：清理生成状态 + 更新对话消息 + 开启对比
  useEffect(() => {
    if (status === "success" || status === "failed" || status === "cancelled") {
      setIsGenerating(false);
    }
    if (status === "success" && resultImage) {
      setShowCompare(true);
      setSelectedMsgId(null); // 新结果到达时清除历史选择，默认展示最新
      const msgs = useConversationStore.getState().messages;
      const pendingMsg = [...msgs].reverse().find((m) => m.role === "assistant" && m.status === "pending");
      if (pendingMsg) {
        updateMessage(pendingMsg.id, {
          status: "success",
          content: "生成完成",
          imageUrl: resultImage,
        });
      }
    }
  }, [status, resultImage, setShowCompare]);

  // 自动保存对话到后端（防抖）
  const saveTimer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => {
    if (!taskId || messages.length === 0) return;
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      saveConversation(taskId, messages).catch(() => {});
    }, 1000);
    return () => clearTimeout(saveTimer.current);
  }, [taskId, messages]);

  // Step 1: 分析场景
  const handleAnalyze = async () => {
    if (!taskId || !instruction.trim()) return;
    setIsAnalyzing(true);
    const userMsgId = addMessage({ role: "user", content: `分析：${instruction}`, status: "pending" });
    try {
      const info = await analyzeScene(taskId, instruction);
      setSceneInfo(info);
      updateMessage(userMsgId, { status: "success" });
      addMessage({ role: "assistant", content: `已识别目标「${info.target_object || "未知"}」`, status: "success" });

      // 如果有目标物体，自动检测
      if (info.target_object) {
        setIsDetecting(true);
        try {
          const detectResult = await detectTarget(taskId, info.target_object);
          setTargetMask(detectResult.mask_url);
        } catch (e) {
          console.warn("目标检测失败，跳过", e);
        }
        setIsDetecting(false);
      }

      // 自动模式：生成 mask
      if (maskMode === "auto") {
        const maskResult = await generateMask(taskId, info);
        setEditMask(maskResult.mask_url);
      }
    } catch (e: any) {
      updateMessage(userMsgId, { status: "failed" });
      alert("分析失败: " + e.message);
    }
    setIsAnalyzing(false);
  };

  // 取消生成
  const handleCancel = async () => {
    if (!taskId) return;
    try {
      await cancelTask(taskId);
      setStatus("cancelled");
    } catch (e: any) {
      console.error("取消失败:", e);
    }
  };

  // Step 2: 生成
  const handleGenerate = async () => {
    if (!taskId || !instruction.trim()) return;

    // 解析参考图 / 主图替换
    const { originalImage, resultImage } = useImageStore.getState();
    const src = useEditorStore.getState().referenceImageSource;
    const customData = useEditorStore.getState().customReferenceImage;
    let referenceImage: string | undefined;
    let imageBase64: string | undefined;

    if (src === "custom") {
      // 自定义参考图：在原图上编辑，custom 图作为风格参考
      referenceImage = customData ?? undefined;
    } else if (src === "result" && resultImage) {
      // 上一轮结果图：把结果图作为主图来编辑
      try {
        imageBase64 = await urlToBase64(resultImage);
      } catch (e) {
        console.warn("结果图获取失败，将继续使用原图", e);
      }
    }
    // src === "original": 不传额外参数，使用原始主图

    setIsGenerating(true);
    const { editMask } = useEditorStore.getState();
    const userMask = maskMode === "manual" && editMask ? editMask : undefined;
    const userMsgId = addMessage({ role: "user", content: instruction, status: "pending" });
    const assistantMsgId = addMessage({ role: "assistant", content: "正在生成...", status: "pending" });
    try {
      await startGeneration(taskId, instruction, maskMode, referenceImage, imageBase64, userMask);
      // 更新任务状态，WS 开始跟踪进度
      setStatus("pending");
      // isGenerating 保持 true，由 task 完成/失败时清除
    } catch (e: any) {
      updateMessage(userMsgId, { status: "failed" });
      updateMessage(assistantMsgId, { status: "failed", content: "生成失败" });
      console.error("生成请求失败:", e);
      setIsGenerating(false);
    }
  };

  const canGenerate = Boolean(
    instruction.trim() &&
    !isAnalyzing &&
    !isGenerating
  );

  return (
    <div
      style={{
        flex: 1,
        display: "flex",
        overflow: "hidden",
      }}
    >
      {/* 左侧面板：模式 + 工具 */}
      <LeftPanel
        maskMode={maskMode}
        onModeChange={setMaskMode}
        editMask={editMask}
        resultImage={resultImage}
        displayResultUrl={displayResultUrl}
      />

      {/* 中间：画布 */}
      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          padding: "var(--figma-space-md)",
          background: "var(--figma-color-bg-secondary)",
          overflow: "hidden",
          position: "relative",
        }}
      >
        {!originalImage ? (
          <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <p style={{ color: "var(--figma-color-text-tertiary)" }}>
              请先上传图片
            </p>
          </div>
        ) : maskMode === "manual" ? (
          /* 手动模式：主画布区域变为 MaskEditor */
          <div style={{ flex: 1, overflow: "hidden" }}>
            <MaskEditor
              width={width || 512}
              height={height || 512}
              backgroundImage={originalImage}
              onMaskChange={(maskData) => setEditMask(maskData)}
            />
          </div>
        ) : showCompare && resultImage ? (
          <div style={{ flex: 1, position: "relative", minHeight: 0 }}>
            <BeforeAfter
              beforeImage={originalImage}
              afterImage={displayResultUrl ?? resultImage}
            />
          </div>
        ) : (
          <div style={{ flex: 1, position: "relative", minHeight: 0 }}>
            <div style={{ position: "absolute", top: 0, left: 0, width: "100%", height: "100%" }}>
              <ImageCanvas
                imageSrc={originalImage}
                maskSrc={editMask}
                maskOpacity={0.3}
                width={0}
                height={0}
              />
            </div>
          </div>
        )}

        {/* 进度条（仅生成中显示） */}
        {isGenerating && (status === "running" || status === "pending") && (
          <div
            style={{
              position: "absolute",
              bottom: 16,
              left: "50%",
              transform: "translateX(-50%)",
              width: "60%",
              maxWidth: 400,
              textAlign: "center",
            }}
          >
            <div className="figma-progress" style={{ marginBottom: 4 }}>
              <div
                className="figma-progress-bar"
                style={{ width: `${progress}%` }}
              />
            </div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
              <span
                style={{
                  fontSize: "var(--figma-font-size-xs)",
                  color: "var(--figma-color-text-secondary)",
                }}
              >
                {stage || (status === "pending" ? "排队中" : "")} ({progress}%)
              </span>
              <button
                onClick={handleCancel}
                style={{
                  fontSize: "var(--figma-font-size-xs)",
                  padding: "2px 8px",
                  border: "1px solid var(--figma-color-border)",
                  borderRadius: "var(--figma-radius-sm)",
                  background: "transparent",
                  color: "var(--figma-color-text-secondary)",
                  cursor: "pointer",
                }}
              >
                取消
              </button>
            </div>
          </div>
        )}

        {/* 错误信息 */}
        {status === "failed" && (
          <div
            style={{
              position: "absolute",
              bottom: 16,
              left: "50%",
              transform: "translateX(-50%)",
              padding: "8px 16px",
              background: "#fde8ea",
              color: "var(--figma-color-error)",
              borderRadius: "var(--figma-radius-sm)",
              fontSize: "var(--figma-font-size-sm)",
              maxWidth: 400,
              textAlign: "center",
            }}
          >
            {error?.includes("DataInspectionFailed")
              ? "图片或文字未通过内容安全审核，请尝试更换图片或调整指令。"
              : error}
          </div>
        )}
      </div>

      {/* 右侧面板：对话 + 结果 */}
      <RightPanel
        messages={messages}
        instruction={instruction}
        onInstructionChange={setInstruction}
        onAnalyze={handleAnalyze}
        onGenerate={handleGenerate}
        canGenerate={canGenerate}
        isAnalyzing={isAnalyzing}
        isGenerating={isGenerating}
        resultImage={resultImage}
        selectedMsgId={selectedMsgId}
        onSelectHistoryImage={handleSelectHistoryImage}
        referenceImageSource={referenceImageSource}
        onReferenceImageSourceChange={setReferenceImageSource}
        customReferenceImage={customReferenceImage}
        onCustomReferenceImageUpload={setCustomReferenceImage}
      />
    </div>
  );
}

/* ===== 左侧面板 ===== */
function LeftPanel({
  maskMode,
  onModeChange,
  editMask,
  resultImage,
  displayResultUrl,
}: {
  maskMode: "auto" | "manual";
  onModeChange: (m: "auto" | "manual") => void;
  editMask: string | null;
  resultImage: string | null;
  displayResultUrl: string | null;
}) {
  const { status } = useTaskStore();
  const navigate = useNavigate();

  const handleNewEdit = () => {
    useImageStore.getState().reset();
    useEditorStore.getState().reset();
    useConversationStore.getState().clearMessages();
    useTaskStore.getState().reset();
    navigate("/", { replace: true });
  };

  return (
    <div
      style={{
        width: "var(--sidebar-width)",
        borderRight: "1px solid var(--figma-color-border)",
        background: "var(--figma-color-surface)",
        display: "flex",
        flexDirection: "column",
        flexShrink: 0,
        overflow: "auto",
      }}
    >
      {/* 新建编辑 */}
      <div style={{ padding: "var(--figma-space-md)", flexShrink: 0 }}>
        <button
          onClick={handleNewEdit}
          style={{
            width: "100%",
            padding: "8px 12px",
            border: "none",
            borderRadius: "var(--figma-radius-sm)",
            background: "var(--figma-color-accent)",
            color: "#fff",
            fontSize: "var(--figma-font-size-sm)",
            fontWeight: 600,
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
            transition: "opacity var(--figma-transition-fast)",
          }}
          onMouseOver={(e) => (e.currentTarget.style.opacity = "0.85")}
          onMouseOut={(e) => (e.currentTarget.style.opacity = "1")}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <line x1="12" y1="5" x2="12" y2="19" />
            <line x1="5" y1="12" x2="19" y2="12" />
          </svg>
          新建编辑
        </button>
      </div>
      {/* Mask 模式 */}
      <div className="figma-panel" style={{ margin: 8, border: "none" }}>
        <div className="figma-panel-header">Mask 模式</div>
        <div className="figma-panel-body" style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
            <input
              type="radio"
              name="maskMode"
              checked={maskMode === "auto"}
              onChange={() => onModeChange("auto")}
            />
            <span style={{ fontSize: "var(--figma-font-size-sm)" }}>自动模式</span>
          </label>
          <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
            <input
              type="radio"
              name="maskMode"
              checked={maskMode === "manual"}
              onChange={() => onModeChange("manual")}
            />
            <span style={{ fontSize: "var(--figma-font-size-sm)" }}>手动模式</span>
          </label>
        </div>
      </div>

      {/* 图层 */}
      <div className="figma-panel" style={{ margin: "0 8px", border: "none" }}>
        <div className="figma-panel-header">图层</div>
        <div className="figma-panel-body" style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <LayerItem label="原图" active editMask={editMask} />
          <LayerItem label="Mask" active={!!editMask} editMask={editMask} />
          <LayerItem label="结果" active={status === "success"} editMask={editMask} />
        </div>
      </div>

      {/* 结果预览 */}
      {resultImage && (
        <div className="figma-panel" style={{ margin: "8px", border: "none" }}>
          <div className="figma-panel-header">结果</div>
          <div className="figma-panel-body">
            <img
              src={displayResultUrl ?? resultImage}
              alt="编辑结果"
              style={{
                width: "100%",
                borderRadius: "var(--figma-radius-sm)",
                display: "block",
              }}
            />
          </div>
        </div>
      )}

      {/* 状态信息 */}
      <div style={{ marginTop: "auto", padding: 8 }}>
        <div
          style={{
            fontSize: "var(--figma-font-size-xs)",
            color: "var(--figma-color-text-tertiary)",
            display: "flex",
            alignItems: "center",
            gap: 4,
          }}
        >
          <span
            style={{
              width: 6,
              height: 6,
              borderRadius: "50%",
              background:
                status === "success"
                  ? "var(--figma-color-success)"
                  : status === "failed" || status === "cancelled"
                  ? "var(--figma-color-error)"
                  : status === "running" || status === "pending"
                  ? "var(--figma-color-accent)"
                  : "var(--figma-color-text-tertiary)",
            }}
          />
          {status === "idle"
            ? "等待操作"
            : status === "running"
            ? "生成中"
            : status === "pending"
            ? "排队中"
            : status === "success"
            ? "已完成"
            : status === "failed"
            ? "失败"
            : status === "cancelled"
            ? "已取消"
            : status}
        </div>
      </div>
    </div>
  );
}

function LayerItem({
  label,
  active,
  editMask,
}: {
  label: string;
  active: boolean;
  editMask: string | null;
}) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 8,
        padding: "4px 8px",
        borderRadius: "var(--figma-radius-sm)",
        background: active ? "var(--figma-color-accent-light)" : "transparent",
        cursor: "pointer",
        fontSize: "var(--figma-font-size-sm)",
      }}
    >
      <span
        style={{
          width: 12,
          height: 12,
          borderRadius: "50%",
          border: `2px solid ${
            active ? "var(--figma-color-accent)" : "var(--figma-color-border)"
          }`,
        }}
      />
      {label}
    </div>
  );
}

/* ===== 右侧面板 ===== */
import type { Message } from "features/conversation-store";
import type { RefSource } from "features/editor-store";

async function urlToBase64(url: string): Promise<string> {
  const response = await fetch(url);
  const blob = await response.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const dataUrl = reader.result as string;
      resolve(dataUrl.split(",")[1]); // strip "data:image/...;base64," prefix
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

/* ===== 参考图选择器 ===== */
function ReferenceImageSelector({
  source,
  onSourceChange,
  customImageData,
  onCustomImageUpload,
  hasResultImage,
}: {
  source: RefSource;
  onSourceChange: (s: RefSource) => void;
  customImageData: string | null;
  onCustomImageUpload: (data: string | null) => void;
  hasResultImage: boolean;
}) {
  const { originalImage, resultImage } = useImageStore();

  const previewUrl =
    source === "original"
      ? originalImage
      : source === "result"
      ? resultImage
      : customImageData
      ? `data:image/png;base64,${customImageData}`
      : null;

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      alert("请选择图片文件");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      alert("参考图大小不能超过 10MB");
      return;
    }
    const reader = new FileReader();
    reader.onloadend = () => {
      const dataUrl = reader.result as string;
      onCustomImageUpload(dataUrl.split(",")[1]);
    };
    reader.readAsDataURL(file);
  };

  const options: { value: RefSource; label: string; disabled: boolean }[] = [
    { value: "original", label: "原始原图", disabled: false },
    { value: "result", label: "上一轮结果图", disabled: !hasResultImage },
    { value: "custom", label: "自定义上传", disabled: false },
  ];

  return (
    <div
      style={{
        borderTop: "1px solid var(--figma-color-border)",
        marginTop: 8,
        paddingTop: 8,
      }}
    >
      <div
        style={{
          fontSize: "var(--figma-font-size-xs)",
          fontWeight: 600,
          color: "var(--figma-color-text-secondary)",
          marginBottom: 6,
        }}
      >
        参考图（可选）
      </div>

      {/* 来源选择 */}
      <div style={{ display: "flex", gap: 4, marginBottom: 6 }}>
        {options.map((opt) => (
          <label
            key={opt.value}
            style={{
              fontSize: "var(--figma-font-size-xs)",
              display: "flex",
              alignItems: "center",
              gap: 3,
              cursor: opt.disabled ? "not-allowed" : "pointer",
              opacity: opt.disabled ? 0.4 : 1,
              padding: "2px 6px",
              borderRadius: "var(--figma-radius-sm)",
              background: source === opt.value ? "var(--figma-color-accent-light)" : "transparent",
            }}
          >
            <input
              type="radio"
              name="refSource"
              value={opt.value}
              checked={source === opt.value}
              disabled={opt.disabled}
              onChange={() => onSourceChange(opt.value)}
            />
            {opt.label}
          </label>
        ))}
      </div>

      {/* 预览缩略图 */}
      {previewUrl ? (
        <img
          src={previewUrl}
          alt="参考图"
          style={{
            width: "100%",
            maxHeight: 80,
            objectFit: "contain",
            borderRadius: "var(--figma-radius-sm)",
            background: "var(--figma-color-bg-secondary)",
            marginBottom: 4,
          }}
        />
      ) : (
        <div
          style={{
            width: "100%",
            height: 48,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: "var(--figma-font-size-xs)",
            color: "var(--figma-color-text-tertiary)",
            background: "var(--figma-color-bg-secondary)",
            borderRadius: "var(--figma-radius-sm)",
            marginBottom: 4,
          }}
        >
          暂无参考图
        </div>
      )}

      {/* 自定义上传按钮 */}
      {source === "custom" && (
        <div style={{ display: "flex", gap: 4 }}>
          <label
            style={{
              fontSize: "var(--figma-font-size-xs)",
              padding: "2px 10px",
              borderRadius: "var(--figma-radius-sm)",
              border: "1px solid var(--figma-color-border)",
              cursor: "pointer",
              color: "var(--figma-color-text-secondary)",
            }}
          >
            {customImageData ? "替换图片" : "选择图片"}
            <input
              type="file"
              accept="image/*"
              hidden
              onChange={handleFile}
            />
          </label>
          {customImageData && (
            <button
              onClick={() => onCustomImageUpload(null)}
              style={{
                fontSize: "var(--figma-font-size-xs)",
                padding: "2px 8px",
                border: "none",
                background: "transparent",
                cursor: "pointer",
                color: "var(--figma-color-text-tertiary)",
              }}
            >
              清除
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function CollapsibleSection({
  title,
  defaultOpen = true,
  children,
}: {
  title: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="figma-panel" style={{ margin: 8, border: "none" }}>
      <div
        className="figma-panel-header"
        onClick={() => setOpen(!open)}
        style={{
          cursor: "pointer",
          userSelect: "none",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <span>{title}</span>
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          style={{
            transform: open ? "rotate(180deg)" : "rotate(0deg)",
            transition: "transform var(--figma-transition-fast)",
            opacity: 0.5,
          }}
        >
          <polyline points="18 15 12 9 6 15" />
        </svg>
      </div>
      {open && <div className="figma-panel-body">{children}</div>}
    </div>
  );
}

function RightPanel({
  messages,
  instruction,
  onInstructionChange,
  onAnalyze,
  onGenerate,
  canGenerate,
  isAnalyzing,
  isGenerating,
  resultImage,
  selectedMsgId,
  onSelectHistoryImage,
  referenceImageSource,
  onReferenceImageSourceChange,
  customReferenceImage,
  onCustomReferenceImageUpload,
}: {
  messages: Message[];
  instruction: string;
  onInstructionChange: (v: string) => void;
  onAnalyze: () => void;
  onGenerate: () => void;
  canGenerate: boolean;
  isAnalyzing: boolean;
  isGenerating: boolean;
  resultImage: string | null;
  selectedMsgId: string | null;
  onSelectHistoryImage: (msgId: string) => void;
  referenceImageSource: RefSource;
  onReferenceImageSourceChange: (s: RefSource) => void;
  customReferenceImage: string | null;
  onCustomReferenceImageUpload: (data: string | null) => void;
}) {
  const { targetMask, editMask, maskMode } = useEditorStore();
  const { status } = useTaskStore();

  return (
    <div
      style={{
        width: "var(--right-panel-width)",
        borderLeft: "1px solid var(--figma-color-border)",
        background: "var(--figma-color-surface)",
        display: "flex",
        flexDirection: "column",
        flexShrink: 0,
        overflow: "hidden",
      }}
    >
      {/* 历史记录（可滚动） */}
      <div style={{ flex: 1, overflow: "auto" }}>
        <CollapsibleSection title="历史记录">
          <ConversationPanel
            messages={messages}
            selectedMsgId={selectedMsgId}
            onSelectImage={onSelectHistoryImage}
          />
        </CollapsibleSection>
      </div>

      {/* 底部：输入区 */}
      <div style={{ flexShrink: 0 }}>
        <CollapsibleSection title="编辑指令">
          <textarea
            className="figma-input"
            rows={3}
            placeholder='例如：在咖啡杯中加入一个金色的勺子'
            value={instruction}
            onChange={(e) => onInstructionChange(e.target.value)}
            style={{ resize: "vertical", minHeight: 80 }}
          />

          <ReferenceImageSelector
            source={referenceImageSource}
            onSourceChange={onReferenceImageSourceChange}
            customImageData={customReferenceImage}
            onCustomImageUpload={onCustomReferenceImageUpload}
            hasResultImage={!!resultImage}
          />

          <div
            style={{
              display: "flex",
              gap: 8,
              marginTop: 8,
            }}
          >
            <Button
              variant="secondary"
              onClick={onAnalyze}
              loading={isAnalyzing}
              disabled={!instruction.trim()}
              style={{ flex: 1 }}
            >
              分析场景
            </Button>
            <Button
              onClick={onGenerate}
              loading={isGenerating}
              disabled={!canGenerate}
              style={{ flex: 1 }}
            >
              生成
            </Button>
          </div>
        </CollapsibleSection>

        {/* 检测结果 */}
        {targetMask && (
          <div className="figma-panel" style={{ margin: 8, border: "none" }}>
            <div className="figma-panel-header">检测到目标</div>
            <div className="figma-panel-body">
              <img
                src={targetMask}
                alt="目标 mask"
                style={{
                  width: "100%",
                  borderRadius: "var(--figma-radius-sm)",
                }}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
