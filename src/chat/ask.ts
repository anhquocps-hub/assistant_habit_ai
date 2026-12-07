/** One chat AI call with a hard time limit and the gateway fallback (giaidoan-chat-ai §3.6). */
import { CHAT_SYSTEM_PROMPT } from "../../prompts/chat.v2";
import { ChatOutputSchema, type ChatOutput } from "@/ai/chat-schema";
import type { UserProviders } from "@/ai/providers/from-user-key";
import type { GenerateResult, LlmProvider } from "@/ai/providers/types";

/** Stays under the webhook's maxDuration (60 s) with room to send the answer. */
export const CHAT_AI_TIMEOUT_MS = 45_000;

/** The result, plus how many calls it took (2 = the gateway fallback ran). For traces. */
export type AskChatResult = GenerateResult<ChatOutput> & { attempts: number };

export async function askChat(
  providers: UserProviders,
  user: string,
  timeoutMs = CHAT_AI_TIMEOUT_MS,
  system = CHAT_SYSTEM_PROMPT,
): Promise<AskChatResult> {
  const started = Date.now();
  const first = await callWithTimeout(providers.provider, system, user, timeoutMs);
  const left = timeoutMs - (Date.now() - started);
  if (
    !first.ok &&
    providers.fallbackProvider &&
    (first.error === "unknown" || first.error === "schema_invalid") &&
    left > 5_000
  ) {
    const second = await callWithTimeout(providers.fallbackProvider, system, user, left);
    return { ...second, attempts: 2 };
  }
  return { ...first, attempts: 1 };
}

async function callWithTimeout(
  provider: LlmProvider,
  system: string,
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
        system,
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
