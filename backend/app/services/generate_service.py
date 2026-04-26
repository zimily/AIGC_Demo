"""生成管线编排服务

提示：修改此文件会触发 uvicorn --reload 重启，确保所有模块重新加载。
"""

import asyncio
import json
import logging
from typing import Optional

from app.core.config import settings
from app.core.redis import get_redis

logger = logging.getLogger(__name__)


class GenerateService:
    """编辑生成管线编排"""

    async def start_generation(
        self,
        task_id: str,
        image_base64: str,
        instruction: str,
        mask_mode: str = "auto",
        user_mask: Optional[str] = None,
        reference_image: Optional[str] = None,
        **kwargs,
    ) -> str:
        """启动生成任务，返回 task_id"""
        redis = await get_redis()

        # 合并已有任务数据（保留 image_url / width / height 等）
        existing = await redis.get(f"task:{task_id}")
        task_data = json.loads(existing) if existing else {}
        task_data.update({
            "task_id": task_id,
            "status": "pending",
            "progress": 0,
            "stage": "初始化",
            "image_base64": image_base64,
            "instruction": instruction,
            "mask_mode": mask_mode,
            "reference_image": reference_image,
        })
        if user_mask:
            task_data["user_mask"] = user_mask

        await redis.set(f"task:{task_id}", json.dumps(task_data))
        await redis.set(f"task:{task_id}:status", "pending")

        # 在线程池中运行管线（避免阻塞事件循环）
        logger.info(f"[{task_id}] 生成任务已排队，开始异步执行")
        asyncio.create_task(self._run_pipeline(
            task_id=task_id,
            image_base64=image_base64,
            instruction=instruction,
            mask_mode=mask_mode,
            user_mask=user_mask,
            reference_image=reference_image,
        ))

        return task_id

    async def _run_pipeline(self, task_id: str, image_base64: str,
                            instruction: str, mask_mode: str,
                            user_mask: Optional[str] = None,
                            reference_image: Optional[str] = None):
        """根据配置选择生成后端"""
        loop = asyncio.get_running_loop()

        try:
            if settings.generation_backend == "wan2.7":
                from app.tasks.wan_generation import run_wan_pipeline
                await loop.run_in_executor(
                    None, run_wan_pipeline,
                    task_id, image_base64, instruction, mask_mode, user_mask, reference_image,
                )
            else:
                from app.tasks.generation import run_pipeline_sync
                await loop.run_in_executor(
                    None, run_pipeline_sync,
                    task_id, image_base64, instruction, mask_mode, user_mask,
                )
        except Exception as e:
            logger.exception(f"[{task_id}] 管线执行异常")
            for retry in range(3):
                try:
                    redis = await get_redis()
                    existing = await redis.get(f"task:{task_id}")
                    task = json.loads(existing) if existing else {}
                    task["task_id"] = task_id
                    task["status"] = "failed"
                    task["error"] = str(e)
                    await redis.set(f"task:{task_id}", json.dumps(task))
                    await redis.set(f"task:{task_id}:status", "failed")
                    break
                except Exception as e2:
                    if retry < 2:
                        await asyncio.sleep(0.5)
                    else:
                        logger.error(f"[{task_id}] 无法写入失败状态: {e2}")

    async def get_status(self, task_id: str) -> dict:
        redis = await get_redis()
        status = await redis.get(f"task:{task_id}:status")
        task_data = await redis.get(f"task:{task_id}")

        if not task_data:
            return {"task_id": task_id, "status": "not_found"}

        task = json.loads(task_data)
        return {
            "task_id": task_id,
            "status": status or task.get("status", "unknown"),
            "progress": task.get("progress", 0),
            "stage": task.get("stage", ""),
            "image_url": task.get("image_url"),
            "width": task.get("width", 0),
            "height": task.get("height", 0),
            "result_url": task.get("result_url"),
            "error": task.get("error"),
        }


generate_service = GenerateService()
