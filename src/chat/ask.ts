/** One chat AI call with a hard time limit and the gateway fallback (giaidoan-chat-ai §3.6). */
import { CHAT_SYSTEM_PROMPT } from "../../prompts/chat.v1";
import { ChatOutputSchema, type ChatOutput } from "@/ai/chat-schema";
import type { UserProviders } from "@/ai/providers/from-user-key";
import type { GenerateResult, LlmProvider } from "@/ai/providers/types";

/** Stays under the webhook's maxDuration (60 s) with room to send the answer. */
export const CHAT_AI_TIMEOUT_MS = 45_000;

export async function askChat(
  providers: UserProviders,
  user: string,
  timeoutMs = CHAT_AI_TIMEOUT_MS,
): Promise<GenerateResult<ChatOutput>> {
  const started = Date.now();
  let result = await callWithTimeout(providers.provider, user, timeoutMs);
  const left = timeoutMs - (Date.now() - started);
  if (
    !result.ok &&
    providers.fallbackProvider &&
    (result.error === "unknown" || result.error === "schema_invalid") &&
    left > 5_000
  ) {
    result = await callWithTimeout(providers.fallbackProvider, user, left);
  }
  return result;
}

async function callWithTimeout(
  provider: LlmProvider,
  user: string,
  timeoutMs: number,
): Promise<GenerateResult<ChatOutput>> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<GenerateResult<ChatOutput>>((resolve) => {
    timer = setTimeout(
      () => resolve({ ok: false, error: "timeout", model: provider.model }),
      timeoutMs,
    );
  });
  try {
    return await Promise.race([
      provider.generate({
        system: CHAT_SYSTEM_PROMPT,
        user,
        schema: ChatOutputSchema,
        maxTokens: 4000,
        effort: "low",
      }),
      timeout,
    ]);
  } finally {
    clearTimeout(timer);
  }
}
