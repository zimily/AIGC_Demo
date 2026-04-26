"""POST /api/v1/detect — 目标检测 + 分割"""

import json
import logging

from fastapi import APIRouter, HTTPException

from app.core.redis import get_redis
from app.schemas.detect import DetectRequest, DetectResponse
from app.services.detect_service import detect_service

router = APIRouter()
logger = logging.getLogger(__name__)


@router.post("/detect", response_model=DetectResponse)
async def detect_target(req: DetectRequest):
    """检测并分割目标物体"""
    try:
        redis = await get_redis()
        task_data = await redis.get(f"task:{req.task_id}")
        if not task_data:
            raise HTTPException(status_code=404, detail="Task not found")

        data = json.loads(task_data)
        image_base64 = data.get("image_base64", "")

        result = detect_service.detect_and_segment(
            image_base64, req.target_object
        )
        return DetectResponse(**result)

    except HTTPException:
        raise
    except Exception as e:
        logger.exception("Detect failed")
        raise HTTPException(status_code=500, detail=str(e))
