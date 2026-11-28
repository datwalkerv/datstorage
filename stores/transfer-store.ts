"use client";
import { create } from "zustand";
import { toast } from "sonner";
import { addUploadedFile, ensureFolderPath } from "@/lib/filesystem/fs";
import { uploadFile } from "@/lib/telegram/upload";
import { db } from "@/lib/storage/db";
import { downloadFile } from "@/lib/telegram/files";
import { toTgError } from "@/lib/telegram/errors";
import { downloadBlob, uid } from "@/lib/utils/format";
import { touchOpened } from "@/lib/filesystem/fs";
import type { FileEntry, ID } from "@/types";

export type TransferStatus = "queued" | "running" | "done" | "error" | "cancelled";

export interface Transfer {
  id: string;
  kind: "upload" | "download";
  name: string;
  size: number;
  status: TransferStatus;
  done: number;
  speed: number; // bytes/s, smoothed
  eta: number; // seconds
  note?: string;
  error?: string;
  startedAt?: number;
  // upload-only
  file?: File;
  parentId?: ID | null;
  relDir?: string[]; // folder-upload path segments
  // download-only
  entry?: FileEntry;
}

const MAX_CONCURRENT = 2; // files at once; each upload also runs 4 parallel parts
const controllers = new Map<string, AbortController>();

interface TransferStore {
  items: Transfer[];
  panelOpen: boolean;
  enqueueUploads(files: { file: File; relDir?: string[] }[], parentId: ID | null): void;
  /** Download to disk. Uses the File System Access stream when available for large files. */
  download(entry: FileEntry): Promise<void>;
  cancel(id: string): void;
  retry(id: string): void;
  clearFinished(): void;
  setPanelOpen(v: boolean): void;
}

export const useTransfers = create<TransferStore>((set, get) => {
  const patch = (id: string, p: Partial<Transfer>) => set((s) => ({ items: s.items.map((t) => (t.id === id ? { ...t, ...p } : t)) }));

  function progressTracker(id: string, total: number) {
    let lastT = performance.now();
    let lastB = 0;
    let speed = 0;
    return (bytes: number) => {
      const now = performance.now();
      const dt = (now - lastT) / 1000;
      if (dt >= 0.5 || bytes >= total) {
        const inst = (bytes - lastB) / Math.max(dt, 0.001);
        speed = speed ? speed * 0.7 + inst * 0.3 : inst;
        lastT = now;
        lastB = bytes;
        patch(id, { done: bytes, speed, eta: speed > 0 ? (total - bytes) / speed : Infinity });
      }
    };
  }

  async function runUpload(t: Transfer) {
    const ctl = new AbortController();
    controllers.set(t.id, ctl);
    patch(t.id, { status: "running", startedAt: Date.now(), error: undefined, note: undefined });
    const onBytes = progressTracker(t.id, t.size);
    try {
      const parentId = t.relDir?.length ? await ensureFolderPath(t.relDir, t.parentId ?? null) : (t.parentId ?? null);
      const res = await uploadFile(t.file!, parentId, {
        signal: ctl.signal,
        onProgress: (p) => onBytes(p.sent),
        onStatus: (note) => patch(t.id, { note }),
      });
      const entry = await addUploadedFile({ name: t.file!.name, mime: t.file!.type, size: t.file!.size, parentId, tg: res.tg, enc: res.enc });
      if (res.thumb) await db.thumbs.put({ id: entry.id, blob: res.thumb });
      patch(t.id, { status: "done", done: t.size, note: undefined, file: undefined });
    } catch (e) {
      const err = toTgError(e);
      patch(t.id, err.code === "CANCELLED" ? { status: "cancelled", note: undefined } : { status: "error", error: err.message, note: undefined });
    } finally {
      controllers.delete(t.id);
      pump();
    }
  }

  function pump() {
    const { items } = get();
    let running = items.filter((t) => t.kind === "upload" && t.status === "running").length;
    for (const t of items) {
      if (running >= MAX_CONCURRENT) break;
      if (t.kind === "upload" && t.status === "queued") {
        running++;
        void runUpload(t);
      }
    }
  }

  return {
    items: [],
    panelOpen: false,

    enqueueUploads(files, parentId) {
      const fresh: Transfer[] = files.map(({ file, relDir }) => ({
        id: uid(), kind: "upload", name: file.name, size: file.size, status: "queued", done: 0, speed: 0, eta: Infinity, file, parentId, relDir,
      }));
      set((s) => ({ items: [...s.items, ...fresh], panelOpen: true }));
      pump();
    },

    async download(entry) {
      const id = uid();
      const ctl = new AbortController();
      controllers.set(id, ctl);
      set((s) => ({ items: [...s.items, { id, kind: "download", name: entry.name, size: entry.size, status: "running", done: 0, speed: 0, eta: Infinity, entry, startedAt: Date.now() }], panelOpen: true }));
      const onBytes = progressTracker(id, entry.size);
      let sink: FileSystemWritableFileStream | undefined;
      try {
        // Stream big files to disk where the browser allows it (Chromium); otherwise buffer in memory.
        const picker = (window as unknown as { showSaveFilePicker?: (o: unknown) => Promise<FileSystemFileHandle> }).showSaveFilePicker;
        if (picker && entry.size > 200 * 1024 * 1024) {
          try {
            sink = await (await picker({ suggestedName: entry.name })).createWritable();
          } catch (e) {
            if ((e as Error).name === "AbortError") throw e;
          }
        }
        const blob = await downloadFile(entry, { signal: ctl.signal, sink, onProgress: (r) => onBytes(r) });
        if (blob) downloadBlob(blob, entry.name);
        await touchOpened(entry.id);
        patch(id, { status: "done", done: entry.size });
      } catch (e) {
        const err = toTgError(e);
        patch(id, err.code === "CANCELLED" ? { status: "cancelled" } : { status: "error", error: err.message });
        if (err.code !== "CANCELLED") toast.error(`Download failed: ${err.message}`);
      } finally {
        controllers.delete(id);
      }
    },

    cancel(id) {
      const t = get().items.find((x) => x.id === id);
      if (t?.status === "queued") patch(id, { status: "cancelled" });
      controllers.get(id)?.abort();
    },

    retry(id) {
      const t = get().items.find((x) => x.id === id);
      if (!t) return;
      if (t.kind === "upload" && t.file) {
        patch(id, { status: "queued", error: undefined, done: 0 });
        pump();
      } else if (t.kind === "download" && t.entry) {
        set((s) => ({ items: s.items.filter((x) => x.id !== id) }));
        void get().download(t.entry);
      }
    },

    clearFinished() {
      set((s) => ({ items: s.items.filter((t) => t.status === "running" || t.status === "queued") }));
    },

    setPanelOpen(panelOpen) {
      set({ panelOpen });
    },
  };
});

export const hasActiveTransfers = () => useTransfers.getState().items.some((t) => t.status === "running" || t.status === "queued");
