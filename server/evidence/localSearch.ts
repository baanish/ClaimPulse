import type { ChatEvidenceMessage } from "../schemas/shared.ts";
import { loadEvidence } from "./loadEvidence.ts";

const CHANNEL_HINTS: Record<string, readonly string[]> = {
  "#ai-platform": ["ai", "model", "provider", "latency", "queue"],
  "#benchmark-runs": ["benchmark", "run", "speedup", "faster", "cerebras", "google", "studio", "lane"],
  "#claims-ops": ["claim", "claims", "leakage", "reduction", "denial", "appeal", "payer"],
  "#compliance": ["soc", "security", "compliance", "audit", "access", "legal"],
  "#demo-prep": ["demo", "slide", "replay", "rollout", "customer", "talk", "track"],
  "#eng-claims": ["eng", "engineering", "evidence", "fixture", "policy", "observability"],
  "#infra-costs": ["cost", "finops", "pricing", "invoice", "estimate", "retry"],
  "#legal-compliance": ["soc", "legal", "compliance", "signed", "evidence"],
  "#northstar-launch": ["northstar", "launch", "contract", "customer"],
  "#provider-ops": ["provider", "ops", "retries", "google", "studio", "lane", "cerebras", "cost"],
  "#security": ["security", "access", "sandbox", "attestation"],
  "#voice-lab": ["asr", "voice", "speaker", "transcript"],
};

type ScoredEvidence = {
  message: ChatEvidenceMessage;
  score: number;
  index: number;
};

function normalize(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9%#]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function tokenize(value: string): string[] {
  return normalize(value)
    .split(" ")
    .filter(Boolean);
}

function buildSearchableText(message: ChatEvidenceMessage): string {
  return normalize([message.channel, message.author, message.role, message.text, ...message.tags].join(" "));
}

function tagMatchesQuery(tag: string, normalizedQuery: string, queryTokens: Set<string>): boolean {
  const normalizedTag = normalize(tag);

  if (normalizedTag.length === 0) {
    return false;
  }

  if (normalizedQuery.includes(normalizedTag)) {
    return true;
  }

  return tokenize(normalizedTag).some((token) => token.length > 3 && queryTokens.has(token));
}

function channelHintMatchesQuery(channel: string, queryTokens: Set<string>): boolean {
  const channelTokens = tokenize(channel.replace(/^#/, ""));
  const hints = CHANNEL_HINTS[channel] ?? [];

  return [...channelTokens, ...hints].some((hint) => {
    const normalizedHint = normalize(hint);
    return normalizedHint.length > 3 && queryTokens.has(normalizedHint);
  });
}

function scoreEvidence(message: ChatEvidenceMessage, query: string): number {
  const normalizedQuery = normalize(query);

  if (!normalizedQuery) {
    return 0;
  }

  const queryTokens = new Set(tokenize(query));
  const searchableText = buildSearchableText(message);
  let score = 0;

  if (searchableText.includes(normalizedQuery)) {
    score += 3;
  }

  for (const tag of message.tags) {
    if (tagMatchesQuery(tag, normalizedQuery, queryTokens)) {
      score += 2;
    }
  }

  for (const token of queryTokens) {
    if (token.length > 3 && searchableText.includes(token)) {
      score += 1;
    }
  }

  if (channelHintMatchesQuery(message.channel, queryTokens)) {
    score += 2;
  }

  return score;
}

export function searchLocalEvidence(query: string, maxResults = 8): ChatEvidenceMessage[] {
  if (maxResults <= 0) {
    return [];
  }

  return loadEvidence()
    .map((message, index): ScoredEvidence => ({ message, score: scoreEvidence(message, query), index }))
    .filter((result) => result.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, maxResults)
    .map((result) => result.message);
}

export const scoreLocalEvidenceForTests = scoreEvidence;
