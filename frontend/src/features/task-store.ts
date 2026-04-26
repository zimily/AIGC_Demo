/** 后台任务状态管理 */

import { create } from "zustand";

interface TaskState {
  /** 当前任务状态 */
  status: "idle" | "pending" | "running" | "success" | "failed" | "cancelled";
  /** 进度百分比 */
  progress: number;
  /** 当前阶段描述 */
  stage: string;
  /** 错误信息 */
  error: string | null;
  /** WS 重连 key — 每次切换为 pending 时递增，驱动 useTaskProgress 重连 */
  reconnectKey: number;

  // actions
  setStatus: (s: TaskState["status"]) => void;
  setProgress: (p: number, stage: string) => void;
  setSuccess: () => void;
  setError: (msg: string) => void;
  reset: () => void;
}

export const useTaskStore = create<TaskState>((set) => ({
  status: "idle",
  progress: 0,
  stage: "",
  error: null,
  reconnectKey: 0,

  setStatus: (status) =>
    set((state) => ({
      status,
      error: status !== "failed" ? null : state.error,
      reconnectKey:
        status === "pending" ? state.reconnectKey + 1 : state.reconnectKey,
    })),
  setProgress: (progress, stage) =>
    set({ status: "running", progress, stage }),
  setSuccess: () => set({ status: "success", progress: 100, stage: "完成" }),
  setError: (error) => set({ status: "failed", error, stage: "失败" }),
  reset: () =>
    set({
      status: "idle",
      progress: 0,
      stage: "",
      error: null,
      reconnectKey: 0,
    }),
}));
