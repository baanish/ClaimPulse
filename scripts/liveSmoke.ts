import assert from "node:assert/strict";

import { env } from "../server/env.ts";
import { streamGroqAsrChunks } from "../server/asr/groqStream.ts";
import { runDuel } from "../server/verify/runDuel.ts";
import { buildFixtureVerifyRequest } from "../server/verify/replayVerify.ts";

const isConfigured = (value: string) => value.trim().length > 0 && value.trim() !== "replace_me";

const requireGroq = process.env.REQUIRE_GROQ === "1";

assert.ok(isConfigured(env.CEREBRAS_API_KEY), "CEREBRAS_API_KEY must be configured for live smoke");
if (env.FOIL_PROVIDER === "google") {
  assert.ok(isConfigured(env.GOOGLE_API_KEY), "GOOGLE_API_KEY must be configured when FOIL_PROVIDER=google");
} else {
  assert.ok(isConfigured(env.TOGETHER_API_KEY), "TOGETHER_API_KEY must be configured when FOIL_PROVIDER=together");
}

const verifyRequest = {
  ...buildFixtureVerifyRequest(),
  requestId: `live-smoke-${Date.now()}`,
  mode: "live" as const,
};

const startedAt = performance.now();
const duel = await runDuel(verifyRequest);
const totalWallMs = Math.round(performance.now() - startedAt);

assert.equal(duel.replayed, false, "live smoke should run the live duel path");
assert.equal(duel.hero.status, "success", `hero should succeed, got ${duel.hero.status}: ${duel.hero.error ?? ""}`);
assert.ok(duel.hero.verdict, "hero verdict should exist");

const groqConfigured = isConfigured(env.GROQ_API_KEY);
let asr:
  | { status: "skipped_missing_key" }
  | { status: "success"; chunks: number; firstChunkMs: number }
  | { status: "error"; message: string };

if (!groqConfigured) {
  if (requireGroq) {
    throw new Error("GROQ_API_KEY must be configured when REQUIRE_GROQ=1");
  }
  asr = { status: "skipped_missing_key" };
} else {
  const asrStartedAt = performance.now();
  try {
    let chunks = 0;
    for await (const _chunk of streamGroqAsrChunks()) {
      chunks += 1;
      if (chunks >= 1 && process.env.ASR_ONE_CHUNK_ONLY !== "0") {
        break;
      }
    }
    asr = { status: "success", chunks, firstChunkMs: Math.round(performance.now() - asrStartedAt) };
  } catch (error) {
    asr = { status: "error", message: error instanceof Error ? error.message : "Unknown ASR error" };
    if (requireGroq) {
      throw error;
    }
  }
}

console.log(
  JSON.stringify(
    {
      ok: true,
      wallMs: totalWallMs,
      hero: {
        provider: duel.hero.providerName,
        model: duel.hero.model,
        status: duel.hero.status,
        totalMs: duel.hero.trace.totalMs,
        verdict: duel.hero.verdict?.label,
      },
      foil: {
        provider: duel.foil.providerName,
        model: duel.foil.model,
        status: duel.foil.status,
        totalMs: duel.foil.trace.totalMs,
        fallback: duel.foil.status === "replayed",
      },
      fasterMultiplier: duel.fasterMultiplier,
      asr,
    },
    null,
    2,
  ),
);
