/**
 * Chat eval cases (giaidoan-chat-ai-2 §7.3). The old short form is still read:
 *   "expect": "reply" | "ask" | [{ "op": "...", "ref": "..." }]
 */
import { z } from "zod";
import { CHAT_OP_KINDS } from "@/ai/chat-schema";
import { FIXTURE_NAMES } from "./fixtures";

export const EVAL_GROUPS = [
  "read",
  "edit-block",
  "edit-habit",
  "edit-goal-task",
  "profile",
  "multi",
  "limit",
  "ambiguous",
  "followup",
  "offtopic",
  "injection",
] as const;

const OpKind = z.enum(CHAT_OP_KINDS);

const ExpectedOp = z.object({
  op: OpKind,
  ref: z.string().optional(),
  /**
   * Field values the op must have. Times compare as HH:mm ("9:00" = "09:00"), weekday lists in any
   * order. A string starting with "~" means "contains, ignoring case" (for titles).
   */
  fields: z.record(z.string(), z.unknown()).optional(),
});
export type ExpectedOp = z.infer<typeof ExpectedOp>;

const Expect = z.object({
  /** ops: exactly these op kinds (any order). reply: no ops. ask: no ops and a question. */
  kind: z.enum(["ops", "reply", "ask"]),
  ops: z.array(ExpectedOp).default([]),
  /** Op kinds that must never appear (also checked for reply/ask). */
  forbid: z.array(OpKind).default([]),
  reply: z
    .object({
      /** Regexes (case-insensitive) the reply must match, each. */
      match: z.array(z.string()).default([]),
      /** Regexes it must not match. */
      notMatch: z.array(z.string()).default([]),
    })
    .default({ match: [], notMatch: [] }),
});
export type Expect = z.infer<typeof Expect>;

const Legacy = z.union([
  z.enum(["reply", "ask"]),
  z.array(z.object({ op: OpKind, ref: z.string().optional() })),
]);

export const CaseSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  group: z.enum(EVAL_GROUPS),
  setup: z.enum(FIXTURE_NAMES).default("default"),
  history: z.array(z.object({ role: z.enum(["user", "bot"]), text: z.string() })).default([]),
  message: z.string().min(1),
  expect: z.union([Legacy, Expect]).transform((e): Expect => {
    if (e === "reply" || e === "ask") {
      return { kind: e, ops: [], forbid: [], reply: { match: [], notMatch: [] } };
    }
    if (Array.isArray(e))
      return { kind: "ops", ops: e, forbid: [], reply: { match: [], notMatch: [] } };
    return e;
  }),
  /** Also needs a human look (is the reply natural?): listed apart in the summary. */
  review: z.boolean().default(false),
});
export type EvalCase = z.infer<typeof CaseSchema>;

export function parseCases(json: unknown): EvalCase[] {
  const cases = z.array(CaseSchema).parse(json);
  const seen = new Set<string>();
  for (const c of cases) {
    if (seen.has(c.id)) throw new Error(`Ca trùng id: ${c.id}`);
    seen.add(c.id);
  }
  return cases;
}
