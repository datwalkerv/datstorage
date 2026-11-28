import { Buffer } from "buffer";
import { db } from "@/lib/storage/db";
import type { FileEntry, ID, TelegramRef } from "@/types";
import { getAccount, getClient } from "./client";
import { getTelegram } from "./loader";
import { isRetryable, TgError, toTgError } from "./errors";
import { hasThumbKind, makeThumb } from "@/lib/utils/thumbs";
import { buildHeader, chunkCount, encryptChunk, encryptedSize, ENC_PART, newNonce, parseHeader, PLAIN_CHUNK, requireFileKey } from "@/lib/crypto/file-crypto";

/** Telegram limits: 512 KB parts; 4000 parts (≈2000 MB) or 8000 with Premium. Files >10 MB must use SaveBigFilePart. */
export const PART_SIZE = ENC_PART; // encrypted chunks are exactly one part each
const BIG_FILE_THRESHOLD = 10 * 1024 * 1024;
const PARALLEL_PARTS = 4;
const MAX_ATTEMPTS = 8;

export function maxFileSize(premium = getAccount()?.premium ?? false) {
  return (premium ? 8000 : 4000) * PART_SIZE;
}

export interface UploadProgress {
  sent: number;
  total: number;
}

export interface UploadResult {
  tg: TelegramRef;
  /** Grid thumbnail (also stored encrypted inside the uploaded file). */
  thumb: Blob | null;
  enc: NonNullable<FileEntry["enc"]>;
}

const resumeKey = (f: File, parentId: ID | null) => `${f.name}|${f.size}|${f.lastModified}|${parentId ?? "root"}`;

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((res, rej) => {
    const t = setTimeout(res, ms);
    signal?.addEventListener("abort", () => (clearTimeout(t), rej(new TgError("CANCELLED", "Cancelled."))), { once: true });
  });

const waitOnline = (signal?: AbortSignal) =>
  typeof navigator === "undefined" || navigator.onLine
    ? Promise.resolve()
    : new Promise<void>((res, rej) => {
        window.addEventListener("online", () => res(), { once: true });
        signal?.addEventListener("abort", () => rej(new TgError("CANCELLED", "Cancelled.")), { once: true });
      });

/** Run `fn` with retries for network errors and rate limits (exponential backoff, honours FLOOD_WAIT). */
export async function withRetry<T>(fn: () => Promise<T>, signal?: AbortSignal, onWait?: (msg: string) => void): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    if (signal?.aborted) throw new TgError("CANCELLED", "Cancelled.");
    try {
      return await fn();
    } catch (e) {
      const err = toTgError(e);      if (!isRetryable(err) || attempt >= MAX_ATTEMPTS) throw err;
      await waitOnline(signal);
      const delay = err.code === "FLOOD_WAIT" && err.seconds ? err.seconds * 1000 + 500 : Math.min(30_000, 1000 * 2 ** (attempt - 1));
      onWait?.(err.code === "FLOOD_WAIT" ? `Rate limited, waiting ${Math.ceil(delay / 1000)}s` : `Retrying (${attempt}/${MAX_ATTEMPTS - 1})…`);
      await sleep(delay, signal);
    }
  }
}

/**
 * Encrypt a browser File and upload it to Saved Messages as an opaque document.
 * Parts are sent with bounded parallelism; completed part numbers (plus the file nonce and header)
 * are persisted so that re-selecting the same file after a reload resumes instead of restarting.
 */
export async function uploadFile(
  file: File,
  parentId: ID | null,
  opts: { signal?: AbortSignal; onProgress?: (p: UploadProgress) => void; onStatus?: (s: string) => void } = {},
): Promise<UploadResult> {
  const { Api, generateRandomLong, bigInt } = await getTelegramHelpers();
  const client = getClient();
  const fileKey = requireFileKey();
  const { signal, onProgress, onStatus } = opts;

  if (file.size === 0) throw new TgError("UNKNOWN", "Telegram does not accept empty files.");
  const key = resumeKey(file, parentId);

  // The header (with the thumbnail) is part of the ciphertext, so a resumed upload must reuse the saved one.
  const prior = await db.uploads.get(key);
  let nonce = prior?.nonce;
  let header = prior?.header;
  if (!nonce || !header) {
    onStatus?.("Preparing…");
    const t = hasThumbKind(file.name, file.type) ? await makeThumb(file, file.name, file.type) : null;
    header = buildHeader(t ? new Uint8Array(await t.arrayBuffer()) : null);
    nonce = newNonce();
  }
  const thumbBytes = parseHeader(header).thumb;
  const thumb = thumbBytes ? new Blob([thumbBytes as Uint8Array<ArrayBuffer>], { type: "image/jpeg" }) : null;

  const plainLen = header.length + file.size;
  const encSize = encryptedSize(plainLen);
  if (encSize > maxFileSize()) throw new TgError("FILE_TOO_BIG", `File exceeds Telegram's limit of ${Math.round(maxFileSize() / 1024 / 1024)} MB for this account.`);
  const totalParts = chunkCount(plainLen);
  const isBig = encSize > BIG_FILE_THRESHOLD;
  const plain = new Blob([header, file]);
  // Telegram only sees a random name and a generic type; the real ones stay in the local index.
  const tgName = `${[...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, "0")).join("")}.bin`;

  for (let restart = 0; restart < 2; restart++) {
    // Resume only applies to big files: small-file parts are cheap to resend.
    const saved = isBig && restart === 0 ? prior : undefined;
    const usable = saved && saved.partSize === PART_SIZE && saved.totalParts === totalParts && saved.nonce === nonce;
    const fileId = usable ? bigInt(saved.fileId) : generateRandomLong(true);
    const done = new Set<number>(usable ? saved.doneParts : []);
    if (usable && done.size) onStatus?.(`Resuming from part ${done.size}/${totalParts}`);

    const report = () => onProgress?.({ sent: Math.min(file.size, done.size * PLAIN_CHUNK), total: file.size });
    report();

    let lastPersist = 0;
    const persist = async (force = false) => {
      if (!isBig || (!force && Date.now() - lastPersist < 1000)) return;
      lastPersist = Date.now();
      await db.uploads.put({ key, fileId: fileId.toString(), partSize: PART_SIZE, totalParts, doneParts: [...done], parentId, updatedAt: Date.now(), nonce, header });
    };

    const queue = Array.from({ length: totalParts }, (_, i) => i).filter((i) => !done.has(i));
    const worker = async () => {
      for (let i = queue.shift(); i !== undefined; i = queue.shift()) {
        const part = i;
        const chunk = new Uint8Array(await plain.slice(part * PLAIN_CHUNK, (part + 1) * PLAIN_CHUNK).arrayBuffer());
        const bytes = Buffer.from(await encryptChunk(fileKey, nonce, part, totalParts, chunk));
        await withRetry(
          async () => {
            const ok = await client.invoke(
              isBig
                ? new Api.upload.SaveBigFilePart({ fileId, filePart: part, fileTotalParts: totalParts, bytes })
                : new Api.upload.SaveFilePart({ fileId, filePart: part, bytes }),
            );
            if (!ok) throw new TgError("UNKNOWN", `Telegram refused part ${part}.`);
          },
          signal,
          onStatus,
        );
        done.add(part);
        report();
        await persist();
      }
    };

    try {
      await Promise.all(Array.from({ length: Math.min(PARALLEL_PARTS, queue.length) }, worker));
    } catch (e) {
      await persist(true);
      throw toTgError(e);
    }
    await persist(true);

    const inputFile = isBig
      ? new Api.InputFileBig({ id: fileId, parts: totalParts, name: tgName })
      : new Api.InputFile({ id: fileId, parts: totalParts, name: tgName, md5Checksum: "" });

    try {
      onStatus?.("Finalizing…");
      const updates = await withRetry(
        () =>
          client.invoke(
            new Api.messages.SendMedia({
              peer: new Api.InputPeerSelf(),
              media: new Api.InputMediaUploadedDocument({
                file: inputFile,
                mimeType: "application/octet-stream",
                attributes: [new Api.DocumentAttributeFilename({ fileName: tgName })],
                forceFile: true,
              }),
              message: "",
              randomId: generateRandomLong(true),
            }),
          ),
        signal,
        onStatus,
      );
      await db.uploads.delete(key);
      return { tg: extractRef(updates, Api), thumb, enc: { v: 1, nonce, headerLen: header.length } };
    } catch (e) {
      const m = (e as { errorMessage?: string }).errorMessage ?? "";
      // Telegram discarded our stored parts (they expire) — start over once with a fresh file id.
      if (/^FILE_PART_\d+_MISSING$|FILE_PARTS_INVALID/.test(m) && restart === 0 && usable) {
        onStatus?.("Saved parts expired on Telegram — restarting upload");
        continue;
      }
      throw toTgError(e);
    }
  }
  throw new TgError("UNKNOWN", "Upload failed.");
}

async function getTelegramHelpers() {
  const tg = await getTelegram();
  const { generateRandomLong } = await import("telegram/Helpers");
  const bigInt = (await import("big-integer")).default;
  return { Api: tg.Api, generateRandomLong, bigInt };
}

type TgApi = Awaited<ReturnType<typeof getTelegram>>["Api"];

/** Find the new message (and its document) in the SendMedia result. */
function extractRef(updates: unknown, Api: TgApi): TelegramRef {
  const list = updates instanceof Api.Updates || updates instanceof Api.UpdatesCombined ? updates.updates : [];
  for (const u of list) {
    if ((u instanceof Api.UpdateNewMessage || u instanceof Api.UpdateNewChannelMessage) && u.message instanceof Api.Message) {
      const media = u.message.media;
      const doc = media instanceof Api.MessageMediaDocument && media.document instanceof Api.Document ? media.document : undefined;
      return { chatId: "me", messageId: u.message.id, documentId: doc?.id.toString(), accessHash: doc?.accessHash.toString(), dcId: doc?.dcId };
    }
  }
  throw new TgError("UNKNOWN", "Upload finished but Telegram did not return the new message.");
}
