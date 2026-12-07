/**
 * Chat traces (giaidoan-chat-ai-2 §6): one record per handled message, command or button press,
 * with each step's timing and the outcome. NEVER any text: no message, no reply, no names, no key,
 * no gateway address. Only fixed codes, numbers and times.
 */
import { randomUUID } from "node:crypto";
import { CHAT_OP_KINDS, type ChatOp } from "@/ai/chat-schema";
import type { ProviderKind } from "@/ai/providers/from-user-key";
import type { LlmUsage } from "@/ai/providers/types";
import { applyErrorCopy } from "@/copy/chat";

import type { TraceKind, TraceOutcome } from "./trace-enums";

export { TRACE_KINDS, TRACE_OUTCOMES, type TraceKind, type TraceOutcome } from "./trace-enums";

const LLM_CODES = [
  "invalid_key",
  "no_credit",
  "rate_limited",
  "overloaded",
  "timeout",
  "refusal",
  "truncated",
  "schema_invalid",
  "unknown",
];
const OTHER_CODES = ["exception", "save_failed", "send_failed", "key_unreadable"];

/** Every code a trace may hold. Anything else is stored as "other" (no raw error text, ever). */
export const TRACE_CODES = new Set<string>([
  ...LLM_CODES,
  ...Object.keys(applyErrorCopy),
  ...OTHER_CODES,
]);

export function safeCode(code: string | null | undefined): string | null {
  if (code == null) return null;
  return TRACE_CODES.has(code) ? code : "other";
}

const STEP_NAMES = new Set([
  "dedupe",
  "key",
  "lock",
  "load",
  "ai",
  "apply",
  "propose",
  "send",
  "find",
  "save",
  "edit",
  "homnay",
  "muctieu",
  "lich",
  "quen",
  "web",
]);

export interface TraceStep {
  /** Step name, from a fixed list. */
  s: string;
  ms: number;
  ok: boolean;
  code?: string;
}

export interface TraceRecord {
  id: string;
  userId: string | null;
  parentId: string | null;
  proposalId: string | null;
  kind: TraceKind;
  outcome: TraceOutcome;
  errorCode: string | null;
  promptVersion: string | null;
  provider: ProviderKind | null;
  model: string | null;
  opsCount: number | null;
  opKinds: string[];
  historyLen: number | null;
  aiAttempts: number | null;
  tokensIn: number | null;
  tokensOut: number | null;
  tokensCacheRead: number | null;
  tokensCacheWrite: number | null;
  totalMs: number;
  steps: TraceStep[];
}

type Fields = Partial<
  Pick<
    TraceRecord,
    | "userId"
    | "parentId"
    | "proposalId"
    | "promptVersion"
    | "provider"
    | "model"
    | "historyLen"
    | "aiAttempts"
  >
>;

export class Trace {
  readonly id = randomUUID();
  private readonly started: number;
  private readonly steps: TraceStep[] = [];
  private fields: Fields = {};
  private ops: ChatOp[] | null = null;
  private usage: LlmUsage | null = null;
  private result: { outcome: TraceOutcome; code: string | null } | null = null;
  /** The slow part runs later (after()); that part writes the trace. */
  deferred = false;

  constructor(
    readonly kind: TraceKind,
    private readonly clock: () => number = Date.now,
  ) {
    this.started = clock();
  }

  /** Times `fn`. `judge` says whether the result counts as ok; a throw is recorded and re-thrown. */
  async step<T>(
    name: string,
    fn: () => Promise<T>,
    judge?: (result: T) => { ok: boolean; code?: string | null },
  ): Promise<T> {
    const at = this.clock();
    const s = STEP_NAMES.has(name) ? name : "other";
    try {
      const result = await fn();
      const verdict = judge?.(result) ?? { ok: true };
      const code = safeCode(verdict.code);
      this.steps.push({ s, ms: this.clock() - at, ok: verdict.ok, ...(code ? { code } : {}) });
      return result;
    } catch (error) {
      this.steps.push({ s, ms: this.clock() - at, ok: false, code: "exception" });
      throw error;
    }
  }

  set(fields: Fields): this {
    this.fields = { ...this.fields, ...fields };
    return this;
  }

  setOps(ops: ChatOp[]): this {
    this.ops = ops;
    return this;
  }

  setUsage(usage: LlmUsage | undefined): this {
    if (usage) this.usage = usage;
    return this;
  }

  /** The first call wins: an early return's outcome is not overwritten by a later `finally`. */
  end(outcome: TraceOutcome, code?: string | null): this {
    this.result ??= { outcome, code: safeCode(code) };
    return this;
  }

  get ended(): boolean {
    return this.result != null;
  }

  record(): TraceRecord {
    const { outcome, code } = this.result ?? { outcome: "failed" as const, code: "exception" };
    const kinds = new Set<string>(CHAT_OP_KINDS);
    return {
      id: this.id,
      userId: this.fields.userId ?? null,
      parentId: this.fields.parentId ?? null,
      proposalId: this.fields.proposalId ?? null,
      kind: this.kind,
      outcome,
      errorCode: code,
      promptVersion: this.fields.promptVersion ?? null,
      provider: this.fields.provider ?? null,
      model: this.fields.model ? this.fields.model.slice(0, 80) : null,
      opsCount: this.ops ? this.ops.length : null,
      opKinds: this.ops ? [...new Set(this.ops.map((o) => o.op))].filter((k) => kinds.has(k)) : [],
      historyLen: this.fields.historyLen ?? null,
      aiAttempts: this.fields.aiAttempts ?? null,
      tokensIn: this.usage?.inputTokens ?? null,
      tokensOut: this.usage?.outputTokens ?? null,
      tokensCacheRead: this.usage?.cacheReadTokens ?? null,
      tokensCacheWrite: this.usage?.cacheWriteTokens ?? null,
      totalMs: this.clock() - this.started,
      steps: this.steps,
    };
  }
}
