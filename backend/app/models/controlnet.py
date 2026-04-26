"""ControlNet + Inpaint 管线（核心生成模型）

像素对齐由 StableDiffusionControlNetInpaintPipeline 内置的
step-wise latent 替换机制保证：非 mask 区域每个 step 强制替换回原图 latent。

torch 和 diffusers 均为延迟导入，避免 DLL 加载失败。
"""

import logging
from typing import Optional

import numpy as np
from PIL import Image

from app.core.config import settings
from app.models.base import BaseModel, _import_torch

logger = logging.getLogger(__name__)


class ControlNetInpaintModel(BaseModel):
    """ControlNet + Inpaint 管线"""

    def load(self):
        torch = _import_torch()
        if torch is None:
            raise RuntimeError("PyTorch 不可用，无法加载 ControlNet 模型")
        from diffusers import ControlNetModel, StableDiffusionControlNetInpaintPipeline

        dtype = torch.float16 if settings.torch_dtype == "float16" else torch.float32

        controlnet = ControlNetModel.from_pretrained(
            "lllyasviel/control_v11p_sd15_scribble",
            torch_dtype=dtype,
        )
        self.pipe = StableDiffusionControlNetInpaintPipeline.from_pretrained(
            "runwayml/stable-diffusion-inpainting",
            controlnet=controlnet,
            torch_dtype=dtype,
            safety_checker=None,
        ).to(self.device)

        # 启用优化
        self.pipe.enable_attention_slicing()
        if self.device.type == "cuda":
            self.pipe.enable_model_cpu_offload()

        logger.info(f"ControlNet Inpaint pipeline loaded on {self.device}")

    def generate(
        self,
        image: Image.Image,
        mask: Image.Image,
        scribble: Image.Image,
        prompt: str,
        negative_prompt: str = "blurry, low quality, distorted, artifact, bad anatomy",
        steps: int = 30,
        guidance_scale: float = 7.5,
        controlnet_scale: float = 0.8,
        seed: Optional[int] = None,
    ) -> Image.Image:
        """生成图像，非 mask 区域像素与原图 bit-exact 一致"""
        torch = _import_torch()
        if torch is None:
            raise RuntimeError("PyTorch 不可用，无法执行生成")

        if seed is not None:
            torch.manual_seed(seed)

        if mask.mode != "RGB":
            mask = mask.convert("RGB")
        if scribble.mode != "RGB":
            scribble = scribble.convert("RGB")

        with torch.inference_mode():
            result = self.pipe(
                prompt=prompt,
                negative_prompt=negative_prompt,
                image=image,
                mask_image=mask,
                control_image=scribble,
                height=image.height,
                width=image.width,
                num_inference_steps=steps,
                guidance_scale=guidance_scale,
                controlnet_conditioning_scale=controlnet_scale,
            ).images[0]

        return result
