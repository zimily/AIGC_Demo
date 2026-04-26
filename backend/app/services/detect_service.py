"""目标检测 + 分割服务"""

import logging

import numpy as np
from PIL import Image

from app.models.loader import model_loader
from app.utils.image_utils import base64_to_numpy, pil_to_base64

logger = logging.getLogger(__name__)


class DetectService:
    """目标检测 + 分割服务"""

    def detect_and_segment(
        self, image_base64: str, target_object: str
    ) -> dict:
        """检测目标并分割

        Returns:
            {"bbox": [...], "mask_url": str, "confidence": float}
        """
        image_np = base64_to_numpy(image_base64)

        # GroundingDINO 检测
        detector = model_loader.detector
        result = detector.detect_single(image_np, target_object)
        if result is None:
            raise ValueError(f"未检测到目标物体: {target_object}")

        bbox = result["bbox"]
        confidence = result["confidence"]

        # SAM 分割
        segmenter = model_loader.segmenter
        mask = segmenter.predict_with_bbox(bbox, image_np)

        # mask → base64
        mask_pil = Image.fromarray((mask * 255).astype(np.uint8))
        mask_url = pil_to_base64(mask_pil)

        logger.info(
            f"Detected '{target_object}' with confidence {confidence:.3f}"
        )

        # 使用完后释放检测/分割模型
        model_loader.unload_detector()

        return {
            "bbox": bbox,
            "mask_url": mask_url,
            "confidence": float(confidence),
        }


detect_service = DetectService()
