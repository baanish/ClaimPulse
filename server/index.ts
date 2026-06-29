import cors from "cors";
import express from "express";

import { streamGroqAsrChunks } from "./asr/groqStream.ts";
import { formatSseEvent, saveReplayAsrRun, streamReplayAsrSseFrames } from "./asr/replayAsr.ts";
import type { TranscriptChunk } from "./schemas/shared.ts";
import { env } from "./env.ts";
import { loadReplay, saveReplay } from "./replay/replayStore.ts";
import { replayIdForVerifyRequest } from "./replay/replaySelector.ts";
import { VerifyDuelResponseSchema, VerifyRequestSchema } from "./schemas/shared.ts";
import { getDuelProviderConfigs } from "./providers/providerConfig.ts";
import { runDuel } from "./verify/runDuel.ts";
import { runProviderPipeline } from "./verify/runPipeline.ts";

const app = express();

app.use(cors({ origin: env.CLIENT_ORIGIN }));
app.use(express.json({ limit: "8mb" }));

app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});

app.get("/api/asr/stream", async (req, res) => {
  const mode =
    req.query.mode === "live" || req.query.mode === "replay"
      ? req.query.mode
      : env.ASR_MODE === "live"
        ? "live"
        : "replay";
  const controller = new AbortController();
  req.on("close", () => controller.abort());

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();

  try {
    if (mode === "live") {
      const liveChunks: TranscriptChunk[] = [];
      for await (const chunk of streamGroqAsrChunks({ signal: controller.signal })) {
        liveChunks.push(chunk);
        res.write(formatSseEvent("transcript", chunk));
      }
      res.write(formatSseEvent("done", { ok: true }));
      if (env.RECORD_RUN) {
        await saveReplayAsrRun(liveChunks);
      }
    } else {
      for await (const frame of streamReplayAsrSseFrames({ signal: controller.signal })) {
        res.write(frame.frame);
      }
    }
  } catch (error) {
    if (!controller.signal.aborted) {
      res.write(
        formatSseEvent("error", {
          message: error instanceof Error ? error.message : "ASR stream failed",
        }),
      );
    }
  } finally {
    res.end();
  }
});

app.post("/api/verify", async (req, res) => {
  try {
    const verifyRequest = VerifyRequestSchema.parse(req.body);
    const duel = await runDuel(verifyRequest);
    res.json(duel.hero);
  } catch (error) {
    res.status(400).json({
      error: error instanceof Error ? error.message : "Verification failed",
    });
  }
});

app.post("/api/verify-duel", async (req, res) => {
  try {
    const verifyRequest = VerifyRequestSchema.parse(req.body);
    res.json(await runDuel(verifyRequest));
  } catch (error) {
    res.status(400).json({
      error: error instanceof Error ? error.message : "Verification duel failed",
    });
  }
});

app.post("/api/verify-provider/:role", async (req, res) => {
  try {
    const role = req.params.role;
    if (role !== "hero" && role !== "foil") {
      res.status(404).json({ error: "Unknown provider role" });
      return;
    }

    const verifyRequest = VerifyRequestSchema.parse(req.body);
    if (verifyRequest.mode === "replay") {
      const replay = await loadReplay(replayIdForVerifyRequest(verifyRequest, env.REPLAY_ID));
      res.json(replay[role]);
      return;
    }

    const providers = getDuelProviderConfigs();
    res.json(
      await runProviderPipeline(verifyRequest, providers[role], {
        fallbackOnProviderError: true,
        includeFailedFallbackStages: false,
        useProviderSearchAgents: role !== "foil",
      }),
    );
  } catch (error) {
    res.status(400).json({
      error: error instanceof Error ? error.message : "Provider verification failed",
    });
  }
});

app.get("/api/replay/:id", async (req, res) => {
  try {
    res.json(await loadReplay(req.params.id));
  } catch (error) {
    res.status(404).json({
      error: error instanceof Error ? error.message : "Replay not found",
    });
  }
});

app.post("/api/replay/save", async (req, res) => {
  try {
    const replay = VerifyDuelResponseSchema.parse(req.body);
    await saveReplay(replay.requestId, replay);
    res.json({ ok: true, id: replay.requestId });
  } catch (error) {
    res.status(400).json({
      error: error instanceof Error ? error.message : "Replay save failed",
    });
  }
});

app.listen(env.PORT, () => {
  console.log(`[claimpulse] server listening on http://localhost:${env.PORT}`);
});
