import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { ChatEvidenceMessageSchema, type ChatEvidenceMessage } from "../schemas/shared.ts";

const evidenceUrl = new URL("../../data/evidence.generated.json", import.meta.url);

let cachedEvidence: ChatEvidenceMessage[] | null = null;

export function loadEvidence(): ChatEvidenceMessage[] {
  if (cachedEvidence) {
    return cachedEvidence;
  }

  const raw = readFileSync(fileURLToPath(evidenceUrl), "utf8");
  const parsed = JSON.parse(raw) as unknown;
  cachedEvidence = ChatEvidenceMessageSchema.array().parse(parsed);
  return cachedEvidence;
}

export function clearEvidenceCacheForTests(): void {
  cachedEvidence = null;
}
