"""Grounding DINO 目标检测模型

torch 为延迟导入，避免 DLL 加载失败。
"""

import logging
from typing import Optional

import numpy as np

from app.models.base import BaseModel

logger = logging.getLogger(__name__)


class GroundingDINOModel(BaseModel):
    """开放词汇目标检测模型"""

    def load(self):
        try:
            from groundingdino.util.inference import load_model
        except ImportError:
            raise ImportError(
                "请安装 groundingdino: "
                "pip install git+https://github.com/IDEA-Research/GroundingDINO.git"
            )

        self._detector = load_model(
            "GroundingDINO/groundingdino/config/GroundingDINO_SwinT_OGC.py",
            "groundingdino_swint_ogc.pth",
            device=self.device,
        )
        logger.info(f"GroundingDINO loaded on {self.device}")

    def detect(
        self, image: np.ndarray, text_prompt: str,
        box_threshold: float = 0.3, text_threshold: float = 0.25
    ) -> tuple[list, list, list]:
        """检测目标物体

        Args:
            image: RGB 图像数组 (H, W, 3)
            text_prompt: 检测文本提示，如 "cup"
            box_threshold: 检测框阈值
            text_threshold: 文本匹配阈值

        Returns:
            (boxes, logits, phrases): 检测框、置信度、标签
        """
        from groundingdino.util.inference import predict

        boxes, logits, phrases = predict(
            model=self._detector,
            image=image,
            caption=text_prompt,
            box_threshold=box_threshold,
            text_threshold=text_threshold,
        )
        return boxes, logits, phrases

    def detect_single(
        self, image: np.ndarray, text_prompt: str,
        box_threshold: float = 0.3, text_threshold: float = 0.25
    ) -> Optional[dict]:
        """检测单个目标（取置信度最高的）

        Returns:
            {"bbox": [x1,y1,x2,y2], "confidence": float} 或 None
        """
        boxes, logits, phrases = self.detect(
            image, text_prompt, box_threshold, text_threshold
        )
        if len(boxes) == 0:
            return None

        best_idx = logits.argmax().item()
        return {
            "bbox": boxes[best_idx].tolist(),
            "confidence": logits[best_idx].item(),
        }
