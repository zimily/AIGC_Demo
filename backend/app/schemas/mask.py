from pydantic import BaseModel, Field
from typing import Optional


class MaskGenerateRequest(BaseModel):
    task_id: str
    scene_info: dict = Field(default_factory=dict, description="VLM 分析的场景信息")


class MaskGenerateResponse(BaseModel):
    mask_url: str = Field(..., description="mask 图片 base64")
    scribble_url: str = Field(..., description="scribble 条件图 base64")


class MaskUpdateRequest(BaseModel):
    task_id: str
    mask_data: str = Field(..., description="用户手动绘制的 mask（base64 PNG）")
