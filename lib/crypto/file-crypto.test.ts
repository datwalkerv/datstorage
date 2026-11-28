import { describe, expect, it } from "vitest";
import { buildHeader, chunkCount, decryptChunk, decryptStream, encryptChunk, ENC_PART, encryptedSize, importFileKey, newNonce, newRawFileKey, parseHeader, PLAIN_CHUNK, type EncMeta } from "./file-crypto";

/** Mirrors the upload path: encrypt(header ‖ file) chunk by chunk. */
async function encryptAll(key: CryptoKey, file: Uint8Array, thumb: Uint8Array | null) {
  const header = buildHeader(thumb);
  const plain = new Uint8Array(header.length + file.length);
  plain.set(header);
  plain.set(file, header.length);
  const meta: EncMeta = { v: 1, nonce: newNonce(), headerLen: header.length };
  const total = chunkCount(plain.length);
  const parts: Uint8Array[] = [];
  for (let i = 0; i < total; i++) parts.push(await encryptChunk(key, meta.nonce, i, total, plain.slice(i * PLAIN_CHUNK, (i + 1) * PLAIN_CHUNK)));
  return { meta, parts, total };
}

async function collect(gen: AsyncIterable<Uint8Array>) {
  const chunks: Uint8Array[] = [];
  for await (const c of gen) chunks.push(c);
  const out = new Uint8Array(chunks.reduce((a, c) => a + c.length, 0));
  let o = 0;
  for (const c of chunks) out.set(c, (o += c.length) - c.length);
  return out;
}

/** Re-split ciphertext into arbitrary sizes, like a network download might. */
async function* rechunk(parts: Uint8Array[], size: number) {
  const all = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
  let o = 0;
  for (const p of parts) all.set(p, (o += p.length) - p.length);
  for (let i = 0; i < all.length; i += size) yield all.slice(i, i + size);
}

const bytes = (n: number) => Uint8Array.from({ length: n }, (_, i) => (i * 31 + 7) & 255);

describe("file crypto", async () => {
  const key = await importFileKey(newRawFileKey());

  it("round-trips multi-chunk files with an embedded thumbnail, regardless of download chunking", async () => {
    const file = bytes(PLAIN_CHUNK * 2 + 1234);
    const thumb = bytes(5000);
    const { meta, parts } = await encryptAll(key, file, thumb);
    expect(parts.slice(0, -1).every((p) => p.length === ENC_PART)).toBe(true); // aligns with Telegram parts
    expect(parts.reduce((a, p) => a + p.length, 0)).toBe(encryptedSize(meta.headerLen + file.length));
    for (const size of [ENC_PART, 100_000, 777_777]) expect(await collect(decryptStream(key, meta, file.length, rechunk(parts, size)))).toEqual(file);
    expect(parseHeader(await decryptChunk(key, meta.nonce, 0, parts.length, parts[0] as Uint8Array<ArrayBuffer>)).thumb).toEqual(thumb);
  });

  it("handles tiny files without a thumbnail", async () => {
    const file = bytes(10);
    const { meta, parts } = await encryptAll(key, file, null);
    expect(parts).toHaveLength(1);
    expect(await collect(decryptStream(key, meta, file.length, rechunk(parts, ENC_PART)))).toEqual(file);
  });

  it("rejects tampering, reordering, truncation and the wrong key", async () => {
    const file = bytes(PLAIN_CHUNK * 2);
    const { meta, parts } = await encryptAll(key, file, null);
    const flipped = parts.map((p) => p.slice());
    flipped[1][10] ^= 1;
    await expect(collect(decryptStream(key, meta, file.length, rechunk(flipped, ENC_PART)))).rejects.toThrow();
    await expect(collect(decryptStream(key, meta, file.length, rechunk([parts[1], parts[0], parts[2]], ENC_PART)))).rejects.toThrow();
    await expect(collect(decryptStream(key, meta, file.length, rechunk(parts.slice(0, 2), ENC_PART)))).rejects.toThrow();
    const other = await importFileKey(newRawFileKey());
    await expect(collect(decryptStream(other, meta, file.length, rechunk(parts, ENC_PART)))).rejects.toThrow();
  });
});
