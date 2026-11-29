"use client";
import Link from "next/link";
import { useRef } from "react";
import { motion } from "motion/react";
import { ArrowDownUp, ChevronRight, Download, FileUp, FolderPlus, FolderUp, LayoutGrid, List, Search, SlidersHorizontal, Trash2, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { exportBlob } from "@/lib/import-export/export";
import { downloadBlob } from "@/lib/utils/format";
import { db } from "@/lib/storage/db";
import { useUi, type ItemRef } from "@/stores/ui-store";
import { useSession } from "@/stores/session-store";
import type { FileKind, FolderEntry, SortKey } from "@/types";
import type { Scope } from "./use-browser-data";
import { spring } from "@/lib/motion";

const TITLES: Record<Scope, string> = { folder: "My Files", recent: "Recent", favorites: "Favorites", trash: "Trash" };
const KINDS: [FileKind | "all", string][] = [["all", "All types"], ["image", "Images"], ["video", "Videos"], ["audio", "Audio"], ["pdf", "PDFs"], ["text", "Text & code"], ["document", "Documents"], ["archive", "Archives"], ["other", "Other"]];
const SORTS: [SortKey, string][] = [["name", "Name"], ["modifiedAt", "Modified"], ["size", "Size"], ["type", "Type"]];

export async function exportJson() {
  downloadBlob(await exportBlob(), "datstorage.json");
  toast.success("Exported datstorage.json");
}

/** Top-level trashed items; deleteForever's collectSubtree pulls in their children. Ignores the on-screen search/filter. */
async function trashRoots(): Promise<ItemRef[]> {
  const [folders, files] = await Promise.all([db.folders.filter((f) => !!f.trashedAt).toArray(), db.files.filter((f) => !!f.trashedAt).toArray()]);
  const trashedIds = new Set(folders.map((f) => f.id));
  const top = (x: { parentId: string | null }) => !(x.parentId && trashedIds.has(x.parentId));
  return [
    ...folders.filter(top).map((f) => ({ type: "folder" as const, id: f.id })),
    ...files.filter(top).map((f) => ({ type: "file" as const, id: f.id })),
  ];
}

export function Toolbar({ scope, crumbs, folderId, onUpload }: {
  scope: Scope; crumbs: FolderEntry[]; folderId: string | null;
  onUpload: (files: { file: File; relDir?: string[] }[]) => void;
}) {
  const { view, setView, sort, setSort, search, setSearch, kind, setKind, open } = useUi();
  const connected = useSession((s) => s.tg === "connected");
  const fileInput = useRef<HTMLInputElement>(null);
  const dirInput = useRef<HTMLInputElement>(null);
  const canWrite = scope === "folder";

  const pickUpload = (ref: React.RefObject<HTMLInputElement | null>) => {
    if (!connected) return open({ kind: "connect" });
    ref.current?.click();
  };

  return (
    <div className="flex flex-col gap-2 border-b px-4 py-3 md:px-6">
      <div className="flex min-h-9 flex-wrap items-center gap-2">
        <nav aria-label="Breadcrumb" className="mr-auto flex min-w-0 items-center gap-1 text-[15px]">
          {scope === "folder" && !search ? (
            <>
              <Link href="/" className={crumbs.length ? "text-muted-foreground hover:text-foreground" : "font-semibold"}>My Files</Link>
              {crumbs.map((c, i) => (
                <span key={c.id} className="flex min-w-0 items-center gap-1">
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground/60" />
                  {i === crumbs.length - 1 ? (
                    <span className="truncate font-semibold">{c.name}</span>
                  ) : (
                    <Link href={`/?f=${c.id}`} className="truncate text-muted-foreground hover:text-foreground">{c.name}</Link>
                  )}
                </span>
              ))}
            </>
          ) : (
            <span className="font-semibold">{search && scope === "folder" ? `Search results for “${search}”` : TITLES[scope]}</span>
          )}
        </nav>

        {scope === "trash" && (
          <Button
            variant="ghost"
            size="sm"
            className="text-destructive"
            onClick={async () => {
              const items = await trashRoots();
              if (items.length) open({ kind: "deleteForever", items });
              else toast("Trash is already empty");
            }}
          >
            <Trash2 /> Empty trash
          </Button>
        )}

        {canWrite && (
          <div className="flex items-center gap-1.5">
            <Button variant="outline" size="sm" onClick={() => open({ kind: "newFolder", parentId: folderId })}>
              <FolderPlus /> <span className="hidden lg:inline">New folder</span>
            </Button>
            <DropdownMenu>
              <Tooltip>
                <TooltipTrigger asChild>
                  <DropdownMenuTrigger asChild>
                    <Button size="sm" className="bg-gradient-to-b from-primary to-primary/85 shadow-[inset_0_1px_0_oklch(1_0_0/25%),0_1px_2px_oklch(0_0_0/30%)] transition-[transform,filter] hover:brightness-110 active:scale-[0.97]">
                      <Upload /> <span className="hidden sm:inline">Upload</span>
                    </Button>
                  </DropdownMenuTrigger>
                </TooltipTrigger>
                {!connected && <TooltipContent>Connect Telegram to upload</TooltipContent>}
              </Tooltip>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => pickUpload(fileInput)}><FileUp /> Upload files</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => pickUpload(dirInput)}><FolderUp /> Upload folder</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <input
              ref={fileInput}
              type="file"
              multiple
              hidden
              onChange={(e) => {
                onUpload([...(e.target.files ?? [])].map((file) => ({ file })));
                e.target.value = "";
              }}
            />
            <input
              ref={dirInput}
              type="file"
              hidden
              {...({ webkitdirectory: "", directory: "" } as object)}
              onChange={(e) => {
                onUpload([...(e.target.files ?? [])].map((file) => ({ file, relDir: file.webkitRelativePath.split("/").slice(0, -1) })));
                e.target.value = "";
              }}
            />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm" aria-label="Import or export JSON">JSON</Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => open({ kind: "import" })}><Upload /> Import JSON…</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void exportJson()}><Download /> Export JSON</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        )}
      </div>

      <div className="flex items-center gap-2">
        <div className="group/search relative max-w-md flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && setSearch("")}
            placeholder={scope === "folder" ? "Search all files" : `Search ${TITLES[scope].toLowerCase()}`}
            className="h-8 bg-card/60 pr-8 pl-8 shadow-card transition-[box-shadow,background-color] focus-visible:bg-card"
            aria-label="Search"
            data-search
          />
          {!search && (
            <kbd className="pointer-events-none absolute top-1/2 right-2 hidden -translate-y-1/2 rounded border bg-muted px-1.5 font-mono text-[10px] text-muted-foreground group-focus-within/search:opacity-0 sm:block">/</kbd>
          )}
          {search && (
            <button type="button" className="absolute top-1/2 right-2 -translate-y-1/2 text-muted-foreground hover:text-foreground" onClick={() => setSearch("")} aria-label="Clear search">
              <X className="size-4" />
            </button>
          )}
        </div>
        <div className="ml-auto flex items-center gap-1">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant={kind === "all" ? "ghost" : "secondary"} size="sm">
                <SlidersHorizontal /> <span className="hidden sm:inline">{KINDS.find(([k]) => k === kind)?.[1]}</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel>File type</DropdownMenuLabel>
              <DropdownMenuRadioGroup value={kind} onValueChange={(v) => setKind(v as FileKind | "all")}>
                {KINDS.map(([k, l]) => <DropdownMenuRadioItem key={k} value={k}>{l}</DropdownMenuRadioItem>)}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
          {scope !== "recent" && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm"><ArrowDownUp /> <span className="hidden sm:inline">{SORTS.find(([k]) => k === sort.key)?.[1]}</span></Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuLabel>Sort by</DropdownMenuLabel>
                <DropdownMenuRadioGroup value={sort.key} onValueChange={(v) => setSort({ ...sort, key: v as SortKey })}>
                  {SORTS.map(([k, l]) => <DropdownMenuRadioItem key={k} value={k}>{l}</DropdownMenuRadioItem>)}
                </DropdownMenuRadioGroup>
                <DropdownMenuSeparator />
                <DropdownMenuRadioGroup value={sort.dir} onValueChange={(v) => setSort({ ...sort, dir: v as "asc" | "desc" })}>
                  <DropdownMenuRadioItem value="asc">Ascending</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="desc">Descending</DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          <div className="flex rounded-lg border bg-card/60 p-0.5 shadow-card" role="group" aria-label="View">
            {([["grid", LayoutGrid, "Grid view"], ["list", List, "List view"]] as const).map(([v, Icon, label]) => (
              <button
                key={v}
                type="button"
                onClick={() => setView(v)}
                aria-label={label}
                aria-pressed={view === v}
                className={`relative grid size-7 place-items-center rounded-md transition-colors ${view === v ? "text-foreground" : "text-muted-foreground hover:text-foreground"}`}
              >
                {view === v && <motion.span layoutId="view-thumb" transition={spring} className="absolute inset-0 rounded-md bg-accent shadow-card" />}
                <Icon className="relative size-4" />
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
