/** Mask 编辑器 Hook */

import { useCallback, useRef, useState } from "react";

interface UseMaskEditorOptions {
  width: number;
  height: number;
  /** 笔画颜色，默认半透明红色（显示为遮罩叠加层） */
  strokeColor?: string;
}

export function useMaskEditor({ width, height, strokeColor = "rgba(255, 50, 50, 0.6)" }: UseMaskEditorOptions) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [brushSize, setBrushSize] = useState(20);

  const initCanvas = useCallback(
    (canvas: HTMLCanvasElement) => {
      canvasRef.current = canvas;
      canvas.width = width;
      canvas.height = height;

      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.clearRect(0, 0, width, height);
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
      }
    },
    [width, height]
  );

  const getCanvasPoint = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>): { x: number; y: number } | null => {
      const canvas = canvasRef.current;
      if (!canvas) return null;
      const rect = canvas.getBoundingClientRect();
      return {
        x: (e.clientX - rect.left) * (width / rect.width),
        y: (e.clientY - rect.top) * (height / rect.height),
      };
    },
    [width, height]
  );

  const startDrawing = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      setIsDrawing(true);
      const ctx = canvasRef.current?.getContext("2d");
      if (!ctx) return;
      const pt = getCanvasPoint(e);
      if (!pt) return;

      ctx.beginPath();
      ctx.moveTo(pt.x, pt.y);
      ctx.lineWidth = brushSize;
      ctx.strokeStyle = strokeColor;
      ctx.lineTo(pt.x, pt.y);
      ctx.stroke();
    },
    [brushSize, strokeColor, getCanvasPoint]
  );

  const draw = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (!isDrawing) return;
      const ctx = canvasRef.current?.getContext("2d");
      if (!ctx) return;
      const pt = getCanvasPoint(e);
      if (!pt) return;

      ctx.lineTo(pt.x, pt.y);
      ctx.stroke();
    },
    [isDrawing, getCanvasPoint]
  );

  const stopDrawing = useCallback(() => {
    setIsDrawing(false);
  }, []);

  const clearCanvas = useCallback(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (ctx) {
      ctx.clearRect(0, 0, width, height);
    }
  }, [width, height]);

  const getMaskDataUrl = useCallback((): string | null => {
    return canvasRef.current?.toDataURL("image/png") ?? null;
  }, []);

  return {
    canvasRef,
    brushSize,
    setBrushSize,
    isDrawing,
    initCanvas,
    startDrawing,
    draw,
    stopDrawing,
    clearCanvas,
    getMaskDataUrl,
  };
}
