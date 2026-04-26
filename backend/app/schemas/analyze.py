from pydantic import BaseModel, Field


class AnalyzeRequest(BaseModel):
    task_id: str
    instruction: str = Field(..., description="用户编辑指令，如：在咖啡杯中加入一个金色勺子")


class AnalyzeResponse(BaseModel):
    target_object: str
    target_bbox: list[float] = Field(
        default_factory=list, description="归一化坐标 [x1, y1, x2, y2]"
    )
    new_object: str
    description: str = Field(..., description="新物体的详细描述，用于生成 prompt")
    spatial_relation: str = Field(
        ..., description="空间关系描述，如'从杯口右侧以45度角伸出'"
    )
    estimated_region: list[float] = Field(
        default_factory=list, description="预计编辑区域 [x1, y1, x2, y2]"
    )
    scale_hint: str = ""
