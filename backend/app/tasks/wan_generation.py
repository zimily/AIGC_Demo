"""Wan2.7-image-pro 图像编辑（通过 DashScope API）

替换本地 ControlNet 管线，直接调用阿里云模型服务。
"""

import json
import logging
import time
from pathlib import Path

from app.core.config import settings
from app.utils.image_utils import base64_to_pil, pil_to_base64

logger = logging.getLogger(__name__)


def run_wan_pipeline(
    task_id: str,
    image_base64: str,
    instruction: str,
    mask_mode: str = "auto",
    user_mask: str | None = None,
    reference_image: str | None = None,
):
    """通过 Wan2.7-image-pro API 编辑图片"""
    logger.info(f"[{task_id}] ====== 开始 Wan2.7 生成 ======")
    logger.info(f"[{task_id}] 指令: {instruction}")

    try:
        _check_cancelled(task_id)

        api_key = settings.qwen_api_key
        if not api_key:
            raise ValueError("qwen_api_key 未配置，无法调用 Wan2.7")

        _update(task_id, "running", 10, "正在提交生成请求...")
        logger.info(f"[{task_id}] 调用 DashScope API (model=wan2.7-image-pro)...")

        # 手动模式下，将用户绘制的遮罩以红色高亮叠加到原图上作为视觉提示
        if user_mask:
            image_base64 = _apply_mask_hint(image_base64, user_mask)

        result_image = _call_wan_api(image_base64, instruction, api_key, reference_image)

        _check_cancelled(task_id)

        _update(task_id, "running", 80, "正在保存结果...")
        logger.info(f"[{task_id}] 保存生成结果...")

        ts = int(time.time())
        result_filename = f"{task_id}_{ts}.png"
        result_path = settings.output_dir / result_filename
        result_image.save(result_path, "PNG")
        result_url = f"/outputs/{result_filename}"

        _update(task_id, "success", 100, "完成", result_url=result_url)
        logger.info(f"[{task_id}] ====== Wan2.7 生成完成 ======")
        logger.info(f"[{task_id}] 结果: {result_url}")

        # 写入历史记录
        _save_history(task_id, instruction, result_url)

        return {"task_id": task_id, "result_url": result_url}

    except _CancelledError:
        logger.info(f"[{task_id}] ====== 生成已被取消 ======")
        _update(task_id, "cancelled", 0, "已取消")
        return {"task_id": task_id, "status": "cancelled"}
    except Exception as e:
        logger.exception(f"[{task_id}] Wan2.7 生成失败")
        _update(task_id, "failed", 0, f"错误: {str(e)}", error=str(e))
        return {"task_id": task_id, "error": str(e)}


class _CancelledError(Exception):
    pass


def _check_cancelled(task_id: str):
    from app.core.redis import memory_store
    status = memory_store.get(f"task:{task_id}:status")
    if status == "cancelled":
        raise _CancelledError("任务已被用户取消")


def _apply_mask_hint(image_base64: str, user_mask: str) -> str:
    """将用户绘制的遮罩以红色半透明叠加方式合成到原图上，作为视觉提示

    因为 Wan2.7 API 不支持直接传入 mask，通过在原图上叠加红色标记区域
    引导模型在指定区域内编辑。
    """
    import io
    import base64 as b64
    import numpy as np
    from PIL import Image
    from app.utils.mask_utils import process_drawn_mask_pil, overlay_mask_on_image

    # user_mask 来自 canvas.toDataURL()，含 data:image/png;base64, 前缀
    mask_raw = user_mask
    if "," in mask_raw:
        mask_raw = mask_raw.split(",")[1]

    # 处理为二值 mask
    mask_pil = process_drawn_mask_pil(Image.open(io.BytesIO(b64.b64decode(mask_raw))))
    mask_arr = np.array(mask_pil)

    # 原图
    img_pil = Image.open(io.BytesIO(b64.b64decode(image_base64))).convert("RGB")
    img_arr = np.array(img_pil)

    # 以红色半透明叠加
    result_arr = overlay_mask_on_image(img_arr, mask_arr, color=(255, 0, 0), alpha=0.35)

    # 转回 base64
    result_pil = Image.fromarray(result_arr)
    buf = io.BytesIO()
    result_pil.save(buf, format="PNG")
    return b64.b64encode(buf.getvalue()).decode("utf-8")


def _call_wan_api(image_base64: str, instruction: str, api_key: str,
                  reference_image: str | None = None):
    """通过 DashScope multimodal-generation API 调用 wan2.7-image-pro"""
    import httpx

    url = (
        "https://dashscope.aliyuncs.com/api/v1"
        "/services/aigc/multimodal-generation/generation"
    )
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }
    image_data_url = f"data:image/png;base64,{image_base64}"

    content: list[dict] = [{"image": image_data_url}]
    if reference_image:
        content.append({"image": f"data:image/png;base64,{reference_image}"})
    content.append({"text": instruction})

    payload = {
        "model": "wan2.7-image-pro",
        "input": {
            "messages": [
                {
                    "role": "user",
                    "content": content,
                }
            ]
        },
        "parameters": {"size": "2K", "n": 1, "watermark": False},
    }

    logger.info(f"  model=wan2.7-image-pro, size=2K, endpoint=multimodal-generation")
    with httpx.Client(timeout=180) as client:
        rsp = client.post(url, headers=headers, json=payload)

    if rsp.status_code != 200:
        raise RuntimeError(
            f"DashScope API 错误 ({rsp.status_code}): {rsp.text[:300]}"
        )

    data = rsp.json()
    for choice in data.get("output", {}).get("choices", []):
        for content in choice.get("message", {}).get("content", []):
            image_url = content.get("image")
            if image_url:
                logger.info(f"  result URL: {image_url}")
                import urllib.request
                from PIL import Image
                import io

                with urllib.request.urlopen(image_url) as resp:
                    return Image.open(io.BytesIO(resp.read()))

    raise RuntimeError("API 返回中没有图片数据")


def _update(task_id: str, status: str, progress: int, stage: str,
            result_url: str = None, error: str = None):
    """更新任务状态到存储"""
    from app.core.redis import memory_store

    task_data = memory_store.get(f"task:{task_id}")
    if task_data:
        task = json.loads(task_data)
        task["status"] = status
        task["progress"] = progress
        task["stage"] = stage
        if result_url:
            task["result_url"] = result_url
        if error:
            task["error"] = error
        memory_store.set(f"task:{task_id}", json.dumps(task))
        memory_store.set(f"task:{task_id}:status", status)

    log_msg = f"[{task_id}] [{status.upper()}] {stage} ({progress}%)"
    if error:
        log_msg += f" ERROR: {error}"
    logger.info(log_msg)


def _save_history(task_id: str, instruction: str, result_url: str):
    """将完成的任务写入历史记录"""
    from app.core.history import save_task
    from app.core.redis import memory_store

    task_data = memory_store.get(f"task:{task_id}")
    image_url = ""
    if task_data:
        task = json.loads(task_data)
        image_url = task.get("image_url", "")

    save_task(
        task_id=task_id,
        instruction=instruction,
        image_url=image_url,
        result_url=result_url,
    )
