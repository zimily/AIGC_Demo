"""Mask 工具函数

复用 ControlnetOverMask 的 mask 后处理逻辑：
1. 阈值二值化
2. 轮廓提取 + 凸包填充
3. 膨胀 + 高斯模糊 → 软 mask
"""

import cv2
import numpy as np
from PIL import Image


def process_drawn_mask(mask_array: np.ndarray, blur_ksize: int = 15) -> np.ndarray:
    """处理用户绘制的 mask（手动模式）

    Args:
        mask_array: 用户绘制的 mask 数组 (H, W)，白色=编辑区域
        blur_ksize: 高斯模糊核大小

    Returns:
        处理后的软 mask (H, W)，值范围 0-255
    """
    # 转灰度
    if len(mask_array.shape) == 3:
        gray = cv2.cvtColor(mask_array, cv2.COLOR_RGB2GRAY)
    else:
        gray = mask_array

    # 阈值二值化
    _, binary = cv2.threshold(gray, 10, 255, cv2.THRESH_BINARY)

    # 轮廓提取 + 凸包填充
    contours, _ = cv2.findContours(binary, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    mask = np.zeros_like(gray)
    for contour in contours:
        hull = cv2.convexHull(contour)
        cv2.fillPoly(mask, [hull], 255)

    # 膨胀平滑边缘
    kernel = np.ones((5, 5), np.uint8)
    mask = cv2.dilate(mask, kernel, iterations=2)

    # 高斯模糊 → 软 mask
    if blur_ksize > 0:
        mask = cv2.GaussianBlur(mask, (blur_ksize, blur_ksize), 0)

    return mask


def process_drawn_mask_pil(mask_pil: Image.Image) -> Image.Image:
    """处理 PIL 格式的用户绘制 mask"""
    arr = np.array(mask_pil.convert("L"))
    processed = process_drawn_mask(arr)
    return Image.fromarray(processed)


def mask_to_scribble(mask: np.ndarray) -> np.ndarray:
    """将 mask 转换为 scribble（提取边缘作为 ControlNet 条件）"""
    # 边缘检测
    edges = cv2.Canny(mask, 50, 150)
    # 膨胀使线条更明显
    kernel = np.ones((3, 3), np.uint8)
    scribble = cv2.dilate(edges, kernel, iterations=1)
    return scribble


def generate_spoon_scribble(
    image_size: tuple[int, int],
    cup_bbox: list[float],
    angle: float = 45,
    handle_ratio: float = 0.7,
    bowl_ratio: float = 0.3,
) -> tuple[np.ndarray, np.ndarray]:
    """根据杯子位置自动生成勺子形状的 scribble + mask

    用于自动模式下的几何基元生成。

    Args:
        image_size: (H, W) 图像尺寸
        cup_bbox: [x1, y1, x2, y2] 归一化坐标
        angle: 勺子倾斜角度（度）
        handle_ratio: 勺柄长度相对于杯高的比例
        bowl_ratio: 勺头大小相对于杯宽的比例

    Returns:
        (scribble, mask): 均为 (H, W) uint8 数组
    """
    import math

    h, w = image_size
    cx = int((cup_bbox[0] + cup_bbox[2]) / 2 * w)
    cy = int((cup_bbox[1] + cup_bbox[3]) / 2 * h)
    cup_h = (cup_bbox[3] - cup_bbox[1]) * h
    cup_w = (cup_bbox[2] - cup_bbox[0]) * w
    mouth_y = int(cup_bbox[1] * h)  # 杯口 y

    handle_len = int(cup_h * handle_ratio)
    bowl_size = int(cup_w * bowl_ratio)

    # scribble：手柄 + 勺头
    scribble = np.zeros((h, w), dtype=np.uint8)

    end_x = cx + int(handle_len * math.cos(math.radians(angle)))
    end_y = mouth_y - int(handle_len * math.sin(math.radians(angle)))
    cv2.line(scribble, (cx, mouth_y), (end_x, end_y), 255, thickness=6)
    cv2.ellipse(scribble, (cx, mouth_y + 10),
                (bowl_size, bowl_size // 2), 0, 0, 360, 255, -1)

    # mask：scribble 膨胀 + 高斯模糊
    kernel = np.ones((5, 5), np.uint8)
    mask = cv2.dilate(scribble, kernel, iterations=5)
    mask = cv2.GaussianBlur(mask, (15, 15), 0)

    return scribble, mask


def overlay_mask_on_image(
    image: np.ndarray, mask: np.ndarray, color: tuple[int, int, int] = (255, 0, 0),
    alpha: float = 0.4
) -> np.ndarray:
    """在图像上叠加 mask 显示"""
    overlay = image.copy().astype(np.float32)
    mask_bool = mask > 128
    for c in range(3):
        overlay[..., c] = np.where(
            mask_bool,
            overlay[..., c] * (1 - alpha) + color[c] * alpha,
            overlay[..., c]
        )
    return overlay.astype(np.uint8)
