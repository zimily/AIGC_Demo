"""Mask 自动生成服务"""

import logging

import numpy as np
from PIL import Image

from app.utils.image_utils import base64_to_pil, pil_to_base64
from app.utils.mask_utils import generate_spoon_scribble

logger = logging.getLogger(__name__)


class MaskService:
    """Mask 生成服务"""

    def generate_auto_mask(
        self, image_base64: str, scene_info: dict
    ) -> dict:
        """根据场景信息自动生成 mask + scribble（自动模式）

        使用 VLM 输出的空间关系，程序化生成物体形状。
        当前支持几何基元生成（勺子等简单物体），
        复杂物体可扩展为调用 ControlNet 或其他条件生成模型。
        """
        image = base64_to_pil(image_base64)
        h, w = image.size[1], image.size[0]

        # 从 VLM 输出中提取参数
        target_bbox = scene_info.get("target_bbox", [0.3, 0.3, 0.7, 0.7])

        # 使用几何基元生成 scribble + mask
        scribble, mask = generate_spoon_scribble(
            image_size=(h, w),
            cup_bbox=target_bbox,
            angle=45,
        )

        scribble_url = pil_to_base64(Image.fromarray(scribble))
        mask_url = pil_to_base64(Image.fromarray(mask))

        logger.info(f"Auto mask generated, size={image.size}")

        return {
            "mask_url": mask_url,
            "scribble_url": scribble_url,
        }

    def update_user_mask(self, mask_data: str) -> dict:
        """处理用户手动绘制的 mask（手动模式）"""
        from app.utils.mask_utils import process_drawn_mask_pil

        mask_pil = base64_to_pil(mask_data)
        processed = process_drawn_mask_pil(mask_pil)
        mask_url = pil_to_base64(processed)

        return {"mask_url": mask_url}


mask_service = MaskService()
