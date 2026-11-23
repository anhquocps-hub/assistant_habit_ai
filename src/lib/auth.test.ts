import { describe, expect, it } from "vitest";
import { hasBearerSecret } from "./auth";

const req = (auth?: string) =>
  new Request("https://x/api/cron/tick", {
    method: "POST",
    headers: auth ? { authorization: auth } : {},
  });

describe("hasBearerSecret", () => {
  it("accepts only the exact secret", () => {
    expect(hasBearerSecret(req("Bearer s3cret"), "s3cret")).toBe(true);
    expect(hasBearerSecret(req("Bearer wrong!"), "s3cret")).toBe(false);
    expect(hasBearerSecret(req("Bearer s3cre"), "s3cret")).toBe(false);
    expect(hasBearerSecret(req(), "s3cret")).toBe(false);
  });

  it("rejects everything when the secret is not configured", () => {
    expect(hasBearerSecret(req("Bearer "), undefined)).toBe(false);
    expect(hasBearerSecret(req("Bearer "), "")).toBe(false);
  });
});
