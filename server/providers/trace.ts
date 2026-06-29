import type { LatencyStage, LatencyTrace } from "../schemas/shared.ts";

export type StageTiming = {
  startedAt: number;
  completedAt: number;
};

export const startTimer = () => performance.now();

export const elapsedMs = (startedAt: number) => Math.max(0, Math.round(performance.now() - startedAt));

export const errorToMessage = (error: unknown) =>
  error instanceof Error ? error.message : typeof error === "string" ? error : "Unknown error";

export const makeLatencyStage = (input: {
  stage: string;
  latencyMs: number;
  tokensIn?: number;
  tokensOut?: number;
  model: string;
  provider: string;
  success: boolean;
  error?: string | null;
}): LatencyStage => ({
  stage: input.stage,
  latencyMs: Math.max(0, Math.round(input.latencyMs)),
  tokensIn: input.tokensIn ?? 0,
  tokensOut: input.tokensOut ?? 0,
  model: input.model,
  provider: input.provider,
  success: input.success,
  error: input.error ?? null,
});

export const makeLatencyTrace = (input: {
  traceId: string;
  provider: string;
  model: string;
  startedAt: number;
  stages: LatencyStage[];
}): LatencyTrace => ({
  traceId: input.traceId,
  provider: input.provider,
  model: input.model,
  totalMs: elapsedMs(input.startedAt),
  stages: input.stages,
});

export const appendTraceStage = (trace: LatencyTrace, stage: LatencyStage): LatencyTrace => ({
  ...trace,
  totalMs: trace.totalMs + stage.latencyMs,
  stages: [...trace.stages, stage],
});
