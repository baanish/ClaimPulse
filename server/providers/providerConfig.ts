import { env } from "../env.ts";

export type ProviderRole = "hero" | "foil";
export type ProviderName = "cerebras" | "google" | "together";

export type ProviderConfig = {
  role: ProviderRole;
  name: ProviderName;
  providerLabel: string;
  baseUrl: string;
  apiKey: string;
  model: string;
  strictJson: boolean;
  supportsVision: boolean;
  totalTimeoutMs: number;
};

const isConfiguredApiKey = (apiKey: string) => {
  const normalized = apiKey.trim().toLowerCase();
  return normalized.length > 0 && normalized !== "replace_me";
};

export const hasProviderCredentials = (config: ProviderConfig) => isConfiguredApiKey(config.apiKey);

export const getHeroProviderConfig = (): ProviderConfig => ({
  role: "hero",
  name: "cerebras",
  providerLabel: env.CEREBRAS_PROVIDER_LABEL,
  baseUrl: env.CEREBRAS_BASE_URL,
  apiKey: env.CEREBRAS_API_KEY,
  model: env.CEREBRAS_MODEL,
  strictJson: env.CEREBRAS_STRICT_JSON,
  supportsVision: env.CEREBRAS_SUPPORTS_VISION,
  totalTimeoutMs: env.CEREBRAS_TOTAL_TIMEOUT_MS,
});

export const getFoilProviderConfig = (): ProviderConfig => {
  if (env.FOIL_PROVIDER === "google") {
    return {
      role: "foil",
      name: "google",
      providerLabel: env.GOOGLE_PROVIDER_LABEL,
      baseUrl: env.GOOGLE_BASE_URL,
      apiKey: env.GOOGLE_API_KEY,
      model: env.GOOGLE_MODEL,
      strictJson: env.GOOGLE_STRICT_JSON,
      supportsVision: env.GOOGLE_SUPPORTS_VISION,
      totalTimeoutMs: env.FOIL_TOTAL_TIMEOUT_MS,
    };
  }

  return {
    role: "foil",
    name: "together",
    providerLabel: env.TOGETHER_PROVIDER_LABEL,
    baseUrl: env.TOGETHER_BASE_URL,
    apiKey: env.TOGETHER_API_KEY,
    model: env.TOGETHER_MODEL,
    strictJson: env.TOGETHER_STRICT_JSON,
    supportsVision: env.TOGETHER_SUPPORTS_VISION,
    totalTimeoutMs: env.FOIL_TOTAL_TIMEOUT_MS,
  };
};

export const getDuelProviderConfigs = () => ({
  hero: getHeroProviderConfig(),
  foil: getFoilProviderConfig(),
});
