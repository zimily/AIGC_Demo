"""模型基类：懒加载 + 单例

torch 为延迟导入，避免 DLL 加载失败导致应用崩溃。
"""

import logging
from abc import ABC, abstractmethod
from typing import Optional

logger = logging.getLogger(__name__)

_TORCH_AVAILABLE = False
_torch = None


def _import_torch():
    """延迟导入 torch，处理 DLL 加载失败的情况"""
    global _torch, _TORCH_AVAILABLE
    if _torch is not None:
        return _torch
    try:
        import torch as _t
        _torch = _t
        _TORCH_AVAILABLE = True
        logger.info("PyTorch loaded successfully")
    except Exception as e:
        _TORCH_AVAILABLE = False
        logger.warning(f"PyTorch not available: {e}")
    return _torch


class BaseModel(ABC):
    """所有 ML 模型的基类

    特性：
    - 单例模式：同一模型只加载一次
    - 懒加载：首次调用 model 属性时才加载到 GPU
    - torch 不可用时抛出清晰异常
    - 显存管理：提供 unload() 释放
    """

    _instances = {}

    def __new__(cls, *args, **kwargs):
        if cls not in cls._instances:
            instance = super().__new__(cls)
            instance._model = None
            instance._device = None
            cls._instances[cls] = instance
        return cls._instances[cls]

    @abstractmethod
    def load(self):
        """加载模型到 GPU（子类实现）"""
        ...

    @property
    def model(self):
        if self._model is None:
            self._ensure_torch()
            self.load()
        return self._model

    @property
    def device(self):
        if self._device is None:
            torch = _import_torch()
            if torch is None:
                raise RuntimeError(
                    "PyTorch 不可用，无法初始化 device。"
                    "请安装 Visual C++ Redistributable 并重新安装 torch。"
                )
            self._device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
        return self._device

    def unload(self):
        """释放 GPU 显存"""
        torch = _import_torch()
        if self._model is not None:
            del self._model
            self._model = None
        if torch is not None:
            torch.cuda.empty_cache()

    @staticmethod
    def _ensure_torch():
        """确保 torch 可用，否则抛出清晰异常"""
        torch = _import_torch()
        if torch is None:
            raise RuntimeError(
                "PyTorch 不可用，无法加载模型。\n"
                "请尝试：\n"
                "1. 安装 Visual C++ Redistributable\n"
                "   https://aka.ms/vs/17/release/vc_redist.x64.exe\n"
                "2. 重新安装 torch: pip install torch --extra-index-url https://download.pytorch.org/whl/cpu"
            )
