"""应用配置管理"""

from pathlib import Path
from typing import Optional

from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    # 应用
    app_name: str = "AIGC Image Editor"
    app_version: str = "0.1.0"
    debug: bool = True

    # 路径
    project_root: Path = Path(__file__).resolve().parent.parent.parent
    upload_dir: Path = project_root / "uploads"
    output_dir: Path = project_root / "outputs"
    model_cache_dir: Path = project_root / "models"

    # Redis / Celery
    redis_url: str = "redis://localhost:6379/0"

    # VLM API（使用 GPT-4V 或千问）
    vlm_provider: str = "openai"  # "openai" | "qwen" | "claude"
    openai_api_key: Optional[str] = None
    openai_base_url: Optional[str] = None  # 第三方兼容接口
    openai_model: str = "gpt-4o"
    qwen_api_key: Optional[str] = None
    qwen_model: str = "qwen-vl-plus"
    claude_api_key: Optional[str] = None
    claude_model: str = "claude-3-5-sonnet-20241022"

    # Generation 后端（"local" = ControlNet 本地推理, "wan2.7" = DashScope API）
    generation_backend: str = "wan2.7"

    # Generation 默认参数
    default_steps: int = 30
    default_guidance_scale: float = 7.5
    default_controlnet_scale: float = 0.8

    # GPU（仅 local 后端需要）
    torch_dtype: str = "float16"
    device: str = "cuda"

    class Config:
        env_file = ".env"
        env_file_encoding = "utf-8"


settings = Settings()

# 确保目录存在
settings.upload_dir.mkdir(parents=True, exist_ok=True)
settings.output_dir.mkdir(parents=True, exist_ok=True)
settings.model_cache_dir.mkdir(parents=True, exist_ok=True)
