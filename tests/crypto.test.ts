import { describe, it, expect, beforeAll } from "vitest";
import crypto from "node:crypto";
import {
  encryptSecret,
  decryptSecret,
  verifyWhatsAppSignature,
} from "@/lib/crypto";

describe("Crypto & Webhook Security", () => {
  beforeAll(() => {
    process.env.ENCRYPTION_KEY =
      "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
  });

  it("encrypts and decrypts OAuth refresh tokens with AES-256-GCM", () => {
    const token = "1//0gRefreshTokenExampleSecretValue";
    const encrypted = encryptSecret(token);
    expect(encrypted).not.toContain(token);
    expect(encrypted.split(":").length).toBe(3);
    expect(decryptSecret(encrypted)).toBe(token);
  });

  it("verifies valid WhatsApp webhook HMAC-SHA256 signatures and rejects tampered payloads", () => {
    const secret = "test-whatsapp-app-secret";
    const body = JSON.stringify({ object: "whatsapp_business_account", entry: [] });
    const sig =
      "sha256=" +
      crypto.createHmac("sha256", secret).update(body, "utf8").digest("hex");

    expect(verifyWhatsAppSignature(body, sig, secret)).toBe(true);
    expect(verifyWhatsAppSignature(body + " ", sig, secret)).toBe(false);
    expect(verifyWhatsAppSignature(body, null, secret)).toBe(false);
  });
});
