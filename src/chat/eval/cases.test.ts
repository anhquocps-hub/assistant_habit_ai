/**
 * The eval cases file is checked in CI without calling any AI: every case parses, its regexes
 * compile, and every expected change is possible on its sample user (so a failing eval run means
 * the AI was wrong, not the case).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { op, type ChatOp } from "@/ai/chat-schema";
import { applyOps } from "../apply-ops";
import { EVAL_GROUPS, parseCases } from "./cases";
import { fixture } from "./fixtures";
import { grade } from "./grade";

const cases = parseCases(JSON.parse(readFileSync("tests/fixtures/chat/cases.json", "utf8")));

/** The expected ops as an AI could have sent them ("~text" becomes the text). */
function idealOps(c: (typeof cases)[number]): ChatOp[] {
  return c.expect.ops.map((e) => {
    const fields = Object.fromEntries(
      Object.entries(e.fields ?? {}).map(([k, v]) => [
        k,
        typeof v === "string" && v.startsWith("~") ? v.slice(1) : v,
      ]),
    );
    return op(e.op, { ref: e.ref ?? null, ...fields } as Partial<ChatOp>);
  });
}

describe("eval cases file", () => {
  it("has about 50 cases in every group", () => {
    expect(cases.length).toBeGreaterThanOrEqual(45);
    for (const g of EVAL_GROUPS) {
      expect(cases.filter((c) => c.group === g).length, g).toBeGreaterThan(0);
    }
  });

  it.each(cases.map((c) => [c.id, c] as const))("%s is possible and gradable", (_id, c) => {
    for (const re of [...c.expect.reply.match, ...c.expect.reply.notMatch]) {
      expect(() => new RegExp(re, "iu")).not.toThrow();
    }
    if (c.expect.kind !== "ops") return;
    const ops = idealOps(c);
    const applied = applyOps(fixture(c.setup), ops);
    expect(applied.ok ? "ok" : `${applied.error} ${applied.detail}`).toBe("ok");
    // The ideal answer passes the grader (with a neutral reply).
    expect(grade(c, { reply: "Mình sẽ đổi như bạn nói.", ops }, fixture(c.setup)).reasons).toEqual(
      [],
    );
  });
});
