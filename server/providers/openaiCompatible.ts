import type { z } from "zod";

import { jsonSchemaResponseFormat } from "../schemas/jsonSchema.ts";
import { buildJsonRepairMessages } from "../verify/prompts.ts";
import type { ProviderConfig } from "./providerConfig.ts";
import { errorToMessage, makeLatencyStage, startTimer } from "./trace.ts";
import type { LatencyStage } from "../schemas/shared.ts";
import { parseAndValidateJson } from "./jsonRepair.ts";

export type ChatContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } };

export type ChatMessage = {
  role: "system" | "user" | "assistant";
  content: string | ChatContentPart[];
};

export type CallJsonOptions = {
  stage: string;
  schemaName: string;
  timeoutMs?: number;
  maxTokens?: number;
  repairRetry?: boolean;
};

export type CallJsonResult<T> = {
  data: T;
  rawText: string;
  stage: LatencyStage;
};

type ChatCompletionUsage = {
  prompt_tokens?: number;
  completion_tokens?: number;
  total_tokens?: number;
};

type ChatCompletionResponse = {
  choices?: Array<{
    message?: {
      content?: string | null;
    };
  }>;
  usage?: ChatCompletionUsage;
  error?: {
    message?: string;
  };
};

class ProviderTimeoutError extends Error {
  constructor(timeoutMs: number) {
    super(`Provider call timed out after ${timeoutMs}ms`);
    this.name = "ProviderTimeoutError";
  }
}

class ProviderHttpError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ProviderHttpError";
    this.status = status;
  }
}

const completionUrl = (baseUrl: string) => new URL("chat/completions", baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`).toString();

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const isTransientProviderError = (error: unknown) =>
  error instanceof ProviderHttpError && [429, 500, 502, 503, 504].includes(error.status);

const withTimeout = async <T>(timeoutMs: number, action: (signal: AbortSignal) => Promise<T>): Promise<T> => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(new ProviderTimeoutError(timeoutMs)), timeoutMs);

  try {
    return await action(controller.signal);
  } catch (error) {
    if (controller.signal.aborted) {
      throw new ProviderTimeoutError(timeoutMs);
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
};

const extractText = (response: ChatCompletionResponse) => {
  const text = response.choices?.[0]?.message?.content;
  if (typeof text !== "string" || text.trim().length === 0) {
    throw new Error(response.error?.message ?? "Provider returned no message content");
  }

  return text;
};

const callChatCompletion = async (input: {
  config: ProviderConfig;
  messages: ChatMessage[];
  schema: z.ZodType;
  schemaName: string;
  timeoutMs: number;
  maxTokens: number;
}) => {
  const body = {
    model: input.config.model,
    messages: input.messages,
    temperature: 0,
    max_tokens: input.maxTokens,
    response_format: input.config.strictJson
      ? jsonSchemaResponseFormat(input.schemaName, input.schema)
      : { type: "json_object" },
  };

  const maxAttempts = input.config.name === "google" ? 3 : 1;
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await withTimeout(input.timeoutMs, async (signal) => {
        const response = await fetch(completionUrl(input.config.baseUrl), {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${input.config.apiKey}`,
          },
          body: JSON.stringify(body),
          signal,
        });

        const text = await response.text();
        let parsed: ChatCompletionResponse;
        try {
          parsed = JSON.parse(text) as ChatCompletionResponse;
        } catch (error) {
          throw new Error(`Provider returned non-JSON HTTP body (${response.status})`, { cause: error });
        }

        if (!response.ok) {
          throw new ProviderHttpError(
            response.status,
            parsed.error?.message ?? `Provider request failed with HTTP ${response.status}`,
          );
        }

        return {
          text: extractText(parsed),
          usage: parsed.usage,
        };
      });
    } catch (error) {
      lastError = error;
      if (attempt >= maxAttempts || !isTransientProviderError(error)) {
        throw error;
      }
      await sleep(700 * attempt);
    }
  }

  throw lastError;
};

const tokenUsage = (usage: ChatCompletionUsage | undefined) => ({
  tokensIn: usage?.prompt_tokens ?? 0,
  tokensOut: usage?.completion_tokens ?? 0,
});

const loggedStage = (stage: LatencyStage) => {
  console.info(JSON.stringify({ type: "provider_stage", ...stage }));
  return stage;
};

export const callJson = async <T>(
  config: ProviderConfig,
  messages: ChatMessage[],
  schema: z.ZodType<T>,
  options: CallJsonOptions,
): Promise<CallJsonResult<T>> => {
  const startedAt = startTimer();
  const timeoutMs = options.timeoutMs ?? config.totalTimeoutMs;
  let rawText = "";
  let tokensIn = 0;
  let tokensOut = 0;

  try {
    const first = await callChatCompletion({
      config,
      messages,
      schema,
      schemaName: options.schemaName,
      timeoutMs,
      maxTokens: options.maxTokens ?? 1200,
    });
    rawText = first.text;
    ({ tokensIn, tokensOut } = tokenUsage(first.usage));

    try {
      const data = parseAndValidateJson(first.text, schema);
      return {
        data,
        rawText,
        stage: loggedStage(makeLatencyStage({
          stage: options.stage,
          latencyMs: performance.now() - startedAt,
          tokensIn,
          tokensOut,
          model: config.model,
          provider: config.name,
          success: true,
        })),
      };
    } catch (parseError) {
      if (options.repairRetry === false) {
        throw parseError;
      }

      const repair = await callChatCompletion({
        config,
        messages: buildJsonRepairMessages(options.schemaName, first.text, errorToMessage(parseError)),
        schema,
        schemaName: options.schemaName,
        timeoutMs,
        maxTokens: options.maxTokens ?? 1200,
      });
      rawText = repair.text;
      const repairUsage = tokenUsage(repair.usage);
      tokensIn += repairUsage.tokensIn;
      tokensOut += repairUsage.tokensOut;

      const data = parseAndValidateJson(repair.text, schema);
      return {
        data,
        rawText,
        stage: loggedStage(makeLatencyStage({
          stage: `${options.stage}:repair`,
          latencyMs: performance.now() - startedAt,
          tokensIn,
          tokensOut,
          model: config.model,
          provider: config.name,
          success: true,
        })),
      };
    }
  } catch (error) {
    return Promise.reject(
      Object.assign(error instanceof Error ? error : new Error(errorToMessage(error)), {
        stage: loggedStage(makeLatencyStage({
          stage: options.stage,
          latencyMs: performance.now() - startedAt,
          tokensIn,
          tokensOut,
          model: config.model,
          provider: config.name,
          success: false,
          error: errorToMessage(error),
        })),
      }),
    );
  }
};
