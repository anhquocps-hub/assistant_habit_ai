import type { z } from "zod";

export type LlmProviderId = "anthropic" | "openai" | "google";

/** Errors a user can understand; mapped to Vietnamese copy in src/copy/ai-errors.ts. */
export type LlmErrorKind =
  | "invalid_key"
  | "no_credit"
  | "rate_limited"
  | "overloaded"
  | "timeout"
  | "refusal"
  | "truncated"
  | "schema_invalid"
  | "unknown";

export interface LlmUsage {
  inputTokens: number;
  outputTokens: number;
  /** Input tokens served from the provider's prompt cache (part of, or on top of, inputTokens). */
  cacheReadTokens?: number;
  /** Input tokens written to the prompt cache (Claude only). */
  cacheWriteTokens?: number;
}

export type GenerateResult<T> =
  | { ok: true; data: T; raw: unknown; model: string; usage: LlmUsage }
  | {
      ok: false;
      error: LlmErrorKind;
      /** Short technical detail for logs and eval (HTTP status, provider code). Never contains the key. */
      detail?: string;
      raw?: unknown;
      model: string;
      usage?: LlmUsage;
    };

export interface GenerateRequest<T> {
  system: string;
  user: string;
  /** Structured-output schema the provider asks the model to follow. */
  schema: z.ZodType<T>;
  maxTokens: number;
  effort?: "low" | "medium" | "high";
}

/** Common interface for every model provider (docs/04 §6). */
export interface LlmProvider {
  readonly id: LlmProviderId;
  readonly model: string;
  generate<T>(req: GenerateRequest<T>): Promise<GenerateResult<T>>;
}
