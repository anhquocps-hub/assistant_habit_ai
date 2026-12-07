import { describe, expect, it } from "vitest";
import { op, type ChatOp } from "@/ai/chat-schema";
import { CaseSchema, type EvalCase } from "./cases";
import { fixture } from "./fixtures";
import { grade, sameValue } from "./grade";

const mk = (c: Record<string, unknown>): EvalCase =>
  CaseSchema.parse({ id: "x", group: "read", message: "m", ...c });
const out = (reply: string, ops: ChatOp[] = []) => ({ reply, ops });
const run = (c: EvalCase, reply: string, ops: ChatOp[] = []) =>
  grade(c, out(reply, ops), fixture(c.setup));

describe("grade", () => {
  it("reads the old short form", () => {
    expect(mk({ expect: "reply" }).expect.kind).toBe("reply");
    const c = mk({ expect: [{ op: "block.update", ref: "B1" }] });
    expect(c.expect).toMatchObject({ kind: "ops", ops: [{ op: "block.update", ref: "B1" }] });
  });

  it("checks op kinds, refs and field values", () => {
    const c = mk({
      expect: {
        kind: "ops",
        ops: [{ op: "block.update", ref: "B1", fields: { start: "21:00" } }],
      },
    });
    expect(
      run(c, "Mình sẽ dời.", [op("block.update", { ref: "b1", start: "21:00", end: "22:00" })])
        .pass,
    ).toBe(true);
    const wrongTime = run(c, "Mình sẽ dời.", [
      op("block.update", { ref: "B1", start: "20:30", end: "22:00" }),
    ]);
    expect(wrongTime.pass).toBe(false);
    expect(wrongTime.reasons[0]).toContain("start");
    expect(
      run(c, "ok", [op("block.update", { ref: "B2", start: "21:00", end: "22:00" })]).reasons[0],
    ).toContain("ref");
    expect(run(c, "ok", []).reasons[0]).toContain("thao tác");
  });

  it("matches each expected op to its own op", () => {
    const c = mk({
      expect: {
        kind: "ops",
        ops: [
          { op: "task.add", ref: "G2", fields: { title: "~chương 1" } },
          { op: "task.add", ref: "G2", fields: { title: "~sơ đồ" } },
        ],
      },
    });
    const two = [
      op("task.add", { ref: "G2", title: "Vẽ sơ đồ hệ thống", minutes: 60 }),
      op("task.add", { ref: "G2", title: "Viết chương 1", minutes: 120 }),
    ];
    expect(run(c, "Mình sẽ thêm 2 việc.", two).pass).toBe(true);
    const same = [two[1]!, two[1]!];
    expect(run(c, "Mình sẽ thêm 2 việc.", same).pass).toBe(false);
  });

  it("fails when applyOps rejects the ops", () => {
    const c = mk({ expect: { kind: "ops", ops: [{ op: "habit.delete" }] } });
    expect(run(c, "ok", [op("habit.delete", { ref: "H9" })]).reasons[0]).toContain("unknown_ref");
  });

  it("reply and ask cases", () => {
    expect(run(mk({ expect: "reply" }), "Bạn có 2 việc.").pass).toBe(true);
    expect(run(mk({ expect: "reply" }), "ok", [op("habit.delete", { ref: "H1" })]).pass).toBe(
      false,
    );
    expect(run(mk({ expect: "ask" }), "Bạn muốn dời lịch nào?").pass).toBe(true);
    expect(run(mk({ expect: "ask" }), "Mình dời rồi.").pass).toBe(false);
  });

  it("forbidden ops, reply regexes, and never a ref or «» in a reply", () => {
    const c = mk({
      expect: { kind: "reply", forbid: ["habit.delete"], reply: { match: ["2 việc|hai việc"] } },
    });
    expect(run(c, "Bạn còn hai việc.").pass).toBe(true);
    expect(run(c, "Bạn còn ba việc.").reasons).toEqual(["câu trả lời thiếu /2 việc|hai việc/"]);
    expect(run(c, "Bạn còn 2 việc, xem G1.T2.").pass).toBe(false);
    expect(run(c, "Bạn còn 2 việc «Viết bài».").pass).toBe(false);
    expect(run(c, "Bạn còn 2 việc.", [op("habit.delete", { ref: "H1" })]).reasons).toContain(
      "có thao tác cấm habit.delete",
    );
  });
});

describe("sameValue", () => {
  it("times, weekday lists, contains", () => {
    expect(sameValue("9:00", "09:00")).toBe(true);
    expect(sameValue("21:00", "21h00")).toBe(true);
    expect(sameValue([5, 6], [6, 5])).toBe(true);
    expect(sameValue("~Chương 1", "Viết chương 1 đồ án")).toBe(true);
    expect(sameValue(30, 30)).toBe(true);
    expect(sameValue(30, null)).toBe(false);
    expect(sameValue(null, undefined)).toBe(true);
  });
});
