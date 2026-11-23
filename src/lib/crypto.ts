/**
 * Encryption of users' LLM API keys (docs/03 §9): AES-256-GCM with a master key from
 * KEY_ENCRYPTION_SECRET (32 bytes, base64). The master key never touches the DB or the code.
 * Server-only: never import from a client component.
 */
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export const CURRENT_KEY_VERSION = 1;

export interface EncryptedSecret {
  ciphertext: string;
  iv: string;
  authTag: string;
  keyVersion: number;
}

function masterKey(secret: string | undefined): Buffer {
  if (!secret) throw new Error("KEY_ENCRYPTION_SECRET is not set");
  const key = Buffer.from(secret, "base64");
  if (key.length !== 32) throw new Error("KEY_ENCRYPTION_SECRET must be 32 bytes, base64-encoded");
  return key;
}

export function encryptSecret(
  plain: string,
  secret: string | undefined = process.env.KEY_ENCRYPTION_SECRET,
): EncryptedSecret {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", masterKey(secret), iv);
  const ciphertext = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return {
    ciphertext: ciphertext.toString("base64"),
    iv: iv.toString("base64"),
    authTag: cipher.getAuthTag().toString("base64"),
    keyVersion: CURRENT_KEY_VERSION,
  };
}

export function decryptSecret(
  enc: EncryptedSecret,
  secret: string | undefined = process.env.KEY_ENCRYPTION_SECRET,
): string {
  if (enc.keyVersion !== CURRENT_KEY_VERSION) throw new Error("unknown key version");
  const decipher = createDecipheriv(
    "aes-256-gcm",
    masterKey(secret),
    Buffer.from(enc.iv, "base64"),
  );
  decipher.setAuthTag(Buffer.from(enc.authTag, "base64"));
  return Buffer.concat([
    decipher.update(Buffer.from(enc.ciphertext, "base64")),
    decipher.final(),
  ]).toString("utf8");
}

/** The only part of a key ever shown back to the user. */
export function lastFour(key: string): string {
  return key.trim().slice(-4);
}
