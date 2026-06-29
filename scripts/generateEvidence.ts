import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

import { ChatEvidenceMessageSchema, type ChatEvidenceMessage } from "../server/schemas/shared.ts";

const outputPath = fileURLToPath(new URL("../data/evidence.generated.json", import.meta.url));

const seedMessages = [
  {
    id: "msg-benchbot-run-1842",
    ts: "2026-06-28T18:02:11.000Z",
    channel: "#benchmark-runs",
    author: "BenchBot",
    role: "Run Reporter Bot",
    text: "run cp-2026-06-28-1842: Arbor Labs Cerebras lane verdict chain 2.08s; Google AI Studio lane verdict chain 5.21s; speedup = 2.50x.",
    tags: ["benchmark", "cerebras", "google-ai-studio", "arbor-labs", "speedup", "2.5x"],
  },
  {
    id: "msg-benchbot-run-1905",
    ts: "2026-06-28T19:05:44.000Z",
    channel: "#benchmark-runs",
    author: "BenchBot",
    role: "Run Reporter Bot",
    text: "run cp-2026-06-28-1905: Cerebras lane 2.14s, Google AI Studio lane 5.34s, ratio 2.49x. Same Arbor Labs standup transcript window and same local evidence set.",
    tags: ["benchmark", "cerebras", "google-ai-studio", "arbor-labs", "ratio", "2.49x"],
  },
  {
    id: "msg-benchbot-median",
    ts: "2026-06-28T19:19:02.000Z",
    channel: "#benchmark-runs",
    author: "BenchBot",
    role: "Run Reporter Bot",
    text: "median of the last 5 clean Arbor Labs demo runs: Cerebras lane 2.11s, Google AI Studio lane 5.28s, median speedup 2.50x. Excludes one Google API timeout.",
    tags: ["benchmark", "median", "speedup", "2.5x", "clean-runs", "arbor-labs"],
  },
  {
    id: "msg-finops-actual-5x",
    ts: "2026-06-28T18:34:00.000Z",
    channel: "#infra-costs",
    author: "Rina Park",
    role: "FinOps Lead",
    text: "Arbor Labs FinOps reran the invoice model after the June 28 batch. Google AI Studio is not 1.5x the Cerebras lane cost; actual blended cost is 4.8x to 5.2x depending on retries.",
    tags: ["cost", "finops", "actual", "5x", "retries", "arbor-labs"],
  },
  {
    id: "msg-cost-review-correct-estimate",
    ts: "2026-06-28T18:41:00.000Z",
    channel: "#infra-costs",
    author: "Devon Iyer",
    role: "Infra Finance",
    text: "Please stop using the 1.5x estimate in narration. That was the pre-retry model. With observed retry and token mix, the cost delta is closer to 5x.",
    tags: ["cost", "estimate", "1.5x", "5x", "retry-model"],
  },
  {
    id: "msg-cost-sre-confirmation",
    ts: "2026-06-28T18:45:00.000Z",
    channel: "#provider-ops",
    author: "Lena Ortiz",
    role: "SRE",
    text: "Confirmed from Arbor Labs provider logs: Google AI Studio attempts drive extra retries. The demo should say Cerebras is faster; do not imply cost is only 1.5x.",
    tags: ["provider-ops", "cost", "retries", "google-ai-studio", "cerebras"],
  },
  {
    id: "msg-demo-talk-track",
    ts: "2026-06-28T19:04:00.000Z",
    channel: "#demo-prep",
    author: "Talia Chen",
    role: "Product Marketing",
    text: "Talk track update: say 2.5x faster from BenchBot. Do not say 1.5x cost; Rina's thread says the corrected cost range is roughly 5x.",
    tags: ["demo", "talk-track", "2.5x", "cost", "5x"],
  },
] satisfies ChatEvidenceMessage[];

const fillerTopics = [
  ["msg-filler-rag-cache", "#ai-platform", "Jules Martin", "AI Platform", "RAG cache TTL is now 8 hours for demo workspaces so replay traces remain stable.", ["rag", "cache", "demo"]],
  ["msg-filler-audio-normalize", "#voice-lab", "Elena Stone", "ASR Engineer", "Voice memo clips are normalized to 16 kHz mono before they go to Whisper.", ["asr", "voice-memo", "normalization"]],
  ["msg-filler-slide-export", "#demo-prep", "Talia Chen", "Product Marketing", "Slide export should stay 16:9 even inside the meeting surface crop.", ["slides", "recording", "aspect-ratio"]],
  ["msg-filler-token-window", "#ai-platform", "Ari Patel", "ML Lead", "The verdict prompt should include only the last few transcript turns plus top local evidence.", ["prompt", "tokens", "evidence"]],
  ["msg-filler-security-no-secrets", "#security", "Priya Raman", "Security", "No API keys or provider tokens should ever appear in screenshots, logs, or the demo browser.", ["security", "secrets", "demo"]],
  ["msg-filler-queue-depth", "#provider-ops", "Lena Ortiz", "SRE", "Queue depth stayed under 3 during the clean Cerebras runs.", ["queue", "cerebras", "capacity"]],
  ["msg-filler-run-exclusion", "#benchmark-runs", "BenchBot", "Run Reporter Bot", "run cp-2026-06-28-1857 excluded: Google API request hit timeout threshold before verdict synthesis.", ["benchmark", "excluded", "timeout", "google-ai-studio"]],
  ["msg-filler-pricing-sheet", "#infra-costs", "Devon Iyer", "Infra Finance", "The pricing sheet now separates input tokens, output tokens, and retry amplification.", ["cost", "pricing", "tokens"]],
  ["msg-filler-caption-copy", "#demo-prep", "Grace Lin", "Product Marketing", "Caption overlay should show the engineer's claim, not the whole meeting transcript.", ["captions", "demo", "copy"]],
  ["msg-filler-provider-label", "#provider-ops", "Samir Khan", "Backend Engineer", "Provider labels should be honest: Cerebras lane and Google AI Studio lane, no vague magic wording.", ["provider", "labels", "demo"]],
  ["msg-filler-noah-thread", "#sales-readiness", "Noah Wells", "Sales Engineer", "Sales does not need cost claims in the opening demo; speed plus correction is enough.", ["sales", "cost", "demo"]],
  ["msg-filler-legal-review", "#legal-review", "Priya Raman", "Security", "Legal review is only checking data handling language, not provider benchmark math.", ["legal", "benchmark", "review"]],
  ["msg-filler-runbook", "#demo-prep", "Theo Walsh", "Frontend Engineer", "Recording mode should use deterministic replay when replay=1 is present, then reserve live providers for the final comparison take.", ["recording", "replay", "providers"]],
  ["msg-filler-groq-asr", "#voice-lab", "Elena Stone", "ASR Engineer", "Groq ASR is clean on short clips, but replay text should remain deterministic for the final take.", ["groq", "asr", "replay"]],
  ["msg-filler-evidence-names", "#demo-prep", "Grace Lin", "Product Marketing", "Use Mike and Evan in the call surface; cost discussion can cite Rina, Devon, and Lena.", ["participants", "mike", "evan", "cost"]],
  ["msg-filler-metrics-glossary", "#ai-platform", "Ari Patel", "ML Lead", "Use wall-clock verdict-chain time, not individual model-call latency, when saying 2.5x faster.", ["metrics", "latency", "wall-clock"]],
  ["msg-filler-fixture-cleanup", "#eng-claims", "Samir Khan", "Backend Engineer", "Replay JSON should be generated from the same fixture the UI imports.", ["fixture", "json", "ui"]],
  ["msg-filler-log-redaction", "#security", "Priya Raman", "Security", "Provider stage logs can include model, latency, tokens, success, and error, but never prompts or secrets.", ["logs", "redaction", "providers"]],
  ["msg-filler-studio-window", "#demo-prep", "Talia Chen", "Product Marketing", "For side-by-side video, keep both windows at 8:9 and let the editor adjust speed later.", ["video", "8:9", "recording"]],
  ["msg-filler-cost-owner", "#infra-costs", "Rina Park", "FinOps Lead", "Rina owns the corrected cost basis; please cite the FinOps thread instead of verbal estimates.", ["cost", "owner", "finops"]],
  ["msg-filler-benchmark-owner", "#benchmark-runs", "BenchBot", "Run Reporter Bot", "benchmark owner: automated. Manual edits to speedup values are rejected by the report job.", ["benchmark", "bot", "automation"]],
  ["msg-filler-support-note", "#support-readiness", "Marcus Reed", "Support Lead", "Support FAQ should avoid provider pricing unless finance signs off on the exact range.", ["support", "pricing", "finance"]],
  ["msg-filler-eval-set", "#ai-platform", "Ari Patel", "ML Lead", "Eval set includes speed, cost, unsupported compliance, and stale metric claims.", ["evals", "claims", "cost"]],
  ["msg-filler-ui-chime", "#demo-prep", "Theo Walsh", "Frontend Engineer", "The correction chime should fire when the overlay lands, not when the button is clicked.", ["ui", "chime", "overlay"]],
] as const;

const fillerMessages = fillerTopics.map(([id, channel, author, role, text, tags], index) => ({
  id,
  ts: new Date(Date.UTC(2026, 5, 28, 16 + Math.floor(index / 4), (index % 4) * 13)).toISOString(),
  channel,
  author,
  role,
  text,
  tags: [...tags],
})) satisfies ChatEvidenceMessage[];

const messages = ChatEvidenceMessageSchema.array().parse([...seedMessages, ...fillerMessages]);

await mkdir(dirname(outputPath), { recursive: true });
await writeFile(outputPath, `${JSON.stringify(messages, null, 2)}\n`, "utf8");

console.log(`Generated ${messages.length} evidence messages at ${outputPath}`);
