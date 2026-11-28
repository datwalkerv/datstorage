import type { ExportV1, FileEntry, FolderEntry, FsSettings } from "@/types";
import { DEFAULT_SETTINGS } from "@/lib/storage/db";
import { CURRENT_VERSION, migrate } from "./migrations";

export interface ValidationReport {
  ok: boolean;
  errors: string[];
  warnings: string[];
  data?: ExportV1;
}

const MAX_ERRORS = 50;
const isStr = (v: unknown): v is string => typeof v === "string";
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isNullableStr = (v: unknown) => v === null || isStr(v);
const isNullableNum = (v: unknown) => v === null || isNum(v);

/**
 * Validate an untrusted parsed JSON document and normalise it to the current format.
 * Nothing is written to IndexedDB here.
 */
export function validateExport(raw: unknown): ValidationReport {
  const errors: string[] = [];
  const warnings: string[] = [];
  const err = (m: string) => errors.length < MAX_ERRORS && errors.push(m);

  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, errors: ["Not a JSON object."], warnings };
  const doc = raw as Record<string, unknown>;
  if (doc.format !== "datstorage") return { ok: false, errors: ['Missing "format": "datstorage" — this is not a datstorage export.'], warnings };
  if (!Number.isInteger(doc.version)) return { ok: false, errors: ['Missing or invalid "version".'], warnings };
  if ((doc.version as number) > CURRENT_VERSION)
    return { ok: false, errors: [`File uses format v${doc.version}; this app supports up to v${CURRENT_VERSION}. Update datstorage first.`], warnings };

  let migrated: Record<string, unknown>;
  try {
    migrated = migrate(doc);
  } catch (e) {
    return { ok: false, errors: [`Migration failed: ${(e as Error).message}`], warnings };
  }
  if (doc.version !== CURRENT_VERSION) warnings.push(`Migrated from format v${doc.version} to v${CURRENT_VERSION}.`);

  if (!Array.isArray(migrated.folders)) err('"folders" must be an array.');
  if (!Array.isArray(migrated.files)) err('"files" must be an array.');
  if (errors.length) return { ok: false, errors, warnings };

  const folders: FolderEntry[] = [];
  const files: FileEntry[] = [];
  const ids = new Set<string>();

  (migrated.folders as unknown[]).forEach((f, i) => {
    const x = f as FolderEntry;
    if (!x || typeof x !== "object" || !isStr(x.id) || !x.id || !isStr(x.name) || !x.name.trim() || !isNullableStr(x.parentId) || !isNum(x.createdAt)) {
      err(`folders[${i}]: missing or invalid id/name/parentId/createdAt.`);
      return;
    }
    if (ids.has(x.id)) return err(`Duplicate ID "${x.id}" (folders[${i}]).`);
    ids.add(x.id);
    folders.push({
      id: x.id,
      name: x.name,
      parentId: x.parentId,
      createdAt: x.createdAt,
      modifiedAt: isNum(x.modifiedAt) ? x.modifiedAt : x.createdAt,
      trashedAt: isNullableNum(x.trashedAt) ? (x.trashedAt ?? null) : null,
    });
  });

  (migrated.files as unknown[]).forEach((f, i) => {
    const x = f as FileEntry;
    const tg = x?.tg;
    if (!x || typeof x !== "object" || !isStr(x.id) || !x.id || !isStr(x.name) || !x.name.trim() || !isNum(x.size) || x.size < 0 || !isNullableStr(x.parentId)) {
      err(`files[${i}]: missing or invalid id/name/size/parentId.`);
      return;
    }
    if (!tg || !isStr(tg.chatId) || !Number.isInteger(tg.messageId) || tg.messageId <= 0) {
      err(`files[${i}] "${x.name}": missing Telegram reference (tg.chatId / tg.messageId).`);
      return;
    }
    if (ids.has(x.id)) return err(`Duplicate ID "${x.id}" (files[${i}]).`);
    ids.add(x.id);
    const now = Date.now();
    files.push({
      id: x.id,
      name: x.name,
      ext: isStr(x.ext) ? x.ext : "",
      mime: isStr(x.mime) ? x.mime : "application/octet-stream",
      size: x.size,
      createdAt: isNum(x.createdAt) ? x.createdAt : now,
      modifiedAt: isNum(x.modifiedAt) ? x.modifiedAt : now,
      parentId: x.parentId,
      favorite: x.favorite === true,
      trashedAt: isNullableNum(x.trashedAt) ? (x.trashedAt ?? null) : null,
      lastOpenedAt: isNullableNum(x.lastOpenedAt) ? (x.lastOpenedAt ?? null) : null,
      checksum: isStr(x.checksum) ? x.checksum : undefined,
      // Without enc metadata an encrypted file can't be decrypted, so it must survive backup/restore.
      enc: x.enc && x.enc.v === 1 && isStr(x.enc.nonce) && Number.isInteger(x.enc.headerLen) && x.enc.headerLen >= 8 ? { v: 1, nonce: x.enc.nonce, headerLen: x.enc.headerLen } : undefined,
      tg: {
        chatId: tg.chatId,
        messageId: tg.messageId,
        documentId: isStr(tg.documentId) ? tg.documentId : undefined,
        accessHash: isStr(tg.accessHash) ? tg.accessHash : undefined,
        dcId: isNum(tg.dcId) ? tg.dcId : undefined,
      },
    });
  });

  // Referential integrity: every parentId must point at a folder in this file; no cycles.
  const folderIds = new Set(folders.map((f) => f.id));
  for (const f of folders) if (f.parentId !== null && !folderIds.has(f.parentId)) err(`Folder "${f.name}" references missing parent "${f.parentId}".`);
  for (const f of files) if (f.parentId !== null && !folderIds.has(f.parentId)) err(`File "${f.name}" references missing folder "${f.parentId}".`);
  const parent = new Map(folders.map((f) => [f.id, f.parentId]));
  for (const f of folders) {
    const seen = new Set<string>();
    for (let cur: string | null = f.id; cur; cur = parent.get(cur) ?? null) {
      if (seen.has(cur)) {
        err(`Folder cycle detected involving "${f.name}".`);
        break;
      }
      seen.add(cur);
    }
  }

  const s = (migrated.settings ?? {}) as Partial<FsSettings>;
  const settings: FsSettings = {
    defaultView: s.defaultView === "list" || s.defaultView === "grid" ? s.defaultView : DEFAULT_SETTINGS.defaultView,
    sort:
      s.sort && ["name", "modifiedAt", "size", "type"].includes(s.sort.key) && ["asc", "desc"].includes(s.sort.dir) ? s.sort : DEFAULT_SETTINGS.sort,
  };

  if (errors.length) return { ok: false, errors, warnings };
  return {
    ok: true,
    errors,
    warnings,
    data: { format: "datstorage", version: CURRENT_VERSION, exportedAt: isStr(migrated.exportedAt) ? migrated.exportedAt : "", settings, folders, files },
  };
}
