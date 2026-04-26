"""模型加载器：统一管理模型生命周期

所有模型均为延迟加载，torch 不可用时仅 VLM（API 调用）可用。
"""

import logging
from typing import Optional

from app.models import get_model, is_torch_available

logger = logging.getLogger(__name__)


class ModelLoader:
    """模型加载器

    提供统一的模型访问接口，支持按需加载/卸载。
    VLM（API 调用）无需 torch，始终可用。
    ControlNet/GroundingDINO/SAM 需要 torch，不可用时返回清晰错误。
    """

    def __init__(self):
        self._vlm: Optional = None
        self._detector: Optional = None
        self._segmenter: Optional = None
        self._controlnet: Optional = None

    @property
    def vlm(self):
        if self._vlm is None:
            self._vlm = get_model("vlm")
        return self._vlm

    @property
    def torch_available(self) -> bool:
        return is_torch_available()

    @property
    def detector(self):
        if self._detector is None:
            self._detector = get_model("detector")
        return self._detector

    @property
    def segmenter(self):
        if self._segmenter is None:
            self._segmenter = get_model("segmenter")
        return self._segmenter

    @property
    def controlnet(self):
        if self._controlnet is None:
            self._controlnet = get_model("controlnet")
        return self._controlnet

    def unload_detector(self):
        if self._detector:
            self._detector.unload()
            self._detector = None
        if self._segmenter:
            self._segmenter.unload()
            self._segmenter = None
        logger.info("Detector/segmenter models unloaded")

    def unload_all(self):
        self.unload_detector()
        if self._controlnet:
            self._controlnet.unload()
            self._controlnet = None
        logger.info("All models unloaded")


# 全局单例
model_loader = ModelLoader()
