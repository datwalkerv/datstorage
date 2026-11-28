import { b64, unb64 } from "@/lib/vault/vault";

/**
 * Client-side file encryption (AES-256-GCM, chunked).
 *
 * Stored on Telegram:  encrypt( header ‖ file )  split into chunks of PLAIN_CHUNK bytes.
 *   header = "DST1" ‖ u32 thumbLen ‖ thumb JPEG   (the grid thumbnail rides inside chunk 0)
 *   chunk i → AES-GCM(key, iv = nonce(8) ‖ u32 i, aad = "dst1:i/total") = exactly ENC_PART bytes
 *   (except the last), so encrypted chunks line up 1:1 with Telegram's 512 KB upload parts.
 * The AAD binds each chunk to its position and the chunk count, so reordering, swapping or
 * truncating chunks fails authentication.
 */
export const ENC_PART = 512 * 1024;
const TAG = 16;
export const PLAIN_CHUNK = ENC_PART - TAG;
const MAGIC = [0x44, 0x53, 0x54, 0x31]; // "DST1"

export interface EncMeta {
  v: 1;
  /** 8 random bytes, base64; unique per file. */
  nonce: string;
  /** Bytes of header before the file's own data in the plaintext stream. */
  headerLen: number;
}

export class CryptoError extends Error {}

export const chunkCount = (plainLen: number) => Math.max(1, Math.ceil(plainLen / PLAIN_CHUNK));
export const encryptedSize = (plainLen: number) => plainLen + TAG * chunkCount(plainLen);
export const newNonce = () => b64(crypto.getRandomValues(new Uint8Array(8)));

export function buildHeader(thumb: Uint8Array | null): Uint8Array<ArrayBuffer> {
  const len = thumb?.length ?? 0;
  const h = new Uint8Array(8 + len);
  h.set(MAGIC);
  new DataView(h.buffer).setUint32(4, len);
  if (thumb) h.set(thumb, 8);
  return h;
}

/** Read the header from decrypted chunk 0. */
export function parseHeader(chunk0: Uint8Array): { headerLen: number; thumb: Uint8Array | null } {
  if (chunk0.length < 8 || MAGIC.some((b, i) => chunk0[i] !== b)) throw new CryptoError("Not a datstorage encrypted file.");
  const len = new DataView(chunk0.buffer, chunk0.byteOffset).getUint32(4);
  if (8 + len > chunk0.length) throw new CryptoError("Corrupted file header.");
  return { headerLen: 8 + len, thumb: len ? chunk0.slice(8, 8 + len) : null };
}

function ivFor(nonce: Uint8Array, i: number) {
  const iv = new Uint8Array(12);
  iv.set(nonce);
  new DataView(iv.buffer).setUint32(8, i);
  return iv;
}
const aad = (i: number, total: number) => new TextEncoder().encode(`dst1:${i}/${total}`);

export async function encryptChunk(key: CryptoKey, nonce: string, i: number, total: number, plain: Uint8Array<ArrayBuffer>) {
  return new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: ivFor(unb64(nonce), i), additionalData: aad(i, total) }, key, plain));
}

export async function decryptChunk(key: CryptoKey, nonce: string, i: number, total: number, ct: Uint8Array<ArrayBuffer>) {
  try {
    return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: ivFor(unb64(nonce), i), additionalData: aad(i, total) }, key, ct));
  } catch {
    throw new CryptoError("This file can't be decrypted: wrong key, or the data on Telegram was changed.");
  }
}

/** Decrypts a Telegram download (chunks of any size) into the file's plaintext, header stripped. */
export async function* decryptStream(key: CryptoKey, meta: EncMeta, fileSize: number, source: AsyncIterable<Uint8Array>) {
  const total = chunkCount(meta.headerLen + fileSize);
  let pending = new Uint8Array(0);
  let i = 0;
  const open = async (ct: Uint8Array<ArrayBuffer>) => {
    const plain = await decryptChunk(key, meta.nonce, i, total, ct);
    return i++ === 0 ? plain.subarray(meta.headerLen) : plain;
  };
  for await (const c of source) {
    const next = new Uint8Array(pending.length + c.length);
    next.set(pending);
    next.set(c, pending.length);
    pending = next;
    while (i < total - 1 && pending.length >= ENC_PART) {
      yield await open(pending.slice(0, ENC_PART));
      pending = pending.slice(ENC_PART);
    }
  }
  if (i !== total - 1 || !pending.length) throw new CryptoError("Encrypted file is incomplete.");
  yield await open(pending);
}

/* ---------------- the per-account file key (lives in memory while unlocked) ---------------- */

let fileKey: CryptoKey | null = null;
export const setFileKey = (k: CryptoKey | null) => void (fileKey = k);
export function requireFileKey(): CryptoKey {
  if (!fileKey) throw new CryptoError("Your encryption key isn't loaded. Unlock datstorage with your password.");
  return fileKey;
}

export const newRawFileKey = () => b64(crypto.getRandomValues(new Uint8Array(32)));
export const importFileKey = (raw: string) => crypto.subtle.importKey("raw", unb64(raw), "AES-GCM", false, ["encrypt", "decrypt"]);
