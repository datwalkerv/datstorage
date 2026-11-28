"use client";
import { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { ChevronRight, Folder, HardDrive } from "lucide-react";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { db } from "@/lib/storage/db";
import { descendantFolderIds, moveItems, sortFolders } from "@/lib/filesystem/fs";
import type { FolderEntry, ID } from "@/types";
import type { ItemRef } from "@/stores/ui-store";
import { cn } from "@/lib/utils";

export function MoveDialog({ items, onClose }: { items: ItemRef[]; onClose: () => void }) {
  const live = useLiveQuery(() => db.folders.filter((f) => !f.trashedAt).toArray(), []);
  const folders = useMemo(() => live ?? [], [live]);
  const [dest, setDest] = useState<ID | null>(null);
  const [open, setOpen] = useState<Set<ID>>(new Set());
  const [error, setError] = useState<string | null>(null);

  // Folders being moved (and their subtrees) can't be destinations.
  const blocked = useMemo(() => {
    const s = new Set<ID>();
    for (const i of items) if (i.type === "folder") descendantFolderIds(folders, i.id).forEach((x) => s.add(x));
    return s;
  }, [items, folders]);

  const children = (parent: ID | null) => sortFolders(folders.filter((f) => f.parentId === parent), { key: "name", dir: "asc" });

  const renderNode = (f: FolderEntry, depth: number): React.ReactNode => {
    const kids = children(f.id);
    const isOpen = open.has(f.id);
    const disabled = blocked.has(f.id);
    return (
      <div key={f.id}>
        <div
          role="treeitem"
          aria-selected={dest === f.id}
          aria-disabled={disabled}
          className={cn("flex h-8 cursor-pointer items-center gap-1 rounded-md pr-2 text-sm hover:bg-accent", dest === f.id && "bg-accent font-medium", disabled && "pointer-events-none opacity-40")}
          style={{ paddingLeft: 8 + depth * 16 }}
          onClick={() => setDest(f.id)}
        >
          <button
            type="button"
            className={cn("grid size-5 place-items-center rounded", !kids.length && "invisible")}
            onClick={(e) => (e.stopPropagation(), setOpen((s) => { const n = new Set(s); if (n.has(f.id)) n.delete(f.id); else n.add(f.id); return n; }))}
            aria-label={isOpen ? "Collapse" : "Expand"}
          >
            <ChevronRight className={cn("size-3.5 transition-transform", isOpen && "rotate-90")} />
          </button>
          <Folder className="size-4 text-brand" />
          <span className="truncate">{f.name}</span>
        </div>
        {isOpen && kids.map((k) => renderNode(k, depth + 1))}
      </div>
    );
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Move {items.length} item{items.length > 1 ? "s" : ""}</DialogTitle>
        </DialogHeader>
        <ScrollArea className="h-72 rounded-md border p-1">
          <div role="tree">
            <div
              role="treeitem"
              aria-selected={dest === null}
              className={cn("flex h-8 cursor-pointer items-center gap-2 rounded-md px-2 text-sm hover:bg-accent", dest === null && "bg-accent font-medium")}
              onClick={() => setDest(null)}
            >
              <HardDrive className="size-4" /> My Files
            </div>
            {children(null).map((f) => renderNode(f, 1))}
          </div>
        </ScrollArea>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button
            onClick={async () => {
              try {
                await moveItems(items.filter((i) => i.type === "file").map((i) => i.id), items.filter((i) => i.type === "folder").map((i) => i.id), dest);
                onClose();
              } catch (e) {
                setError((e as Error).message);
              }
            }}
          >
            Move here
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
