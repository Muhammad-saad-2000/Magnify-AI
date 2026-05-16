import { useState, useCallback } from "react";
import { API_URL, getAuthToken } from "@/lib/api";

export interface StreamEvent {
  type: "step" | "rubric_check" | "error";
  name?: string;
  status?: "running" | "passed" | "failed";
  rubric?: string;
  feedback?: string;
  iteration?: number;
  error?: string;
}

export function useStreamingContent(initialEvents: StreamEvent[] = []) {
  const [events, setEvents] = useState<StreamEvent[]>(initialEvents);
  const [isStreaming, setIsStreaming] = useState(false);
  const [contentId, setContentId] = useState<string | null>(null);

  const startStream = useCallback(async (endpoint: string, payload: unknown) => {
    setIsStreaming(true);
    setEvents([]);
    setContentId(null);
    
    try {
      const response = await fetch(`${API_URL}/content/${endpoint}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Accept": "text/event-stream",
          ...(getAuthToken() ? { Authorization: `Bearer ${getAuthToken()}` } : {}),
        },
        body: JSON.stringify(payload)
      });

      if (!response.ok) {
        const message = await response.text();
        throw new Error(message || `Request failed with status ${response.status}`);
      }

      if (!response.body) throw new Error("No response body");

      const reader = response.body.getReader();
      const decoder = new TextDecoder("utf-8");

      // Buffer carries incomplete SSE messages across read() boundaries
      let buffer = "";
      let done = false;

      const processEvent = (raw: string) => {
        if (!raw.startsWith("data: ")) return;
        const dataStr = raw.slice(6).trim();
        if (!dataStr) return;
        try {
          const data = JSON.parse(dataStr);
          if (data.type === "done") {
            setContentId(data.content_id);
            done = true;
          } else if (data.type === "error") {
            console.error("Stream error:", data.message);
            setEvents([{
              type: "error",
              name: "error",
              status: "failed",
              error: data.message,
            }]);
            done = true;
          } else if (data.type === "custom") {
            const incoming = data.data as StreamEvent;
            const getKey = (ev: StreamEvent) =>
              ev.type === "rubric_check"
                ? `rubric_${ev.rubric}_${ev.iteration ?? 0}`
                : `step_${ev.name}_${ev.iteration ?? 0}`;
            const incomingKey = getKey(incoming);
            setEvents((prev) => {
              const idx = prev.findIndex((e) => getKey(e) === incomingKey);
              if (idx !== -1) {
                const updated = [...prev];
                updated[idx] = incoming;
                return updated;
              }
              return [...prev, incoming];
            });
          }
        } catch {
          console.error("Failed to parse SSE event:", dataStr);
        }
      };

      while (!done) {
        const { value, done: readerDone } = await reader.read();
        if (readerDone) break;
        if (value) {
          buffer += decoder.decode(value, { stream: true });
          // SSE messages are delimited by "\n\n"
          const parts = buffer.split("\n\n");
          // Last element may be an incomplete message — keep it in the buffer
          buffer = parts.pop() ?? "";
          for (const part of parts) {
            processEvent(part.trim());
          }
        }
      }
      // Flush any remaining complete message in the buffer
      if (buffer.trim()) {
        processEvent(buffer.trim());
      }
    } catch (err) {
      console.error("Streaming failed", err);
      setEvents([{
        type: "error",
        name: "error",
        status: "failed",
        error: err instanceof Error ? err.message : "Streaming failed",
      }]);
    } finally {
      setIsStreaming(false);
    }
  }, []);

  return { events, isStreaming, contentId, startStream, setEvents };
}
