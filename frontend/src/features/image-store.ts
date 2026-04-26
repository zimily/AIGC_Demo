/** 图像状态管理 */

import { create } from "zustand";

interface ImageState {
  /** 原始图片 URL（服务端路径） */
  imageUrl: string | null;
  /** 原始图片 base64（用于 VLM API，可能为空） */
  originalImage: string | null;
  /** 编辑后的结果图片 base64/URL */
  resultImage: string | null;
  /** 图片尺寸 */
  width: number;
  height: number;

  // actions
  setImageUrl: (url: string) => void;
  setOriginalImage: (data: string) => void;
  setResultImage: (data: string | null) => void;
  setDimensions: (w: number, h: number) => void;
  reset: () => void;
}

export const useImageStore = create<ImageState>((set) => ({
  imageUrl: null,
  originalImage: null,
  resultImage: null,
  width: 0,
  height: 0,

  setImageUrl: (url) => set({ imageUrl: url, originalImage: url }),
  setOriginalImage: (data) => set({ originalImage: data }),
  setResultImage: (data) => set({ resultImage: data }),
  setDimensions: (w, h) => set({ width: w, height: h }),
  reset: () =>
    set({
      imageUrl: null,
      originalImage: null,
      resultImage: null,
      width: 0,
      height: 0,
    }),
}));
