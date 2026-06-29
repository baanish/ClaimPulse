import type { SlideImage, TranscriptChunk, VerifyRequest } from "../schemas/shared.ts";

export const buildFixtureTranscriptWindow = (): TranscriptChunk[] => [
  {
    id: "fixture_chunk_001",
    speaker: "Mike",
    text: "Evan, is the Cerebras run actually faster?",
    startMs: 0,
    endMs: 7_061,
    isFinal: true,
    source: "replay",
  },
  {
    id: "fixture_chunk_002",
    speaker: "Evan",
    text: "Yes, the latest run came back about 2.5x faster.",
    startMs: 7_061,
    endMs: 15_018,
    isFinal: true,
    source: "replay",
  },
  {
    id: "fixture_chunk_003",
    speaker: "Mike",
    text: "And how much more expensive is the Google lane?",
    startMs: 15_018,
    endMs: 25_727,
    isFinal: true,
    source: "replay",
  },
  {
    id: "fixture_chunk_004",
    speaker: "Evan",
    text: "It should only be about 1.5x the cost.",
    startMs: 25_727,
    endMs: 31_679,
    isFinal: true,
    source: "replay",
  },
];

export const buildFixtureSlideImage = (): SlideImage => ({
  slideId: "claimpulse-gemma-benchmark-slide",
  mimeType: "image/png",
  dataUrl:
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGOSHzRgAAAAABJRU5ErkJggg==",
  capturedAtMs: 7_200,
});

export const buildFixtureVerifyRequest = (): VerifyRequest => ({
  requestId: "fixture-benchmark-cost-001",
  scenarioId: "claimpulse-gemma-benchmark",
  verifyClickedAtMs: 32_000,
  transcriptWindow: buildFixtureTranscriptWindow(),
  slideImage: buildFixtureSlideImage(),
  mode: "replay",
});
