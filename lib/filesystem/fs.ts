import { db } from "@/lib/storage/db";
import { extOf, kindOf } from "@/lib/utils/filetype";
import { uid } from "@/lib/utils/format";
import type { FileEntry, FileKind, FolderEntry, ID, SortPref, TelegramRef } from "@/types";

/* ------------------------------------------------------------------ */
/* Pure helpers (no IndexedDB) — unit tested in fs.test.ts             */
/* ------------------------------------------------------------------ */

export class FsError extends Error {}

export function validateName(raw: string): string {
  const name = raw.trim();
  if (!name) throw new FsError("Name cannot be empty.");
  if (name.length > 255) throw new FsError("Name is too long (max 255 characters).");
  if (/[/\\]/.test(name)) throw new FsError("Name cannot contain / or \\.");
  if (name === "." || name === "..") throw new FsError("Invalid name.");
  return name;
}

/** True if `target` is `folderId` itself or one of its descendants. */
export function isSelfOrDescendant(folders: Pick<FolderEntry, "id" | "parentId">[], folderId: ID, target: ID | null): boolean {
  const byId = new Map(folders.map((f) => [f.id, f]));
  let cur: ID | null = target;
  const seen = new Set<ID>();
  while (cur) {
    if (cur === folderId) return true;
    if (seen.has(cur)) return true; // corrupted cycle — treat as unsafe
    seen.add(cur);
    cur = byId.get(cur)?.parentId ?? null;
  }
  return false;
}

export function descendantFolderIds(folders: Pick<FolderEntry, "id" | "parentId">[], rootId: ID): Set<ID> {
  const children = new Map<ID | null, ID[]>();
  for (const f of folders) children.set(f.parentId, [...(children.get(f.parentId) ?? []), f.id]);
  const out = new Set<ID>([rootId]);
  const stack = [rootId];
  while (stack.length) {
    for (const c of children.get(stack.pop()!) ?? []) {
      if (out.has(c)) continue;
      out.add(c);
      stack.push(c);
    }
  }
  return out;
}

export function breadcrumb(folders: FolderEntry[], id: ID | null): FolderEntry[] {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const path: FolderEntry[] = [];
  const seen = new Set<ID>();
  for (let cur = id ? byId.get(id) : undefined; cur && !seen.has(cur.id); cur = cur.parentId ? byId.get(cur.parentId) : undefined) {
    seen.add(cur.id);
    path.unshift(cur);
  }
  return path;
}

/** Pick a name that doesn't collide with `taken` ("a.txt" → "a (1).txt"). */
export function uniqueName(name: string, taken: Iterable<string>): string {
  const set = new Set([...taken].map((n) => n.toLowerCase()));
  if (!set.has(name.toLowerCase())) return name;
  const ext = extOf(name);
  const base = ext ? name.slice(0, -(ext.length + 1)) : name;
  for (let i = 1; ; i++) {
    const cand = ext ? `${base} (${i}).${ext}` : `${base} (${i})`;
    if (!set.has(cand.toLowerCase())) return cand;
  }
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

export function sortFiles(files: FileEntry[], sort: SortPref): FileEntry[] {
  const m = sort.dir === "asc" ? 1 : -1;
  const cmp: Record<SortPref["key"], (a: FileEntry, b: FileEntry) => number> = {
    name: (a, b) => collator.compare(a.name, b.name),
    modifiedAt: (a, b) => a.modifiedAt - b.modifiedAt,
    size: (a, b) => a.size - b.size,
    type: (a, b) => collator.compare(a.ext, b.ext) || collator.compare(a.name, b.name),
  };
  return [...files].sort((a, b) => m * cmp[sort.key](a, b));
}

export function sortFolders(folders: FolderEntry[], sort: SortPref): FolderEntry[] {
  const m = sort.key === "name" || sort.key === "type" ? (sort.dir === "asc" ? 1 : -1) : 1;
  const byDate = sort.key === "modifiedAt";
  return [...folders].sort((a, b) => (byDate ? (sort.dir === "asc" ? 1 : -1) * (a.modifiedAt - b.modifiedAt) : m * collator.compare(a.name, b.name)));
}

export function matchesKind(f: FileEntry, kind: FileKind | "all"): boolean {
  return kind === "all" || kindOf(f.name, f.mime) === kind;
}

/* ------------------------------------------------------------------ */
/* IndexedDB-backed operations                                         */
/* ------------------------------------------------------------------ */

async function siblingNames(parentId: ID | null, exceptId?: ID): Promise<string[]> {
  const [files, folders] = await Promise.all([
    db.files.filter((f) => f.parentId === parentId && !f.trashedAt && f.id !== exceptId).toArray(),
    db.folders.filter((f) => f.parentId === parentId && !f.trashedAt && f.id !== exceptId).toArray(),
  ]);
  return [...files.map((f) => f.name), ...folders.map((f) => f.name)];
}

async function assertFolderExists(id: ID | null) {
  if (id === null) return;
  const f = await db.folders.get(id);
  if (!f || f.trashedAt) throw new FsError("Destination folder does not exist.");
}

export async function createFolder(rawName: string, parentId: ID | null): Promise<FolderEntry> {
  const name = validateName(rawName);
  return db.transaction("rw", db.files, db.folders, async () => {
    await assertFolderExists(parentId);
    const now = Date.now();
    const folder: FolderEntry = { id: uid(), name: uniqueName(name, await siblingNames(parentId)), parentId, createdAt: now, modifiedAt: now, trashedAt: null };
    await db.folders.add(folder);
    return folder;
  });
}

/** Find or create a folder path (used by folder uploads). Returns the leaf folder id. */
export async function ensureFolderPath(segments: string[], parentId: ID | null): Promise<ID | null> {
  // One rw transaction so concurrent uploads can't both miss the lookup and create "X" and "X (1)".
  return db.transaction("rw", db.files, db.folders, async () => {
    let cur = parentId;
    for (const seg of segments) {
      const name = validateName(seg);
      const existing = await db.folders.filter((f) => f.parentId === cur && !f.trashedAt && f.name === name).first();
      cur = existing ? existing.id : (await createFolder(name, cur)).id;
    }
    return cur;
  });
}

export async function renameFolder(id: ID, rawName: string) {
  const name = validateName(rawName);
  await db.transaction("rw", db.files, db.folders, async () => {
    const f = await db.folders.get(id);
    if (!f) throw new FsError("Folder not found.");
    if ((await siblingNames(f.parentId, id)).some((n) => n.toLowerCase() === name.toLowerCase())) throw new FsError(`"${name}" already exists here.`);
    await db.folders.update(id, { name, modifiedAt: Date.now() });
  });
}

export async function renameFile(id: ID, rawName: string) {
  const name = validateName(rawName);
  await db.transaction("rw", db.files, db.folders, async () => {
    const f = await db.files.get(id);
    if (!f) throw new FsError("File not found.");
    if ((await siblingNames(f.parentId, id)).some((n) => n.toLowerCase() === name.toLowerCase())) throw new FsError(`"${name}" already exists here.`);
    await db.files.update(id, { name, ext: extOf(name), modifiedAt: Date.now() });
  });
}

export async function moveItems(fileIds: ID[], folderIds: ID[], dest: ID | null) {
  await db.transaction("rw", db.files, db.folders, async () => {
    await assertFolderExists(dest);
    const all = await db.folders.toArray();
    for (const id of folderIds) if (isSelfOrDescendant(all, id, dest)) throw new FsError("Cannot move a folder into itself.");
    const taken = await siblingNames(dest);
    const now = Date.now();
    for (const id of folderIds) {
      const f = all.find((x) => x.id === id);
      if (!f || f.parentId === dest) continue;
      const name = uniqueName(f.name, taken);
      taken.push(name);
      await db.folders.update(id, { parentId: dest, name, modifiedAt: now });
    }
    for (const f of await db.files.bulkGet(fileIds)) {
      if (!f || f.parentId === dest) continue;
      const name = uniqueName(f.name, taken);
      taken.push(name);
      await db.files.update(f.id, { parentId: dest, name, ext: extOf(name), modifiedAt: now });
    }
  });
}

/** Soft delete. Trashing a folder trashes its whole subtree with the same timestamp. */
export async function trashItems(fileIds: ID[], folderIds: ID[]) {
  const now = Date.now();
  await db.transaction("rw", db.files, db.folders, async () => {
    const all = await db.folders.toArray();
    const subtree = new Set<ID>();
    for (const id of folderIds) descendantFolderIds(all, id).forEach((x) => subtree.add(x));
    await db.folders.where("id").anyOf([...subtree]).filter((f) => !f.trashedAt).modify({ trashedAt: now });
    await db.files.filter((f) => !f.trashedAt && (fileIds.includes(f.id) || (f.parentId !== null && subtree.has(f.parentId)))).modify({ trashedAt: now });
  });
}

/** Restore items; if a parent is still trashed or gone, restore to root. */
export async function restoreItems(fileIds: ID[], folderIds: ID[]) {
  await db.transaction("rw", db.files, db.folders, async () => {
    const all = await db.folders.toArray();
    const subtree = new Set<ID>();
    for (const id of folderIds) {
      const stamp = all.find((f) => f.id === id)?.trashedAt;
      descendantFolderIds(all, id).forEach((x) => all.find((f) => f.id === x)?.trashedAt === stamp && subtree.add(x));
    }
    await db.folders.where("id").anyOf([...subtree]).modify({ trashedAt: null });
    await db.files.filter((f) => !!f.trashedAt && (fileIds.includes(f.id) || (f.parentId !== null && subtree.has(f.parentId)))).modify({ trashedAt: null });
    // Re-parent anything whose parent is still trashed/missing.
    const live = new Set((await db.folders.toArray()).filter((f) => !f.trashedAt).map((f) => f.id));
    await db.folders.filter((f) => !f.trashedAt && f.parentId !== null && !live.has(f.parentId)).modify({ parentId: null });
    await db.files.filter((f) => !f.trashedAt && f.parentId !== null && !live.has(f.parentId)).modify({ parentId: null });
  });
}

/** Removes metadata records permanently. Telegram deletion is the caller's job (see lib/telegram). */
export async function purgeRecords(fileIds: ID[], folderIds: ID[]) {
  await db.transaction("rw", db.files, db.folders, db.thumbs, async () => {
    await db.files.bulkDelete(fileIds);
    await db.folders.bulkDelete(folderIds);
    await db.thumbs.bulkDelete(fileIds);
  });
}

export async function setFavorite(ids: ID[], favorite: boolean) {
  await db.files.where("id").anyOf(ids).modify({ favorite });
}

export async function touchOpened(id: ID) {
  await db.files.update(id, { lastOpenedAt: Date.now() });
}

export async function addUploadedFile(input: { name: string; mime: string; size: number; parentId: ID | null; tg: TelegramRef; checksum?: string; enc?: FileEntry["enc"] }): Promise<FileEntry> {
  return db.transaction("rw", db.files, db.folders, async () => {
    // Folder may have been trashed/deleted while the upload ran — fall back to root.
    const parent = input.parentId ? await db.folders.get(input.parentId) : undefined;
    const parentId = parent && !parent.trashedAt ? input.parentId : null;
    const name = uniqueName(validateName(input.name), await siblingNames(parentId));
    const now = Date.now();
    const entry: FileEntry = {
      id: uid(),
      name,
      ext: extOf(name),
      mime: input.mime || "application/octet-stream",
      size: input.size,
      createdAt: now,
      modifiedAt: now,
      parentId,
      favorite: false,
      trashedAt: null,
      lastOpenedAt: null,
      checksum: input.checksum,
      tg: input.tg,
      enc: input.enc,
    };
    await db.files.add(entry);
    return entry;
  });
}

export async function clearAllMetadata() {
  await db.transaction("rw", db.files, db.folders, db.uploads, db.thumbs, async () => {
    await Promise.all([db.files.clear(), db.folders.clear(), db.uploads.clear(), db.thumbs.clear()]);
  });
}
