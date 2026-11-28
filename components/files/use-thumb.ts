"use client";
import { useCallback, useEffect, useState } from "react";
import { db } from "@/lib/storage/db";
import { downloadFile, downloadThumb } from "@/lib/telegram/files";
import { toTgError } from "@/lib/telegram/errors";
import { hasThumbKind, makeThumb } from "@/lib/utils/thumbs";
import { kindOf } from "@/lib/utils/filetype";
import { useSession } from "@/stores/session-store";
import type { FileEntry } from "@/types";

// shortcut: object URLs live for the session (thumbs are ~20 KB each); add LRU revoke if folders get huge.
const urls = new Map<string, string | null>();
const inflight = new Map<string, Promise<string | null | undefined>>();

const MAX_PARALLEL = 3; // keep Telegram requests polite while scrolling
let active = 0;
const waiting: (() => void)[] = [];
async function slot<T>(fn: () => Promise<T>): Promise<T> {
  if (active >= MAX_PARALLEL) await new Promise<void>((r) => waiting.push(r));
  active++;
  try {
    return await fn();
  } finally {
    active--;
    waiting.shift()?.();
  }
}

const FULL_IMAGE_FALLBACK = 8 * 1024 * 1024; // images without a Telegram thumb: download whole file if small

/** string = thumb URL, null = file has no thumb (cached), undefined = couldn't check now (offline/error). */
async function resolve(f: FileEntry, connected: boolean): Promise<string | null | undefined> {
  const row = await db.thumbs.get(f.id);
  if (row) return row.blob ? URL.createObjectURL(row.blob) : null;
  if (!connected) return undefined;
  try {
    let blob = await slot(() => downloadThumb(f));
    if (!blob && kindOf(f.name, f.mime) === "image" && f.size <= FULL_IMAGE_FALLBACK) {
      const full = await slot(() => downloadFile(f));
      blob = full && (await makeThumb(full, f.name, f.mime));
    }
    await db.thumbs.put({ id: f.id, blob });
    return blob ? URL.createObjectURL(blob) : null;
  } catch (e) {
    return toTgError(e).code === "NOT_FOUND" ? null : undefined;
  }
}

/** Lazily loads a grid thumbnail once the element scrolls near the viewport. */
export function useThumb(f: FileEntry | undefined) {
  const connected = useSession((s) => s.tg === "connected");
  const eligible = !!f && !f.missing && hasThumbKind(f.name, f.mime);
  const id = f?.id;
  const [url, setUrl] = useState<string | null>(() => (id ? (urls.get(id) ?? null) : null));
  const [visible, setVisible] = useState(false);

  const ref = useCallback((el: HTMLElement | null) => {
    if (!el) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && (setVisible(true), io.disconnect()), { rootMargin: "300px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!eligible || !visible || !id || urls.has(id)) return;
    let alive = true;
    let p = inflight.get(id);
    if (!p) {
      p = resolve(f!, connected).finally(() => inflight.delete(id));
      inflight.set(id, p);
    }
    void p.then((u) => {
      if (u !== undefined) urls.set(id, u);
      if (alive && u) setUrl(u);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- f is identified by id
  }, [id, eligible, visible, connected]);

  return [eligible ? ref : undefined, url] as const;
}
