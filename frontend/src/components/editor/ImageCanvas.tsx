import { useState } from "react";

interface ImageCanvasProps {
  /** 图片 base64 或 URL */
  imageSrc: string | null;
  /** mask 图片 base64（叠加显示） */
  maskSrc?: string | null;
  /** mask 叠加透明度 */
  maskOpacity?: number;
  /** 容器宽高 */
  width?: number;
  height?: number;
  /** 显示模式 */
  mode?: "fit" | "fill";
}

export function ImageCanvas({
  imageSrc,
  maskSrc,
  maskOpacity = 0.4,
  width = 512,
  height = 512,
  mode = "fit",
}: ImageCanvasProps) {
  const [imgLoaded, setImgLoaded] = useState(false);
  const [naturalW, setNaturalW] = useState(0);
  const [naturalH, setNaturalH] = useState(0);

  if (!imageSrc) return null;

  const fillContainer = width === 0 && height === 0;

  const containerStyle: React.CSSProperties = fillContainer
    ? {
        position: "relative",
        width: "100%",
        height: "100%",
        overflow: "hidden",
        borderRadius: "var(--figma-radius-md)",
        background: "var(--figma-color-bg-secondary)",
      }
    : {
        position: "relative",
        width: "100%",
        maxWidth: width,
        aspectRatio: `${width}/${height}`,
        overflow: "hidden",
        borderRadius: "var(--figma-radius-md)",
        background: "var(--figma-color-bg-secondary)",
      };

  const imgStyle: React.CSSProperties = {
    width: "100%",
    height: "100%",
    objectFit: fillContainer ? "contain" : mode === "fit" ? "contain" : "cover",
    display: "block",
  };

  return (
    <div style={containerStyle}>
      {/* 主图片 */}
      <img
        src={imageSrc}
        alt="编辑图片"
        style={imgStyle}
        onLoad={(e) => {
          const img = e.currentTarget;
          setNaturalW(img.naturalWidth);
          setNaturalH(img.naturalHeight);
          setImgLoaded(true);
        }}
      />

      {/* Mask 叠加层（直接 overlay 在 img 上） */}
      {maskSrc && imgLoaded && (
        <img
          src={maskSrc}
          alt="mask"
          style={{
            ...imgStyle,
            position: "absolute",
            top: 0,
            left: 0,
            opacity: maskOpacity,
            pointerEvents: "none",
          }}
        />
      )}

      {/* 图片尺寸标注 */}
      {naturalW > 0 && (
        <span
          style={{
            position: "absolute",
            bottom: 6,
            right: 6,
            padding: "2px 6px",
            background: "rgba(0,0,0,0.5)",
            color: "white",
            fontSize: "var(--figma-font-size-xs)",
            borderRadius: "var(--figma-radius-sm)",
            pointerEvents: "none",
          }}
        >
          {naturalW} × {naturalH}
        </span>
      )}
    </div>
  );
}
