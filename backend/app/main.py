"""FastAPI 应用入口"""

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.api.v1.router import router as v1_router
from app.core.config import settings
from app.core.redis import close_redis, get_redis
from app.utils.image_utils import pil_to_base64, resize_image

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(name)-20s | %(levelname)-5s | %(message)s",
)
logger = logging.getLogger("aigc")


@asynccontextmanager
async def lifespan(app: FastAPI):
    """应用生命周期管理"""
    logger.info(f"Starting {settings.app_name} v{settings.app_version}")

    # 清理上次运行的遗留任务（Redis 持久化后的 stale 状态）
    try:
        redis = await get_redis()
        # 列出所有 task:* 相关 key
        import json
        task_keys = [k async for k in redis.scan_iter("task:*")]
        status_keys = [k for k in task_keys if k.endswith(":status")]
        cleaned = 0
        for sk in status_keys:
            val = await redis.get(sk)
            if val in ("pending", "running"):
                task_id = sk.split(":")[1]  # task:{id}:status → {id}
                task_key = f"task:{task_id}"
                raw = await redis.get(task_key)
                if raw:
                    data = json.loads(raw)
                    data["status"] = "failed"
                    data["error"] = "服务已重启，旧任务已失效"
                    await redis.set(task_key, json.dumps(data))
                await redis.set(sk, "failed")
                cleaned += 1
        if cleaned:
            logger.info(f"已清理 {cleaned} 个遗留任务（pending/running → failed）")
    except Exception as e:
        logger.warning("清理遗留任务时出错（不影响正常使用）: %s", e)

    yield
    await close_redis()
    logger.info("Application shutdown")


app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    lifespan=lifespan,
)

# CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# 静态文件挂载（输出图片）
settings.output_dir.mkdir(parents=True, exist_ok=True)
app.mount("/outputs", StaticFiles(directory=str(settings.output_dir)), name="outputs")

# v1 路由
app.include_router(v1_router)


# 额外端点：图片上传（因 multipart 特殊处理）
@app.post("/api/v1/upload")
async def upload_image(file: UploadFile):
    """上传原图，保存到磁盘并返回 URL"""
    import uuid

    task_id = str(uuid.uuid4())
    content = await file.read()

    from PIL import Image
    import io

    image = Image.open(io.BytesIO(content)).convert("RGB")
    image = resize_image(image, max_size=1024)

    # 保存原图到磁盘
    image_filename = f"{task_id}_original.png"
    image_path = settings.output_dir / image_filename
    image.save(image_path, "PNG")
    image_url = f"/outputs/{image_filename}"

    # base64 仍然保留（用于 VLM API 调用）
    image_base64 = pil_to_base64(image)

    import json
    redis = await get_redis()
    await redis.set(
        f"task:{task_id}",
        json.dumps({
            "task_id": task_id,
            "status": "uploaded",
            "progress": 0,
            "stage": "已上传",
            "image_base64": image_base64,
            "image_url": image_url,
            "width": image.width,
            "height": image.height,
        }),
    )
    await redis.set(f"task:{task_id}:status", "uploaded")

    return {
        "task_id": task_id,
        "image_url": image_url,
        "width": image.width,
        "height": image.height,
    }




@app.get("/health")
async def health():
    return {"status": "ok", "app": settings.app_name, "version": settings.app_version}
