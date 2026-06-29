import { z } from "zod";

const asRecord = (value: unknown): Record<string, unknown> | null =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;

const readKey = (record: Record<string, unknown>, camelKey: string, snakeKey?: string) =>
  record[camelKey] ?? (snakeKey ? record[snakeKey] : undefined);

const stableIdFrom = (prefix: string, value: unknown) => {
  const source = typeof value === "string" && value.trim().length > 0 ? value : prefix;
  const normalized = source
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 48);
  return `${prefix}_${normalized || "item"}`;
};

const normalizeClaimType = (value: unknown) => {
  if (typeof value !== "string") {
    return value;
  }

  const normalized = value.toLowerCase().replace(/[^a-z]+/g, "_");
  if (normalized.includes("metric")) {
    return "metric";
  }
  if (normalized.includes("status")) {
    return "status";
  }
  if (normalized.includes("deadline")) {
    return "deadline";
  }
  if (normalized.includes("owner")) {
    return "ownership";
  }
  if (normalized.includes("compliance") || normalized.includes("soc")) {
    return "compliance";
  }
  return normalized === "other" ? "other" : value;
};

const inferClaimType = (claimText: unknown) => {
  if (typeof claimText !== "string") {
    return claimText;
  }

  const normalized = claimText.toLowerCase();
  if (normalized.includes("soc 2") || normalized.includes("compliance") || normalized.includes("legal sign-off")) {
    return "compliance";
  }
  if (/\d/.test(normalized) || normalized.includes("%") || normalized.includes("target")) {
    return "metric";
  }
  return "other";
};

const normalizeLane = (value: unknown) => {
  if (typeof value !== "string") {
    return value;
  }

  const normalized = value.toLowerCase().replace(/[^a-z]+/g, "_");
  if (normalized.includes("chat")) {
    return "chat_logs";
  }
  if (normalized.includes("slide")) {
    return "slide_context";
  }
  if (normalized.includes("web")) {
    return "web";
  }
  return value;
};

const normalizeStance = (value: unknown) => {
  if (typeof value !== "string") {
    return value;
  }

  const normalized = value.toLowerCase();
  if (normalized.includes("contradict")) {
    return "contradicts";
  }
  if (normalized.includes("support")) {
    return "supports";
  }
  if (normalized.includes("irrelevant")) {
    return "irrelevant";
  }
  return "context";
};

const normalizeVerdictLabel = (value: unknown) => {
  if (typeof value !== "string") {
    return value;
  }

  const normalized = value.toLowerCase().replace(/[^a-z]+/g, "_");
  if (normalized.includes("contradict")) {
    return "CONTRADICTED";
  }
  if (normalized.includes("mislead")) {
    return "MISLEADING";
  }
  if (normalized.includes("insufficient")) {
    return "INSUFFICIENT_EVIDENCE";
  }
  if (normalized.includes("support")) {
    return "SUPPORTED";
  }
  return value;
};

const normalizeStringArray = (value: unknown) => {
  if (Array.isArray(value)) {
    return value;
  }
  if (typeof value === "string" && value.trim().length > 0) {
    return [value];
  }
  return [];
};

const normalizeSearchJob = (value: unknown, index: number) => {
  const record = asRecord(value);
  if (!record) {
    return value;
  }

  const lane = normalizeLane(readKey(record, "lane") ?? readKey(record, "type") ?? readKey(record, "source"));
  const query = readKey(record, "query");

  return {
    id: readKey(record, "id") ?? stableIdFrom(`job_${index + 1}`, query),
    lane,
    query,
    rationale: readKey(record, "rationale") ?? "Provider generated search job.",
    priority: readKey(record, "priority") ?? index + 1,
    maxResults: readKey(record, "maxResults", "max_results") ?? 4,
    timeoutMs: readKey(record, "timeoutMs", "timeout_ms") ?? 10000,
  };
};

const normalizeExtractedClaim = (value: unknown) => {
  const root = asRecord(value);
  if (!root) {
    return value;
  }

  const claim = asRecord(root.claim) ?? root;
  const searchJobs = readKey(root, "searchJobs", "search_jobs") ?? readKey(claim, "searchJobs", "search_jobs");
  const slideFacts = readKey(root, "slideFacts", "slide_facts") ?? readKey(claim, "slideFacts", "slide_facts");
  const claimText = readKey(claim, "claim") ?? readKey(claim, "text") ?? readKey(claim, "statement");
  const normalizedClaim =
    readKey(claim, "normalizedClaim", "normalized_claim") ??
    readKey(root, "normalizedClaim", "normalized_claim") ??
    claimText;
  const claimType = normalizeClaimType(
    readKey(claim, "claimType", "claim_type") ?? readKey(root, "claimType", "claim_type") ?? inferClaimType(normalizedClaim),
  );

  return {
    id: readKey(claim, "id") ?? readKey(root, "id") ?? stableIdFrom("claim", normalizedClaim),
    speaker: readKey(claim, "speaker") ?? readKey(root, "speaker") ?? "Unknown speaker",
    quote: readKey(claim, "quote") ?? readKey(root, "quote") ?? claimText,
    normalizedClaim,
    claimType,
    timeScope: readKey(claim, "timeScope", "time_scope") ?? readKey(root, "timeScope", "time_scope") ?? "unspecified",
    entities: readKey(claim, "entities") ?? readKey(root, "entities") ?? [],
    slideFacts: slideFacts ?? [],
    searchJobs: Array.isArray(searchJobs) ? searchJobs.map(normalizeSearchJob) : searchJobs,
  };
};

const normalizeEvidenceResult = (value: unknown, index = 0) => {
  if (typeof value === "string") {
    return {
      id: stableIdFrom(`provider_evidence_${index + 1}`, value),
      jobId: "provider_verdict",
      sourceType: "none",
      title: "Provider evidence note",
      author: "Provider",
      channel: "verdict",
      timestamp: "provided",
      quote: value,
      url: null,
      relevanceScore: 1,
      stance: "context",
      reasoning: value,
    };
  }

  const record = asRecord(value);
  if (!record) {
    return value;
  }

  const quote = readKey(record, "quote") ?? readKey(record, "text") ?? readKey(record, "summary") ?? "";

  return {
    id: readKey(record, "id") ?? stableIdFrom(`provider_evidence_${index + 1}`, quote),
    jobId: readKey(record, "jobId", "job_id") ?? "provider_verdict",
    sourceType: readKey(record, "sourceType", "source_type") ?? "none",
    title: readKey(record, "title") ?? "Provider evidence note",
    author: readKey(record, "author") ?? "Provider",
    channel: readKey(record, "channel") ?? "verdict",
    timestamp: readKey(record, "timestamp") ?? "provided",
    quote,
    url: readKey(record, "url") ?? null,
    relevanceScore: readKey(record, "relevanceScore", "relevance_score") ?? 1,
    stance: normalizeStance(readKey(record, "stance") ?? "context"),
    reasoning: readKey(record, "reasoning") ?? quote,
  };
};

const normalizeVerdict = (value: unknown) => {
  const record = asRecord(value);
  if (!record) {
    return value;
  }

  const evidence = readKey(record, "evidence");
  const because = readKey(record, "because") ?? readKey(record, "reasoning") ?? readKey(record, "reasons");
  const caveats = readKey(record, "caveats") ?? readKey(record, "limitations");

  return {
    label: normalizeVerdictLabel(readKey(record, "label") ?? readKey(record, "verdict")),
    confidence: readKey(record, "confidence") ?? 0.75,
    claim: readKey(record, "claim") ?? "",
    oneLine: readKey(record, "oneLine", "one_line") ?? readKey(record, "summary") ?? "",
    because: normalizeStringArray(because),
    evidence: Array.isArray(evidence) ? evidence.map(normalizeEvidenceResult) : [],
    caveats: normalizeStringArray(caveats),
    recommendedFollowup:
      readKey(record, "recommendedFollowup", "recommended_followup") ??
      readKey(record, "followup") ??
      "Review the cited evidence before sharing externally.",
  };
};

export const TranscriptChunkSchema = z
  .object({
    id: z.string(),
    speaker: z.string(),
    text: z.string(),
    startMs: z.number(),
    endMs: z.number(),
    isFinal: z.boolean(),
    source: z.enum(["groq", "replay", "manual"]),
  })
  .strict();

export type TranscriptChunk = z.infer<typeof TranscriptChunkSchema>;

export const SlideImageSchema = z
  .object({
    slideId: z.string(),
    mimeType: z.enum(["image/png", "image/jpeg", "image/webp"]),
    dataUrl: z.string(),
    capturedAtMs: z.number(),
  })
  .strict();

export type SlideImage = z.infer<typeof SlideImageSchema>;

export const VerifyRequestSchema = z
  .object({
    requestId: z.string(),
    scenarioId: z.string(),
    verifyClickedAtMs: z.number(),
    transcriptWindow: z.array(TranscriptChunkSchema),
    slideImage: SlideImageSchema,
    mode: z.enum(["live", "record", "replay"]),
  })
  .strict();

export type VerifyRequest = z.infer<typeof VerifyRequestSchema>;

export const AgentSearchJobSchema = z
  .object({
    id: z.string(),
    lane: z.enum(["chat_logs", "slide_context", "web"]),
    query: z.string(),
    rationale: z.string(),
    priority: z.number(),
    maxResults: z.number(),
    timeoutMs: z.number(),
  })
  .strict();

export type AgentSearchJob = z.infer<typeof AgentSearchJobSchema>;

export const ExtractedClaimSchema = z.preprocess(
  normalizeExtractedClaim,
  z.object({
    id: z.string(),
    speaker: z.string(),
    quote: z.string(),
    normalizedClaim: z.string(),
    claimType: z.enum(["metric", "status", "deadline", "ownership", "compliance", "other"]),
    timeScope: z.string(),
    entities: z.array(z.string()),
    slideFacts: z.array(z.string()),
    searchJobs: z.array(AgentSearchJobSchema),
  }).strict(),
);

export type ExtractedClaim = z.infer<typeof ExtractedClaimSchema>;

export const EvidenceResultSchema = z.preprocess(
  (value) => normalizeEvidenceResult(value),
  z.object({
    id: z.string(),
    jobId: z.string(),
    sourceType: z.enum(["chat_log", "slide", "web", "none"]),
    title: z.string(),
    author: z.string(),
    channel: z.string(),
    timestamp: z.string(),
    quote: z.string(),
    url: z.string().nullable(),
    relevanceScore: z.number(),
    stance: z.enum(["supports", "contradicts", "context", "irrelevant"]),
    reasoning: z.string(),
  }).strict(),
);

export type EvidenceResult = z.infer<typeof EvidenceResultSchema>;

export const LatencyStageSchema = z
  .object({
    stage: z.string(),
    latencyMs: z.number(),
    tokensIn: z.number(),
    tokensOut: z.number(),
    model: z.string(),
    provider: z.string(),
    success: z.boolean(),
    error: z.string().nullable(),
  })
  .strict();

export type LatencyStage = z.infer<typeof LatencyStageSchema>;

export const LatencyTraceSchema = z
  .object({
    traceId: z.string(),
    provider: z.string(),
    model: z.string(),
    totalMs: z.number(),
    stages: z.array(LatencyStageSchema),
  })
  .strict();

export type LatencyTrace = z.infer<typeof LatencyTraceSchema>;

export const VerdictSchema = z.preprocess(
  normalizeVerdict,
  z.object({
    label: z.enum(["SUPPORTED", "CONTRADICTED", "MISLEADING", "INSUFFICIENT_EVIDENCE"]),
    confidence: z.number(),
    claim: z.string(),
    oneLine: z.string(),
    because: z.array(z.string()),
    evidence: z.array(EvidenceResultSchema),
    caveats: z.array(z.string()),
    recommendedFollowup: z.string(),
  }).strict(),
);

export type Verdict = z.infer<typeof VerdictSchema>;

export const ProviderRunSchema = z
  .object({
    providerRole: z.enum(["hero", "foil"]),
    providerName: z.string(),
    providerLabel: z.string(),
    model: z.string(),
    status: z.enum(["success", "error", "timeout", "replayed"]),
    verdict: VerdictSchema.nullable(),
    trace: LatencyTraceSchema,
    startedAtIso: z.string(),
    completedAtIso: z.string(),
    error: z.string().nullable(),
  })
  .strict();

export type ProviderRun = z.infer<typeof ProviderRunSchema>;

export const VerifyDuelResponseSchema = z
  .object({
    requestId: z.string(),
    replayed: z.boolean(),
    hero: ProviderRunSchema,
    foil: ProviderRunSchema,
    fasterMultiplier: z.number(),
    recap: z.string(),
  })
  .strict();

export type VerifyDuelResponse = z.infer<typeof VerifyDuelResponseSchema>;

export const SearchAgentOutputSchema = z
  .object({
    results: z.array(EvidenceResultSchema),
  })
  .strict();

export type SearchAgentOutput = z.infer<typeof SearchAgentOutputSchema>;

export const ChatEvidenceMessageSchema = z
  .object({
    id: z.string(),
    ts: z.string(),
    channel: z.string(),
    author: z.string(),
    role: z.string(),
    text: z.string(),
    tags: z.array(z.string()),
  })
  .strict();

export type ChatEvidenceMessage = z.infer<typeof ChatEvidenceMessageSchema>;
