import { describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret, lastFour } from "./crypto";
import { checkGatewayUrl, isPrivateIp, validateGatewayUrl } from "./gateway-url";
import { generateLinkCode, linkCodeExpiry, normalizeLinkCode } from "./link-code";

const SECRET = Buffer.alloc(32, 7).toString("base64");

describe("API key encryption", () => {
  it("round-trips and never stores the plain key", () => {
    const enc = encryptSecret("sk-test-1234567890", SECRET);
    expect(enc.ciphertext).not.toContain("sk-test");
    expect(decryptSecret(enc, SECRET)).toBe("sk-test-1234567890");
  });

  it("uses a fresh IV each time", () => {
    expect(encryptSecret("same", SECRET).iv).not.toBe(encryptSecret("same", SECRET).iv);
  });

  it("rejects tampering and the wrong master key", () => {
    const enc = encryptSecret("sk-abc", SECRET);
    const tampered = { ...enc, ciphertext: Buffer.from("xxxxxx").toString("base64") };
    expect(() => decryptSecret(tampered, SECRET)).toThrow();
    expect(() => decryptSecret(enc, Buffer.alloc(32, 9).toString("base64"))).toThrow();
  });

  it("requires a 32-byte master key", () => {
    expect(() => encryptSecret("x", undefined)).toThrow(/not set/);
    expect(() => encryptSecret("x", Buffer.alloc(16).toString("base64"))).toThrow(/32 bytes/);
  });

  it("shows only the last 4 characters", () => {
    expect(lastFour(" sk-abcdef1234 ")).toBe("1234");
  });
});

describe("link codes", () => {
  it("generates 6 unambiguous characters", () => {
    const code = generateLinkCode();
    expect(code).toMatch(/^[A-HJKMNP-Z2-9]{6}$/);
  });

  it("normalizes what users type", () => {
    expect(normalizeLinkCode(" abc-234 ")).toBe("ABC234");
    expect(normalizeLinkCode("abc 2 3 4")).toBe("ABC234");
    expect(normalizeLinkCode("ABC23")).toBeNull();
    expect(normalizeLinkCode("ABC10O")).toBeNull(); // ambiguous characters are never issued
  });

  it("expires after 15 minutes", () => {
    const now = new Date("2026-11-23T10:00:00Z");
    expect(linkCodeExpiry(now).toISOString()).toBe("2026-11-23T10:15:00.000Z");
  });
});

describe("gateway URL guard", () => {
  it("accepts public https URLs and normalizes them", () => {
    expect(checkGatewayUrl("https://modelapi.vn/v1/")).toEqual({
      ok: true,
      url: "https://modelapi.vn/v1",
    });
  });

  it("rejects http, credentials, localhost, private IPs and bare hostnames", () => {
    expect(checkGatewayUrl("http://modelapi.vn/v1")).toMatchObject({ error: "not_https" });
    expect(checkGatewayUrl("https://a:b@modelapi.vn")).toMatchObject({ error: "has_credentials" });
    expect(checkGatewayUrl("https://localhost:8080")).toMatchObject({ error: "private_host" });
    expect(checkGatewayUrl("https://printer.local")).toMatchObject({ error: "private_host" });
    expect(checkGatewayUrl("https://intranet")).toMatchObject({ error: "private_host" });
    expect(checkGatewayUrl("https://192.168.1.10/v1")).toMatchObject({ error: "private_host" });
    expect(checkGatewayUrl("https://[::1]/v1")).toMatchObject({ error: "private_host" });
    expect(checkGatewayUrl("not a url")).toMatchObject({ error: "invalid" });
  });

  it("rejects hostnames that resolve to private addresses (DNS rebinding style)", async () => {
    expect(
      await validateGatewayUrl("https://evil.example", async () => ["10.0.0.5"]),
    ).toMatchObject({
      error: "private_host",
    });
    expect(
      await validateGatewayUrl("https://ok.example/v1", async () => ["104.21.3.4"]),
    ).toMatchObject({ ok: true });
    expect(
      await validateGatewayUrl("https://nope.example", async () => {
        throw new Error("ENOTFOUND");
      }),
    ).toMatchObject({ error: "unresolvable" });
  });

  it("classifies IP ranges", () => {
    for (const ip of [
      "127.0.0.1",
      "10.1.2.3",
      "172.20.0.1",
      "192.168.0.1",
      "169.254.169.254",
      "100.64.0.1",
      "0.0.0.0",
      "::1",
      "fd00::1",
      "fe80::1",
      "::ffff:10.0.0.1",
    ]) {
      expect(isPrivateIp(ip)).toBe(true);
    }
    for (const ip of ["8.8.8.8", "104.21.3.4", "172.32.0.1", "2606:4700::1111"]) {
      expect(isPrivateIp(ip)).toBe(false);
    }
  });
});
