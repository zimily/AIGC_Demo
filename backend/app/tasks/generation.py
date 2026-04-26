"""生成管线：VLM 分析 → 目标检测 → Mask 生成 → ControlNet Inpaint

在线程池中同步执行，由 generate_service 调度。
"""

import json
import logging
import time
import uuid
from pathlib import Path

import numpy as np
from PIL import Image

from app.services.analyze_service import analyze_service
from app.services.detect_service import detect_service
from app.services.mask_service import mask_service
from app.utils.image_utils import base64_to_pil, pil_to_base64
from app.utils.mask_utils import mask_to_scribble

logger = logging.getLogger(__name__)


class CancelledError(Exception):
    """任务被用户取消"""
    pass


def _check_cancelled(task_id: str):
    """检查任务是否被取消，是则抛出 CancelledError"""
    from app.core.redis import memory_store
    status = memory_store.get(f"task:{task_id}:status")
    if status == "cancelled":
        raise CancelledError("任务已被用户取消")


def run_pipeline_sync(
    task_id: str,
    image_base64: str,
    instruction: str,
    mask_mode: str = "auto",
    user_mask: str | None = None,
):
    """完整的生成管线（同步执行，在子线程中运行）

    自动模式: 1. 分析指令 → 2. 检测物体 → 3. 生成 mask → 4. ControlNet Inpaint
    手动模式: 跳过 1/2/3，直接用用户提供的遮罩和指令
    """
    logger.info(f"[{task_id}] ====== 开始生成管线 ======")
    logger.info(f"[{task_id}] 指令: {instruction}, mask_mode: {mask_mode}")

    try:
        _check_cancelled(task_id)

        if mask_mode == "manual":
            # ── 手动模式：无需 VLM 分析和目标检测 ──
            if not user_mask:
                raise ValueError("Manual mode requires user_mask")

            logger.info(f"[{task_id}] 手动模式: 处理用户遮罩...")
            _update(task_id, "running", 30, "正在处理遮罩...")

            from app.services.mask_service import mask_service
            mask_result = mask_service.update_user_mask(user_mask)
            mask_pil = base64_to_pil(mask_result["mask_url"])
            scribble_arr = mask_to_scribble(np.array(mask_pil.convert("L")))
            scribble_pil = Image.fromarray(scribble_arr)
            prompt = instruction

            logger.info(f"[{task_id}] 手动模式: 遮罩处理完成, prompt={prompt!r}")
            _update(task_id, "running", 50, "正在生成图像...")

        else:
            # ── 自动模式：完整管线 ──
            # 1. 分析指令
            logger.info(f"[{task_id}] Step 1/5: VLM 分析场景...")
            _update(task_id, "running", 5, "正在分析指令...")
            scene_info = analyze_service.analyze(image_base64, instruction)
            logger.info(f"[{task_id}] VLM 分析完成: target={scene_info.get('target_object')}, "
                         f"new={scene_info.get('new_object')}")

            _check_cancelled(task_id)

            # 2. 检测目标物体
            logger.info(f"[{task_id}] Step 2/5: 检测目标物体 '{scene_info.get('target_object')}'...")
            _update(task_id, "running", 20, "正在检测目标物体...")
            try:
                detect_result = detect_service.detect_and_segment(
                    image_base64, scene_info["target_object"]
                )
                logger.info(f"[{task_id}] 检测完成: confidence={detect_result.get('confidence', 'N/A'):.3f}")
            except Exception as de:
                logger.warning(f"[{task_id}] 目标检测失败，使用场景信息生成 mask: {de}")
                detect_result = None

            _check_cancelled(task_id)

            # 3. 生成 mask
            logger.info(f"[{task_id}] Step 3/5: 生成编辑区域 (mode={mask_mode})...")
            _update(task_id, "running", 35, "正在生成编辑区域...")
            if detect_result:
                # 检测成功：用检测结果的 mask
                from app.services.mask_service import mask_service
                from app.utils.mask_utils import mask_to_scribble
                mask_result = {"mask_url": detect_result["mask_url"]}
                mask_pil = base64_to_pil(mask_result["mask_url"])
                scribble_arr = mask_to_scribble(np.array(mask_pil.convert("L")))
                scribble_pil = Image.fromarray(scribble_arr)
            else:
                # 检测失败：用自动 mask 生成
                mask_result = mask_service.generate_auto_mask(image_base64, scene_info)
                mask_pil = base64_to_pil(mask_result["mask_url"])
                scribble_pil = base64_to_pil(mask_result["scribble_url"])

            prompt = scene_info.get("description", instruction)
            logger.info(f"[{task_id}] Mask 生成完成")

        _check_cancelled(task_id)

        # 4. ControlNet Inpaint 生成（延迟导入，避免 torch DLL 问题）
        logger.info(f"[{task_id}] Step 4/5: ControlNet Inpaint 生成图像...")
        _update(task_id, "running", 50, "正在生成图像...")

        from app.models.controlnet import ControlNetInpaintModel
        model = ControlNetInpaintModel()
        image_pil = base64_to_pil(image_base64)

        logger.info(f"[{task_id}] 模型参数: steps={settings.default_steps}, "
                     f"guidance_scale={settings.default_guidance_scale}")
        result = model.generate(
            image=image_pil,
            mask=mask_pil,
            scribble=scribble_pil,
            prompt=prompt,
            steps=settings.default_steps,
            guidance_scale=settings.default_guidance_scale,
            controlnet_scale=settings.default_controlnet_scale,
        )
        logger.info(f"[{task_id}] 图像生成完成")

        # 5. 保存结果
        logger.info(f"[{task_id}] Step 5/5: 保存结果...")
        _update(task_id, "running", 90, "正在保存结果...")

        ts = int(time.time())
        result_filename = f"{task_id}_{ts}.png"
        result_path = settings.output_dir / result_filename
        result.save(result_path)
        result_url = f"/outputs/{result_filename}"

        _update(task_id, "success", 100, "完成", result_url=result_url)
        logger.info(f"[{task_id}] ====== 生成管线完成 ======")
        logger.info(f"[{task_id}] 结果: {result_url}")

        _save_history(task_id, instruction, result_url)

        return {"task_id": task_id, "result_url": result_url}

    except CancelledError:
        logger.info(f"[{task_id}] ====== 生成管线已取消 ======")
        _update(task_id, "cancelled", 0, "已取消")
    except Exception as e:
        logger.exception(f"[{task_id}] ====== 生成管线失败 ======")
        _update(task_id, "failed", 0, f"错误: {str(e)}", error=str(e))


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
