from pydantic import BaseModel
from typing import Optional


class TaskStatusResponse(BaseModel):
    task_id: str
    status: str  # pending | running | success | failed
    progress: int = 0
    stage: str = ""
    image_url: Optional[str] = None
    width: int = 0
    height: int = 0
    result_url: Optional[str] = None
    error: Optional[str] = None
