import { FileText, Radio } from "lucide-react";
import { useEffect, useRef } from "react";

import type { TranscriptChunk } from "../schemas/shared.ts";

export type TranscriptStatus = "idle" | "connecting" | "streaming" | "replay" | "complete" | "error";

type TranscriptPaneProps = {
  chunks: TranscriptChunk[];
  status: TranscriptStatus;
};

const statusText: Record<TranscriptStatus, string> = {
  idle: "Ready",
  connecting: "Connecting",
  streaming: "Groq Whisper Large v3 Turbo",
  replay: "Recorded real ASR run",
  complete: "Complete",
  error: "Stream error",
};

const formatMs = (value: number) => {
  const seconds = Math.floor(value / 1000);
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = String(seconds % 60).padStart(2, "0");
  return `${minutes}:${remainingSeconds}`;
};

export function TranscriptPane({ chunks, status }: TranscriptPaneProps) {
  const listRef = useRef<HTMLDivElement | null>(null);
  const visibleChunks = chunks.slice(-12);
  const latestChunkId = visibleChunks.at(-1)?.id ?? null;
  const activeStatusText =
    status === "complete" && chunks[0]?.source === "groq"
      ? "Groq Whisper Large v3 Turbo"
      : status === "complete" && chunks.length > 0
        ? "Recorded real ASR run"
        : statusText[status];

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [chunks]);

  return (
    <section className="panel transcript-panel" aria-label="Transcript">
      <div className="panel-header">
        <div>
          <span className="eyebrow">Transcript</span>
          <h2>Boardroom audio</h2>
        </div>
        <span className={`status-pill status-${status}`}>
          <Radio size={14} />
          {activeStatusText}
        </span>
      </div>

      <div ref={listRef} className="transcript-list">
        {chunks.length === 0 ? (
          <div className="empty-state">
            <FileText size={22} />
            <span>Waiting for demo audio</span>
          </div>
        ) : (
          visibleChunks.map((chunk) => (
            <article
              key={chunk.id}
              className={[
                chunk.isFinal ? "transcript-row" : "transcript-row partial",
                chunk.id === latestChunkId ? "latest" : "",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              <div className="transcript-meta">
                <strong>{chunk.speaker}</strong>
                <span>{formatMs(chunk.startMs)}</span>
              </div>
              <p>{chunk.text}</p>
            </article>
          ))
        )}
      </div>
    </section>
  );
}
