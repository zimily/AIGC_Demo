"""历史记录 API"""

import logging

from fastapi import APIRouter, Query, HTTPException

from app.core.history import list_history, get_task, save_conversation, load_conversation

router = APIRouter()
logger = logging.getLogger(__name__)


@router.get("/history")
async def get_history(limit: int = Query(50, ge=1, le=100),
                      offset: int = Query(0, ge=0)):
    """获取历史任务列表（按时间倒序）"""
    records = list_history(limit=limit, offset=offset)
    return {"records": records, "limit": limit, "offset": offset}


@router.get("/history/{task_id}")
async def get_history_task(task_id: str):
    """查询单条历史任务"""
    record = get_task(task_id)
    if not record:
        raise HTTPException(status_code=404, detail="Task not found in history")
    return record


@router.get("/history/{task_id}/conversation")
async def get_conversation(task_id: str):
    """获取任务对话记录"""
    messages = load_conversation(task_id)
    return {"task_id": task_id, "messages": messages}


@router.put("/history/{task_id}/conversation")
async def put_conversation(task_id: str, body: dict):
    """保存任务对话记录"""
    messages = body.get("messages", [])
    if not isinstance(messages, list):
        raise HTTPException(status_code=400, detail="messages must be a list")
    save_conversation(task_id, messages)
    return {"task_id": task_id, "saved": len(messages)}
