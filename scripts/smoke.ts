import assert from "node:assert/strict";

import { VerifyDuelResponseSchema } from "../server/schemas/shared.ts";
import { loadReplay } from "../server/replay/replayStore.ts";
import { runDuel } from "../server/verify/runDuel.ts";
import { searchLocalEvidence } from "../server/evidence/localSearch.ts";
import { buildFixtureVerifyRequest } from "../server/verify/replayVerify.ts";
import { startAsrSse, startReplayTranscriptStream } from "../src/api/sse.ts";
import { demoTranscriptChunks } from "../src/demo/demoScript.ts";
import {
  DEMO_CLIP_PAUSE_MS,
  DEMO_FIRST_CLIP_LEAD_MS,
  chunksForClipRange,
  demoAudioClips,
  demoRecordingConfig,
} from "../src/demo/demoTimeline.ts";

type BrowserishGlobal = {
  EventSource?: EventSourceLikeConstructor;
};

type EventSourceLikeConstructor = new (url: string) => {
  close: () => void;
  onerror: null | (() => void);
  onmessage: null | ((event: MessageEvent<string>) => void);
  onopen: null | (() => void);
  addEventListener: () => void;
};

const replay = await loadReplay("hero-run");
const parsedReplay = VerifyDuelResponseSchema.parse(replay);

assert.equal(parsedReplay.hero.status, "success");
assert.ok(parsedReplay.hero.verdict, "hero verdict should exist");
assert.equal(parsedReplay.hero.verdict.label, "MISLEADING");
assert.ok(parsedReplay.fasterMultiplier > 1, "hero should be faster than foil");
assert.equal(demoAudioClips.length, 4, "demo should use the four real voice clips");
assert.equal(demoAudioClips[1]?.verifyAfter, "speed", "second clip should trigger speed verification");
assert.equal(demoAudioClips[3]?.verifyAfter, "cost", "fourth clip should trigger cost verification");
assert.equal(DEMO_FIRST_CLIP_LEAD_MS, 500, "first clip should lead by 0.5s before demo automation starts");
assert.equal(DEMO_CLIP_PAUSE_MS, 200, "audio clips should be separated by 0.2s");
assert.equal(demoRecordingConfig.foil.providerName, "Google AI Studio");
assert.equal(demoRecordingConfig.hero.providerName, "Cerebras");
assert.equal(demoRecordingConfig.foil.laneLabel, "Google AI Studio Gemma 4");
assert.equal(demoRecordingConfig.hero.laneLabel, "Cerebras Gemma 4");

assert.deepEqual(
  chunksForClipRange(demoTranscriptChunks, ["clip-001", "clip-002"], 0).map((chunk) => chunk.id),
  ["asr-001", "asr-002"],
  "first verify should send only clips heard since demo start",
);
assert.deepEqual(
  chunksForClipRange(demoTranscriptChunks, ["clip-001", "clip-002", "clip-003", "clip-004"], 2).map((chunk) => chunk.id),
  ["asr-003", "asr-004"],
  "second verify should send only clips heard since first verification",
);

const speedResults = searchLocalEvidence("BenchBot Arbor Labs Cerebras Google AI Studio 2.5x faster speedup 2.50x", 3);
assert.ok(
  speedResults.some((result) => result.author === "BenchBot" && result.text.includes("speedup = 2.50x")),
  "speed query should surface BenchBot's 2.50x report in top 3",
);

const costResults = searchLocalEvidence("actual cost delta closer to 5x 1.5x estimate FinOps retries", 3);
assert.ok(
  costResults.some((result) => result.author !== "Mike" && result.author !== "Evan" && result.text.includes("closer to 5x")),
  "cost query should surface independent 5x cost evidence in top 3",
);

const browserishGlobal = globalThis as unknown as BrowserishGlobal;
const previousEventSource = browserishGlobal.EventSource;
let constructedEventSource = false;
const cannedReplayChunks: string[] = [];
const demoReplayChunks: string[] = [];

browserishGlobal.EventSource = class {
  onerror: null | (() => void) = null;
  onmessage: null | ((event: MessageEvent<string>) => void) = null;
  onopen: null | (() => void) = null;

  constructor(_url: string) {
    constructedEventSource = true;
  }

  addEventListener() {
    constructedEventSource = true;
  }

  close() {}
};
const cannedReplayController = startReplayTranscriptStream({
  scenarioId: "claimpulse-gemma-benchmark",
  mode: "replay",
  replayChunks: demoTranscriptChunks.slice(0, 1),
  replayIntervalMs: 1,
  onChunk: (chunk) => cannedReplayChunks.push(chunk.text),
});
await new Promise((resolve) => setTimeout(resolve, 15));
cannedReplayController.close();

assert.deepEqual(cannedReplayChunks, [demoTranscriptChunks[0]?.text], "canned test replay should emit fixture text");

const demoReplayController = startAsrSse({
  scenarioId: "claimpulse-gemma-benchmark",
  mode: "replay",
  replayChunks: demoTranscriptChunks.slice(0, 1),
  replayIntervalMs: 1,
  onChunk: (chunk) => demoReplayChunks.push(chunk.text),
});
await new Promise((resolve) => setTimeout(resolve, 15));
demoReplayController.close();
browserishGlobal.EventSource = previousEventSource;

assert.equal(constructedEventSource, true, "demo replay mode should open the recorded ASR stream");
assert.deepEqual(demoReplayChunks, [], "demo replay mode should not emit local canned transcript chunks");

const fixtureRequest = buildFixtureVerifyRequest();
const speedOnlyRequest = {
  ...fixtureRequest,
  requestId: "fixture-benchmark-speed-001",
  transcriptWindow: fixtureRequest.transcriptWindow.slice(0, 2),
};
const replayedSpeedDuel = await runDuel(speedOnlyRequest);
const parsedSpeedDuel = VerifyDuelResponseSchema.parse(replayedSpeedDuel);

assert.equal(parsedSpeedDuel.replayed, true);
assert.ok(parsedSpeedDuel.hero.verdict, "speed replay verify should return a hero verdict");
assert.equal(parsedSpeedDuel.hero.verdict.label, "SUPPORTED");
assert.ok(
  parsedSpeedDuel.hero.verdict.evidence.some((item) => item.author === "BenchBot" && item.stance === "supports"),
  "speed replay should cite the BenchBot run report as supporting evidence",
);

const replayedDuel = await runDuel(fixtureRequest);
const parsedDuel = VerifyDuelResponseSchema.parse(replayedDuel);

assert.equal(parsedDuel.replayed, true);
assert.ok(parsedDuel.hero.verdict, "replay verify should return a hero verdict");
assert.equal(parsedDuel.hero.verdict.label, "MISLEADING");

console.log(
  JSON.stringify(
    {
      ok: true,
      hero: parsedDuel.hero.providerLabel,
      verdict: parsedDuel.hero.verdict.label,
      firstVerdict: parsedSpeedDuel.hero.verdict.label,
      fasterMultiplier: parsedDuel.fasterMultiplier,
      evidenceHits: speedResults.length + costResults.length,
    },
    null,
    2,
  ),
);
