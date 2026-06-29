import {
  ProviderRunSchema,
  VerifyDuelResponseSchema,
  VerifyRequestSchema,
  type ProviderRun,
  type VerifyDuelResponse,
  type VerifyRequest,
} from "../schemas/shared.ts";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8787";

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export async function verifyDuel(request: VerifyRequest, signal?: AbortSignal): Promise<VerifyDuelResponse> {
  const parsedRequest = VerifyRequestSchema.parse(request);
  const response = await fetch(`${API_BASE_URL}/api/verify-duel`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(parsedRequest),
    signal,
  });

  if (!response.ok) {
    const contentType = response.headers.get("content-type") ?? "";
    const detail = contentType.includes("application/json") ? await response.text() : "";
    throw new ApiError(detail || `Verify duel failed with status ${response.status}`, response.status);
  }

  const body: unknown = await response.json();
  return VerifyDuelResponseSchema.parse(body);
}

export async function verifyProvider(
  role: "hero" | "foil",
  request: VerifyRequest,
  signal?: AbortSignal,
): Promise<ProviderRun> {
  const parsedRequest = VerifyRequestSchema.parse(request);
  const response = await fetch(`${API_BASE_URL}/api/verify-provider/${role}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(parsedRequest),
    signal,
  });

  if (!response.ok) {
    const contentType = response.headers.get("content-type") ?? "";
    const detail = contentType.includes("application/json") ? await response.text() : "";
    throw new ApiError(detail || `Verify provider failed with status ${response.status}`, response.status);
  }

  const body: unknown = await response.json();
  return ProviderRunSchema.parse(body);
}
