"""v1 API 路由聚合"""

from fastapi import APIRouter

from app.api.v1.analyze import router as analyze_router
from app.api.v1.detect import router as detect_router
from app.api.v1.mask import router as mask_router
from app.api.v1.generate import router as generate_router
from app.api.v1.task import router as task_router
from app.api.v1.history import router as history_router

router = APIRouter(prefix="/api/v1")
router.include_router(analyze_router)
router.include_router(detect_router)
router.include_router(mask_router)
router.include_router(generate_router)
router.include_router(task_router)
router.include_router(history_router)
