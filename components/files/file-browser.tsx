"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { CloudUpload, FolderOpen, FolderPlus, Loader2, Search, Star, Trash2, Clock, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { moveItems } from "@/lib/filesystem/fs";
import { filesFromDrop } from "@/lib/utils/drop";
import { isAppleDouble } from "@/lib/utils/filetype";
import { maxFileSize } from "@/lib/telegram/upload";
import { formatBytes } from "@/lib/utils/format";
import { useUi, sameRef, type ItemRef } from "@/stores/ui-store";
import { useSession } from "@/stores/session-store";
import { useTransfers } from "@/stores/transfer-store";
import { fadeUp, soft, spring } from "@/lib/motion";
import { Toolbar } from "./toolbar";
import { useBrowserData, type Scope } from "./use-browser-data";
import { useItemActions } from "./use-item-actions";
import { AnimatedItems, GridItem, ListRow, DND_TYPE, type Entry } from "./item-views";
import { SelectionBar } from "./selection-bar";
import { PreviewPanel } from "./preview-panel";

const EMPTY: Record<Scope, { icon: typeof FolderOpen; title: string; text: string }> = {
  folder: { icon: FolderOpen, title: "This folder is empty", text: "Drop files here or use Upload. Files go straight from your browser to your Telegram Saved Messages." },
  recent: { icon: Clock, title: "Nothing recent", text: "Files you upload or open will show up here." },
  favorites: { icon: Star, title: "No favorites yet", text: "Star files to find them quickly." },
  trash: { icon: Trash2, title: "Trash is empty", text: "Items moved to Trash stay here until you delete them forever." },
};

export function FileBrowser({ scope, folderId = null }: { scope: Scope; folderId?: string | null }) {
  const router = useRouter();
  const { view, sort, search, kind, selection, anchor, select, clearSelection, previewId, setPreview, open: openDialog, dialog } = useUi();
  const connected = useSession((s) => s.tg === "connected");
  const enqueue = useTransfers((s) => s.enqueueUploads);
  const actions = useItemActions();
  const data = useBrowserData(scope, folderId, search, kind, sort);
  const [dragOver, setDragOver] = useState(false);
  const dragDepth = useRef(0);
  const emptyUpload = useRef<HTMLInputElement>(null);
  const trashed = scope === "trash";

  const entries: Entry[] = useMemo(
    () => [
      ...(data?.folders ?? []).map((folder) => ({ ref: { type: "folder" as const, id: folder.id }, folder })),
      ...(data?.files ?? []).map((file) => ({ ref: { type: "file" as const, id: file.id }, file })),
    ],
    [data],
  );

  // Clear selection/preview when the view changes; bounce out of folders that no longer exist.
  useEffect(() => {
    clearSelection();
    setPreview(null);
  }, [scope, folderId, clearSelection, setPreview]);
  useEffect(() => {
    if (data && !data.folderExists) router.replace("/");
  }, [data, router]);

  const isSel = useCallback((r: ItemRef) => selection.some((s) => sameRef(s, r)), [selection]);

  const onItemClick = (e: React.MouseEvent, entry: Entry, idx: number) => {
    if (e.shiftKey && anchor) {
      const a = entries.findIndex((x) => sameRef(x.ref, anchor));
      const [lo, hi] = a < 0 ? [idx, idx] : [Math.min(a, idx), Math.max(a, idx)];
      select(entries.slice(lo, hi + 1).map((x) => x.ref));
    } else if (e.metaKey || e.ctrlKey) {
      select(isSel(entry.ref) ? selection.filter((s) => !sameRef(s, entry.ref)) : [...selection, entry.ref], entry.ref);
    } else {
      select([entry.ref], entry.ref);
      if (entry.file && previewId) setPreview(entry.file.id);
    }
  };

  const upload = useCallback(
    (picked: { file: File; relDir?: string[] }[]) => {
      const files = picked.filter((f) => !isAppleDouble(f.file.name));
      const sidecars = picked.length - files.length;
      if (sidecars) toast.info(`${sidecars} macOS "._" file${sidecars > 1 ? "s" : ""} skipped.`);
      if (!files.length) return;
      if (!connected) return openDialog({ kind: "connect" });
      const limit = maxFileSize();
      const ok = files.filter((f) => f.file.size > 0 && f.file.size <= limit);
      const rejected = files.length - ok.length;
      if (rejected) toast.error(`${rejected} file${rejected > 1 ? "s" : ""} skipped: empty or larger than Telegram's ${formatBytes(limit)} limit.`);
      enqueue(ok, folderId);
    },
    [connected, enqueue, folderId, openDialog],
  );

  const moveInto = useCallback(
    async (dest: string | null, refs: ItemRef[]) => {
      try {
        await moveItems(refs.filter((r) => r.type === "file").map((r) => r.id), refs.filter((r) => r.type === "folder").map((r) => r.id), dest);
        clearSelection();
      } catch (e) {
        toast.error((e as Error).message);
      }
    },
    [clearSelection],
  );

  // Keyboard shortcuts (ignored while typing or when a dialog is open).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (dialog.kind !== "none" || t.closest("input, textarea, [contenteditable], [role=menu], [role=dialog]")) return;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "a") {
        e.preventDefault();
        select(entries.map((x) => x.ref));
      } else if (e.key === "Escape") {
        if (previewId) setPreview(null);
        else clearSelection();
      } else if ((e.key === "Delete" || (e.key === "Backspace" && mod)) && selection.length) {
        e.preventDefault();
        if (trashed) actions.deleteForever(selection);
        else void actions.trash(selection);
      } else if (e.key === "F2" && selection.length === 1 && !trashed) {
        e.preventDefault();
        actions.rename(selection[0]);
      } else if (e.key === "Enter" && selection.length === 1 && !trashed) {
        actions.open(selection[0]);
      } else if (e.key === "/" ) {
        e.preventDefault();
        document.querySelector<HTMLInputElement>("[data-search]")?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [entries, selection, dialog.kind, trashed, previewId, actions, select, clearSelection, setPreview]);

  const canDropFiles = scope === "folder";
  const dropHandlers = canDropFiles
    ? {
        onDragEnter: (e: React.DragEvent) => {
          if (!e.dataTransfer.types.includes("Files")) return;
          dragDepth.current++;
          setDragOver(true);
        },
        onDragLeave: () => {
          if (--dragDepth.current > 0) return;
          dragDepth.current = 0;
          setDragOver(false);
        },
        onDragOver: (e: React.DragEvent) => {
          if (e.dataTransfer.types.includes("Files")) e.preventDefault();
        },
        onDrop: async (e: React.DragEvent) => {
          dragDepth.current = 0;
          setDragOver(false);
          if (!e.dataTransfer.types.includes("Files") || e.dataTransfer.types.includes(DND_TYPE)) return;
          e.preventDefault();
          upload(await filesFromDrop(e.dataTransfer));
        },
      }
    : {};

  const previewFile = previewId ? data?.files.find((f) => f.id === previewId) : undefined;
  const empty = EMPTY[scope];

  const itemProps = (entry: Entry, idx: number) => ({
    entry,
    selected: isSel(entry.ref),
    menuItems: isSel(entry.ref) ? selection : [entry.ref],
    trashed,
    actions,
    onClick: (e: React.MouseEvent) => {
      e.stopPropagation();
      onItemClick(e, entry, idx);
    },
    onOpen: () => !trashed && actions.open(entry.ref),
    onContext: () => !isSel(entry.ref) && select([entry.ref], entry.ref),
    onDropItems: (refs: ItemRef[]) => void moveInto(entry.ref.id, refs),
    dragRefs: () => (isSel(entry.ref) ? selection : [entry.ref]),
  });

  return (
    <div className="flex min-h-0 flex-1">
      <div className="relative flex min-w-0 flex-1 flex-col" {...dropHandlers}>
        <Toolbar scope={scope} crumbs={data?.crumbs ?? []} folderId={folderId} onUpload={upload} />
        <SelectionBar scope={scope} actions={actions} entries={entries} />

        <div className="min-h-0 flex-1 overflow-auto px-4 py-4 md:px-6" onClick={() => clearSelection()}>
          {!data ? (
            <div className="flex h-40 items-center justify-center text-muted-foreground"><Loader2 className="size-5 animate-spin" /></div>
          ) : entries.length === 0 ? (
            <motion.div
              key={`${scope}:${folderId}:empty`}
              initial="hidden"
              animate="show"
              variants={{ show: { transition: { staggerChildren: 0.06 } } }}
              className="mx-auto flex h-full max-w-sm flex-col items-center justify-center gap-3 text-center"
            >
              <motion.div variants={fadeUp} className="grid size-16 place-items-center rounded-2xl border bg-card shadow-card">
                {search || kind !== "all" ? <Search className="size-7 text-muted-foreground" /> : <empty.icon className="size-7 animate-float text-muted-foreground" strokeWidth={1.5} />}
              </motion.div>
              <motion.p variants={fadeUp} className="mt-1 font-medium">{search || kind !== "all" ? "No matching files" : empty.title}</motion.p>
              <motion.p variants={fadeUp} className="text-sm text-muted-foreground">{search || kind !== "all" ? "Try a different search or filter." : empty.text}</motion.p>
              {scope === "folder" && !search && kind === "all" && (
                <motion.div variants={fadeUp} className="mt-2 flex gap-2">
                  <Button size="sm" variant="outline" onClick={() => openDialog({ kind: "newFolder", parentId: folderId })}><FolderPlus /> New folder</Button>
                  {connected ? (
                    <Button size="sm" onClick={() => emptyUpload.current?.click()}><Upload /> Upload</Button>
                  ) : (
                    <Button size="sm" onClick={() => openDialog({ kind: "connect" })}>Connect Telegram</Button>
                  )}
                  <input
                    ref={emptyUpload}
                    type="file"
                    multiple
                    hidden
                    onChange={(e) => {
                      upload([...(e.target.files ?? [])].map((file) => ({ file })));
                      e.target.value = "";
                    }}
                  />
                </motion.div>
              )}
            </motion.div>
          ) : view === "grid" ? (
            <div role="grid" aria-multiselectable className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-3">
              <AnimatedItems key={`${scope}:${folderId}:grid`} entries={entries} render={(e, i) => <GridItem {...itemProps(e, i)} />} />
            </div>
          ) : (
            <div role="table">
              <div role="row" className="sticky -top-4 z-10 hidden h-8 grid-cols-[minmax(0,1fr)_110px_90px_110px_32px] items-center gap-3 border-b bg-background px-3 text-xs font-medium text-muted-foreground md:grid">
                <span>Name</span><span>Modified</span><span>Size</span><span>Type</span><span />
              </div>
              <AnimatedItems key={`${scope}:${folderId}:list`} entries={entries} render={(e, i) => <ListRow {...itemProps(e, i)} />} />
            </div>
          )}
        </div>

        <AnimatePresence>
          {dragOver && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="pointer-events-none absolute inset-2 z-20 flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-foreground/25 bg-background/80 backdrop-blur-md"
            >
              <motion.div initial={{ scale: 0.8, y: 8 }} animate={{ scale: 1, y: 0 }} transition={spring} className="grid size-16 place-items-center rounded-2xl border bg-card shadow-lift">
                <CloudUpload className="size-8 animate-bounce text-foreground" />
              </motion.div>
              <p className="mt-2 font-medium">{connected ? "Drop to upload to Telegram" : "Connect Telegram to upload"}</p>
              <p className="text-xs text-muted-foreground">Folders keep their structure</p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <AnimatePresence>
        {previewFile && (
          // Full-screen overlay on small screens, side panel on large ones — one instance so the file downloads once.
          <motion.div
            key="preview"
            initial={{ opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 24, transition: { duration: 0.15 } }}
            transition={soft}
            className="fixed inset-0 z-40 flex bg-background lg:static lg:z-auto"
          >
            <PreviewPanel key={previewFile.id} file={previewFile} onClose={() => setPreview(null)} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
