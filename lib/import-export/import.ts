import { db, saveSettings } from "@/lib/storage/db";
import { uniqueName } from "@/lib/filesystem/fs";
import type { ExportV1, FileEntry, FolderEntry } from "@/types";

export type ImportMode = "merge" | "replace";

export interface ImportPlan {
  folders: FolderEntry[];
  files: FileEntry[];
  skippedExistingIds: number;
  skippedDuplicateRefs: number;
}

/**
 * Compute what will be written.
 * merge: keeps everything local; imported items whose ID already exists, or whose Telegram
 * message is already indexed, are skipped. Name clashes in the same folder get " (1)" suffixes.
 * replace: imported data becomes the whole filesystem.
 */
export function planImport(data: ExportV1, mode: ImportMode, local: { files: FileEntry[]; folders: FolderEntry[] }): ImportPlan {
  if (mode === "replace") return { folders: data.folders, files: data.files, skippedExistingIds: 0, skippedDuplicateRefs: 0 };

  const localIds = new Set([...local.files.map((f) => f.id), ...local.folders.map((f) => f.id)]);
  const localRefs = new Set(local.files.map((f) => `${f.tg.chatId}:${f.tg.messageId}`));
  let skippedExistingIds = 0;
  let skippedDuplicateRefs = 0;

  const folders = data.folders.filter((f) => (localIds.has(f.id) ? (skippedExistingIds++, false) : true));
  const keptFolderIds = new Set([...local.folders.map((f) => f.id), ...folders.map((f) => f.id)]);
  const files = data.files.filter((f) => {
    if (localIds.has(f.id)) return skippedExistingIds++, false;
    if (localRefs.has(`${f.tg.chatId}:${f.tg.messageId}`)) return skippedDuplicateRefs++, false;
    return true;
  });

  // Resolve name clashes among siblings (local + imported, live items only).
  const names = new Map<string | null, string[]>();
  const push = (p: string | null, n: string) => names.set(p, [...(names.get(p) ?? []), n]);
  for (const f of [...local.folders, ...local.files]) if (!f.trashedAt) push(f.parentId, f.name);
  const fix = <T extends { parentId: string | null; name: string; trashedAt: number | null }>(x: T): T => {
    const parentId = x.parentId !== null && !keptFolderIds.has(x.parentId) ? null : x.parentId;
    if (x.trashedAt) return { ...x, parentId };
    const name = uniqueName(x.name, names.get(parentId) ?? []);
    push(parentId, name);
    return { ...x, parentId, name };
  };
  return { folders: folders.map(fix), files: files.map(fix), skippedExistingIds, skippedDuplicateRefs };
}

/** Apply atomically: either everything is written or nothing is. */
export async function applyImport(data: ExportV1, mode: ImportMode): Promise<ImportPlan> {
  return db.transaction("rw", db.files, db.folders, db.settings, async () => {
    const plan = planImport(data, mode, { files: await db.files.toArray(), folders: await db.folders.toArray() });
    if (mode === "replace") {
      await db.files.clear();
      await db.folders.clear();
      await saveSettings(data.settings);
    }
    await db.folders.bulkAdd(plan.folders);
    await db.files.bulkAdd(plan.files);
    return plan;
  });
}
