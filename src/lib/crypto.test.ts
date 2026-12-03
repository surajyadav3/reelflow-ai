import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret, TokenKeyError } from "@/lib/crypto";

const KEY = randomBytes(32).toString("base64");

describe("token encryption", () => {
  it("round-trips and never stores plaintext", () => {
    const token = "1//0g-refresh-token-example";
    const sealed = encryptSecret(token, KEY);
    expect(sealed.startsWith("v1:")).toBe(true);
    expect(sealed).not.toContain(token);
    expect(decryptSecret(sealed, KEY)).toBe(token);
  });

  it("uses a fresh IV each time", () => {
    expect(encryptSecret("same", KEY)).not.toBe(encryptSecret("same", KEY));
  });

  it("accepts a 64-char hex key", () => {
    const hex = randomBytes(32).toString("hex");
    expect(decryptSecret(encryptSecret("x", hex), hex)).toBe("x");
  });

  it("fails closed with a wrong key, tampering or a bad key", () => {
    const sealed = encryptSecret("secret", KEY);
    expect(() => decryptSecret(sealed, randomBytes(32).toString("base64"))).toThrow(TokenKeyError);
    const parts = sealed.split(":");
    parts[3] = Buffer.from("tampered").toString("base64url");
    expect(() => decryptSecret(parts.join(":"), KEY)).toThrow(TokenKeyError);
    expect(() => encryptSecret("x", "too-short")).toThrow(/32 bytes/);
    expect(() => encryptSecret("x", null)).toThrow(/not set/);
  });
});
