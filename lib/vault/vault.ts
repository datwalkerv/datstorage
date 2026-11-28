import type { VaultRecord, VaultSecret } from "@/types";

/**
 * Client-side credential vault.
 * PBKDF2-HMAC-SHA-256 (600k iterations) → AES-256-GCM, fresh random 12-byte IV per encryption.
 * The KDF parameters are bound as AES-GCM additional data so tampering with them fails decryption.
 * Protects data at rest only: any script running in this origin can read the secret once unlocked.
 */

export const PBKDF2_ITERATIONS = 600_000;
const MIN_ITERATIONS = 100_000;
export const MIN_PASSWORD_LENGTH = 4;

export class VaultError extends Error {
  constructor(
    message: string,
    public code: "WRONG_PASSWORD" | "CORRUPT" | "WEAK_PASSWORD",
  ) {
    super(message);
  }
}

const enc = new TextEncoder();
const dec = new TextDecoder();

export const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
export function unb64(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function aad(r: Pick<VaultRecord, "v" | "kdf" | "iter" | "salt">) {
  return enc.encode(JSON.stringify({ v: r.v, kdf: r.kdf, iter: r.iter, salt: r.salt }));
}

export async function deriveKey(password: string, salt: Uint8Array<ArrayBuffer>, iter: number): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt, iterations: iter }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

function validateRecord(r: unknown): asserts r is VaultRecord {
  const x = r as VaultRecord;
  const ok =
    !!x &&
    x.v === 1 &&
    x.kdf === "PBKDF2-SHA256" &&
    Number.isInteger(x.iter) &&
    x.iter >= MIN_ITERATIONS &&
    x.iter <= 10_000_000 &&
    typeof x.salt === "string" &&
    typeof x.iv === "string" &&
    typeof x.ct === "string";
  if (!ok) throw new VaultError("Stored vault is unreadable or from an unsupported version.", "CORRUPT");
  try {
    if (unb64(x.salt).length !== 16 || unb64(x.iv).length !== 12) throw 0;
  } catch {
    throw new VaultError("Stored vault is corrupted.", "CORRUPT");
  }
}

export function checkPasswordStrength(pw: string) {
  if (pw.length < MIN_PASSWORD_LENGTH) throw new VaultError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`, "WEAK_PASSWORD");
}

/** Encrypt `secret` under `key` with a fresh IV. `meta` carries the KDF params of `key`. */
async function seal(key: CryptoKey, meta: Pick<VaultRecord, "iter" | "salt">, secret: unknown, createdAt: number): Promise<VaultRecord> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const head = { v: 1 as const, kdf: "PBKDF2-SHA256" as const, iter: meta.iter, salt: meta.salt };
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad(head) }, key, enc.encode(JSON.stringify(secret))));
  return { ...head, iv: b64(iv), ct: b64(ct), createdAt, updatedAt: Date.now() };
}

/** Create a new vault (new salt, new key). Returns the record to persist and the in-memory key. */
export async function createVault(password: string, secret: VaultSecret, iter = PBKDF2_ITERATIONS): Promise<{ record: VaultRecord; key: CryptoKey }> {
  checkPasswordStrength(password);
  const saltBytes = crypto.getRandomValues(new Uint8Array(16));
  const key = await deriveKey(password, saltBytes, iter);
  const record = await seal(key, { iter, salt: b64(saltBytes) }, secret, Date.now());
  return { record, key };
}

/** Re-encrypt with an already-unlocked key (e.g. after Telegram re-login). New IV every time. */
export async function resealVault(key: CryptoKey, prev: VaultRecord, secret: VaultSecret): Promise<VaultRecord> {
  validateRecord(prev);
  return seal(key, prev, secret, prev.createdAt);
}

export async function unlockVault(password: string, record: unknown): Promise<{ secret: VaultSecret; key: CryptoKey }> {
  validateRecord(record);
  const key = await deriveKey(password, unb64(record.salt), record.iter);
  return { secret: await openVault(key, record), key };
}

/** Decrypt with an already-derived key (e.g. one remembered from a previous unlock). */
export async function openVault(key: CryptoKey, record: unknown): Promise<VaultSecret> {
  const secret = (await decryptRecord(key, record)) as VaultSecret;
  if (typeof secret.session !== "string" || !Number.isInteger(secret.apiId) || typeof secret.apiHash !== "string" || (secret.fileKey !== undefined && typeof secret.fileKey !== "string"))
    throw new VaultError("Vault contents are invalid.", "CORRUPT");
  return secret;
}

async function decryptRecord(key: CryptoKey, record: unknown): Promise<unknown> {
  validateRecord(record);
  let plain: ArrayBuffer;
  try {
    plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(record.iv), additionalData: aad(record) }, key, unb64(record.ct));
  } catch {
    // GCM can't distinguish wrong password from tampering; wrong password is by far the common case.
    throw new VaultError("Incorrect password.", "WRONG_PASSWORD");
  }
  return JSON.parse(dec.decode(plain));
}

/** Password-encrypt any JSON value in the vault format (used for the file key stored in Telegram). */
export async function sealWithPassword(password: string, value: unknown, iter = PBKDF2_ITERATIONS): Promise<VaultRecord> {
  const saltBytes = crypto.getRandomValues(new Uint8Array(16));
  return seal(await deriveKey(password, saltBytes, iter), { iter, salt: b64(saltBytes) }, value, Date.now());
}

export async function openWithPassword(password: string, record: unknown): Promise<unknown> {
  validateRecord(record);
  return decryptRecord(await deriveKey(password, unb64(record.salt), record.iter), record);
}

export async function changeVaultPassword(oldPassword: string, newPassword: string, record: unknown) {
  const { secret } = await unlockVault(oldPassword, record);
  return createVault(newPassword, secret);
}
