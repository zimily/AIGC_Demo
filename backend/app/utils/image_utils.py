"""图像工具函数"""

import base64
import io

import numpy as np
from PIL import Image


def pil_to_base64(image: Image.Image, fmt: str = "PNG") -> str:
    buf = io.BytesIO()
    image.save(buf, format=fmt)
    return base64.b64encode(buf.getvalue()).decode("utf-8")


def base64_to_pil(data: str) -> Image.Image:
    if "," in data:
        data = data.split(",")[1]
    return Image.open(io.BytesIO(base64.b64decode(data)))


def base64_to_numpy(data: str) -> np.ndarray:
    img = base64_to_pil(data)
    return np.array(img)


def numpy_to_base64(arr: np.ndarray, fmt: str = "PNG") -> str:
    img = Image.fromarray(arr)
    return pil_to_base64(img, fmt)


def resize_image(image: Image.Image, max_size: int = 1024) -> Image.Image:
    w, h = image.size
    if max(w, h) <= max_size:
        return image
    ratio = max_size / max(w, h)
    new_size = (int(w * ratio), int(h * ratio))
    return image.resize(new_size, Image.LANCZOS)
