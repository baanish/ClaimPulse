import type { EvidenceResult } from "../schemas/shared.ts";

export function isExaConfigured(): boolean {
  return Boolean(process.env.EXA_API_KEY);
}

export async function searchOptionalExa(_query: string, _maxResults = 5): Promise<EvidenceResult[]> {
  return [];
}
