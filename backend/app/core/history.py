"""文件型历史记录存储

每次任务完成后，将摘要写入 JSON 文件，支持按时间倒序查询。
"""

import json
import logging
import threading
from datetime import datetime
from pathlib import Path

logger = logging.getLogger(__name__)

HISTORY_FILE = Path(__file__).resolve().parent.parent.parent / "task_history.json"
CONVERSATION_FILE = Path(__file__).resolve().parent.parent.parent / "conversation_history.json"
_lock = threading.Lock()
_max_records = 200


def _load() -> list[dict]:
    if not HISTORY_FILE.exists():
        return []
    try:
        raw = HISTORY_FILE.read_text(encoding="utf-8")
        data = json.loads(raw) if raw else []
        if not isinstance(data, list):
            logger.warning("历史记录格式异常，重置为空列表")
            return []
        return data
    except (json.JSONDecodeError, OSError) as e:
        logger.warning("读取历史记录失败: %s", e)
        return []


def _save(records: list[dict]):
    HISTORY_FILE.write_text(
        json.dumps(records, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )


def save_task(task_id: str, instruction: str, image_url: str,
              result_url: str, status: str = "success"):
    """保存或更新一条任务记录"""
    record = {
        "task_id": task_id,
        "instruction": instruction,
        "image_url": image_url,
        "result_url": result_url,
        "status": status,
        "updated_at": datetime.now().isoformat(timespec="seconds"),
    }

    with _lock:
        records = _load()
        # 去重更新
        for i, r in enumerate(records):
            if r["task_id"] == task_id:
                records[i] = record
                break
        else:
            records.insert(0, record)

        # 限制最大记录数
        if len(records) > _max_records:
            records[:] = records[:_max_records]

        _save(records)
    logger.info("历史记录已保存: task_id=%s", task_id)


def list_history(limit: int = 50, offset: int = 0) -> list[dict]:
    """获取历史记录列表（按时间倒序）"""
    with _lock:
        records = _load()
    return records[offset:offset + limit]


def get_task(task_id: str) -> dict | None:
    """查询单条任务"""
    with _lock:
        records = _load()
    for r in records:
        if r["task_id"] == task_id:
            return r
    return None


def _load_conversations() -> dict[str, list[dict]]:
    if not CONVERSATION_FILE.exists():
        return {}
    try:
        raw = CONVERSATION_FILE.read_text(encoding="utf-8")
        return json.loads(raw) if raw else {}
    except (json.JSONDecodeError, OSError):
        return {}


def _save_conversations(data: dict[str, list[dict]]):
    CONVERSATION_FILE.write_text(
        json.dumps(data, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )


def save_conversation(task_id: str, messages: list[dict]):
    """保存任务对话记录"""
    with _lock:
        data = _load_conversations()
        data[task_id] = messages
        _save_conversations(data)


def load_conversation(task_id: str) -> list[dict]:
    """加载任务对话记录"""
    with _lock:
        data = _load_conversations()
    return data.get(task_id, [])
