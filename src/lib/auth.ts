import { timingSafeEqual } from "node:crypto";

/** Checks `Authorization: Bearer <secret>` in constant time. False if the secret is unset. */
export function hasBearerSecret(req: Request, secret: string | undefined): boolean {
  if (!secret) return false;
  const header = req.headers.get("authorization") ?? "";
  const given = Buffer.from(header.replace(/^Bearer\s+/i, ""));
  const expected = Buffer.from(secret);
  return given.length === expected.length && timingSafeEqual(given, expected);
}
