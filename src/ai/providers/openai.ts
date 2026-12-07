import OpenAI from "openai";
import { zodResponseFormat } from "openai/helpers/zod";
import { z } from "zod";
import type { GenerateRequest, GenerateResult, LlmErrorKind, LlmProvider } from "./types";

export const OPENAI_DEFAULT_MODEL = "gpt-5";

/**
 * How the model is asked for JSON.
 * - "json_schema": strict structured output (OpenAI and most compatible gateways).
 * - "json_object": plain JSON mode + schema in the prompt, for gateways that reject json_schema.
 */
export type OpenAiJsonMode = "json_schema" | "json_object";

export interface OpenAiProviderOptions {
  apiKey: string;
  /** Custom endpoint for third-party / OpenAI-compatible gateways, e.g. https://example.com/v1 */
  baseURL?: string;
  model?: string;
  jsonMode?: OpenAiJsonMode;
  /** Injected in tests only. */
  fetch?: typeof fetch;
  maxRetries?: number;
}

/**
 * OpenAI (or OpenAI-compatible) provider over Chat Completions.
 * The key is never logged; errors are reduced to an LlmErrorKind.
 */
export function createOpenAiProvider(options: OpenAiProviderOptions): LlmProvider {
  const model = options.model || OPENAI_DEFAULT_MODEL;
  const jsonMode = options.jsonMode ?? "json_schema";
  const client = new OpenAI({
    apiKey: options.apiKey,
    baseURL: options.baseURL || undefined,
    timeout: 120_000,
    maxRetries: options.maxRetries ?? 1,
    fetch: options.fetch,
  });

  return {
    id: "openai",
    model,
    async generate<T>(req: GenerateRequest<T>): Promise<GenerateResult<T>> {
      try {
        return jsonMode === "json_schema"
          ? await generateWithSchema(client, model, req)
          : await generateWithJsonObject(client, model, req);
      } catch (error) {
        return {
          ok: false,
          error: mapOpenAiError(error),
          detail: describeOpenAiError(error),
          model,
        };
      }
    },
  };
}

async function generateWithSchema<T>(
  client: OpenAI,
  model: string,
  req: GenerateRequest<T>,
): Promise<GenerateResult<T>> {
  const completion = await client.chat.completions.parse({
    model,
    max_completion_tokens: req.maxTokens,
    messages: [
      { role: "system", content: req.system },
      { role: "user", content: req.user },
    ],
    response_format: zodResponseFormat(req.schema, "output"),
  });

  const choice = completion.choices[0];
  const usage = toUsage(completion.usage);
  const resolvedModel = completion.model || model;
  const raw = choice?.message.content ?? null;

  if (!choice) return { ok: false, error: "unknown", model: resolvedModel, usage };
  if (choice.message.refusal) {
    return {
      ok: false,
      error: "refusal",
      raw: choice.message.refusal,
      model: resolvedModel,
      usage,
    };
  }
  if (choice.finish_reason === "length") {
    return { ok: false, error: "truncated", raw, model: resolvedModel, usage };
  }
  if (choice.message.parsed == null) {
    return { ok: false, error: "schema_invalid", raw, model: resolvedModel, usage };
  }
  return { ok: true, data: choice.message.parsed as T, raw, model: resolvedModel, usage };
}

async function generateWithJsonObject<T>(
  client: OpenAI,
  model: string,
  req: GenerateRequest<T>,
): Promise<GenerateResult<T>> {
  const jsonSchema = JSON.stringify(z.toJSONSchema(req.schema));
  const completion = await client.chat.completions.create({
    model,
    max_completion_tokens: req.maxTokens,
    messages: [
      {
        role: "system",
        content: `${req.system}\n\nChỉ trả về một đối tượng JSON đúng theo JSON Schema sau, không kèm chữ nào khác:\n${jsonSchema}`,
      },
      { role: "user", content: req.user },
    ],
    response_format: { type: "json_object" },
  });

  const choice = completion.choices[0];
  const usage = toUsage(completion.usage);
  const resolvedModel = completion.model || model;
  const raw = choice?.message.content ?? null;

  if (!choice || raw == null) return { ok: false, error: "unknown", model: resolvedModel, usage };
  if (choice.finish_reason === "length") {
    return { ok: false, error: "truncated", raw, model: resolvedModel, usage };
  }

  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return { ok: false, error: "schema_invalid", raw, model: resolvedModel, usage };
  }
  const parsed = req.schema.safeParse(json);
  if (!parsed.success)
    return { ok: false, error: "schema_invalid", raw, model: resolvedModel, usage };
  return { ok: true, data: parsed.data, raw, model: resolvedModel, usage };
}

function toUsage(usage: OpenAI.CompletionUsage | undefined) {
  return {
    inputTokens: usage?.prompt_tokens ?? 0,
    outputTokens: usage?.completion_tokens ?? 0,
    cacheReadTokens: usage?.prompt_tokens_details?.cached_tokens ?? 0,
  };
}

/** "HTTP 400 model_not_found: The model ... does not exist" — truncated, key-free. */
export function describeOpenAiError(error: unknown): string {
  if (error instanceof OpenAI.APIError) {
    const parts = [error.status ? `HTTP ${error.status}` : error.name, error.code].filter(Boolean);
    return `${parts.join(" ")}: ${redact(error.message)}`.slice(0, 300);
  }
  if (error instanceof Error) return `${error.name}: ${redact(error.message)}`.slice(0, 300);
  return "unknown error";
}

/** Masks anything that looks like an API key, in case a gateway echoes it back. */
function redact(text: string): string {
  return text.replace(/\b(sk-|key-)?[A-Za-z0-9_-]{32,}\b/g, "[redacted]");
}

export function mapOpenAiError(error: unknown): LlmErrorKind {
  if (error instanceof OpenAI.AuthenticationError) return "invalid_key";
  if (error instanceof OpenAI.PermissionDeniedError) return "invalid_key";
  if (error instanceof OpenAI.RateLimitError) {
    // OpenAI reports an empty balance as 429 "insufficient_quota".
    return error.code === "insufficient_quota" ? "no_credit" : "rate_limited";
  }
  if (error instanceof OpenAI.APIConnectionTimeoutError) return "timeout";
  if (error instanceof OpenAI.InternalServerError) return "overloaded";
  if (error instanceof OpenAI.APIError && error.status === 402) return "no_credit";
  return "unknown";
}
