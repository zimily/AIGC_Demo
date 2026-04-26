"""任务管理服务"""

import json
import logging

from app.core.redis import get_redis

logger = logging.getLogger(__name__)


class TaskService:
    """任务状态管理"""

    async def update_task(
        self, task_id: str, status: str = None,
        progress: int = None, stage: str = None,
        result_url: str = None, error: str = None,
    ):
        redis = await get_redis()
        task_data = await redis.get(f"task:{task_id}")
        if not task_data:
            logger.warning(f"Task {task_id} not found")
            return

        task = json.loads(task_data)
        if status is not None:
            task["status"] = status
            await redis.set(f"task:{task_id}:status", status)
        if progress is not None:
            task["progress"] = progress
        if stage is not None:
            task["stage"] = stage
        if result_url is not None:
            task["result_url"] = result_url
        if error is not None:
            task["error"] = error

        await redis.set(f"task:{task_id}", json.dumps(task))

    async def get_task(self, task_id: str) -> dict | None:
        redis = await get_redis()
        data = await redis.get(f"task:{task_id}")
        if data:
            return json.loads(data)
        return None


task_service = TaskService()
