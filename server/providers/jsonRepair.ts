import type { z } from "zod";

export class JsonRepairError extends Error {
  readonly raw: string;

  constructor(message: string, raw: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "JsonRepairError";
    this.raw = raw;
  }
}

const stripCodeFence = (raw: string) => {
  const trimmed = raw
    .replace(/<thought>[\s\S]*?<\/thought>/gi, "")
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .trim();
  const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenceMatch?.[1]?.trim() ?? trimmed;
};

const findJsonSlice = (raw: string) => {
  const fenced = stripCodeFence(raw);
  const objectStart = fenced.indexOf("{");
  const arrayStart = fenced.indexOf("[");
  const starts = [objectStart, arrayStart].filter((index) => index >= 0);
  if (starts.length === 0) {
    return fenced;
  }

  const start = Math.min(...starts);
  const open = fenced[start];
  const close = open === "{" ? "}" : "]";
  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let index = start; index < fenced.length; index += 1) {
    const char = fenced[index];
    if (escaped) {
      escaped = false;
      continue;
    }

    if (char === "\\") {
      escaped = true;
      continue;
    }

    if (char === "\"") {
      inString = !inString;
      continue;
    }

    if (inString) {
      continue;
    }

    if (char === open) {
      depth += 1;
    } else if (char === close) {
      depth -= 1;
      if (depth === 0) {
        return fenced.slice(start, index + 1);
      }
    }
  }

  return fenced.slice(start);
};

export const extractJsonCandidate = (raw: string) => findJsonSlice(raw);

export const repairJsonText = (raw: string) =>
  extractJsonCandidate(raw)
    .replace(/\u00a0/g, " ")
    .replace(/[“”]/g, "\"")
    .replace(/[‘’]/g, "'")
    .replace(/,\s*([}\]])/g, "$1")
    .trim();

export const parseJsonWithRepair = (raw: string): unknown => {
  const first = extractJsonCandidate(raw);
  try {
    return JSON.parse(first);
  } catch (firstError) {
    const repaired = repairJsonText(raw);
    try {
      return JSON.parse(repaired);
    } catch (secondError) {
      throw new JsonRepairError("Provider response was not valid JSON", raw, {
        cause: secondError instanceof Error ? secondError : firstError,
      });
    }
  }
};

export const parseAndValidateJson = <T>(raw: string, schema: z.ZodType<T>): T => {
  const parsed = parseJsonWithRepair(raw);
  const result = schema.safeParse(parsed);
  if (!result.success) {
    throw new JsonRepairError(`Provider JSON did not match schema: ${result.error.message}`, raw, {
      cause: result.error,
    });
  }

  return result.data;
};
