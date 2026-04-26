/** API 类型定义 */

export interface UploadResponse {
  task_id: string;
  image_url: string;
  width: number;
  height: number;
}

export interface AnalyzeResponse {
  target_object: string;
  target_bbox: number[];
  new_object: string;
  description: string;
  spatial_relation: string;
  estimated_region: number[];
  scale_hint: string;
}

export interface DetectResponse {
  bbox: number[];
  mask_url: string;
  confidence: number;
}

export interface MaskResponse {
  mask_url: string;
  scribble_url: string;
}

export interface GenerateResponse {
  task_id: string;
  status: string;
  progress: number;
  stage: string;
  result_url?: string;
}

export interface TaskStatusResponse {
  task_id: string;
  status: string;
  progress: number;
  stage: string;
  image_url?: string;
  width: number;
  height: number;
  result_url?: string;
  error?: string;
}

/** WebSocket 推送消息 */
export interface WsMessage {
  type: "progress" | "success" | "failed" | "error" | "cancelled";
  task_id: string;
  progress?: number;
  stage?: string;
  result_url?: string;
  error?: string;
}
