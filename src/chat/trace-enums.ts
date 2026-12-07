/**
 * Trace kinds and outcomes (giaidoan-chat-ai-2 §6.3). No imports: src/db/schema.ts uses these for
 * its enums and is also loaded by drizzle-kit.
 */
export const TRACE_KINDS = ["message", "command", "press"] as const;
export type TraceKind = (typeof TRACE_KINDS)[number];

export const TRACE_OUTCOMES = [
  // message
  "reply",
  "proposal",
  "invalid",
  "noop",
  "ai_error",
  "busy",
  "no_key",
  "too_long",
  "not_linked",
  "duplicate",
  // press
  "applied",
  "cancelled",
  "stale",
  "expired",
  // command
  "command",
  // anything
  "failed",
] as const;
export type TraceOutcome = (typeof TRACE_OUTCOMES)[number];
