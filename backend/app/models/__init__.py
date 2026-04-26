"""ML 模型模块

所有模型均为延迟加载（首次使用时才导入并加载到 GPU）。
避免在模块级别 import torch，防止 DLL 加载失败导致应用崩溃。
"""

from app.models.base import _TORCH_AVAILABLE

__all__ = [
    "VLMModel",
    "GroundingDINOModel",
    "SAMModel",
    "ControlNetInpaintModel",
]


def is_torch_available() -> bool:
    return _TORCH_AVAILABLE


def get_model(name: str):
    """延迟获取模型实例，避免 import torch 导致应用崩溃"""
    if name == "vlm":
        from app.models.vlm import VLMModel
        return VLMModel()
    elif name == "detector":
        if not _TORCH_AVAILABLE:
            raise RuntimeError("PyTorch 不可用，无法加载检测模型")
        from app.models.detector import GroundingDINOModel
        return GroundingDINOModel()
    elif name == "segmenter":
        if not _TORCH_AVAILABLE:
            raise RuntimeError("PyTorch 不可用，无法加载分割模型")
        from app.models.segmenter import SAMModel
        return SAMModel()
    elif name == "controlnet":
        if not _TORCH_AVAILABLE:
            raise RuntimeError("PyTorch 不可用，无法加载生成模型")
        from app.models.controlnet import ControlNetInpaintModel
        return ControlNetInpaintModel()
    else:
        raise ValueError(f"Unknown model: {name}")
