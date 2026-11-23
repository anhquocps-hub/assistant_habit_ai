/**
 * Validation of user-supplied OpenAI-compatible gateway URLs (SSRF guard).
 * The server will call this URL with the user's key, so it must be public https.
 */
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

export type GatewayUrlError =
  "invalid" | "not_https" | "has_credentials" | "private_host" | "unresolvable";

export type GatewayUrlResult = { ok: true; url: string } | { ok: false; error: GatewayUrlError };

const BLOCKED_SUFFIXES = [".local", ".localhost", ".internal", ".lan", ".home", ".corp"];

/** Syntax-level checks (no network). Returns the normalized URL without a trailing slash. */
export function checkGatewayUrl(input: string): GatewayUrlResult {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return { ok: false, error: "invalid" };
  }
  if (url.protocol !== "https:") return { ok: false, error: "not_https" };
  if (url.username || url.password) return { ok: false, error: "has_credentials" };
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    host === "localhost" ||
    BLOCKED_SUFFIXES.some((s) => host.endsWith(s)) ||
    !host.includes(".")
  ) {
    if (!isIP(host)) return { ok: false, error: "private_host" };
  }
  if (isIP(host) && isPrivateIp(host)) return { ok: false, error: "private_host" };
  url.hash = "";
  url.search = "";
  return { ok: true, url: url.toString().replace(/\/+$/, "") };
}

/** Full check: syntax, then DNS — every resolved address must be public. */
export async function validateGatewayUrl(
  input: string,
  resolve: (host: string) => Promise<string[]> = defaultResolve,
): Promise<GatewayUrlResult> {
  const syntax = checkGatewayUrl(input);
  if (!syntax.ok) return syntax;
  const host = new URL(syntax.url).hostname.replace(/^\[|\]$/g, "");
  if (isIP(host)) return syntax;
  let addresses: string[];
  try {
    addresses = await resolve(host);
  } catch {
    return { ok: false, error: "unresolvable" };
  }
  if (addresses.length === 0) return { ok: false, error: "unresolvable" };
  if (addresses.some(isPrivateIp)) return { ok: false, error: "private_host" };
  return syntax;
}

async function defaultResolve(host: string): Promise<string[]> {
  const results = await lookup(host, { all: true });
  return results.map((r) => r.address);
}

/** Loopback, private, link-local, CGNAT, unspecified, multicast and their IPv6 forms. */
export function isPrivateIp(ip: string): boolean {
  const v4 = ip.startsWith("::ffff:") ? ip.slice(7) : ip;
  if (isIP(v4) === 4) {
    const [a, b] = v4.split(".").map(Number) as [number, number];
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a >= 224
    );
  }
  const v6 = ip.toLowerCase();
  return (
    v6 === "::" ||
    v6 === "::1" ||
    v6.startsWith("fc") ||
    v6.startsWith("fd") ||
    v6.startsWith("fe8") ||
    v6.startsWith("fe9") ||
    v6.startsWith("fea") ||
    v6.startsWith("feb") ||
    v6.startsWith("ff")
  );
}
