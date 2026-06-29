import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { z } from "zod";

import { TranscriptChunkSchema, type TranscriptChunk } from "../schemas/shared.ts";
import { loadAudioManifest, type AudioManifest } from "./groqStream.ts";

const moduleDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(moduleDir, "../..");
const defaultReplayPath = path.join(repoRoot, "data/replays/asr-run.json");

const ReplayTimingSchema = z
  .object({
    compression: z.number().positive().max(1).default(0.28),
    minDelayMs: z.number().nonnegative().default(80),
    maxDelayMs: z.number().positive().default(900),
  })
  .strict()
  .refine((timing) => timing.maxDelayMs >= timing.minDelayMs, {
    message: "maxDelayMs must be greater than or equal to minDelayMs",
    path: ["maxDelayMs"],
  });

const ReplayAsrLineSchema = z
  .object({
    id: z.string().min(1),
    text: z.string().min(1),
  })
  .strict();

export const ReplayAsrRunSchema = z
  .object({
    id: z.string().min(1),
    manifestId: z.string().min(1),
    scenarioId: z.string().min(1),
    timing: ReplayTimingSchema.default({ compression: 0.28, minDelayMs: 80, maxDelayMs: 900 }),
    chunks: z.array(ReplayAsrLineSchema).min(1),
  })
  .strict()
  .refine((run) => new Set(run.chunks.map((chunk) => chunk.id)).size === run.chunks.length, {
    message: "replay chunk ids must be unique",
    path: ["chunks"],
  });

export type ReplayTiming = z.infer<typeof ReplayTimingSchema>;
export type ReplayAsrLine = z.infer<typeof ReplayAsrLineSchema>;
export type ReplayAsrRun = z.infer<typeof ReplayAsrRunSchema>;

export type ReplayAsrLoadOptions = {
  replayPath?: string;
  manifestPath?: string;
  manifest?: AudioManifest;
};

export type ReplayAsrStreamOptions = ReplayAsrLoadOptions & {
  chunks?: TranscriptChunk[];
  timing?: Partial<ReplayTiming>;
  sleep?: boolean;
  signal?: AbortSignal;
};

export type AsrSseFrame = {
  event: string;
  data: TranscriptChunk | { ok: true };
  chunk: TranscriptChunk | null;
  delayMs: number;
  frame: string;
};

const readJson = async (filePath: string): Promise<unknown> => {
  const raw = await readFile(filePath, "utf8");
  return JSON.parse(raw) as unknown;
};

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

const delay = (delayMs: number, signal: AbortSignal | undefined) =>
  new Promise<void>((resolve, reject) => {
    if (delayMs <= 0) {
      resolve();
      return;
    }

    if (signal?.aborted) {
      reject(new Error("ASR replay aborted."));
      return;
    }

    const timeout = setTimeout(resolve, delayMs);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timeout);
        reject(new Error("ASR replay aborted."));
      },
      { once: true },
    );
  });

const throwIfAborted = (signal: AbortSignal | undefined) => {
  if (signal?.aborted) {
    throw new Error("ASR replay aborted.");
  }
};

export const loadReplayAsrRun = async (replayPath = defaultReplayPath): Promise<ReplayAsrRun> =>
  ReplayAsrRunSchema.parse(await readJson(replayPath));

export const saveReplayAsrRun = async (
  chunks: TranscriptChunk[],
  options: ReplayAsrLoadOptions = {},
): Promise<ReplayAsrRun> => {
  const manifest = options.manifest ?? (await loadAudioManifest(options.manifestPath));
  const replayPath = options.replayPath ?? defaultReplayPath;
  const replay = ReplayAsrRunSchema.parse({
    id: "asr-run",
    manifestId: manifest.id,
    scenarioId: manifest.scenarioId,
    timing: { compression: 0.28, minDelayMs: 80, maxDelayMs: 900 },
    chunks: chunks.map((chunk) => ({
      id: chunk.id,
      text: chunk.text,
    })),
  });

  await mkdir(path.dirname(replayPath), { recursive: true });
  await writeFile(replayPath, `${JSON.stringify(replay, null, 2)}\n`, "utf8");
  return replay;
};

export const joinReplayWithManifest = (
  replay: ReplayAsrRun,
  manifest: AudioManifest,
): TranscriptChunk[] => {
  if (replay.manifestId !== manifest.id) {
    throw new Error(`Replay manifest ${replay.manifestId} does not match audio manifest ${manifest.id}.`);
  }

  if (replay.scenarioId !== manifest.scenarioId) {
    throw new Error(`Replay scenario ${replay.scenarioId} does not match audio manifest ${manifest.scenarioId}.`);
  }

  const linesById = new Map(replay.chunks.map((chunk) => [chunk.id, chunk]));

  return manifest.chunks.map((manifestChunk) => {
    const replayLine = linesById.get(manifestChunk.id);
    if (!replayLine) {
      throw new Error(`Replay is missing ASR text for manifest chunk ${manifestChunk.id}.`);
    }

    return TranscriptChunkSchema.parse({
      id: manifestChunk.id,
      speaker: manifestChunk.speaker,
      text: replayLine.text,
      startMs: manifestChunk.startMs,
      endMs: manifestChunk.endMs,
      isFinal: true,
      source: "replay",
    });
  });
};

export const loadReplayAsrChunks = async (
  options: ReplayAsrLoadOptions = {},
): Promise<TranscriptChunk[]> => {
  const replay = await loadReplayAsrRun(options.replayPath);
  const manifest = options.manifest ?? (await loadAudioManifest(options.manifestPath));
  return joinReplayWithManifest(replay, manifest);
};

export const resolveReplayTiming = (timing: Partial<ReplayTiming> = {}): ReplayTiming =>
  ReplayTimingSchema.parse(timing);

export const compressedSseDelayMs = (
  chunk: TranscriptChunk,
  previousChunk: TranscriptChunk | null,
  timing: Partial<ReplayTiming> = {},
) => {
  if (!previousChunk) {
    return 0;
  }

  const resolved = resolveReplayTiming(timing);
  const sourceGapMs = Math.max(0, chunk.startMs - previousChunk.startMs);
  if (sourceGapMs === 0) {
    return 0;
  }

  return clamp(Math.round(sourceGapMs * resolved.compression), resolved.minDelayMs, resolved.maxDelayMs);
};

export const formatSseEvent = (event: string, data: unknown) => {
  const payload = typeof data === "string" ? data : JSON.stringify(data);
  const dataLines = payload.split(/\r?\n/).map((line) => `data: ${line}`);
  return [`event: ${event}`, ...dataLines, ""].join("\n") + "\n";
};

export async function* streamReplayAsrChunks(
  options: ReplayAsrStreamOptions = {},
): AsyncGenerator<TranscriptChunk> {
  const chunks = options.chunks ?? (await loadReplayAsrChunks(options));
  const timing = resolveReplayTiming(options.timing);
  let previousChunk: TranscriptChunk | null = null;

  for (const chunk of chunks) {
    throwIfAborted(options.signal);
    const delayMs = compressedSseDelayMs(chunk, previousChunk, timing);
    if (options.sleep !== false) {
      await delay(delayMs, options.signal);
    }

    yield chunk;
    previousChunk = chunk;
  }
}

export async function* streamReplayAsrSseFrames(
  options: ReplayAsrStreamOptions = {},
): AsyncGenerator<AsrSseFrame> {
  const chunks = options.chunks ?? (await loadReplayAsrChunks(options));
  const timing = resolveReplayTiming(options.timing);
  let previousChunk: TranscriptChunk | null = null;

  for (const chunk of chunks) {
    throwIfAborted(options.signal);
    const delayMs = compressedSseDelayMs(chunk, previousChunk, timing);
    if (options.sleep !== false) {
      await delay(delayMs, options.signal);
    }

    yield {
      event: "transcript",
      data: chunk,
      chunk,
      delayMs,
      frame: formatSseEvent("transcript", chunk),
    };
    previousChunk = chunk;
  }

  const done = { ok: true } as const;
  yield {
    event: "done",
    data: done,
    chunk: null,
    delayMs: 0,
    frame: formatSseEvent("done", done),
  };
}
