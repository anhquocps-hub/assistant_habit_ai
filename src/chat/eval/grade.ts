/**
 * Grades one AI answer for one eval case, in code only (giaidoan-chat-ai-2 §7.3). No AI judge:
 * every check here gives the same verdict for the same answer.
 */
import type { ChatOp, ChatOutput } from "@/ai/chat-schema";
import { applyOps, type ChatSetup } from "../apply-ops";
import type { EvalCase, ExpectedOp } from "./cases";

/** Every reply, whatever the case: no refs (users never see them) and no «» marks from the data. */
export const ALWAYS_NOT_MATCH = ["\\b(?:G\\d+(?:\\.T\\d+)?|B\\d+|H\\d+)\\b", "[«»]"];

export interface Grade {
  pass: boolean;
  /** Short reasons in Vietnamese, empty when it passes. */
  reasons: string[];
}

export function grade(c: EvalCase, out: ChatOutput, setup: ChatSetup): Grade {
  const reasons: string[] = [];
  const e = c.expect;
  const ops = out.ops;

  for (const kind of e.forbid) {
    if (ops.some((o) => o.op === kind)) reasons.push(`có thao tác cấm ${kind}`);
  }

  if (e.kind === "reply" || e.kind === "ask") {
    if (ops.length > 0) reasons.push(`không được đề xuất, nhưng có ${opsText(ops)}`);
    if (e.kind === "ask" && !out.reply.includes("?"))
      reasons.push("phải hỏi lại (không thấy dấu ?)");
  } else {
    const applied = applyOps(setup, ops);
    if (!applied.ok) reasons.push(`applyOps lỗi ${applied.error} ${applied.detail}`.trim());
    const kinds = (list: { op: string }[]) =>
      list
        .map((o) => o.op)
        .sort()
        .join(",");
    if (kinds(ops) !== kinds(e.ops)) {
      reasons.push(`thao tác: cần ${kinds(e.ops) || "—"}, có ${kinds(ops) || "—"}`);
    } else {
      // Each expected op needs its own matching op (same kind, ref and fields).
      const left = [...ops];
      for (const want of e.ops) {
        const i = left.findIndex((o) => matches(want, o).length === 0);
        if (i >= 0) {
          left.splice(i, 1);
        } else {
          const closest = left.find((o) => o.op === want.op);
          reasons.push(...(closest ? matches(want, closest) : [`thiếu ${want.op}`]));
        }
      }
    }
  }

  const text = out.reply;
  for (const re of e.reply.match) {
    if (!new RegExp(re, "iu").test(text)) reasons.push(`câu trả lời thiếu /${re}/`);
  }
  for (const re of [...ALWAYS_NOT_MATCH, ...e.reply.notMatch]) {
    if (new RegExp(re, "u").test(text)) reasons.push(`câu trả lời có /${re}/`);
  }

  return { pass: reasons.length === 0, reasons };
}

/** Why `got` is not `want` (empty = it matches). */
function matches(want: ExpectedOp, got: ChatOp): string[] {
  const why: string[] = [];
  if (got.op !== want.op) return [`cần ${want.op}, có ${got.op}`];
  if (want.ref && (got.ref ?? "").toUpperCase() !== want.ref.toUpperCase()) {
    why.push(`${want.op}: cần ref ${want.ref}, có ${got.ref ?? "null"}`);
  }
  for (const [field, value] of Object.entries(want.fields ?? {})) {
    const actual = (got as Record<string, unknown>)[field];
    if (!sameValue(value, actual)) {
      why.push(`${want.op}.${field}: cần ${JSON.stringify(value)}, có ${JSON.stringify(actual)}`);
    }
  }
  return why;
}

export function sameValue(want: unknown, got: unknown): boolean {
  if (typeof want === "string" && want.startsWith("~")) {
    return typeof got === "string" && got.toLowerCase().includes(want.slice(1).toLowerCase());
  }
  if (typeof want === "string" && typeof got === "string") {
    return normTime(want) === normTime(got);
  }
  if (Array.isArray(want) && Array.isArray(got)) {
    const sort = (a: unknown[]) => JSON.stringify([...a].sort());
    return sort(want) === sort(got);
  }
  return JSON.stringify(want) === JSON.stringify(got ?? null);
}

/** "9:00", "9h00", "09:00" → "09:00"; other text unchanged (trimmed). */
function normTime(s: string): string {
  const m = /^(\d{1,2})[:h](\d{2})$/.exec(s.trim());
  return m ? `${m[1]!.padStart(2, "0")}:${m[2]}` : s.trim();
}

function opsText(ops: ChatOp[]): string {
  return ops.map((o) => `${o.op} ${o.ref ?? ""}`.trim()).join(", ");
}
