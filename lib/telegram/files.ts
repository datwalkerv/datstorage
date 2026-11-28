import type { FileEntry } from "@/types";
import { getClient } from "./client";
import { getTelegram } from "./loader";
import { TgError, toTgError } from "./errors";
import { withRetry } from "./upload";
import { decryptChunk, decryptStream, chunkCount, ENC_PART, parseHeader, requireFileKey } from "@/lib/crypto/file-crypto";

const CHUNK = 512 * 1024;

type TgApi = Awaited<ReturnType<typeof getTelegram>>["Api"];

/** Fetch the message fresh (this also refreshes the expiring file_reference). */
async function fetchMessage(Api: TgApi, f: FileEntry) {
  const [msg] = await getClient().getMessages(new Api.InputPeerSelf(), { ids: [f.tg.messageId] });
  if (!(msg instanceof Api.Message) || !(msg.media instanceof Api.MessageMediaDocument)) throw new TgError("NOT_FOUND", `"${f.name}" no longer exists in your Saved Messages.`);
  return msg;
}

export interface DownloadOpts {
  signal?: AbortSignal;
  onProgress?: (received: number, total: number) => void;
  /** Write chunks here instead of buffering (File System Access API stream). */
  sink?: FileSystemWritableFileStream;
}

/**
 * Download straight from Telegram's DC to the browser.
 * Without a sink the file is assembled as a Blob (memory-bound); with a sink it streams to disk.
 */
export async function downloadFile(f: FileEntry, { signal, onProgress, sink }: DownloadOpts = {}): Promise<Blob | null> {
  const { Api } = await getTelegram();
  try {
    const key = f.enc ? requireFileKey() : null; // fail before downloading anything if locked
    const msg = await withRetry(() => fetchMessage(Api, f), signal);
    const chunks: BlobPart[] = [];
    let received = 0;
    onProgress?.(0, f.size);
    const raw = getClient().iterDownload({ file: msg.media, requestSize: f.enc ? ENC_PART : CHUNK, msgData: [new Api.InputPeerSelf(), msg.id] });
    const source = key && f.enc ? decryptStream(key, f.enc, f.size, raw as AsyncIterable<Uint8Array>) : raw;
    for await (const chunk of source) {
      if (signal?.aborted) throw new TgError("CANCELLED", "Cancelled.");
      if (sink) await sink.write(chunk as unknown as Uint8Array<ArrayBuffer>);
      else chunks.push(chunk as unknown as Uint8Array<ArrayBuffer>);
      received += chunk.length;
      onProgress?.(received, f.size);
    }
    if (sink) {
      await sink.close();
      return null;
    }
    return new Blob(chunks, { type: f.mime });
  } catch (e) {
    if (sink) await sink.abort().catch(() => {});
    throw toTgError(e);
  }
}

/** The document's own Telegram thumbnail (ours from upload, or one Telegram generated), or null if it has none. */
export async function downloadThumb(f: FileEntry): Promise<Blob | null> {
  const { Api } = await getTelegram();
  const msg = await withRetry(() => fetchMessage(Api, f));
  if (f.enc) {
    // Encrypted files carry their thumbnail in chunk 0: fetch just that one part and decrypt it.
    const key = requireFileKey();
    let first: Uint8Array | undefined;
    for await (const c of getClient().iterDownload({ file: msg.media, requestSize: ENC_PART, limit: 1, msgData: [new Api.InputPeerSelf(), msg.id] })) {
      first = c as unknown as Uint8Array;
      break;
    }
    if (!first) return null;
    const plain = await decryptChunk(key, f.enc.nonce, 0, chunkCount(f.enc.headerLen + f.size), first as Uint8Array<ArrayBuffer>);
    const thumb = parseHeader(plain).thumb;
    return thumb ? new Blob([thumb as Uint8Array<ArrayBuffer>], { type: "image/jpeg" }) : null;
  }
  const doc = (msg.media as InstanceType<TgApi["MessageMediaDocument"]>).document;
  // Real JPEG sizes only; "stripped"/"path" thumbs are tiny placeholders.
  const sizes = doc instanceof Api.Document ? (doc.thumbs ?? []).filter((t) => t instanceof Api.PhotoSize || t instanceof Api.PhotoCachedSize) : [];
  if (!sizes.length) return null;
  const bytes = await withRetry(() => getClient().downloadMedia(msg, { thumb: sizes[sizes.length - 1] }));
  return bytes && typeof bytes !== "string" ? new Blob([bytes as unknown as Uint8Array<ArrayBuffer>], { type: "image/jpeg" }) : null;
}

/** Permanently delete the Telegram messages backing these files. */
export async function deleteMessages(files: FileEntry[]) {
  const { Api } = await getTelegram();
  const ids = files.filter((f) => f.tg.chatId === "me").map((f) => f.tg.messageId);
  for (let i = 0; i < ids.length; i += 100) {
    await withRetry(() => getClient().invoke(new Api.messages.DeleteMessages({ id: ids.slice(i, i + 100), revoke: true })));
  }
}

/** Return the ids of files whose Telegram message is gone or no longer holds a document. */
export async function findMissing(files: FileEntry[], onProgress?: (done: number, total: number) => void): Promise<Set<string>> {
  const { Api } = await getTelegram();
  const missing = new Set<string>();
  for (let i = 0; i < files.length; i += 100) {
    const batch = files.slice(i, i + 100);
    const msgs = await withRetry(() => getClient().getMessages(new Api.InputPeerSelf(), { ids: batch.map((f) => f.tg.messageId) }));
    batch.forEach((f, j) => {
      const m = msgs[j];
      if (!(m instanceof Api.Message) || !(m.media instanceof Api.MessageMediaDocument)) missing.add(f.id);
    });
    onProgress?.(Math.min(i + 100, files.length), files.length);
  }
  return missing;
}
