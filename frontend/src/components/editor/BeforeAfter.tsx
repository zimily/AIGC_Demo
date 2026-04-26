import { useRef, useState, useCallback, useEffect, useMemo } from "react";

interface BeforeAfterProps {
  beforeImage: string;
  afterImage: string;
}

export function BeforeAfter({ beforeImage, afterImage }: BeforeAfterProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [splitPos, setSplitPos] = useState(50);
  const [isDragging, setIsDragging] = useState(false);
  const [containerSize, setContainerSize] = useState({ w: 0, h: 0 });
  const [naturalW, setNaturalW] = useState(0);
  const [naturalH, setNaturalH] = useState(0);
  const [imgLoaded, setImgLoaded] = useState(false);

  // 监听容器尺寸
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setContainerSize({
          w: entry.contentRect.width,
          h: entry.contentRect.height,
        });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // 计算图片在容器内的实际显示区域（等比例居中）
  const imageRect = useMemo(() => {
    const cw = containerSize.w;
    const ch = containerSize.h;
    const iw = naturalW;
    const ih = naturalH;

    if (!iw || !ih || !cw || !ch) {
      return { x: 0, y: 0, w: cw, h: ch };
    }

    const cAspect = cw / ch;
    const iAspect = iw / ih;

    let dw: number, dh: number, dx: number, dy: number;

    if (iAspect > cAspect) {
      // 图片更宽 → 填满容器宽度，上下留白
      dw = cw;
      dh = cw / iAspect;
      dx = 0;
      dy = (ch - dh) / 2;
    } else {
      // 图片更高 → 填满容器高度，左右留白
      dw = ch * iAspect;
      dh = ch;
      dx = (cw - dw) / 2;
      dy = 0;
    }

    return { x: dx, y: dy, w: dw, h: dh };
  }, [containerSize, naturalW, naturalH]);

  // splitPos → 分界线在容器内的像素 Y 坐标
  const splitPixelY = imageRect.y + (splitPos / 100) * imageRect.h;

  const handlePointerDown = useCallback((e: React.PointerEvent) => {
    setIsDragging(true);
    e.preventDefault();
  }, []);

  const handlePointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (!isDragging || !containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const y = e.clientY - rect.top; // 相对于容器顶部
      const yInImage = y - imageRect.y; // 相对于图片顶部
      const percent = (yInImage / imageRect.h) * 100;
      setSplitPos(Math.max(0, Math.min(100, percent)));
    },
    [isDragging, imageRect]
  );

  const handlePointerUp = useCallback(() => {
    setIsDragging(false);
  }, []);

  const handleImgLoad = useCallback(
    (e: React.SyntheticEvent<HTMLImageElement>) => {
      const img = e.currentTarget;
      setNaturalW(img.naturalWidth);
      setNaturalH(img.naturalHeight);
      setImgLoaded(true);
    },
    []
  );

  return (
    <div
      ref={containerRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerUp}
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        overflow: "hidden",
        borderRadius: "var(--figma-radius-md)",
        border: "1px solid var(--figma-color-border)",
        userSelect: "none",
        cursor: "row-resize",
      }}
    >
      {/* 下层：编辑后 */}
      {imgLoaded && (
        <img
          src={afterImage}
          alt="编辑后"
          draggable={false}
          style={{
            position: "absolute",
            left: imageRect.x,
            top: imageRect.y,
            width: imageRect.w,
            height: imageRect.h,
            display: "block",
          }}
        />
      )}

      {/* 隐藏的原图用于获取尺寸（始终最先加载） */}
      <img
        src={beforeImage}
        alt=""
        onLoad={handleImgLoad}
        style={{ position: "absolute", width: 1, height: 1, opacity: 0, pointerEvents: "none" }}
      />

      {/* 上层：编辑前 — 只显示图片顶部 splitPos% 的区域 */}
      {imgLoaded && (
        <div
          style={{
            position: "absolute",
            left: imageRect.x,
            top: imageRect.y,
            width: imageRect.w,
            height: (splitPos / 100) * imageRect.h,
            overflow: "hidden",
          }}
        >
          <img
            src={beforeImage}
            alt="编辑前"
            draggable={false}
            style={{
              width: imageRect.w,
              height: imageRect.h,
              display: "block",
            }}
          />
        </div>
      )}

      {/* 水平分割线 + 拖动手柄 — 仅限图片区域 */}
      {imgLoaded && (
        <div
          style={{
            position: "absolute",
            left: imageRect.x,
            top: splitPixelY,
            width: imageRect.w,
            height: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            pointerEvents: "none",
            zIndex: 2,
          }}
        >
          <div
            style={{
              width: "100%",
              height: 2,
              background: "white",
              boxShadow: "0 0 6px rgba(0,0,0,0.5)",
            }}
          />
          <div
            style={{
              position: "absolute",
              width: 44,
              height: 44,
              borderRadius: "50%",
              background: "white",
              boxShadow: "0 0 8px rgba(0,0,0,0.3)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              top: -22,
            }}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#555" strokeWidth="2" strokeLinecap="round">
              <path d="M12 3v18" />
              <path d="M8 8l4-4 4 4" />
              <path d="M8 16l4 4 4-4" />
            </svg>
          </div>
        </div>
      )}

      {/* 标签 */}
      {imgLoaded && (
        <>
          <span
            style={{
              position: "absolute",
              top: Math.max(4, imageRect.y + 4),
              left: Math.max(4, imageRect.x + 4),
              padding: "2px 8px",
              background: "rgba(0,0,0,0.6)",
              color: "white",
              fontSize: "var(--figma-font-size-xs)",
              borderRadius: "var(--figma-radius-sm)",
              pointerEvents: "none",
              zIndex: 1,
            }}
          >
            编辑前
          </span>
          <span
            style={{
              position: "absolute",
              top: imageRect.y + imageRect.h - 26,
              left: Math.max(4, imageRect.x + 4),
              padding: "2px 8px",
              background: "rgba(0,0,0,0.6)",
              color: "white",
              fontSize: "var(--figma-font-size-xs)",
              borderRadius: "var(--figma-radius-sm)",
              pointerEvents: "none",
              zIndex: 1,
            }}
          >
            编辑后
          </span>
        </>
      )}
    </div>
  );
}
