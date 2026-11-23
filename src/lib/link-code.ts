/** Telegram link codes: short, unambiguous, expire after LINK_CODE_TTL_MINUTES. */
import { randomInt } from "node:crypto";

export const LINK_CODE_TTL_MINUTES = 15;
export const LINK_CODE_LENGTH = 6;
// No 0/O, 1/I/L: easy to read aloud and type.
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export function generateLinkCode(rand: (max: number) => number = randomInt): string {
  let code = "";
  for (let i = 0; i < LINK_CODE_LENGTH; i++) code += ALPHABET[rand(ALPHABET.length)];
  return code;
}

/** Accepts what a user might type ("abc 234", " ABC-234 ") and returns the canonical form, or null. */
export function normalizeLinkCode(input: string): string | null {
  const code = input.toUpperCase().replace(/[\s-]/g, "");
  if (code.length !== LINK_CODE_LENGTH) return null;
  return [...code].every((c) => ALPHABET.includes(c)) ? code : null;
}

export function linkCodeExpiry(now: Date): Date {
  return new Date(now.getTime() + LINK_CODE_TTL_MINUTES * 60_000);
}
