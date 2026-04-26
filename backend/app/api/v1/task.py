"""WS /api/v1/task/{task_id}/ws — WebSocket 任务进度推送
   GET /api/v1/task/{task_id} — 查询任务状态
"""

import json
import logging

from fastapi import APIRouter, HTTPException, WebSocket, WebSocketDisconnect

from app.core.redis import get_redis
from app.schemas.task import TaskStatusResponse

router = APIRouter()
logger = logging.getLogger(__name__)


@router.websocket("/task/{task_id}/ws")
async def task_websocket(websocket: WebSocket, task_id: str):
    """WebSocket 推送生成任务进度"""
    await websocket.accept()
    redis = await get_redis()

    try:
        while True:
            task_data = await redis.get(f"task:{task_id}")
            if not task_data:
                await websocket.send_json({
                    "type": "error",
                    "message": "Task not found",
                })
                break

            task = json.loads(task_data)
            status = task.get("status", "unknown")

            await websocket.send_json({
                "type": "progress" if status == "running" else status,
                "task_id": task_id,
                "progress": task.get("progress", 0),
                "stage": task.get("stage", ""),
                "result_url": task.get("result_url") if status == "success" else None,
                "error": task.get("error") if status == "failed" else None,
            })

            if status in ("success", "failed", "cancelled", "not_found"):
                break

            import asyncio
            await asyncio.sleep(0.5)

    except WebSocketDisconnect:
        logger.info(f"Client disconnected from task {task_id}")
    except Exception as e:
        logger.exception(f"WebSocket error for task {task_id}")


@router.get("/task/{task_id}", response_model=TaskStatusResponse)
async def get_task_status(task_id: str):
    """查询任务状态（REST 回退），Redis 无数据时从历史文件恢复"""
    from app.services.generate_service import generate_service
    status = await generate_service.get_status(task_id)

    if status["status"] == "not_found":
        # 尝试从历史记录恢复
        from app.core.history import get_task
        record = get_task(task_id)
        if record:
            return TaskStatusResponse(
                task_id=task_id,
                status="success",
                progress=100,
                stage="完成",
                image_url=record.get("image_url", ""),
                result_url=record.get("result_url", ""),
            )
        raise HTTPException(status_code=404, detail="Task not found")
    return TaskStatusResponse(**status)


@router.post("/task/{task_id}/cancel")
async def cancel_task(task_id: str):
    """取消生成任务"""
    from app.core.redis import get_redis
    redis = await get_redis()
    task_data = await redis.get(f"task:{task_id}")
    if not task_data:
        raise HTTPException(status_code=404, detail="Task not found")

    task = json.loads(task_data)
    task["status"] = "cancelled"
    task["stage"] = "已取消"
    await redis.set(f"task:{task_id}", json.dumps(task))
    await redis.set(f"task:{task_id}:status", "cancelled")

    return {"task_id": task_id, "status": "cancelled"}
