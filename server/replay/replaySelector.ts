import type { VerifyRequest } from "../schemas/shared.ts";

export const SPEED_REPLAY_ID = "speed-run";

const transcriptText = (request: VerifyRequest) =>
  request.transcriptWindow.map((chunk) => chunk.text).join(" ").toLowerCase();

export const isSpeedOnlyReplayRequest = (request: VerifyRequest) => {
  const text = transcriptText(request);
  const mentionsSpeed = text.includes("2.5x") || text.includes("faster") || text.includes("speedup");
  const mentionsCost = text.includes("cost") || text.includes("1.5x") || text.includes("expensive");

  return mentionsSpeed && !mentionsCost;
};

export const replayIdForVerifyRequest = (request: VerifyRequest, defaultReplayId: string) =>
  isSpeedOnlyReplayRequest(request) ? SPEED_REPLAY_ID : defaultReplayId;
