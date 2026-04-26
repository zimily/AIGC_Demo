"""API 依赖注入"""

from app.core.redis import get_redis


async def get_task_status(task_id: str) -> dict:
    """获取任务状态"""
    redis = await get_redis()
    from app.services.task_service import task_service
    return await task_service.get_task(task_id)
