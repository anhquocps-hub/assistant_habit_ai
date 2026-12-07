import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { GenerateRequest, GenerateResult, LlmErrorKind, LlmProvider } from "./types";

export const ANTHROPIC_DEFAULT_MODEL = "claude-opus-5-5";

/**
 * Claude provider. Always called with the USER's own API key (docs/03 §8).
 * The key is never logged; errors are reduced to an LlmErrorKind.
 */
export function createAnthropicProvider(
  apiKey: string,
  model = ANTHROPIC_DEFAULT_MODEL,
): LlmProvider {
  const client = new Anthropic({ apiKey, timeout: 120_000, maxRetries: 1 });

  return {
    id: "anthropic",
    model,
    async generate<T>(req: GenerateRequest<T>): Promise<GenerateResult<T>> {
      try {
        const response = await client.beta.messages.parse({
          model,
          max_tokens: req.maxTokens,
          system: req.system,
          messages: [{ role: "user", content: req.user }],
          output_config: {
            effort: req.effort ?? "medium",
            format: zodOutputFormat(req.schema),
          },
          // If the model declines, the API retries on a fallback model in the same call.
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
        });

        const usage = {
          inputTokens: response.usage.input_tokens,
          outputTokens: response.usage.output_tokens,
          cacheReadTokens: response.usage.cache_read_input_tokens ?? 0,
          cacheWriteTokens: response.usage.cache_creation_input_tokens ?? 0,
        };
        const raw = response.content;

        if (response.stop_reason === "refusal") {
          return { ok: false, error: "refusal", raw, model: response.model, usage };
        }
        if (response.stop_reason === "max_tokens") {
          return { ok: false, error: "truncated", raw, model: response.model, usage };
        }
        if (response.parsed_output == null) {
          return { ok: false, error: "schema_invalid", raw, model: response.model, usage };
        }
        return { ok: true, data: response.parsed_output as T, raw, model: response.model, usage };
      } catch (error) {
        return { ok: false, error: mapAnthropicError(error), model };
      }
    },
  };
}

export function mapAnthropicError(error: unknown): LlmErrorKind {
  if (error instanceof Anthropic.AuthenticationError) return "invalid_key";
  if (error instanceof Anthropic.PermissionDeniedError) return "invalid_key";
  if (error instanceof Anthropic.RateLimitError) return "rate_limited";
  if (error instanceof Anthropic.APIConnectionTimeoutError) return "timeout";
  if (error instanceof Anthropic.BadRequestError) {
    // Out-of-credit is reported as a 400 billing error.
    return /credit|billing/i.test(error.message) ? "no_credit" : "unknown";
  }
  if (error instanceof Anthropic.InternalServerError) return "overloaded";
  if (error instanceof Anthropic.APIError && error.status === 529) return "overloaded";
  return "unknown";
}
