import type { TranscriptChunk } from "../schemas/shared.ts";

export type DemoVerifyFocus = "speed" | "cost";
export type DemoRecordingRole = "hero" | "foil";

export type DemoAudioClip = {
  id: string;
  chunkId: string;
  src: string;
  durationMs: number;
  speaker: "Mike" | "Evan";
  verifyAfter?: DemoVerifyFocus;
};

export const DEMO_CLIP_PAUSE_MS = 200;
export const DEMO_RECORDING_CLIP_PAUSE_MS = 200;
export const DEMO_FIRST_CLIP_LEAD_MS = 500;
export const DEMO_HOLD_AFTER_VERIFY_MS = 2000;
export const DEMO_RECORDING_PREROLL_MS = 10_000;

export const demoAudioClips: DemoAudioClip[] = [
  {
    id: "clip-001",
    chunkId: "asr-001",
    src: "/assets/audio/demo-current/001.wav?v=fast-20260629",
    durationMs: 7_061,
    speaker: "Mike",
  },
  {
    id: "clip-002",
    chunkId: "asr-002",
    src: "/assets/audio/demo-current/002.wav?v=fast-20260629",
    durationMs: 7_957,
    speaker: "Evan",
    verifyAfter: "speed",
  },
  {
    id: "clip-003",
    chunkId: "asr-003",
    src: "/assets/audio/demo-current/003.wav?v=fast-20260629",
    durationMs: 10_709,
    speaker: "Mike",
  },
  {
    id: "clip-004",
    chunkId: "asr-004",
    src: "/assets/audio/demo-current/004.wav?v=fast-20260629",
    durationMs: 5_952,
    speaker: "Evan",
    verifyAfter: "cost",
  },
];

export const demoRecordingConfig = {
  hero: {
    providerName: "Cerebras",
    laneLabel: "Cerebras Gemma 4",
  },
  foil: {
    providerName: "Google AI Studio",
    laneLabel: "Google AI Studio Gemma 4",
  },
} satisfies Record<
  DemoRecordingRole,
  {
    providerName: string;
    laneLabel: string;
  }
>;

export const chunksForClipRange = (
  chunks: TranscriptChunk[],
  playedClipIds: readonly string[],
  previousVerifyClipIndex: number,
) => {
  const chunkIds = demoAudioClips
    .slice(previousVerifyClipIndex, playedClipIds.length)
    .map((clip) => clip.chunkId);
  const chunkIdSet = new Set(chunkIds);

  return chunks.filter((chunk) => chunkIdSet.has(chunk.id));
};
