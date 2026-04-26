/** 对话历史面板 */

import type { Message } from "features/conversation-store";

interface ConversationPanelProps {
  messages: Message[];
  /** 当前选中的消息 ID（用于高亮标记） */
  selectedMsgId?: string | null;
  /** 点击历史缩略图回调，传递消息 ID */
  onSelectImage?: (msgId: string) => void;
}

export function ConversationPanel({ messages, selectedMsgId, onSelectImage }: ConversationPanelProps) {
  if (messages.length === 0) {
    return null;
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, padding: "4px 0" }}>
        {messages.map((msg) => (
          <div key={msg.id} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            {/* 用户消息 */}
            {msg.role === "user" && (
              <div style={{ display: "flex", justifyContent: "flex-end" }}>
                <div
                  style={{
                    maxWidth: "85%",
                    padding: "6px 10px",
                    borderRadius: "12px 12px 4px 12px",
                    background: "var(--figma-color-accent-light)",
                    color: "var(--figma-color-text-primary)",
                    fontSize: "var(--figma-font-size-sm)",
                    lineHeight: 1.4,
                    wordBreak: "break-word",
                  }}
                >
                  {msg.content}
                </div>
              </div>
            )}

            {/* 助手消息 */}
            {msg.role === "assistant" && (
              <div style={{ display: "flex", justifyContent: "flex-start" }}>
                <div
                  style={{
                    maxWidth: "85%",
                    padding: "6px 10px",
                    borderRadius: "12px 12px 12px 4px",
                    background: "var(--figma-color-bg-secondary)",
                    color: "var(--figma-color-text-primary)",
                    fontSize: "var(--figma-font-size-sm)",
                    lineHeight: 1.4,
                    wordBreak: "break-word",
                  }}
                >
                  {msg.imageUrl ? (
                    <div>
                      <p style={{ margin: "0 0 4px" }}>{msg.content}</p>
                      <div
                        onClick={() => onSelectImage?.(msg.id)}
                        style={{
                          cursor: "pointer",
                          borderRadius: "var(--figma-radius-sm)",
                          outline: selectedMsgId === msg.id ? "2px solid var(--figma-color-accent)" : "none",
                          outlineOffset: 2,
                          transition: "outline var(--figma-transition-fast)",
                        }}
                      >
                        <img
                          src={msg.imageUrl}
                          alt="生成结果"
                          style={{
                            width: "100%",
                            borderRadius: "var(--figma-radius-sm)",
                            display: "block",
                          }}
                        />
                      </div>
                    </div>
                  ) : (
                    <span>
                      {msg.content}
                      {msg.status === "pending" && <span className="figma-spinner" style={{ marginLeft: 6 }} />}
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>
        ))}
    </div>
  );
}
