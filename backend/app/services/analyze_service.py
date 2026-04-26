"""VLM 场景理解服务"""

import logging

from app.models.loader import model_loader
from app.utils.image_utils import pil_to_base64

logger = logging.getLogger(__name__)


class AnalyzeService:
    """场景分析服务"""

    def analyze(self, image_base64: str, instruction: str) -> dict:
        """分析场景"""
        vlm = model_loader.vlm
        scene_info = vlm.analyze_scene(image_base64, instruction)
        logger.info(
            f"Scene analyzed: target={scene_info['target_object']}, "
            f"new={scene_info['new_object']}"
        )
        return scene_info


analyze_service = AnalyzeService()
