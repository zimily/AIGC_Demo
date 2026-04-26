"""SAM / SAM2 图像分割模型

torch 为延迟导入，避免 DLL 加载失败。
"""

import logging

import numpy as np

from app.models.base import BaseModel

logger = logging.getLogger(__name__)


class SAMModel(BaseModel):
    """SAM / SAM2 语义分割模型"""

    def load(self):
        try:
            from sam2.build_sam import build_sam2
            from sam2.sam2_image_predictor import SAM2ImagePredictor
        except ImportError:
            raise ImportError(
                "请安装 SAM2: pip install git+https://github.com/facebookresearch/sam2.git"
            )

        # 使用 SAM2 最小的 tiny 模型
        sam2_checkpoint = "sam2_hiera_tiny.pt"
        model_cfg = "sam2_hiera_t.yaml"

        self._predictor = SAM2ImagePredictor(
            build_sam2(model_cfg, sam2_checkpoint, device=self.device)
        )
        logger.info(f"SAM2 loaded on {self.device}")

    def set_image(self, image: np.ndarray):
        """设置要分割的图像"""
        self._predictor.set_image(image)

    def predict_with_bbox(
        self, bbox: list[float], image: np.ndarray | None = None
    ) -> np.ndarray:
        """根据边界框进行分割

        Args:
            bbox: [x1, y1, x2, y2]（归一化坐标 0-1）
            image: RGB 图像 (H, W, 3)，若之前未 set_image 则必须提供

        Returns:
            二值 mask 数组 (H, W)
        """
        if image is not None:
            self.set_image(image)

        h, w = self._predictor.original_size
        # 反归一化
        box = np.array([
            bbox[0] * w, bbox[1] * h, bbox[2] * w, bbox[3] * h
        ])

        masks, scores, _ = self._predictor.predict(
            box=box[None, :],
            multimask_output=False,
        )
        return masks[0, 0].cpu().numpy() > 0.5

    def predict_with_point(
        self, point: tuple[int, int], image: np.ndarray | None = None
    ) -> np.ndarray:
        """根据点击点进行分割"""
        if image is not None:
            self.set_image(image)

        masks, scores, _ = self._predictor.predict(
            point_coords=np.array([point]),
            point_labels=np.array([1]),
            multimask_output=True,
        )
        # 取置信度最高的 mask
        best = scores.argmax().item()
        return masks[best].cpu().numpy() > 0.5
