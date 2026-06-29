import { createReadStream } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import OpenAI from "openai";
import { z } from "zod";

import { env } from "../env.ts";
import { TranscriptChunkSchema, type TranscriptChunk } from "../schemas/shared.ts";

const moduleDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(moduleDir, "../..");
const defaultManifestPath = path.join(repoRoot, "data/audio-manifest.json");

const AudioManifestChunkSchema = z
  .object({
    id: z.string().min(1),
    file: z.string().min(1),
    speaker: z.string().min(1),
    startMs: z.number().nonnegative(),
    endMs: z.number().positive(),
  })
  .strict()
  .refine((chunk) => chunk.endMs > chunk.startMs, {
    message: "endMs must be greater than startMs",
    path: ["endMs"],
  });

export const AudioManifestSchema = z
  .object({
    id: z.string().min(1),
    scenarioId: z.string().min(1),
    audioRoot: z.string().min(1),
    language: z.string().min(2).max(16).default("en"),
    chunks: z.array(AudioManifestChunkSchema).min(1),
  })
  .strict()
  .refine(
    (manifest) => new Set(manifest.chunks.map((chunk) => chunk.id)).size === manifest.chunks.length,
    { message: "chunk ids must be unique", path: ["chunks"] },
  );

export type AudioManifest = z.infer<typeof AudioManifestSchema>;
export type AudioManifestChunk = z.infer<typeof AudioManifestChunkSchema>;

export type GroqAsrClientOptions = {
  apiKey?: string;
  baseURL?: string;
};

export type GroqTranscribeOptions = GroqAsrClientOptions & {
  manifestPath?: string;
  manifest?: AudioManifest;
  model?: string;
  prompt?: string;
  temperature?: number;
  client?: OpenAI;
};

export type GroqAsrStreamOptions = GroqTranscribeOptions & {
  signal?: AbortSignal;
};

const resolveFromRepo = (candidate: string) =>
  path.isAbsolute(candidate) ? candidate : path.join(repoRoot, candidate);

const requireGroqApiKey = (apiKey: string) => {
  if (!apiKey || apiKey === "replace_me") {
    throw new Error("GROQ_API_KEY is required for live ASR transcription.");
  }
};

const readJson = async (filePath: string): Promise<unknown> => {
  const raw = await readFile(filePath, "utf8");
  return JSON.parse(raw) as unknown;
};

const assertReadableFile = async (filePath: string) => {
  const info = await stat(filePath);
  if (!info.isFile()) {
    throw new Error(`Audio manifest chunk is not a file: ${filePath}`);
  }
};

const transcriptionText = (response: unknown) => {
  const parsed = z.object({ text: z.string() }).passthrough().parse(response);
  return parsed.text.trim();
};

const throwIfAborted = (signal: AbortSignal | undefined) => {
  if (signal?.aborted) {
    throw new Error("ASR transcription aborted.");
  }
};

export const loadAudioManifest = async (manifestPath = defaultManifestPath): Promise<AudioManifest> => {
  const parsed = AudioManifestSchema.parse(await readJson(manifestPath));
  return {
    ...parsed,
    chunks: [...parsed.chunks].sort((left, right) => left.startMs - right.startMs),
  };
};

export const resolveChunkAudioPath = (manifest: AudioManifest, chunk: AudioManifestChunk) => {
  if (path.isAbsolute(chunk.file)) {
    return chunk.file;
  }

  return path.join(resolveFromRepo(manifest.audioRoot), chunk.file);
};

export const createGroqAsrClient = (options: GroqAsrClientOptions = {}) => {
  const apiKey = options.apiKey ?? env.GROQ_API_KEY;
  requireGroqApiKey(apiKey);

  return new OpenAI({
    apiKey,
    baseURL: options.baseURL ?? env.GROQ_BASE_URL,
  });
};

export const transcribeGroqChunk = async (
  manifest: AudioManifest,
  chunk: AudioManifestChunk,
  options: GroqTranscribeOptions = {},
): Promise<TranscriptChunk> => {
  const audioPath = resolveChunkAudioPath(manifest, chunk);
  await assertReadableFile(audioPath);

  const client = options.client ?? createGroqAsrClient(options);
  const response = await client.audio.transcriptions.create({
    file: createReadStream(audioPath),
    model: options.model ?? env.GROQ_ASR_MODEL,
    language: manifest.language,
    prompt: options.prompt,
    response_format: "json",
    temperature: options.temperature ?? 0,
  });

  return TranscriptChunkSchema.parse({
    id: chunk.id,
    speaker: chunk.speaker,
    text: transcriptionText(response),
    startMs: chunk.startMs,
    endMs: chunk.endMs,
    isFinal: true,
    source: "groq",
  });
};

export async function* streamGroqAsrChunks(
  options: GroqAsrStreamOptions = {},
): AsyncGenerator<TranscriptChunk> {
  const manifest = options.manifest ?? (await loadAudioManifest(options.manifestPath));

  for (const chunk of manifest.chunks) {
    throwIfAborted(options.signal);
    yield await transcribeGroqChunk(manifest, chunk, options);
  }
}
