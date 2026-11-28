import { db } from "@/lib/storage/db";
import { descendantFolderIds, purgeRecords } from "./fs";
import { deleteMessages } from "@/lib/telegram/files";
import type { ID } from "@/types";

/** Expand a selection to every file/folder record it covers (folders include their whole subtree). */
export async function collectSubtree(fileIds: ID[], folderIds: ID[]) {
  const allFolders = await db.folders.toArray();
  const folders = new Set<ID>();
  for (const id of folderIds) descendantFolderIds(allFolders, id).forEach((x) => folders.add(x));
  const files = await db.files.filter((f) => fileIds.includes(f.id) || (f.parentId !== null && folders.has(f.parentId))).toArray();
  return { files, folderIds: [...folders] };
}

/**
 * Permanently delete. With `fromTelegram`, Telegram messages are deleted first; local records are
 * removed only after Telegram confirms, so a failure never leaves orphaned messages without an index entry.
 */
export async function deleteForever(fileIds: ID[], folderIds: ID[], fromTelegram: boolean) {
  const { files, folderIds: folders } = await collectSubtree(fileIds, folderIds);
  if (fromTelegram) await deleteMessages(files.filter((f) => !f.missing));
  await purgeRecords(files.map((f) => f.id), folders);
  return files.length;
}
