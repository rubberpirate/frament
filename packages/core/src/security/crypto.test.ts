import { describe, expect, test } from "bun:test";
import { decrypt, encrypt, importMasterKey } from "./crypto.ts";

const keyB64 = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64");

describe("secret encryption", () => {
  test("round-trips and never stores the plaintext", async () => {
    const key = await importMasterKey(keyB64);
    const enc = await encrypt("crm-token-123", key);
    expect(enc.ciphertext).not.toContain("crm-token-123");
    expect(await decrypt(enc, key)).toBe("crm-token-123");
  });

  test("uses a fresh IV each time, so equal secrets don't look equal", async () => {
    const key = await importMasterKey(keyB64);
    const [a, b] = await Promise.all([encrypt("same", key), encrypt("same", key)]);
    expect(a.iv).not.toBe(b.iv);
    expect(a.ciphertext).not.toBe(b.ciphertext);
  });

  test("rejects tampered ciphertext and the wrong key", async () => {
    const key = await importMasterKey(keyB64);
    const enc = await encrypt("value", key);
    const tampered = { ...enc, ciphertext: Buffer.from("x".repeat(30)).toString("base64") };
    expect(decrypt(tampered, key)).rejects.toThrow();

    const otherKey = await importMasterKey(Buffer.alloc(32, 7).toString("base64"));
    expect(decrypt(enc, otherKey)).rejects.toThrow();
  });
});
