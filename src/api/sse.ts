import { TranscriptChunkSchema, type TranscriptChunk } from "../schemas/shared.ts";

export type TranscriptStreamMode = "live" | "replay";

export type TranscriptStreamController = {
  close: () => void;
  getMode: () => TranscriptStreamMode;
};

type TranscriptStreamOptions = {
  scenarioId: string;
  endpoint?: string;
  mode?: TranscriptStreamMode;
  replayChunks?: TranscriptChunk[];
  replayIntervalMs?: number;
  onOpen?: (mode: TranscriptStreamMode) => void;
  onChunk: (chunk: TranscriptChunk) => void;
  onDone?: () => void;
  onError?: (error: Error) => void;
};

const viteEnv = (import.meta as ImportMeta & { env?: { VITE_API_BASE_URL?: string } }).env;
const API_BASE_URL = viteEnv?.VITE_API_BASE_URL ?? "http://localhost:8787";

const parseTranscriptChunk = (data: string): TranscriptChunk | null => {
  const parsed: unknown = JSON.parse(data);
  const result = TranscriptChunkSchema.safeParse(parsed);
  return result.success ? result.data : null;
};

const buildEndpoint = (scenarioId: string, mode: TranscriptStreamMode) => {
  const url = new URL("/api/asr/stream", API_BASE_URL);
  url.searchParams.set("scenarioId", scenarioId);
  url.searchParams.set("mode", mode);
  return url.toString();
};

export function startReplayTranscriptStream(options: TranscriptStreamOptions): TranscriptStreamController {
  const timers: ReturnType<typeof globalThis.setTimeout>[] = [];
  const chunks = options.replayChunks ?? [];
  let closed = false;

  options.onOpen?.("replay");

  chunks.forEach((chunk, index) => {
    const timer = globalThis.setTimeout(() => {
      if (closed) {
        return;
      }
      options.onChunk(TranscriptChunkSchema.parse(chunk));
      if (index === chunks.length - 1) {
        options.onDone?.();
      }
    }, index * (options.replayIntervalMs ?? 760));
    timers.push(timer);
  });

  if (chunks.length === 0) {
    const timer = globalThis.setTimeout(() => {
      if (!closed) {
        options.onDone?.();
      }
    }, 0);
    timers.push(timer);
  }

  return {
    close: () => {
      closed = true;
      timers.forEach((timer) => globalThis.clearTimeout(timer));
    },
    getMode: () => "replay",
  };
}

export function startAsrSse(options: TranscriptStreamOptions): TranscriptStreamController {
  if (typeof EventSource === "undefined") {
    return startReplayTranscriptStream(options);
  }

  let closed = false;
  let mode: TranscriptStreamMode = options.mode ?? "replay";
  let receivedChunk = false;
  let replayController: TranscriptStreamController | null = null;
  const eventSource = new EventSource(options.endpoint ?? buildEndpoint(options.scenarioId, mode));

  const close = () => {
    closed = true;
    eventSource.close();
    replayController?.close();
  };

  const startReplayFallback = () => {
    if (closed || receivedChunk || !options.replayChunks?.length) {
      return false;
    }

    mode = "replay";
    eventSource.close();
    replayController = startReplayTranscriptStream(options);
    return true;
  };

  const handleMessage = (event: MessageEvent<string>) => {
    if (closed || event.data === "[DONE]") {
      if (event.data === "[DONE]") {
        options.onDone?.();
        close();
      }
      return;
    }

    try {
      const chunk = parseTranscriptChunk(event.data);
      if (!chunk) {
        return;
      }
      receivedChunk = true;
      options.onChunk(chunk);
    } catch (error) {
      options.onError?.(error instanceof Error ? error : new Error("Invalid transcript event"));
    }
  };

  eventSource.onopen = () => {
    if (!closed) {
      options.onOpen?.(mode);
    }
  };

  eventSource.onmessage = handleMessage;
  eventSource.addEventListener("chunk", handleMessage);
  eventSource.addEventListener("transcript", handleMessage);
  eventSource.addEventListener("done", () => {
    if (!closed) {
      options.onDone?.();
      close();
    }
  });
  eventSource.onerror = () => {
    if (startReplayFallback()) {
      return;
    }
    if (!closed) {
      options.onError?.(new Error("ASR stream disconnected"));
      close();
    }
  };

  return {
    close,
    getMode: () => mode,
  };
}
