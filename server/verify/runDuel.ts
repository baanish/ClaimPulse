import { env } from "../env.ts";
import { getDuelProviderConfigs } from "../providers/providerConfig.ts";
import { loadReplay, saveReplay } from "../replay/replayStore.ts";
import { replayIdForVerifyRequest } from "../replay/replaySelector.ts";
import type { ProviderRun, VerifyDuelResponse, VerifyRequest } from "../schemas/shared.ts";
import { VerifyDuelResponseSchema, VerifyRequestSchema } from "../schemas/shared.ts";
import { runProviderPipeline, type RunProviderPipelineOptions } from "./runPipeline.ts";

export type RunDuelOptions = RunProviderPipelineOptions & {
  replayId?: string;
};

const rounded = (value: number) => Math.round(value * 100) / 100;

const calculateFasterMultiplier = (hero: ProviderRun, foil: ProviderRun) => {
  const heroMs = Math.max(1, hero.trace.totalMs);
  const foilMs = Math.max(1, foil.trace.totalMs);
  return rounded(foilMs / heroMs);
};

const buildRecap = (hero: ProviderRun, foil: ProviderRun) => {
  if (hero.status === "success" && hero.verdict) {
    return `Hero ${hero.providerLabel} returned ${hero.verdict.label} in ${hero.trace.totalMs}ms; foil ${foil.providerLabel} took ${foil.trace.totalMs}ms.`;
  }

  if (hero.status !== "success" && foil.status === "success" && foil.verdict) {
    return `Hero ${hero.providerLabel} failed with ${hero.status}; foil ${foil.providerLabel} returned ${foil.verdict.label}.`;
  }

  return `Hero ${hero.providerLabel} finished with ${hero.status}; foil ${foil.providerLabel} finished with ${foil.status}.`;
};

const replayResponseForRequest = (request: VerifyRequest, replay: VerifyDuelResponse): VerifyDuelResponse => ({
  ...replay,
  requestId: request.requestId,
  replayed: true,
  hero: {
    ...replay.hero,
    status: replay.hero.status === "success" ? "replayed" : replay.hero.status,
  },
  foil: {
    ...replay.foil,
    status: replay.foil.status === "success" ? "replayed" : replay.foil.status,
  },
});

export const runDuel = async (
  rawRequest: VerifyRequest,
  options: RunDuelOptions = {},
): Promise<VerifyDuelResponse> => {
  const request = VerifyRequestSchema.parse(rawRequest);
  const defaultReplayId = options.replayId ?? env.REPLAY_ID;
  const replayId = replayIdForVerifyRequest(request, defaultReplayId);

  if (env.REPLAY_RUN || request.mode === "replay") {
    return replayResponseForRequest(request, await loadReplay(replayId));
  }

  const { hero: heroConfig, foil: foilConfig } = getDuelProviderConfigs();
  const replayFoil = async (reason: string): Promise<ProviderRun> => {
    const replay = await loadReplay(replayId);
    return {
      ...replay.foil,
      status: "replayed",
      error: reason,
    };
  };

  const [hero, initialFoil] = await Promise.all([
    runProviderPipeline(request, heroConfig, options),
    env.FOIL_MODE === "replay"
      ? replayFoil("Foil replay mode enabled for demo timing.")
      : runProviderPipeline(request, foilConfig, options),
  ]);
  let foil = initialFoil;

  if (hero.status === "success" && foil.status !== "success") {
    try {
      foil = await replayFoil(`Foil unavailable - replaying last valid foil trace. Live error: ${foil.error ?? foil.status}`);
    } catch {
      // Keep the live foil failure when no replay trace is available.
    }
  }

  const response: VerifyDuelResponse = {
    requestId: request.requestId,
    replayed: false,
    hero,
    foil,
    fasterMultiplier: calculateFasterMultiplier(hero, foil),
    recap: buildRecap(hero, foil),
  };

  const parsed = VerifyDuelResponseSchema.parse(response);
  if (env.RECORD_RUN || request.mode === "record") {
    await saveReplay(replayId, { ...parsed, replayed: true });
  }

  return parsed;
};
