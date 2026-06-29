import "dotenv/config";

const toBool = (value: string | undefined, fallback = false) =>
  value === undefined ? fallback : value === "1" || value.toLowerCase() === "true";

const toInt = (value: string | undefined, fallback: number) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

export const env = {
  PORT: toInt(process.env.PORT, 8787),
  CLIENT_ORIGIN: process.env.CLIENT_ORIGIN ?? "http://localhost:5173",
  NODE_ENV: process.env.NODE_ENV ?? "development",
  REPLAY_RUN: toBool(process.env.REPLAY_RUN, true),
  RECORD_RUN: toBool(process.env.RECORD_RUN, false),
  REPLAY_ID: process.env.REPLAY_ID ?? "hero-run",
  ASR_MODE: process.env.ASR_MODE ?? "replay",
  VERIFY_MODE: process.env.VERIFY_MODE ?? "replay",
  CEREBRAS_API_KEY: process.env.CEREBRAS_API_KEY ?? "",
  CEREBRAS_BASE_URL: process.env.CEREBRAS_BASE_URL ?? "https://api.cerebras.ai/v1",
  CEREBRAS_MODEL: process.env.CEREBRAS_MODEL ?? "gemma-4-31b",
  CEREBRAS_PROVIDER_LABEL: process.env.CEREBRAS_PROVIDER_LABEL ?? "Cerebras Gemma 4 31B",
  CEREBRAS_STRICT_JSON: toBool(process.env.CEREBRAS_STRICT_JSON, true),
  CEREBRAS_SUPPORTS_VISION: toBool(process.env.CEREBRAS_SUPPORTS_VISION, true),
  CEREBRAS_TOTAL_TIMEOUT_MS: toInt(process.env.CEREBRAS_TOTAL_TIMEOUT_MS, 1800),
  GOOGLE_API_KEY: process.env.GOOGLE_API_KEY ?? "",
  GOOGLE_BASE_URL:
    process.env.GOOGLE_BASE_URL ?? "https://generativelanguage.googleapis.com/v1beta/openai/",
  GOOGLE_MODEL: process.env.GOOGLE_MODEL ?? "gemma-4-31b-it",
  GOOGLE_PROVIDER_LABEL: process.env.GOOGLE_PROVIDER_LABEL ?? "Google AI Studio Gemma 4",
  GOOGLE_STRICT_JSON: toBool(process.env.GOOGLE_STRICT_JSON, false),
  GOOGLE_SUPPORTS_VISION: toBool(process.env.GOOGLE_SUPPORTS_VISION, true),
  TOGETHER_API_KEY: process.env.TOGETHER_API_KEY ?? "",
  TOGETHER_BASE_URL: process.env.TOGETHER_BASE_URL ?? "https://api.together.xyz/v1",
  TOGETHER_MODEL: process.env.TOGETHER_MODEL ?? "google/gemma-4-31B-it",
  TOGETHER_PROVIDER_LABEL: process.env.TOGETHER_PROVIDER_LABEL ?? "Together Gemma 4 31B",
  TOGETHER_STRICT_JSON: toBool(process.env.TOGETHER_STRICT_JSON, false),
  TOGETHER_SUPPORTS_VISION: toBool(process.env.TOGETHER_SUPPORTS_VISION, true),
  FOIL_PROVIDER: process.env.FOIL_PROVIDER === "google" ? "google" : "together",
  FOIL_MODE: process.env.FOIL_MODE === "live" ? "live" : "replay",
  FOIL_TOTAL_TIMEOUT_MS: toInt(process.env.FOIL_TOTAL_TIMEOUT_MS, 7000),
  GROQ_API_KEY: process.env.GROQ_API_KEY ?? "",
  GROQ_BASE_URL: process.env.GROQ_BASE_URL ?? "https://api.groq.com/openai/v1",
  GROQ_ASR_MODEL: process.env.GROQ_ASR_MODEL ?? "whisper-large-v3-turbo",
  EXA_API_KEY: process.env.EXA_API_KEY ?? "",
  EXA_ENABLED: toBool(process.env.EXA_ENABLED, false),
  EXA_SEARCH_TYPE: process.env.EXA_SEARCH_TYPE ?? "instant",
  EXA_MAX_RESULTS: toInt(process.env.EXA_MAX_RESULTS, 3),
  EXA_TIMEOUT_MS: toInt(process.env.EXA_TIMEOUT_MS, 700),
  CEREBRAS_SPEED_LABEL: process.env.CEREBRAS_SPEED_LABEL ?? "~1850 tok/s",
  FOIL_SPEED_LABEL: process.env.FOIL_SPEED_LABEL ?? "baseline",
} as const;
