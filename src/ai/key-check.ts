/** One cheap call (list models) to tell the user whether a pasted key works. */
import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import { mapAnthropicError } from "./providers/anthropic";
import { mapOpenAiError } from "./providers/openai";
import type { LlmErrorKind } from "./providers/types";

export type KeyCheckResult = { ok: true } | { ok: false; error: LlmErrorKind };

export async function checkApiKey(
  provider: "anthropic" | "openai",
  apiKey: string,
  baseUrl: string | null,
): Promise<KeyCheckResult> {
  try {
    if (provider === "anthropic") {
      const client = new Anthropic({ apiKey, timeout: 15_000, maxRetries: 0 });
      await client.models.list({ limit: 1 });
    } else {
      const client = new OpenAI({
        apiKey,
        baseURL: baseUrl ?? undefined,
        timeout: 15_000,
        maxRetries: 0,
      });
      await client.models.list();
    }
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: provider === "anthropic" ? mapAnthropicError(error) : mapOpenAiError(error),
    };
  }
}
