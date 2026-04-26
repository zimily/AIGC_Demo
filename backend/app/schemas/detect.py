from pydantic import BaseModel, Field


class DetectRequest(BaseModel):
    task_id: str
    target_object: str = Field(..., description="要检测的目标物体名称")


class DetectResponse(BaseModel):
    bbox: list[float] = Field(..., description="归一化坐标 [x1, y1, x2, y2]")
    mask_url: str = Field(..., description="mask 图片的 base64 或 URL")
    confidence: float = 0.0
