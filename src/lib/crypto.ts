import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { getTokenEncryptionKey } from "@/lib/env";

/**
 * AES-256-GCM for OAuth tokens at rest. Format: v1:<iv>:<tag>:<ciphertext>
 * (base64url). The key never leaves the server; the database only ever holds
 * ciphertext, in columns signed-in users can't read.
 */
const VERSION = "v1";

export class TokenKeyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TokenKeyError";
  }
}

export function parseKey(raw: string | null): Buffer {
  if (!raw) throw new TokenKeyError("TOKEN_ENCRYPTION_KEY is not set");
  const key = /^[0-9a-f]{64}$/i.test(raw) ? Buffer.from(raw, "hex") : Buffer.from(raw, "base64");
  if (key.length !== 32) {
    throw new TokenKeyError("TOKEN_ENCRYPTION_KEY must be 32 bytes (64 hex chars or base64)");
  }
  return key;
}

export function encryptSecret(plaintext: string, rawKey = getTokenEncryptionKey()): string {
  const key = parseKey(rawKey);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [VERSION, iv, tag, ciphertext].map((p) => (typeof p === "string" ? p : p.toString("base64url"))).join(":");
}

export function decryptSecret(payload: string, rawKey = getTokenEncryptionKey()): string {
  const key = parseKey(rawKey);
  const [version, iv, tag, ciphertext] = payload.split(":");
  if (version !== VERSION || !iv || !tag || !ciphertext) {
    throw new TokenKeyError("Unrecognised encrypted token format");
  }
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([
      decipher.update(Buffer.from(ciphertext, "base64url")),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    // Wrong key (e.g. TOKEN_ENCRYPTION_KEY changed) or tampered data.
    throw new TokenKeyError("Could not decrypt the stored token — reconnect the account");
  }
}
