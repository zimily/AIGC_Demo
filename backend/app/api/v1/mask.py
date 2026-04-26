"""POST /api/v1/mask — Mask 自动生成 / 更新"""

import logging

from fastapi import APIRouter, HTTPException

from app.schemas.mask import MaskGenerateRequest, MaskGenerateResponse, MaskUpdateRequest
from app.services.mask_service import mask_service

router = APIRouter()
logger = logging.getLogger(__name__)


@router.post("/mask/generate", response_model=MaskGenerateResponse)
async def generate_mask(req: MaskGenerateRequest):
    """自动生成编辑区域的 mask + scribble"""
    try:
        from app.core.redis import get_redis
        import json
        redis = await get_redis()
        task_data = await redis.get(f"task:{req.task_id}")
        if not task_data:
            raise HTTPException(status_code=404, detail="Task not found")

        data = json.loads(task_data)
        image_base64 = data.get("image_base64", "")

        result = mask_service.generate_auto_mask(image_base64, req.scene_info)
        return MaskGenerateResponse(**result)

    except Exception as e:
        logger.exception("Mask generation failed")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/mask/update")
async def update_mask(req: MaskUpdateRequest):
    """处理用户手动调整后的 mask"""
    try:
        result = mask_service.update_user_mask(req.mask_data)
        return result
    except Exception as e:
        logger.exception("Mask update failed")
        raise HTTPException(status_code=500, detail=str(e))
