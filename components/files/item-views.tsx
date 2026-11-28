"use client";
import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { AlertTriangle, MoreHorizontal, Play, Star } from "lucide-react";
import { ContextMenu, ContextMenuContent, ContextMenuTrigger } from "@/components/ui/context-menu";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { formatBytes, formatDate } from "@/lib/utils/format";
import { kindOf } from "@/lib/utils/filetype";
import { cn } from "@/lib/utils";
import { spring } from "@/lib/motion";
import type { FileEntry, FolderEntry } from "@/types";
import type { ItemRef } from "@/stores/ui-store";
import { FileIcon, FolderIcon } from "./file-icon";
import { ItemMenuItems } from "./item-menu";
import type { ItemActions } from "./use-item-actions";
import { useThumb } from "./use-thumb";

export type Entry = { ref: ItemRef; folder?: FolderEntry; file?: FileEntry };

export const DND_TYPE = "application/x-datstorage-items";

export interface ItemProps {
  entry: Entry;
  selected: boolean;
  /** Items the menu acts on: the selection if this item is in it, else just this item. */
  menuItems: ItemRef[];
  trashed: boolean;
  actions: ItemActions;
  onClick: (e: React.MouseEvent) => void;
  onOpen: () => void;
  onContext: () => void;
  onDropItems?: (refs: ItemRef[]) => void;
  dragRefs: () => ItemRef[];
}

function useDnd({ entry, trashed, onDropItems, dragRefs }: ItemProps) {
  const isFolder = entry.ref.type === "folder";
  return {
    draggable: !trashed,
    onDragStart: (e: React.DragEvent) => {
      e.dataTransfer.setData(DND_TYPE, JSON.stringify(dragRefs()));
      e.dataTransfer.effectAllowed = "move";
    },
    ...(isFolder && !trashed && onDropItems
      ? {
          onDragOver: (e: React.DragEvent) => {
            if (!e.dataTransfer.types.includes(DND_TYPE)) return;
            e.preventDefault();
            e.stopPropagation();
            e.currentTarget.setAttribute("data-drop", "");
          },
          onDragLeave: (e: React.DragEvent) => e.currentTarget.removeAttribute("data-drop"),
          onDrop: (e: React.DragEvent) => {
            e.currentTarget.removeAttribute("data-drop");
            const raw = e.dataTransfer.getData(DND_TYPE);
            if (!raw) return;
            e.preventDefault();
            e.stopPropagation();
            onDropItems((JSON.parse(raw) as ItemRef[]).filter((r) => !(r.type === "folder" && r.id === entry.ref.id)));
          },
        }
      : {}),
  };
}

function Menu({ p, children }: { p: ItemProps; children: React.ReactNode }) {
  return (
    <ContextMenu onOpenChange={(o) => o && p.onContext()}>
      <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
      <ContextMenuContent className="w-56">
        <ItemMenuItems variant="context" items={p.menuItems} actions={p.actions} trashed={p.trashed} favorite={!!p.entry.file?.favorite} />
      </ContextMenuContent>
    </ContextMenu>
  );
}

function MoreButton({ p, className }: { p: ItemProps; className?: string }) {
  return (
    <DropdownMenu onOpenChange={(o) => o && p.onContext()}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className={cn("size-7", className)} onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()} aria-label="More actions">
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <ItemMenuItems variant="dropdown" items={p.menuItems} actions={p.actions} trashed={p.trashed} favorite={!!p.entry.file?.favorite} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const name = (e: Entry) => e.folder?.name ?? e.file!.name;
const keyOf = (e: Entry) => e.ref.type + e.ref.id;

/**
 * Items pop in/out and glide when sorting. Mount it keyed by folder so navigation re-staggers
 * instead of animating the old folder out.
 */
export function AnimatedItems({ entries, render }: { entries: Entry[]; render: (e: Entry, i: number) => React.ReactNode }) {
  const [initial] = useState(() => new Set(entries.map(keyOf))); // only items present on open get the stagger
  // shortcut: huge folders skip motion entirely to stay smooth; virtualize if folders get that big routinely.
  if (entries.length > 300) return entries.map((e, i) => <div key={keyOf(e)}>{render(e, i)}</div>);
  return (
    <AnimatePresence mode="popLayout">
      {entries.map((e, i) => (
        <motion.div
          key={keyOf(e)}
          layout="position"
          initial={{ opacity: 0, y: 6, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1, transition: { ...spring, delay: initial.has(keyOf(e)) ? Math.min(i, 16) * 0.018 : 0 } }}
          exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.15 } }}
          transition={spring}
        >
          {render(e, i)}
        </motion.div>
      ))}
    </AnimatePresence>
  );
}

export function GridItem(p: ItemProps) {
  const { entry, selected } = p;
  const f = entry.file;
  const [thumbRef, thumbUrl] = useThumb(f);
  return (
    <Menu p={p}>
      <div
        role="gridcell"
        aria-selected={selected}
        tabIndex={-1}
        data-item={entry.ref.id}
        {...useDnd(p)}
        onClick={p.onClick}
        onDoubleClick={p.onOpen}
        className={cn(
          "group relative flex cursor-default flex-col rounded-xl border bg-card p-3 shadow-card select-none",
          "transition-[transform,box-shadow,background-color,border-color] duration-200 ease-out hover:-translate-y-0.5 hover:border-foreground/15 hover:shadow-lift active:scale-[0.98] active:duration-75",
          "data-[drop]:border-ring data-[drop]:ring-2 data-[drop]:ring-ring/30",
          selected && "border-ring/60 bg-accent ring-1 ring-ring/40",
        )}
      >
        <div ref={thumbRef} className="relative flex aspect-[4/3] items-center justify-center overflow-hidden rounded-lg bg-gradient-to-b from-foreground/[0.035] to-transparent">
          {thumbUrl ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element -- local blob: URL, nothing for next/image to optimize */}
              <img src={thumbUrl} alt="" draggable={false} className="absolute inset-0 size-full object-cover transition-transform duration-300 animate-in fade-in group-hover:scale-105" />
              {kindOf(f!.name, f!.mime) === "video" ? (
                <span className="relative grid size-8 place-items-center rounded-full bg-black/55 text-white backdrop-blur-sm">
                  <Play className="size-4 translate-x-px fill-current" />
                </span>
              ) : null}
            </>
          ) : entry.folder ? (
            <FolderIcon className="size-12 transition-transform duration-300 group-hover:scale-105" />
          ) : (
            <FileIcon name={f!.name} mime={f!.mime} className="size-11 transition-transform duration-300 group-hover:scale-105" />
          )}
        </div>
        <div className="mt-2 flex items-start gap-1">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium" title={name(entry)}>{name(entry)}</p>
            <p className="truncate text-xs text-muted-foreground">
              {f ? `${formatBytes(f.size)} · ${formatDate(f.modifiedAt)}` : formatDate(entry.folder!.modifiedAt)}
            </p>
          </div>
          <MoreButton p={p} className="-mr-1 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100" />
        </div>
        <div className="absolute top-2 right-2 flex gap-1">
          {f?.missing && <AlertTriangle className="size-4 text-destructive" aria-label="Missing on Telegram" />}
          {f?.favorite && <Star className="size-4 fill-amber-400 text-amber-400" aria-label="Favorite" />}
        </div>
      </div>
    </Menu>
  );
}

export function ListRow(p: ItemProps) {
  const { entry, selected } = p;
  const f = entry.file;
  return (
    <Menu p={p}>
      <div
        role="row"
        aria-selected={selected}
        data-item={entry.ref.id}
        {...useDnd(p)}
        onClick={p.onClick}
        onDoubleClick={p.onOpen}
        className={cn(
          "group grid h-10 cursor-default grid-cols-[minmax(0,1fr)_32px] items-center gap-3 rounded-lg px-3 text-sm transition-colors select-none hover:bg-accent/60 md:grid-cols-[minmax(0,1fr)_110px_90px_110px_32px]",
          "data-[drop]:bg-accent data-[drop]:ring-2 data-[drop]:ring-ring/40",
          selected && "bg-accent shadow-card",
        )}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          {entry.folder ? <FolderIcon className="size-[18px]" /> : <FileIcon name={f!.name} mime={f!.mime} className="size-[18px]" />}
          <span className="truncate" title={name(entry)}>{name(entry)}</span>
          {f?.favorite && <Star className="size-3.5 shrink-0 fill-amber-400 text-amber-400" />}
          {f?.missing && <span className="shrink-0 rounded bg-destructive/10 px-1.5 text-[10px] font-medium text-destructive">missing</span>}
        </div>
        <span className="hidden truncate text-muted-foreground md:block">{formatDate(f?.modifiedAt ?? entry.folder!.modifiedAt)}</span>
        <span className="hidden text-muted-foreground tabular-nums md:block">{f ? formatBytes(f.size) : "—"}</span>
        <span className="hidden truncate text-muted-foreground capitalize md:block">{f ? (f.ext ? f.ext.toUpperCase() : kindOf(f.name, f.mime)) : "Folder"}</span>
        <MoreButton p={p} className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100" />
      </div>
    </Menu>
  );
}
