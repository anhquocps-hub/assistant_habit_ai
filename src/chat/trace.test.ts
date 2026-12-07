import { describe, expect, it } from "vitest";
import { op } from "@/ai/chat-schema";
import { safeCode, Trace } from "./trace";

describe("safeCode", () => {
  it("keeps known codes and hides anything else", () => {
    expect(safeCode("timeout")).toBe("timeout");
    expect(safeCode("max_habits")).toBe("max_habits");
    expect(safeCode("Error: user wrote 'xin chào'")).toBe("other");
    expect(safeCode(null)).toBeNull();
  });
});

describe("Trace", () => {
  it("times steps, keeps the first outcome and records a throw", async () => {
    let now = 1000;
    const t = new Trace("message", () => now);
    await t.step("load", async () => {
      now += 40;
    });
    await t.step(
      "ai",
      async () => {
        now += 2000;
        return { ok: false };
      },
      () => ({ ok: false, code: "timeout" }),
    );
    await expect(
      t.step("save", async () => {
        throw new Error("x");
      }),
    ).rejects.toThrow();
    t.end("ai_error", "timeout");
    t.end("failed", "exception");
    now += 10;
    const r = t.record();
    expect(r.steps).toEqual([
      { s: "load", ms: 40, ok: true },
      { s: "ai", ms: 2000, ok: false, code: "timeout" },
      { s: "save", ms: 0, ok: false, code: "exception" },
    ]);
    expect(r).toMatchObject({ outcome: "ai_error", errorCode: "timeout", totalMs: 2050 });
  });

  it("op kinds without values, unknown step names hidden", async () => {
    const t = new Trace("message");
    t.setOps([op("habit.add", { title: "riêng tư" }), op("habit.add", { title: "x" })]);
    await t.step("tên lạ do lỗi", async () => {});
    const r = t.end("proposal").record();
    expect(r.opsCount).toBe(2);
    expect(r.opKinds).toEqual(["habit.add"]);
    expect(r.steps[0]!.s).toBe("other");
    expect(JSON.stringify(r)).not.toContain("riêng tư");
  });

  it("a trace never ended is recorded as failed", () => {
    expect(new Trace("press").record()).toMatchObject({
      outcome: "failed",
      errorCode: "exception",
    });
  });
});
