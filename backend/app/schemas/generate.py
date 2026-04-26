from pydantic import BaseModel, Field
from typing import Optional


class GenerationParams(BaseModel):
    steps: int = Field(30, ge=10, le=100)
    guidance_scale: float = Field(7.5, ge=1.0, le=20.0)
    controlnet_scale: float = Field(0.8, ge=0.0, le=2.0)
    seed: Optional[int] = None


class GenerateRequest(BaseModel):
    task_id: str
    instruction: str = Field(
        ..., description="用户编辑指令，如：在咖啡杯中加入一个金色勺子"
    )
    mask_mode: str = Field("auto", pattern="^(auto|manual)$")
    params: GenerationParams = Field(default_factory=GenerationParams)
    reference_image: Optional[str] = Field(
        None, description="参考图 base64，附加输入到多模态 API"
    )
    image_base64: Optional[str] = Field(
        None, description="主图 base64，覆盖原始上传图片，用于在上一轮结果图上继续编辑"
    )
    user_mask: Optional[str] = Field(
        None, description="用户手动绘制的遮罩 base64（data URL 格式），仅在 manual 模式下有效"
    )


class GenerateResponse(BaseModel):
    task_id: str
    status: str = "pending"  # pending | running | success | failed
    progress: int = 0
    stage: str = ""
    result_url: Optional[str] = None
