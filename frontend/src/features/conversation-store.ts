/** 对话历史记录 */

import { create } from "zustand";

export interface Message {
  id: string;
  role: "user" | "assistant";
  /** 用户输入的指令 或 系统消息 */
  content: string;
  /** 结果图片 URL（仅 assistant 消息有） */
  imageUrl?: string;
  /** 状态：进行中 / 成功 / 失败 */
  status?: "pending" | "success" | "failed";
  timestamp: number;
}

interface ConversationState {
  messages: Message[];
  addMessage: (msg: Omit<Message, "id" | "timestamp">) => string;
  updateMessage: (id: string, updates: Partial<Message>) => void;
  clearMessages: () => void;
}

let msgId = 0;

export const useConversationStore = create<ConversationState>((set) => ({
  messages: [],

  addMessage: (msg) => {
    const id = `msg_${++msgId}`;
    set((state) => ({
      messages: [
        ...state.messages,
        { ...msg, id, timestamp: Date.now() },
      ],
    }));
    return id;
  },

  updateMessage: (id, updates) =>
    set((state) => ({
      messages: state.messages.map((m) =>
        m.id === id ? { ...m, ...updates } : m
      ),
    })),

  clearMessages: () => set({ messages: [] }),
}));
