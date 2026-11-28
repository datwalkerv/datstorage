"use client";
import { useEffect, useState } from "react";
import { Download, Info, Loader2, X, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { downloadFile } from "@/lib/telegram/files";
import { toTgError } from "@/lib/telegram/errors";
import { kindOf } from "@/lib/utils/filetype";
import { formatBytes, formatDate } from "@/lib/utils/format";
import { useSession } from "@/stores/session-store";
import { useTransfers } from "@/stores/transfer-store";
import { useUi } from "@/stores/ui-store";
import type { FileEntry } from "@/types";
import { FileIcon } from "./file-icon";

const PREVIEW_LIMIT: Partial<Record<ReturnType<typeof kindOf>, number>> = {
  image: 50 * 1024 * 1024,
  pdf: 100 * 1024 * 1024,
  text: 5 * 1024 * 1024,
  audio: 300 * 1024 * 1024,
  video: 300 * 1024 * 1024,
};

/* Small in-memory cache of preview blobs so flipping between files doesn't re-download. */
const cache = new Map<string, { url: string; text?: string; size: number }>();
const CACHE_BYTES = 400 * 1024 * 1024;
function remember(id: string, v: { url: string; text?: string; size: number }) {
  cache.set(id, v);
  let total = [...cache.values()].reduce((a, x) => a + x.size, 0);
  for (const [k, x] of cache) {
    if (total <= CACHE_BYTES || k === id) break;
    URL.revokeObjectURL(x.url);
    cache.delete(k);
    total -= x.size;
  }
}

export function PreviewPanel({ file, onClose }: { file: FileEntry; onClose: () => void }) {
  const connected = useSession((s) => s.tg === "connected");
  const download = useTransfers((s) => s.download);
  const openDialog = useUi((s) => s.open);
  const kind = kindOf(file.name, file.mime);
  const limit = PREVIEW_LIMIT[kind];
  const previewable = limit !== undefined && file.size <= limit;
  const [state, setState] = useState<{ url?: string; text?: string; progress: number; error?: string }>(() => {
    const c = cache.get(file.id);
    return c ? { url: c.url, text: c.text, progress: 1 } : { progress: 0 };
  });

  useEffect(() => {
    if (!previewable || !connected || cache.has(file.id)) return;
    const ctl = new AbortController();
    downloadFile(file, { signal: ctl.signal, onProgress: (r, t) => setState((s) => ({ ...s, progress: t ? r / t : 0 })) })
      .then(async (blob) => {
        if (!blob) return;
        // PDFs render in the browser's viewer only with the right type.
        const typed = kind === "pdf" ? new Blob([blob], { type: "application/pdf" }) : blob;
        const v = { url: URL.createObjectURL(typed), text: kind === "text" ? await blob.text() : undefined, size: blob.size };
        remember(file.id, v);
        setState({ ...v, progress: 1 });
      })
      .catch((e) => {
        const err = toTgError(e);
        if (err.code !== "CANCELLED") setState({ progress: 0, error: err.message });
      });
    return () => ctl.abort();
  }, [file, previewable, connected, kind]);

  let body: React.ReactNode;
  if (!previewable || (!connected && !state.url)) {
    body = (
      <div className="flex flex-col items-center gap-3 p-8 text-center">
        <FileIcon name={file.name} mime={file.mime} className="size-16" />
        <p className="text-sm text-muted-foreground">
          {!connected ? "Connect Telegram to preview this file." : limit === undefined ? "No preview available for this file type." : `Too large to preview (${formatBytes(file.size)}).`}
        </p>
      </div>
    );
  } else if (state.error) {
    body = (
      <div className="flex flex-col items-center gap-2 p-8 text-center text-sm">
        <AlertTriangle className="size-8 text-destructive" />
        {state.error}
      </div>
    );
  } else if (!state.url) {
    body = (
      <div className="flex w-full flex-col items-center gap-3 p-8">
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
        <Progress value={state.progress * 100} className="h-1 w-40" />
        <p className="text-xs text-muted-foreground">Fetching from Telegram… {Math.round(state.progress * 100)}%</p>
      </div>
    );
  } else if (kind === "image") {
    // eslint-disable-next-line @next/next/no-img-element -- blob: URL, next/image can't optimise it
    body = <img src={state.url} alt={file.name} className="max-h-full max-w-full rounded-md object-contain" />;
  } else if (kind === "video") {
    body = <video src={state.url} controls className="max-h-full max-w-full rounded-md" />;
  } else if (kind === "audio") {
    body = <audio src={state.url} controls className="w-full" />;
  } else if (kind === "pdf") {
    body = <iframe src={state.url} title={file.name} className="h-full w-full rounded-md border bg-white" />;
  } else {
    body = <pre className="h-full w-full overflow-auto rounded-md border bg-muted/40 p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap">{state.text}</pre>;
  }

  return (
    <aside className="flex w-full flex-col border-l bg-background lg:w-[420px] xl:w-[520px]" aria-label="Preview">
      <div className="flex h-14 items-center gap-2 border-b px-4">
        <FileIcon name={file.name} mime={file.mime} className="size-5" />
        <p className="min-w-0 flex-1 truncate text-sm font-medium" title={file.name}>{file.name}</p>
        <Button variant="ghost" size="icon" className="size-8" onClick={() => openDialog({ kind: "info", id: file.id })} aria-label="File info"><Info /></Button>
        <Button variant="ghost" size="icon" className="size-8" disabled={!connected} onClick={() => void download(file)} aria-label="Download"><Download /></Button>
        <Button variant="ghost" size="icon" className="size-8" onClick={onClose} aria-label="Close preview"><X /></Button>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden p-4">{body}</div>
      <div className="border-t px-4 py-3 text-xs text-muted-foreground">
        {formatBytes(file.size)} · {file.mime} · modified {formatDate(file.modifiedAt)}
      </div>
    </aside>
  );
}
