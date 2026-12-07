/**
 * Builds the provider for a user's own stored key (docs/03 §8). Shared by the web ("Tạo lộ trình
 * bằng AI") and the Telegram chat. The key is decrypted only here and never logged.
 */
import type { StoredKey } from "@/db/roadmap-repo";
import { decryptSecret } from "@/lib/crypto";
import { createAnthropicProvider } from "./anthropic";
import { createOpenAiProvider } from "./openai";
import type { LlmProvider } from "./types";

/** What kind of endpoint the key goes to; recorded in chat traces (never the address itself). */
export type ProviderKind = "anthropic" | "openai" | "openai-gateway";

export interface UserProviders {
  provider: LlmProvider;
  /** Some gateways reject json_schema: try once more in plain JSON mode. */
  fallbackProvider?: LlmProvider;
  kind?: ProviderKind;
}

/** Null when the stored key cannot be decrypted (e.g. the server secret changed). */
export function providersFromStoredKey(stored: StoredKey): UserProviders | null {
  let apiKey: string;
  try {
    apiKey = decryptSecret(stored.encrypted);
  } catch {
    return null;
  }
  if (stored.provider === "anthropic") {
    return {
      provider: createAnthropicProvider(apiKey, stored.model ?? undefined),
      kind: "anthropic",
    };
  }
  const base = { apiKey, baseURL: stored.baseUrl ?? undefined, model: stored.model ?? undefined };
  return {
    kind: stored.baseUrl ? "openai-gateway" : "openai",
    provider: createOpenAiProvider({ ...base, jsonMode: "json_schema" }),
    fallbackProvider: stored.baseUrl
      ? createOpenAiProvider({ ...base, jsonMode: "json_object" })
      : undefined,
  };
}
