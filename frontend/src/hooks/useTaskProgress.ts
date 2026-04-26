/** WebSocket 进度监听 Hook */

import { useEffect, useRef } from "react";
import { useTaskStore } from "features/task-store";
import { useImageStore } from "features/image-store";
import { createTaskWebSocket, getTaskStatus } from "api/client";
import type { WsMessage } from "api/types";

const MAX_RECONNECT = 10;

export function useTaskProgress(taskId: string | null) {
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectCount = useRef(0);
  const { setProgress, setSuccess, setError } = useTaskStore();
  const reconnectKey = useTaskStore((s) => s.reconnectKey);

  useEffect(() => {
    if (!taskId) return;

    // 先 REST 查询兜底，确认任务是否有效
    getTaskStatus(taskId).then((status) => {
      if (status.status === "success" && status.result_url) {
        useImageStore.getState().setResultImage(status.result_url);
        setSuccess();
        return;
      }
      if (status.status === "running" || status.status === "pending") {
        useTaskStore.getState().setStatus(status.status);
        if (status.progress !== undefined) {
          useTaskStore.getState().setProgress(status.progress, status.stage ?? "");
        }
        return; // 有效任务，继续连 WS
      }
      // 任务不存在或已结束 → 重置为 idle
      useTaskStore.getState().setStatus("idle");
    }).catch(() => {
      useTaskStore.getState().setStatus("idle");
    });

    // 连接 WebSocket
    let reconnectTimer: ReturnType<typeof setTimeout>;
    reconnectCount.current = 0;

    const connect = () => {
      const ws = createTaskWebSocket(taskId);
      wsRef.current = ws;

      ws.onopen = () => {
        reconnectCount.current = 0; // 连上了就重置计数
      };

      ws.onmessage = (event) => {
        try {
          const msg: WsMessage = JSON.parse(event.data);

          switch (msg.type) {
            case "progress":
              setProgress(msg.progress ?? 0, msg.stage ?? "");
              break;
            case "success":
              if (msg.result_url) {
                useImageStore.getState().setResultImage(msg.result_url);
              }
              setSuccess();
              break;
            case "cancelled":
              useTaskStore.getState().setStatus("cancelled");
              break;
            case "failed":
            case "error":
              setError(msg.error ?? "生成失败");
              break;
          }
        } catch (e) {
          console.error("WS message parse error:", e);
        }
      };

      ws.onclose = () => {
        wsRef.current = null;
        const status = useTaskStore.getState().status;
        if ((status === "pending" || status === "running") &&
            reconnectCount.current < MAX_RECONNECT) {
          reconnectCount.current += 1;
          reconnectTimer = setTimeout(connect, 1000);
        } else if (reconnectCount.current >= MAX_RECONNECT) {
          useTaskStore.getState().setError("连接超时，请刷新重试");
        }
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    return () => {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      clearTimeout(reconnectTimer);
    };
  }, [taskId, reconnectKey, setProgress, setSuccess, setError]);
}
