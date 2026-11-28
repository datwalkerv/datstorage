import { Buffer } from "buffer";
import { db } from "@/lib/storage/db";
import type { ID, TelegramRef } from "@/types";
import { getAccount, getClient } from "./client";
import { getTelegram } from "./loader";
import { isRetryable, TgError, toTgError } from "./errors";
import { hasThumbKind, makeThumb } from "@/lib/utils/thumbs";

/** Telegram limits: 512 KB parts; 4000 parts (≈2000 MB) or 8000 with Premium. Files >10 MB must use SaveBigFilePart. */
export const PART_SIZE = 512 * 1024;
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
  /** Locally generated grid thumbnail (also attached to the Telegram document). */
  thumb: Blob | null;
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
 * Upload a browser File directly to Saved Messages as a document.
 * Parts are sent with bounded parallelism; completed part numbers are persisted so that
 * re-selecting the same file after a reload resumes instead of restarting.
 */
export async function uploadFile(
  file: File,
  parentId: ID | null,
  opts: { signal?: AbortSignal; onProgress?: (p: UploadProgress) => void; onStatus?: (s: string) => void } = {},
): Promise<UploadResult> {
  const helpers = await getTelegramHelpers();
  const { Api, generateRandomLong, bigInt } = helpers;
  const client = getClient();
  const { signal, onProgress, onStatus } = opts;

  if (file.size === 0) throw new TgError("UNKNOWN", "Telegram does not accept empty files.");
  if (file.size > maxFileSize()) throw new TgError("FILE_TOO_BIG", `File exceeds Telegram's limit of ${Math.round(maxFileSize() / 1024 / 1024)} MB for this account.`);

  const totalParts = Math.ceil(file.size / PART_SIZE);
  const isBig = file.size > BIG_FILE_THRESHOLD;
  const key = resumeKey(file, parentId);
  let thumb: Blob | null | undefined;

  for (let restart = 0; restart < 2; restart++) {
    // Resume only applies to big files: small-file parts are cheap to resend.
    const saved = isBig && restart === 0 ? await db.uploads.get(key) : undefined;
    const usable = saved && saved.partSize === PART_SIZE && saved.totalParts === totalParts;
    const fileId = usable ? bigInt(saved.fileId) : generateRandomLong(true);
    const done = new Set<number>(usable ? saved.doneParts : []);
    if (usable && done.size) onStatus?.(`Resuming from part ${done.size}/${totalParts}`);

    const report = () => onProgress?.({ sent: Math.min(file.size, done.size * PART_SIZE), total: file.size });
    report();

    let lastPersist = 0;
    const persist = async (force = false) => {
      if (!isBig || (!force && Date.now() - lastPersist < 1000)) return;
      lastPersist = Date.now();
      await db.uploads.put({ key, fileId: fileId.toString(), partSize: PART_SIZE, totalParts, doneParts: [...done], parentId, updatedAt: Date.now() });
    };

    const queue = Array.from({ length: totalParts }, (_, i) => i).filter((i) => !done.has(i));
    const worker = async () => {
      for (let i = queue.shift(); i !== undefined; i = queue.shift()) {
        const part = i;
        const bytes = Buffer.from(await file.slice(part * PART_SIZE, (part + 1) * PART_SIZE).arrayBuffer());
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
      ? new Api.InputFileBig({ id: fileId, parts: totalParts, name: file.name })
      : new Api.InputFile({ id: fileId, parts: totalParts, name: file.name, md5Checksum: "" });

    thumb ??= hasThumbKind(file.name, file.type) ? await makeThumb(file, file.name, file.type) : null;
    // Thumbs are optional: if uploading one fails, send the document without it.
    const inputThumb = thumb ? await uploadThumb(thumb, helpers).catch(() => undefined) : undefined;

    try {
      onStatus?.("Finalizing…");
      const updates = await withRetry(
        () =>
          client.invoke(
            new Api.messages.SendMedia({
              peer: new Api.InputPeerSelf(),
              media: new Api.InputMediaUploadedDocument({
                file: inputFile,
                mimeType: file.type || "application/octet-stream",
                attributes: [new Api.DocumentAttributeFilename({ fileName: file.name })],
                forceFile: true,
                thumb: inputThumb,
              }),
              message: "",
              randomId: generateRandomLong(true),
            }),
          ),
        signal,
        onStatus,
      );
      await db.uploads.delete(key);
      return { tg: extractRef(updates, Api), thumb };
    } catch (e) {
      const m = (e as { errorMessage?: string }).errorMessage ?? "";
      // Telegram discarded our stored parts (they expire) — start over once with a fresh file id.
      if (/^FILE_PART_\d+_MISSING$|FILE_PARTS_INVALID/.test(m) && restart === 0 && usable) {
        await db.uploads.delete(key);
        onStatus?.("Saved parts expired on Telegram — restarting upload");
        continue;
      }
      throw toTgError(e);
    }
  }
  throw new TgError("UNKNOWN", "Upload failed.");
}

/** Thumbs are ≤200 KB, so one SaveFilePart call is enough. */
async function uploadThumb(blob: Blob, { Api, generateRandomLong }: Awaited<ReturnType<typeof getTelegramHelpers>>) {
  const id = generateRandomLong(true);
  const ok = await getClient().invoke(new Api.upload.SaveFilePart({ fileId: id, filePart: 0, bytes: Buffer.from(await blob.arrayBuffer()) }));
  if (!ok) throw new Error("thumb part refused");
  return new Api.InputFile({ id, parts: 1, name: "thumb.jpg", md5Checksum: "" });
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
