import { useEffect, useRef, useState } from "react";
import { useMaskEditor } from "hooks/useMaskEditor";

interface MaskEditorProps {
  width: number;
  height: number;
  /** 背景图片 URL/base64（作为 CSS background 显示在 canvas 下方） */
  backgroundImage?: string | null;
  /** mask 变化回调 */
  onMaskChange?: (maskDataUrl: string) => void;
}

export function MaskEditor({
  width,
  height,
  backgroundImage,
  onMaskChange,
}: MaskEditorProps) {
  const [showMask, setShowMask] = useState(true);

  const {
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
  } = useMaskEditor({ width, height });

  const localRef = useRef<HTMLCanvasElement | null>(null);

  // 仅在首次挂载时初始化 canvas（使用 RefObject 而非 callback ref，
  // 避免 React 重渲染时因 ref 函数引用变化重复初始化导致画布清空）
  useEffect(() => {
    const node = localRef.current;
    if (node) {
      canvasRef.current = node;
      initCanvas(node);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 图片尺寸变化时重新初始化（如新上传图片），同时清空已有绘制
  useEffect(() => {
    const node = localRef.current;
    if (node && (node.width !== width || node.height !== height)) {
      canvasRef.current = node;
      initCanvas(node);
    }
  }, [width, height]); // eslint-disable-line react-hooks/exhaustive-deps

  const notifyMask = () => {
    const dataUrl = getMaskDataUrl();
    if (dataUrl && onMaskChange) {
      onMaskChange(dataUrl);
    }
  };

  const handlePointerUp = () => {
    stopDrawing();
    notifyMask();
  };

  const handleClear = () => {
    clearCanvas();
    // 清空后立即通知 mask 为空
    notifyMask();
  };

  const aspectRatio = width && height ? `${width} / ${height}` : "1 / 1";

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100%",
        gap: 8,
      }}
    >
      {/* 控制栏 */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          padding: "4px 8px",
          background: "var(--figma-color-bg-secondary)",
          borderRadius: "var(--figma-radius-sm)",
          flexShrink: 0,
          flexWrap: "wrap",
        }}
      >
        {/* 画笔大小 */}
        <span
          style={{
            fontSize: "var(--figma-font-size-xs)",
            color: "var(--figma-color-text-secondary)",
            whiteSpace: "nowrap",
          }}
        >
          画笔
        </span>
        <input
          type="range"
          min="5"
          max="80"
          value={brushSize}
          onChange={(e) => setBrushSize(Number(e.target.value))}
          style={{ flex: 1, maxWidth: 100, minWidth: 60 }}
        />
        <span
          style={{
            fontSize: "var(--figma-font-size-xs)",
            color: "var(--figma-color-text-secondary)",
            width: 24,
            textAlign: "right",
          }}
        >
          {brushSize}
        </span>

        <div style={{ flex: 1 }} />

        {/* 遮罩显示/隐藏 */}
        <button
          onClick={() => setShowMask((v) => !v)}
          style={{
            fontSize: "var(--figma-font-size-xs)",
            padding: "4px 10px",
            border: "1px solid var(--figma-color-border)",
            borderRadius: "var(--figma-radius-sm)",
            background: showMask
              ? "var(--figma-color-accent-light)"
              : "transparent",
            color: "var(--figma-color-text-secondary)",
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            gap: 4,
            whiteSpace: "nowrap",
          }}
          title={showMask ? "隐藏遮罩，查看原图" : "显示遮罩"}
        >
          <span
            style={{
              width: 10,
              height: 10,
              borderRadius: "50%",
              background: showMask
                ? "var(--figma-color-accent)"
                : "var(--figma-color-text-tertiary)",
              transition: "background 0.15s",
            }}
          />
          {showMask ? "隐藏遮罩" : "显示遮罩"}
        </button>

        {/* 清空按钮 */}
        <button
          onClick={handleClear}
          style={{
            fontSize: "var(--figma-font-size-xs)",
            padding: "4px 10px",
            border: "1px solid var(--figma-color-border)",
            borderRadius: "var(--figma-radius-sm)",
            background: "transparent",
            color: "var(--figma-color-text-secondary)",
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            gap: 4,
            whiteSpace: "nowrap",
          }}
          title="清除所有绘制的遮罩"
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <polyline points="3 6 5 6 21 6" />
            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
          </svg>
          清空
        </button>
      </div>

      {/* 图片 + 遮罩绘制区域 */}
      <div
        style={{
          flex: 1,
          position: "relative",
          border: "2px solid var(--figma-color-accent)",
          borderRadius: "var(--figma-radius-md)",
          overflow: "hidden",
          cursor: isDrawing ? "crosshair" : "default",
          minHeight: 200,
          backgroundImage: backgroundImage ? `url(${backgroundImage})` : undefined,
          backgroundSize: "contain",
          backgroundRepeat: "no-repeat",
          backgroundPosition: "center",
          backgroundColor: "var(--figma-color-bg-secondary)",
        }}
      >
        <canvas
          ref={localRef}
          width={width}
          height={height}
          style={{
            width: "100%",
            height: "auto",
            display: "block",
            aspectRatio,
            opacity: showMask ? 1 : 0,
            transition: "opacity 0.15s ease",
          }}
          onPointerDown={startDrawing}
          onPointerMove={draw}
          onPointerUp={handlePointerUp}
          onPointerLeave={stopDrawing}
        />
      </div>

      {/* 提示文字 */}
      <p
        style={{
          margin: 0,
          fontSize: "var(--figma-font-size-xs)",
          color: "var(--figma-color-text-tertiary)",
          textAlign: "center",
          flexShrink: 0,
        }}
      >
        在要编辑的区域上绘制{showMask ? "（红色区域为遮罩）" : ""}
      </p>
    </div>
  );
}
