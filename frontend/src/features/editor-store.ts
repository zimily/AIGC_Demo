/** 编辑器状态管理 */

import { create } from "zustand";

export type MaskMode = "auto" | "manual";
export type RefSource = "original" | "result" | "custom";

interface EditorState {
  /** task_id */
  taskId: string | null;
  /** 用户编辑指令 */
  instruction: string;
  /** Mask 模式 */
  maskMode: MaskMode;
  /** VLM 分析结果 */
  sceneInfo: Record<string, any> | null;
  /** 检测到的目标 mask（base64） */
  targetMask: string | null;
  /** 编辑区域 mask（base64） */
  editMask: string | null;
  /** scribble 条件图（base64） */
  scribble: string | null;
  /** 是否正在生成 */
  isGenerating: boolean;
  /** 是否显示对比 */
  showCompare: boolean;
  /** 参考图来源 */
  referenceImageSource: RefSource;
  /** 自定义上传的参考图 base64 */
  customReferenceImage: string | null;

  // actions
  setTaskId: (id: string) => void;
  setInstruction: (text: string) => void;
  setMaskMode: (mode: MaskMode) => void;
  setSceneInfo: (info: Record<string, any>) => void;
  setTargetMask: (mask: string) => void;
  setEditMask: (mask: string) => void;
  setScribble: (s: string) => void;
  setIsGenerating: (v: boolean) => void;
  setShowCompare: (v: boolean) => void;
  setReferenceImageSource: (source: RefSource) => void;
  setCustomReferenceImage: (data: string | null) => void;
  reset: () => void;
}

export const useEditorStore = create<EditorState>((set) => ({
  taskId: null,
  instruction: "",
  maskMode: "auto",
  sceneInfo: null,
  targetMask: null,
  editMask: null,
  scribble: null,
  isGenerating: false,
  showCompare: false,
  referenceImageSource: "original",
  customReferenceImage: null,

  setTaskId: (id) => set({ taskId: id }),
  setInstruction: (text) => set({ instruction: text }),
  setMaskMode: (mode) => set({ maskMode: mode }),
  setSceneInfo: (info) => set({ sceneInfo: info }),
  setTargetMask: (mask) => set({ targetMask: mask }),
  setEditMask: (mask) => set({ editMask: mask }),
  setScribble: (s) => set({ scribble: s }),
  setIsGenerating: (v) => set({ isGenerating: v }),
  setShowCompare: (v) => set({ showCompare: v }),
  setReferenceImageSource: (source) => set({ referenceImageSource: source }),
  setCustomReferenceImage: (data) => set({ customReferenceImage: data }),
  reset: () =>
    set({
      taskId: null,
      instruction: "",
      maskMode: "auto",
      sceneInfo: null,
      targetMask: null,
      editMask: null,
      scribble: null,
      isGenerating: false,
      showCompare: false,
      referenceImageSource: "original",
      customReferenceImage: null,
    }),
}));
