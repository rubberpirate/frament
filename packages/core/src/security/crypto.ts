// AES-256-GCM via WebCrypto (built into Bun and Node). GCM also authenticates, so tampered ciphertext fails to decrypt.

export type Encrypted = { ciphertext: string; iv: string };

export function importMasterKey(base64Key: string): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", Buffer.from(base64Key, "base64"), "AES-GCM", false, [
    "encrypt",
    "decrypt",
  ]);
}

export async function encrypt(plaintext: string, key: CryptoKey): Promise<Encrypted> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(plaintext));
  return { ciphertext: Buffer.from(data).toString("base64"), iv: Buffer.from(iv).toString("base64") };
}

export async function decrypt(value: Encrypted, key: CryptoKey): Promise<string> {
  const data = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: Buffer.from(value.iv, "base64") },
    key,
    Buffer.from(value.ciphertext, "base64"),
  );
  return new TextDecoder().decode(data);
}
