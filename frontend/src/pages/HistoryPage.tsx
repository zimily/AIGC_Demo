import { useEffect, useState, useCallback } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Button } from "components/common/Button";
import { uploadImage } from "api/client";
import { useImageStore } from "features/image-store";
import { useEditorStore } from "features/editor-store";

interface HistoryRecord {
  task_id: string;
  instruction: string;
  image_url: string;
  result_url: string;
  status: string;
  updated_at: string;
}

export function HistoryPage() {
  const navigate = useNavigate();
  const [records, setRecords] = useState<HistoryRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploadLoading, setUploadLoading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const processFile = useCallback(async (file: File) => {
    if (!file.type.startsWith("image/")) return;
    setUploadLoading(true);
    setUploadError(null);
    try {
      const result = await uploadImage(file);
      useImageStore.getState().setImageUrl(result.image_url);
      useImageStore.getState().setDimensions(result.width, result.height);
      useEditorStore.getState().setTaskId(result.task_id);
      navigate(`/edit/${result.task_id}`);
    } catch (err: any) {
      setUploadError(err?.message || "上传失败");
    } finally {
      setUploadLoading(false);
    }
  }, [navigate]);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (file) processFile(file);
  }, [processFile]);

  const handleFileSelect = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) processFile(file);
  }, [processFile]);

  useEffect(() => {
    fetch("/api/v1/history?limit=100")
      .then((res) => res.json())
      .then((data) => setRecords(data.records || []))
      .catch(() => setRecords([]))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div
      style={{
        flex: 1,
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
      }}
    >
      {/* 标题栏 */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "var(--figma-space-lg) var(--figma-space-xl)",
          borderBottom: "1px solid var(--figma-color-border)",
          flexShrink: 0,
        }}
      >
        <h1
          style={{
            fontSize: "var(--figma-font-size-xl)",
            fontWeight: 700,
            color: "var(--figma-color-text-primary)",
            margin: 0,
          }}
        >
          历史记录
        </h1>
        <Button variant="ghost" onClick={() => navigate("/")}>
          返回首页
        </Button>
      </div>

      {/* 上传区域 */}
      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={handleDrop}
        onClick={() => document.getElementById("history-file-input")?.click()}
        style={{
          margin: "0 var(--figma-space-xl) var(--figma-space-md)",
          padding: "var(--figma-space-lg)",
          border: "2px dashed var(--figma-color-border)",
          borderRadius: "var(--figma-radius-md)",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 8,
          cursor: "pointer",
          transition: "all var(--figma-transition-fast)",
          background: uploadLoading
            ? "var(--figma-color-accent-light)"
            : "var(--figma-color-surface)",
          flexShrink: 0,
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
          id="history-file-input"
          type="file"
          accept="image/*"
          hidden
          onChange={handleFileSelect}
        />
        {uploadLoading ? (
          <>
            <div className="figma-spinner" />
            <span style={{ color: "var(--figma-color-accent)", fontSize: "var(--figma-font-size-sm)" }}>
              上传中...
            </span>
          </>
        ) : (
          <>
            <svg
              width="28"
              height="28"
              viewBox="0 0 24 24"
              fill="none"
              stroke="var(--figma-color-text-tertiary)"
              strokeWidth="1.5"
            >
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="17 8 12 3 7 8" />
              <line x1="12" y1="3" x2="12" y2="15" />
            </svg>
            <span style={{ color: "var(--figma-color-text-secondary)", fontSize: "var(--figma-font-size-sm)" }}>
              上传新图片开始编辑
            </span>
          </>
        )}
      </div>

      {uploadError && (
        <div
          style={{
            margin: "0 var(--figma-space-xl) var(--figma-space-md)",
            padding: "8px 16px",
            background: "#fde8ea",
            color: "var(--figma-color-error)",
            borderRadius: "var(--figma-radius-sm)",
            fontSize: "var(--figma-font-size-sm)",
          }}
        >
          {uploadError}
        </div>
      )}

      {/* 列表区域 */}
      <div style={{ flex: 1, overflow: "auto", padding: "0 var(--figma-space-xl) var(--figma-space-xl)" }}>
        {loading ? (
          <div
            style={{
              display: "flex",
              justifyContent: "center",
              padding: "var(--figma-space-2xl)",
            }}
          >
            <div className="figma-spinner" />
          </div>
        ) : records.length === 0 ? (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              padding: "var(--figma-space-2xl)",
              gap: "var(--figma-space-md)",
              color: "var(--figma-color-text-tertiary)",
            }}
          >
            <svg
              width="48"
              height="48"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
            >
              <circle cx="12" cy="12" r="10" />
              <polyline points="12 6 12 12 16 14" />
            </svg>
            <p style={{ margin: 0 }}>暂无历史记录</p>
            <Button variant="secondary" onClick={() => navigate("/")}>
              上传图片开始编辑
            </Button>
          </div>
        ) : (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(340px, 1fr))",
              gap: "var(--figma-space-md)",
            }}
          >
            {records.map((record) => (
              <Link
                key={record.task_id}
                to={`/edit/${record.task_id}`}
                style={{ textDecoration: "none" }}
              >
                <div
                  style={{
                    background: "var(--figma-color-surface)",
                    border: "1px solid var(--figma-color-border)",
                    borderRadius: "var(--figma-radius-md)",
                    overflow: "hidden",
                    transition: "box-shadow var(--figma-transition-fast)",
                    cursor: "pointer",
                  }}
                  onMouseOver={(e) =>
                    (e.currentTarget.style.boxShadow =
                      "0 2px 8px rgba(0,0,0,0.12)")
                  }
                  onMouseOut={(e) =>
                    (e.currentTarget.style.boxShadow = "none")
                  }
                >
                  {/* 缩略图区域 */}
                  <div
                    style={{
                      display: "flex",
                      height: 180,
                      position: "relative",
                    }}
                  >
                    {record.image_url && (
                      <div style={{ flex: 1, overflow: "hidden" }}>
                        <div
                          style={{
                            fontSize: "var(--figma-font-size-xs)",
                            color: "var(--figma-color-text-tertiary)",
                            padding: "4px 8px",
                            position: "absolute",
                            top: 0,
                            left: 0,
                            zIndex: 1,
                          }}
                        >
                          原图
                        </div>
                        <img
                          src={`${record.image_url}?t=${record.updated_at}`}
                          alt="before"
                          style={{
                            width: "100%",
                            height: "100%",
                            objectFit: "cover",
                          }}
                        />
                      </div>
                    )}
                    {record.result_url && (
                      <div style={{ flex: 1, overflow: "hidden" }}>
                        <div
                          style={{
                            fontSize: "var(--figma-font-size-xs)",
                            color: "var(--figma-color-text-tertiary)",
                            padding: "4px 8px",
                            position: "absolute",
                            top: 0,
                            right: 0,
                            zIndex: 1,
                          }}
                        >
                          结果
                        </div>
                        <img
                          src={`${record.result_url}?t=${record.updated_at}`}
                          alt="after"
                          style={{
                            width: "100%",
                            height: "100%",
                            objectFit: "cover",
                          }}
                        />
                      </div>
                    )}
                  </div>

                  {/* 信息区域 */}
                  <div
                    style={{
                      padding: "var(--figma-space-md)",
                      display: "flex",
                      flexDirection: "column",
                      gap: 4,
                    }}
                  >
                    <p
                      style={{
                        margin: 0,
                        fontSize: "var(--figma-font-size-sm)",
                        color: "var(--figma-color-text-primary)",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {record.instruction}
                    </p>
                    <span
                      style={{
                        fontSize: "var(--figma-font-size-xs)",
                        color: "var(--figma-color-text-tertiary)",
                      }}
                    >
                      {record.updated_at}
                    </span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
