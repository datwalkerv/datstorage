"use client";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/lib/storage/db";
import { breadcrumb, matchesKind, sortFiles, sortFolders } from "@/lib/filesystem/fs";
import type { FileEntry, FileKind, FolderEntry, ID, SortPref } from "@/types";

export type Scope = "folder" | "recent" | "favorites" | "trash";

export interface BrowserData {
  folders: FolderEntry[];
  files: FileEntry[];
  crumbs: FolderEntry[];
  folderExists: boolean;
  allFolders: FolderEntry[];
}

const RECENT_LIMIT = 60;

/** Live view of the items for a scope, with search / type filter / sort applied. */
export function useBrowserData(scope: Scope, folderId: ID | null, search: string, kind: FileKind | "all", sort: SortPref): BrowserData | undefined {
  return useLiveQuery(async () => {
    const [allFolders, allFiles] = await Promise.all([db.folders.toArray(), db.files.toArray()]);
    const q = search.trim().toLowerCase();
    const live = (x: { trashedAt: number | null }) => !x.trashedAt;
    let folders: FolderEntry[] = [];
    let files: FileEntry[] = [];

    if (scope === "trash") {
      const trashedIds = new Set(allFolders.filter((f) => f.trashedAt).map((f) => f.id));
      // Show only top-level trashed items (children appear when their folder is restored).
      folders = allFolders.filter((f) => f.trashedAt && !(f.parentId && trashedIds.has(f.parentId)));
      files = allFiles.filter((f) => f.trashedAt && !(f.parentId && trashedIds.has(f.parentId)));
    } else if (scope === "recent") {
      files = allFiles
        .filter(live)
        .sort((a, b) => Math.max(b.lastOpenedAt ?? 0, b.createdAt) - Math.max(a.lastOpenedAt ?? 0, a.createdAt))
        .slice(0, RECENT_LIMIT);
    } else if (scope === "favorites") {
      files = allFiles.filter((f) => live(f) && f.favorite);
    } else if (q) {
      // Searching from My Files searches everything, like Drive.
      folders = allFolders.filter(live);
      files = allFiles.filter(live);
    } else {
      folders = allFolders.filter((f) => live(f) && f.parentId === folderId);
      files = allFiles.filter((f) => live(f) && f.parentId === folderId);
    }

    if (q) {
      folders = folders.filter((f) => f.name.toLowerCase().includes(q));
      files = files.filter((f) => f.name.toLowerCase().includes(q));
    }
    if (kind !== "all") {
      folders = [];
      files = files.filter((f) => matchesKind(f, kind));
    }
    const folderExists = folderId === null || allFolders.some((f) => f.id === folderId && !f.trashedAt);
    return {
      folders: sortFolders(folders, sort),
      files: scope === "recent" ? files : sortFiles(files, sort), // recent is always by recency
      crumbs: scope === "folder" && !q ? breadcrumb(allFolders, folderId) : [],
      folderExists,
      allFolders,
    };
  }, [scope, folderId, search, kind, sort.key, sort.dir]);
}
