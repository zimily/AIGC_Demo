"""POST /api/v1/generate — 启动生成任务"""

import logging

from fastapi import APIRouter, HTTPException

from app.schemas.generate import GenerateRequest, GenerateResponse
from app.services.generate_service import generate_service

router = APIRouter()
logger = logging.getLogger(__name__)


@router.post("/generate", response_model=GenerateResponse)
async def start_generation(req: GenerateRequest):
    """启动图像编辑生成任务（异步）"""
    try:
        from app.core.redis import get_redis
        import json
        redis = await get_redis()
        task_data = await redis.get(f"task:{req.task_id}")

        if not task_data:
            raise HTTPException(status_code=404, detail="Task not found")

        data = json.loads(task_data)

        # 如果请求中带了新主图，替换原图（用于在上一轮结果图上继续编辑）
        if req.image_base64:
            image_base64 = req.image_base64
            data["image_base64"] = req.image_base64
            data["image_url"] = None  # 清除原图引用，表示主图已变更
            await redis.set(f"task:{req.task_id}", json.dumps(data))
        else:
            image_base64 = data.get("image_base64", "")

        await generate_service.start_generation(
            task_id=req.task_id,
            image_base64=image_base64,
            instruction=req.instruction,
            mask_mode=req.mask_mode,
            user_mask=req.user_mask,
            reference_image=req.reference_image,
        )

        return GenerateResponse(
            task_id=req.task_id,
            status="pending",
            progress=0,
            stage="排队中",
        )
    except HTTPException:
        raise
    except Exception as e:
        logger.exception("Start generation failed")
        raise HTTPException(status_code=500, detail=str(e))
