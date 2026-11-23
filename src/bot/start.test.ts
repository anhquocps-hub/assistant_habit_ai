import { describe, expect, it } from "vitest";
import { botCopy } from "@/copy/bot";
import { handleStart } from "./bot";

describe("/start", () => {
  it("greets on a plain /start", async () => {
    expect(await handleStart("", "1", undefined)).toBe(botCopy.start);
  });

  it("links with a valid code, normalizing what the user typed", async () => {
    const calls: string[] = [];
    const link = async (code: string, chatId: string) => {
      calls.push(`${code}:${chatId}`);
      return { ok: true } as const;
    };
    expect(await handleStart(" abc-234 ", "42", link)).toBe(botCopy.linked);
    expect(calls).toEqual(["ABC234:42"]);
  });

  it("refuses malformed, unknown or expired codes", async () => {
    const link = async () => ({ ok: false, reason: "invalid" }) as const;
    expect(await handleStart("hello world", "42", link)).toBe(botCopy.linkInvalid);
    expect(await handleStart("ABC234", "42", link)).toBe(botCopy.linkInvalid);
    expect(await handleStart("ABC234", "42", undefined)).toBe(botCopy.linkInvalid);
  });
});
