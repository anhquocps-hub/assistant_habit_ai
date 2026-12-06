import { describe, expect, it } from "vitest";
import {
  encodeEveningCallback,
  encodeHabitCallback,
  encodeProposalCallback,
  encodeTaskCallback,
  parseCallback,
} from "./callback-data";

const DAY = "2026-11-24";
const LOG = "0b5c2f1e-8d4a-4c3b-9e2f-1a2b3c4d5e6f";

describe("proposal callback data", () => {
  it("round-trips apply and cancel within 64 bytes", () => {
    const yes = encodeProposalCallback(LOG.toUpperCase(), true);
    expect(yes).toBe(`a:${LOG}:y`);
    expect(Buffer.byteLength(yes)).toBeLessThanOrEqual(64);
    expect(parseCallback(yes)).toEqual({ kind: "proposal", proposalId: LOG, apply: true });
    expect(parseCallback(encodeProposalCallback(LOG, false))).toMatchObject({ apply: false });
    expect(parseCallback(`a:${LOG}:z`)).toBeNull();
    expect(parseCallback("a:not-a-uuid:y")).toBeNull();
  });
});

describe("callback data", () => {
  it("round-trips every kind and stays within 64 bytes", () => {
    const cases = [
      [encodeTaskCallback(DAY, 2, "done"), { kind: "task", dateKey: DAY, slot: 2, action: "done" }],
      [
        encodeEveningCallback(DAY, 3, "postponed"),
        { kind: "evening", dateKey: DAY, slot: 3, target: "postponed" },
      ],
      [
        encodeEveningCallback(DAY, 1, "dropped"),
        { kind: "evening", dateKey: DAY, slot: 1, target: "dropped" },
      ],
      [
        encodeEveningCallback(DAY, 1, "pending"),
        { kind: "evening", dateKey: DAY, slot: 1, target: "pending" },
      ],
      [
        encodeHabitCallback(DAY, LOG, "done"),
        { kind: "habit", dateKey: DAY, logId: LOG, target: "done" },
      ],
      [
        encodeHabitCallback(DAY, LOG, "unknown"),
        { kind: "habit", dateKey: DAY, logId: LOG, target: "unknown" },
      ],
    ] as const;
    for (const [data, parsed] of cases) {
      expect(new TextEncoder().encode(data).length).toBeLessThanOrEqual(64);
      expect(parseCallback(data)).toEqual(parsed);
    }
    expect(encodeEveningCallback(DAY, 2, "postponed")).toBe("e:20261124:2:p");
    expect(encodeHabitCallback(DAY, LOG, "done")).toHaveLength(49);
  });

  it("rejects malformed payloads", () => {
    for (const bad of [
      "",
      "e:20261124:4:d",
      "e:20261124:1:z",
      "e:20261324:1:d",
      "h:20261124:not-a-uuid:d",
      `h:20261124:${LOG}:x`,
      `h:20261124:${LOG}:d:extra`,
      "x:20261124:1:d",
    ]) {
      expect(parseCallback(bad)).toBeNull();
    }
  });
});
