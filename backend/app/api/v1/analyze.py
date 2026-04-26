"""POST /api/v1/analyze — VLM 场景理解"""

import logging

from fastapi import APIRouter, HTTPException

from app.schemas.analyze import AnalyzeRequest, AnalyzeResponse
from app.services.analyze_service import analyze_service

router = APIRouter()
logger = logging.getLogger(__name__)


@router.post("/analyze", response_model=AnalyzeResponse)
async def analyze_scene(req: AnalyzeRequest):
    """分析图片场景，理解用户编辑指令"""
    try:
        # 从 Redis 获取已上传的图片
        from app.core.redis import get_redis
        redis = await get_redis()
        task_data = await redis.get(f"task:{req.task_id}")
        if not task_data:
            raise HTTPException(status_code=404, detail="Task not found")

        import json
        data = json.loads(task_data)
        image_base64 = data.get("image_base64", "")

        result = analyze_service.analyze(image_base64, req.instruction)
        return AnalyzeResponse(**result)

    except HTTPException:
        raise
    except Exception as e:
        logger.exception("Analyze failed")
        raise HTTPException(status_code=500, detail=str(e))
