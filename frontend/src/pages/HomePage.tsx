import { useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { uploadImage } from "api/client";
import { useImageStore } from "features/image-store";
import { useEditorStore } from "features/editor-store";

export function HomePage() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleDrop = useCallback(
    async (e: React.DragEvent) => {
      e.preventDefault();
      const file = e.dataTransfer.files[0];
      if (!file || !file.type.startsWith("image/")) return;
      await processFile(file);
    },
    []
  );

  const handleFileSelect = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      await processFile(file);
    },
    []
  );

  const processFile = async (file: File) => {
    setLoading(true);
    setError(null);
    try {
      const result = await uploadImage(file);
      useImageStore.getState().setImageUrl(result.image_url);
      useImageStore.getState().setDimensions(result.width, result.height);
      useEditorStore.getState().setTaskId(result.task_id);
      navigate(`/edit/${result.task_id}`);
    } catch (err: any) {
      setError(err?.message || "上传失败");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      style={{
        flex: 1,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        padding: "var(--figma-space-xl)",
        gap: "var(--figma-space-lg)",
      }}
    >
      {/* Logo 区域 */}
      <div style={{ textAlign: "center" }}>
        <h1
          style={{
            fontSize: "var(--figma-font-size-2xl)",
            fontWeight: 700,
            color: "var(--figma-color-text-primary)",
          }}
        >
          AIGC 图像编辑器
        </h1>
        <p
          style={{
            marginTop: 8,
            color: "var(--figma-color-text-secondary)",
            fontSize: "var(--figma-font-size-md)",
          }}
        >
          上传图片，用自然语言描述要添加的物体
        </p>
      </div>

      {/* 上传区域 */}
      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={handleDrop}
        onClick={() => document.getElementById("file-input")?.click()}
        style={{
          width: "100%",
          maxWidth: 480,
          height: 240,
          border: "2px dashed var(--figma-color-border)",
          borderRadius: "var(--figma-radius-lg)",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 16,
          cursor: "pointer",
          transition: "all var(--figma-transition-fast)",
          background: loading
            ? "var(--figma-color-accent-light)"
            : "var(--figma-color-surface)",
        }}
        onMouseOver={(e) => {
          e.currentTarget.style.borderColor = "var(--figma-color-accent)";
          e.currentTarget.style.background = "var(--figma-color-accent-light)";
        }}
        onMouseOut={(e) => {
          e.currentTarget.style.borderColor = "var(--figma-color-border)";
          e.currentTarget.style.background = "var(--figma-color-surface)";
        }}
      >
        <input
          id="file-input"
          type="file"
          accept="image/*"
          hidden
          onChange={handleFileSelect}
        />

        {loading ? (
          <>
            <div className="figma-spinner" />
            <span style={{ color: "var(--figma-color-accent)" }}>
              上传中...
            </span>
          </>
        ) : (
          <>
            <svg
              width="48"
              height="48"
              viewBox="0 0 24 24"
              fill="none"
              stroke="var(--figma-color-text-tertiary)"
              strokeWidth="1.5"
            >
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="17 8 12 3 7 8" />
              <line x1="12" y1="3" x2="12" y2="15" />
            </svg>
            <span
              style={{
                color: "var(--figma-color-text-secondary)",
                fontSize: "var(--figma-font-size-md)",
              }}
            >
              拖拽图片到此处，或点击上传
            </span>
            <span
              style={{
                color: "var(--figma-color-text-tertiary)",
                fontSize: "var(--figma-font-size-sm)",
              }}
            >
              支持 JPG / PNG / WebP
            </span>
          </>
        )}
      </div>

      {error && (
        <div
          style={{
            padding: "8px 16px",
            background: "#fde8ea",
            color: "var(--figma-color-error)",
            borderRadius: "var(--figma-radius-sm)",
            fontSize: "var(--figma-font-size-sm)",
          }}
        >
          {error}
        </div>
      )}

      {/* 示例提示 */}
      <div
        style={{
          textAlign: "center",
          color: "var(--figma-color-text-tertiary)",
          fontSize: "var(--figma-font-size-sm)",
        }}
      >
        示例指令：
        <div
          style={{
            marginTop: 8,
            display: "flex",
            gap: 8,
            justifyContent: "center",
            flexWrap: "wrap",
          }}
        >
          {[
            "在咖啡杯中加入一个金色的勺子",
            "在桌上放一杯咖啡",
            "在墙上挂一幅画",
            "在花瓶中插一朵红玫瑰",
          ].map((text) => (
            <span
              key={text}
              style={{
                padding: "4px 12px",
                background: "var(--figma-color-bg-secondary)",
                borderRadius: 999,
                cursor: "pointer",
                transition: "background var(--figma-transition-fast)",
              }}
              onMouseOver={(e) =>
                (e.currentTarget.style.background =
                  "var(--figma-color-accent-light)")
              }
              onMouseOut={(e) =>
                (e.currentTarget.style.background =
                  "var(--figma-color-bg-secondary)")
              }
            >
              {text}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
