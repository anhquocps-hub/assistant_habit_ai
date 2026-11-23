import { createAnthropicProvider } from "./anthropic";
import { createOpenAiProvider } from "./openai";
import type { LlmProvider } from "./types";

/**
 * Builds a provider from environment variables. For DEV SCRIPTS ONLY (eval, local tests):
 * in the product, every call uses the user's own key from llm_keys (docs/03 §8).
 *
 * EVAL_PROVIDER=openai (default) -> OPENAI_API_KEY, OPENAI_BASE_URL, OPENAI_MODEL, OPENAI_JSON_MODE
 * EVAL_PROVIDER=anthropic        -> ANTHROPIC_API_KEY
 */
export function providerFromEnv(env: NodeJS.ProcessEnv = process.env): LlmProvider {
  const which = env.EVAL_PROVIDER || "openai";

  if (which === "openai") {
    const apiKey = env.OPENAI_API_KEY;
    if (!apiKey) throw new Error("OPENAI_API_KEY is not set (.env.local or .env)");
    const jsonMode = env.OPENAI_JSON_MODE || "json_schema";
    if (jsonMode !== "json_schema" && jsonMode !== "json_object") {
      throw new Error("OPENAI_JSON_MODE must be json_schema or json_object");
    }
    return createOpenAiProvider({
      apiKey,
      baseURL: env.OPENAI_BASE_URL,
      model: env.OPENAI_MODEL,
      jsonMode,
    });
  }

  if (which === "anthropic") {
    const apiKey = env.ANTHROPIC_API_KEY;
    if (!apiKey) throw new Error("ANTHROPIC_API_KEY is not set (.env.local or .env)");
    return createAnthropicProvider(apiKey);
  }

  throw new Error(`Unknown EVAL_PROVIDER "${which}" (use openai or anthropic)`);
}
