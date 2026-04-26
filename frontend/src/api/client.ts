/** API 客户端 */

import axios from "axios";

const api = axios.create({
  baseURL: "/api/v1",
  timeout: 30000,
  headers: { "Content-Type": "application/json" },
});

export async function uploadImage(file: File) {
  const form = new FormData();
  form.append("file", file);
  const res = await axios.post("/api/v1/upload", form);
  return res.data;
}

export async function analyzeScene(taskId: string, instruction: string) {
  const res = await api.post("/analyze", { task_id: taskId, instruction });
  return res.data;
}

export async function detectTarget(taskId: string, targetObject: string) {
  const res = await api.post("/detect", {
    task_id: taskId,
    target_object: targetObject,
  });
  return res.data;
}

export async function generateMask(taskId: string, sceneInfo: object) {
  const res = await api.post("/mask/generate", {
    task_id: taskId,
    scene_info: sceneInfo,
  });
  return res.data;
}

export async function updateMask(taskId: string, maskData: string) {
  const res = await api.post("/mask/update", {
    task_id: taskId,
    mask_data: maskData,
  });
  return res.data;
}

export async function startGeneration(
  taskId: string,
  instruction: string,
  maskMode: string = "auto",
  referenceImage?: string,
  imageBase64?: string,
  userMask?: string
) {
  const body: Record<string, any> = {
    task_id: taskId,
    instruction,
    mask_mode: maskMode,
  };
  if (referenceImage) {
    body.reference_image = referenceImage;
  }
  if (imageBase64) {
    body.image_base64 = imageBase64;
  }
  if (userMask) {
    body.user_mask = userMask;
  }
  const res = await api.post("/generate", body);
  return res.data;
}

export async function getTaskStatus(taskId: string) {
  const res = await api.get(`/task/${taskId}`);
  return res.data;
}

export async function getTaskInfo(taskId: string) {
  const res = await api.get(`/task/${taskId}`);
  return res.data;
}

export async function cancelTask(taskId: string) {
  const res = await api.post(`/task/${taskId}/cancel`);
  return res.data;
}

export async function getConversation(taskId: string) {
  const res = await api.get(`/history/${taskId}/conversation`);
  return res.data;
}

export async function saveConversation(taskId: string, messages: any[]) {
  const res = await api.put(`/history/${taskId}/conversation`, { messages });
  return res.data;
}

export function createTaskWebSocket(taskId: string): WebSocket {
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  const host = window.location.host;
  return new WebSocket(`${protocol}//${host}/api/v1/task/${taskId}/ws`);
}

export default api;
