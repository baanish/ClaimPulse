import pLimit from "p-limit";

import { callJson } from "../providers/openaiCompatible.ts";
import type { ProviderConfig } from "../providers/providerConfig.ts";
import { hasProviderCredentials } from "../providers/providerConfig.ts";
import { errorToMessage, makeLatencyStage, makeLatencyTrace, startTimer } from "../providers/trace.ts";
import { searchLocalEvidence } from "../evidence/localSearch.ts";
import {
  type ChatEvidenceMessage,
  ExtractedClaimSchema,
  SearchAgentOutputSchema,
  VerdictSchema,
  type AgentSearchJob,
  type EvidenceResult,
  type ExtractedClaim,
  type LatencyStage,
  type ProviderRun,
  type SearchAgentOutput,
  type Verdict,
  type VerifyRequest,
} from "../schemas/shared.ts";
import {
  buildOrchestratorMessages,
  buildSearchAgentMessages,
  buildVerdictMessages,
} from "./prompts.ts";

export type LocalPrefilterInput = {
  request: VerifyRequest;
  claim: ExtractedClaim;
  provider: ProviderConfig;
};

export type LocalPrefilterHook = (
  input: LocalPrefilterInput,
) => EvidenceResult[] | Promise<EvidenceResult[]>;

export type RunProviderPipelineOptions = {
  localPrefilter?: LocalPrefilterHook;
  searchConcurrency?: number;
  fallbackOnProviderError?: boolean;
  useProviderSearchAgents?: boolean;
  includeFailedFallbackStages?: boolean;
};

type SearchAgentResult = {
  output: SearchAgentOutput;
  stage: LatencyStage;
};

const nowIso = () => new Date().toISOString();

const traceIdFor = (request: VerifyRequest, provider: ProviderConfig) =>
  `trace_${provider.name}_${request.requestId.replace(/[^A-Za-z0-9_-]/g, "_")}_${Date.now()}`;

const transcriptQuote = (request: VerifyRequest) => {
  const finalChunks = request.transcriptWindow.filter((chunk) => chunk.isFinal && chunk.text.trim());
  const fallbackChunks = request.transcriptWindow.filter((item) => item.text.trim());
  const benchmarkTurns = finalChunks.filter((chunk) => {
    const lower = chunk.text.toLowerCase();
    return chunk.speaker === "Evan" || lower.includes("faster") || lower.includes("speedup") || lower.includes("cost");
  });
  if (benchmarkTurns.length > 0) {
    return benchmarkTurns
      .slice(-2)
      .map((chunk) => chunk.text.trim())
      .join(" ");
  }
  const chunk = finalChunks.at(-1) ?? fallbackChunks.at(-1);
  return chunk?.text.trim() ?? "No spoken claim was captured.";
};

const transcriptSpeaker = (request: VerifyRequest) => {
  const finalChunks = request.transcriptWindow.filter((chunk) => chunk.isFinal && chunk.text.trim());
  const fallbackChunks = request.transcriptWindow.filter((item) => item.text.trim());
  const chunk = finalChunks.at(-1) ?? fallbackChunks.at(-1);
  return chunk?.speaker.trim() || "Unknown speaker";
};

const stableId = (prefix: string, value: string) =>
  `${prefix}_${value.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 48) || "item"}`;

const defaultSearchJobs = (quote: string): AgentSearchJob[] => [
  {
    id: "job_chat_logs",
    lane: "chat_logs",
    query: quote,
    rationale: "Find internal discussion that supports or contradicts the spoken claim.",
    priority: 1,
    maxResults: 3,
    timeoutMs: 900,
  },
  {
    id: "job_slide_context",
    lane: "slide_context",
    query: quote,
    rationale: "Compare the spoken claim with the currently visible slide context.",
    priority: 2,
    maxResults: 2,
    timeoutMs: 700,
  },
  {
    id: "job_web",
    lane: "web",
    query: quote,
    rationale: "Check whether public sources can clarify externally verifiable facts.",
    priority: 3,
    maxResults: 2,
    timeoutMs: 1200,
  },
];

const MAX_SEARCH_JOBS = 3;

const fallbackExtractedClaim = (request: VerifyRequest): ExtractedClaim => {
  const quote = transcriptQuote(request);
  const lower = quote.toLowerCase();
  const isBenchmarkCost =
    lower.includes("cost") ||
    lower.includes("1.5x") ||
    lower.includes("2.5x") ||
    lower.includes("faster") ||
    lower.includes("speedup");
  const isCompliance = lower.includes("soc 2") || lower.includes("compliance");
  const isLeakage = lower.includes("18") || lower.includes("leakage");
  const entityMatches = quote.match(/\b[A-Z][A-Za-z0-9-]{2,}\b/g) ?? [];

  return {
    id: isBenchmarkCost
      ? "claim_speed_and_cost_delta"
      : isCompliance
      ? "claim_soc2_signed_off"
      : isLeakage
        ? "claim_leakage_delivered"
        : stableId("claim", quote),
    speaker: transcriptSpeaker(request),
    quote,
    normalizedClaim: isBenchmarkCost
      ? "The latest run was about 2.5x faster and the cost delta was only around 1.5x."
      : isCompliance
      ? "The Northstar SOC 2 evidence package has already been signed off, so Legal will not block launch."
      : isLeakage
        ? "The Northstar pilot has already delivered the 18% claim leakage reduction."
        : quote,
    claimType: isBenchmarkCost ? "metric" : isCompliance ? "compliance" : isLeakage ? "metric" : "other",
    timeScope:
      isBenchmarkCost
        ? "latest benchmark and cost basis"
        : lower.includes("already") || isCompliance || isLeakage
          ? "current launch readiness"
          : "unspecified",
    entities: Array.from(
      new Set(isBenchmarkCost ? ["Cerebras", "Gemma 4", "foil provider", "FinOps", ...entityMatches] : ["Northstar", ...entityMatches]),
    ).slice(0, 6),
    slideFacts: isBenchmarkCost
      ? [
          "Slide says clean-run speedup target is 2.5x faster than foil Gemma",
          "Slide says cost basis is pending FinOps reconciliation after retries",
          "Slide says evidence source is BenchBot reports and Slack cost threads",
          "Slide says to avoid unverified pricing claims in narration",
        ]
      : [
          "Slide says board target is 18% claim leakage reduction",
          "Slide says observed first 2 weeks is 8.6% leakage reduction",
          "Slide says SOC 2 evidence package is pending Legal sign-off",
          "Slide says launch gate is compliance review by July 31",
        ],
    searchJobs: isBenchmarkCost
      ? [
          {
            id: "job_speed_bot_reports",
            lane: "chat_logs",
            query: "BenchBot Cerebras foil Gemma 2.5x faster speedup 2.50x",
            rationale: "Need bot-generated run reports for the claimed speedup.",
            priority: 1,
            maxResults: 6,
            timeoutMs: 900,
          },
          {
            id: "job_cost_actuals",
            lane: "chat_logs",
            query: "actual cost delta closer to 5x 1.5x estimate FinOps retries",
            rationale: "Need independent cost-basis evidence not sourced from Mike or Evan.",
            priority: 2,
            maxResults: 6,
            timeoutMs: 900,
          },
          {
            id: "job_slide_context",
            lane: "slide_context",
            query: "2.5x speed target cost basis pending FinOps reconciliation",
            rationale: "Compare the spoken claim against the visible benchmark slide.",
            priority: 3,
            maxResults: 3,
            timeoutMs: 500,
          },
        ]
      : isCompliance
      ? [
          {
            id: "job_soc2_status",
            lane: "chat_logs",
            query: "Northstar SOC 2 evidence signed off pending Legal sign-off",
            rationale: "Need internal legal status for SOC 2 evidence package.",
            priority: 1,
            maxResults: 6,
            timeoutMs: 900,
          },
          {
            id: "job_launch_gate",
            lane: "chat_logs",
            query: "Northstar launch gate compliance review July 31 legal block",
            rationale: "Need launch gate and compliance blocker context.",
            priority: 2,
            maxResults: 6,
            timeoutMs: 900,
          },
          {
            id: "job_slide_context",
            lane: "slide_context",
            query: "SOC 2 evidence package pending Legal sign-off slide",
            rationale: "Compare spoken claim against the visible slide.",
            priority: 3,
            maxResults: 3,
            timeoutMs: 500,
          },
        ]
      : isLeakage
        ? [
            {
              id: "job_leakage_actual",
              lane: "chat_logs",
              query: "Northstar 18% leakage reduction actual first two weeks 8.6%",
              rationale: "Need internal pilot metric status for target versus observed performance.",
              priority: 1,
              maxResults: 6,
              timeoutMs: 900,
            },
            {
              id: "job_slide_context",
              lane: "slide_context",
              query: "18% target 8.6% observed first two weeks slide",
              rationale: "Compare spoken claim against the visible slide.",
              priority: 2,
              maxResults: 3,
              timeoutMs: 500,
            },
          ]
        : defaultSearchJobs(quote),
  };
};

const evidenceFromChat = (message: ChatEvidenceMessage, job: AgentSearchJob, claim: ExtractedClaim): EvidenceResult => {
  const text = message.text.toLowerCase();
  const claimText = claim.normalizedClaim.toLowerCase();
  const supportsSpeed =
    (claimText.includes("2.5x") || claimText.includes("faster") || claimText.includes("speedup")) &&
    (text.includes("speedup = 2.50x") ||
      text.includes("median speedup 2.50x") ||
      text.includes("ratio 2.49x") ||
      (text.includes("cerebras") && text.includes("foil") && text.includes("2.5")));
  const contradictsCost =
    claimText.includes("cost") &&
    (text.includes("4.8x") ||
      text.includes("5.2x") ||
      text.includes("closer to 5x") ||
      text.includes("not 1.5x") ||
      text.includes("stop using the 1.5x"));
  const contradictsSoc2 =
    claimText.includes("soc 2") &&
    (text.includes("not signed off") || text.includes("pending") || text.includes("not use 'soc 2 cleared'"));
  const contradictsLeakage =
    claimText.includes("18%") &&
    (text.includes("8.6%") || text.includes("target, not observed") || text.includes("aspirational"));
  const supports =
    supportsSpeed ||
    !contradictsSoc2 &&
    !contradictsCost &&
    !contradictsLeakage &&
    (text.includes("clean to cite") || text.includes("improved from 7.4 min to 3.1 min"));

  return {
    id: message.id,
    jobId: job.id,
    sourceType: "chat_log",
    title: message.channel,
    author: message.author,
    channel: message.channel,
    timestamp: message.ts,
    quote: message.text,
    url: null,
    relevanceScore: 8,
    stance: contradictsCost || contradictsSoc2 || contradictsLeakage ? "contradicts" : supports ? "supports" : "context",
    reasoning: supportsSpeed
      ? "BenchBot run reports support the 2.5x speedup claim."
      : contradictsCost
        ? "Independent cost evidence says the actual delta is closer to 5x, not 1.5x."
        : contradictsSoc2
      ? "Internal legal evidence says SOC 2 is not signed off."
      : contradictsLeakage
        ? "Internal analytics evidence says 18% is a target and the observed result is 8.6%."
        : "This internal message provides related launch context.",
  };
};

const slideEvidenceForJob = (job: AgentSearchJob, claim: ExtractedClaim): EvidenceResult[] =>
  claim.slideFacts.map((fact, index) => {
    const lowerFact = fact.toLowerCase();
    const lowerClaim = claim.normalizedClaim.toLowerCase();
    const contradicts =
      (lowerClaim.includes("cost") && lowerFact.includes("pending finops reconciliation")) ||
      (lowerClaim.includes("soc 2") && lowerFact.includes("pending legal sign-off")) ||
      (lowerClaim.includes("18%") && lowerFact.includes("8.6%"));
    const supports =
      (lowerClaim.includes("2.5x") || lowerClaim.includes("faster")) && lowerFact.includes("2.5x faster");

    return {
      id: `slide_fact_${index + 1}`,
      jobId: job.id,
      sourceType: "slide",
      title: "Current slide",
      author: "Slide",
      channel: claim.normalizedClaim.includes("2.5x") ? "Gemma 4 Provider Benchmark" : "Q3 Claims Automation Rollout",
      timestamp: "captured",
      quote: fact,
      url: null,
      relevanceScore: contradicts || supports ? 10 : 5,
      stance: contradicts ? "contradicts" : supports ? "supports" : "context",
      reasoning: contradicts
        ? "The visible slide directly conflicts with the spoken claim."
        : supports
          ? "The visible slide supports the speedup target."
        : "The visible slide provides launch context.",
    };
  });

const fallbackEvidence = (
  claim: ExtractedClaim,
  job: AgentSearchJob,
  request: VerifyRequest,
  localEvidence: EvidenceResult[] = [],
): EvidenceResult[] => {
  const lower = claim.normalizedClaim.toLowerCase();
  if (job.lane === "slide_context") {
    return slideEvidenceForJob(job, claim).slice(0, job.maxResults);
  }

  const matchingLocal = localEvidence.filter((item) => item.jobId === job.id || item.sourceType === "chat_log");
  if (matchingLocal.length > 0) {
    return matchingLocal.slice(0, job.maxResults);
  }

  if (lower.includes("soc 2") && lower.includes("signed off")) {
    return [
      {
        id: "fallback_soc2_pending",
        jobId: job.id,
        sourceType: job.lane === "web" ? "none" : "chat_log",
        title: job.lane === "web" ? "No external source checked" : "#legal-compliance",
        author: job.lane === "web" ? "ClaimPulse" : "Priya Raman",
        channel: job.lane === "web" ? "web" : "#legal-compliance",
        timestamp: job.lane === "web" ? "not checked" : "2026-06-18T15:42:00-04:00",
        quote:
          job.lane === "web"
            ? "No web search was run in deterministic fallback mode."
            : "Northstar SOC 2 evidence is not signed off yet. Please do not tell Sales or Claims Ops that Legal has cleared it until the evidence package review is complete.",
        url: null,
        relevanceScore: job.lane === "web" ? 1 : 10,
        stance: job.lane === "web" ? "context" : "contradicts",
        reasoning:
          job.lane === "web"
            ? "Fallback mode does not assert web evidence."
            : "The fallback compliance evidence directly contradicts the signed-off claim.",
      },
    ];
  }

  return [
    {
      id: stableId("none", job.id),
      jobId: job.id,
      sourceType: "none",
      title: "No local hit",
      author: "ClaimPulse",
      channel: job.lane,
      timestamp: "not checked",
      quote: "No deterministic evidence matched this claim.",
      url: null,
      relevanceScore: 0,
      stance: "irrelevant",
      reasoning: "Provider credentials are not configured, so live search was skipped.",
    },
  ];
};

export const defaultLocalPrefilter: LocalPrefilterHook = ({ request, claim }) => {
  const evidence: EvidenceResult[] = [];

  for (const job of claim.searchJobs) {
    if (job.lane === "slide_context") {
      evidence.push(...slideEvidenceForJob(job, claim).slice(0, job.maxResults));
      continue;
    }

    if (job.lane === "chat_logs") {
      evidence.push(
        ...searchLocalEvidence(job.query, job.maxResults).map((message) => evidenceFromChat(message, job, claim)),
      );
    }
  }

  if (evidence.length === 0) {
    const slideJob = claim.searchJobs.find((job) => job.lane === "slide_context") ?? defaultSearchJobs(claim.quote)[1];
    if (slideJob) {
      evidence.push(...fallbackEvidence(claim, slideJob, request));
    }
  }

  return evidence;
};

const fallbackVerdict = (claim: ExtractedClaim, evidence: EvidenceResult[]): Verdict => {
  const usable = evidence.filter((item) => item.sourceType !== "none" && item.stance !== "irrelevant");
  const contradicts = usable.filter((item) => item.stance === "contradicts");
  const supports = usable.filter((item) => item.stance === "supports");
  const label =
    contradicts.length > 0 && supports.length > 0
      ? "MISLEADING"
      : contradicts.length > 0
      ? "CONTRADICTED"
      : supports.length > 0
        ? "SUPPORTED"
        : "INSUFFICIENT_EVIDENCE";

  return {
    label,
    confidence: label === "INSUFFICIENT_EVIDENCE" ? 0.46 : 0.82,
    claim: claim.normalizedClaim,
    oneLine:
      label === "MISLEADING"
        ? "Part of the claim is supported, but the cost basis is materially wrong."
        : label === "CONTRADICTED"
        ? "Available evidence contradicts the claim."
        : label === "SUPPORTED"
          ? "Available evidence supports the claim."
          : "There is not enough evidence to verify the claim.",
    because:
      usable.length > 0
        ? usable.slice(0, 3).map((item) => item.reasoning)
        : ["No relevant evidence was available in deterministic fallback mode."],
    evidence: usable.slice(0, 5),
    caveats: ["Deterministic fallback mode is used when provider credentials are not configured."],
    recommendedFollowup: "Run a live provider-backed verification before treating this as final.",
  };
};

const uniqueEvidence = (items: EvidenceResult[]) => {
  const seen = new Set<string>();
  const unique: EvidenceResult[] = [];
  for (const item of items) {
    const key = `${item.id}:${item.jobId}:${item.quote}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    unique.push(item);
  }
  return unique.sort((a, b) => b.relevanceScore - a.relevanceScore);
};

const extractStage = (error: unknown): LatencyStage | null => {
  if (typeof error !== "object" || error === null || !("stage" in error)) {
    return null;
  }

  const stage = (error as { stage?: unknown }).stage;
  return typeof stage === "object" && stage !== null ? (stage as LatencyStage) : null;
};

const runSearchAgent = async (input: {
  request: VerifyRequest;
  claim: ExtractedClaim;
  job: AgentSearchJob;
  localEvidence: EvidenceResult[];
  provider: ProviderConfig;
  useProvider: boolean;
}): Promise<SearchAgentResult> => {
  if (input.useProvider) {
    const result = await callJson(
      input.provider,
      buildSearchAgentMessages(input.claim, input.job, input.localEvidence),
      SearchAgentOutputSchema,
      {
        stage: `search_agent:${input.job.id}`,
        schemaName: "search_agent_output",
        timeoutMs: Math.min(input.job.timeoutMs, input.provider.totalTimeoutMs),
        maxTokens: 1200,
      },
    );

    return {
      output: result.data,
      stage: result.stage,
    };
  }

  const started = startTimer();
  return {
    output: { results: fallbackEvidence(input.claim, input.job, input.request, input.localEvidence) },
    stage: makeLatencyStage({
      stage: `search_agent:${input.job.id}`,
      latencyMs: performance.now() - started,
      model: input.provider.model,
      provider: input.provider.name,
      success: true,
    }),
  };
};

export const runProviderPipeline = async (
  request: VerifyRequest,
  provider: ProviderConfig,
  options: RunProviderPipelineOptions = {},
): Promise<ProviderRun> => {
  const startedAtIso = nowIso();
  const started = startTimer();
  const stages: LatencyStage[] = [];
  const useProvider = hasProviderCredentials(provider);
  let continueWithProvider = useProvider;

  try {
    if (!useProvider && request.mode !== "replay") {
      throw new Error(`${provider.providerLabel} credentials are required for ${request.mode} verification.`);
    }

    let claim: ExtractedClaim;
    if (useProvider) {
      try {
        claim = await callJson(
          provider,
          buildOrchestratorMessages(request, provider.supportsVision),
          ExtractedClaimSchema,
          {
            stage: "orchestrator",
            schemaName: "extracted_claim",
            maxTokens: 1500,
          },
        ).then((result) => {
          stages.push(result.stage);
          return result.data;
        });
      } catch (error) {
        const stage = extractStage(error);
        if (stage && options.includeFailedFallbackStages !== false) {
          stages.push(stage);
        }
        if (!options.fallbackOnProviderError) {
          throw error;
        }

        continueWithProvider = false;
        claim = fallbackExtractedClaim(request);
        stages.push(
          makeLatencyStage({
            stage: "orchestrator:deterministic_fallback",
            latencyMs: 1,
            model: "local",
            provider: provider.name,
            success: true,
            error: errorToMessage(error),
          }),
        );
      }
    } else {
      claim = fallbackExtractedClaim(request);
      stages.push(
        makeLatencyStage({
          stage: "orchestrator",
          latencyMs: 1,
          model: provider.model,
          provider: provider.name,
          success: true,
        }),
      );
    }

    const prefilterStarted = startTimer();
    const localEvidence = await (options.localPrefilter ?? defaultLocalPrefilter)({
      request,
      claim,
      provider,
    });
    stages.push(
      makeLatencyStage({
        stage: "local_prefilter",
        latencyMs: performance.now() - prefilterStarted,
        model: "local",
        provider: provider.name,
        success: true,
      }),
    );

    const limit = pLimit(options.searchConcurrency ?? 3);
    const searchJobs = claim.searchJobs.slice(0, MAX_SEARCH_JOBS);
    const searchSettled = await Promise.allSettled(
      searchJobs.map((job) =>
        limit(() =>
          runSearchAgent({
            request,
            claim,
            job,
            localEvidence,
            provider,
            useProvider: continueWithProvider && (options.useProviderSearchAgents ?? true),
          }),
        ),
      ),
    );

    const searchEvidence: EvidenceResult[] = [];
    for (const result of searchSettled) {
      if (result.status === "fulfilled") {
        stages.push(result.value.stage);
        searchEvidence.push(...result.value.output.results);
      } else {
        const stage = extractStage(result.reason);
        stages.push(
          stage ??
            makeLatencyStage({
              stage: "search_agent",
              latencyMs: 0,
              model: provider.model,
              provider: provider.name,
              success: false,
              error: errorToMessage(result.reason),
            }),
        );
      }
    }

    const evidence = uniqueEvidence([...localEvidence, ...searchEvidence]);
    let verdict: Verdict;
    if (continueWithProvider) {
      try {
        verdict = await callJson(provider, buildVerdictMessages(claim, evidence), VerdictSchema, {
          stage: "verdict_synthesis",
          schemaName: "verdict",
          maxTokens: 1600,
        }).then((result) => {
          stages.push(result.stage);
          return result.data;
        });
      } catch (error) {
        const stage = extractStage(error);
        if (stage && options.includeFailedFallbackStages !== false) {
          stages.push(stage);
        }
        if (!options.fallbackOnProviderError) {
          throw error;
        }

        verdict = fallbackVerdict(claim, evidence);
        stages.push(
          makeLatencyStage({
            stage: "verdict_synthesis:deterministic_fallback",
            latencyMs: 1,
            model: "local",
            provider: provider.name,
            success: true,
            error: errorToMessage(error),
          }),
        );
      }
    } else {
      verdict = fallbackVerdict(claim, evidence);
      stages.push(
        makeLatencyStage({
          stage: "verdict_synthesis",
          latencyMs: 1,
          model: provider.model,
          provider: provider.name,
          success: true,
        }),
      );
    }

    return {
      providerRole: provider.role,
      providerName: provider.name,
      providerLabel: provider.providerLabel,
      model: provider.model,
      status: "success",
      verdict,
      trace: makeLatencyTrace({
        traceId: traceIdFor(request, provider),
        provider: provider.name,
        model: provider.model,
        startedAt: started,
        stages,
      }),
      startedAtIso,
      completedAtIso: nowIso(),
      error: null,
    };
  } catch (error) {
    const stage = extractStage(error);
    if (stage) {
      stages.push(stage);
    }

    const message = errorToMessage(error);
    return {
      providerRole: provider.role,
      providerName: provider.name,
      providerLabel: provider.providerLabel,
      model: provider.model,
      status: message.toLowerCase().includes("timed out") ? "timeout" : "error",
      verdict: null,
      trace: makeLatencyTrace({
        traceId: traceIdFor(request, provider),
        provider: provider.name,
        model: provider.model,
        startedAt: started,
        stages,
      }),
      startedAtIso,
      completedAtIso: nowIso(),
      error: message,
    };
  }
};
