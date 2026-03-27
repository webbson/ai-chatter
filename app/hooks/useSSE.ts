import { useState, useCallback, useRef } from "react";

export interface SSEImages {
  key: string;
  url: string;
}

export interface SSEUsage {
  inputTokens: number;
  outputTokens: number;
  cost: number;
}

export interface UseSSEReturn {
  streaming: boolean;
  streamingText: string;
  images: SSEImages[];
  usage: SSEUsage | null;
  error: string | null;
  done: boolean;
  send: (conversationId: string, content: string, imageDataUrl?: string) => Promise<void>;
  cancel: () => void;
  reset: () => void;
}

export function useSSE(): UseSSEReturn {
  const [streaming, setStreaming] = useState(false);
  const [streamingText, setStreamingText] = useState("");
  const [images, setImages] = useState<SSEImages[]>([]);
  const [usage, setUsage] = useState<SSEUsage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const reset = useCallback(() => {
    setStreaming(false);
    setStreamingText("");
    setImages([]);
    setUsage(null);
    setError(null);
    setDone(false);
  }, []);

  const cancel = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setStreaming(false);
    setDone(true);
  }, []);

  const send = useCallback(async (conversationId: string, content: string, imageDataUrl?: string) => {
    // Abort any existing stream
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setStreaming(true);
    setStreamingText("");
    setImages([]);
    setUsage(null);
    setError(null);
    setDone(false);

    try {
      const response = await fetch(`/api/conversations/${conversationId}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content, ...(imageDataUrl ? { imageDataUrl } : {}) }),
        signal: controller.signal,
      });

      if (!response.ok || !response.body) {
        setError(`Request failed: ${response.status}`);
        setDone(true);
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let currentEvent = "";

      while (true) {
        const { done: readerDone, value } = await reader.read();
        if (readerDone) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          if (line.startsWith("event: ")) {
            currentEvent = line.slice(7).trim();
          } else if (line.startsWith("data: ")) {
            const data = line.slice(6).trim();
            try {
              const parsed = JSON.parse(data);
              switch (currentEvent) {
                case "chunk":
                  setStreamingText((prev) => prev + parsed.text);
                  break;
                case "image":
                  setImages((prev) => [...prev, parsed]);
                  break;
                case "done":
                  setUsage({
                    inputTokens: parsed.inputTokens,
                    outputTokens: parsed.outputTokens,
                    cost: parsed.cost,
                  });
                  setDone(true);
                  break;
                case "error":
                  setError(parsed.error);
                  setDone(true);
                  break;
              }
            } catch {
              // Skip malformed data
            }
          }
        }
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        // User cancelled — not an error
        return;
      }
      setError(err instanceof Error ? err.message : "Unknown error");
      setDone(true);
    } finally {
      setStreaming(false);
      abortRef.current = null;
    }
  }, []);

  return { streaming, streamingText, images, usage, error, done, send, cancel, reset };
}
