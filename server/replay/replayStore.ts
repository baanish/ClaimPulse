import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { VerifyDuelResponseSchema, type VerifyDuelResponse } from "../schemas/shared.ts";

const replayDir = path.join(process.cwd(), "data", "replays");

const safeReplayId = (id: string) => {
  const normalized = id.trim();
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(normalized)) {
    throw new Error("Replay id must contain only letters, numbers, underscores, or hyphens.");
  }
  return normalized;
};

const replayPath = (id: string) => path.join(replayDir, `${safeReplayId(id)}.json`);

export async function loadReplay(id: string): Promise<VerifyDuelResponse> {
  const raw = await readFile(replayPath(id), "utf8");
  return VerifyDuelResponseSchema.parse(JSON.parse(raw));
}

export async function saveReplay(id: string, replay: VerifyDuelResponse): Promise<void> {
  await mkdir(replayDir, { recursive: true });
  const parsed = VerifyDuelResponseSchema.parse(replay);
  await writeFile(replayPath(id), `${JSON.stringify(parsed, null, 2)}\n`, "utf8");
}
