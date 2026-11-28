import Dexie, { type EntityTable } from "dexie";
import type { AppSettings, FileEntry, FolderEntry, UploadResumeRecord, VaultRecord } from "@/types";

type KV<T> = { key: string; value: T };

export class DatDB extends Dexie {
  files!: EntityTable<FileEntry, "id">;
  folders!: EntityTable<FolderEntry, "id">;
  settings!: EntityTable<KV<AppSettings>, "key">;
  vault!: EntityTable<KV<VaultRecord>, "key">;
  uploads!: EntityTable<UploadResumeRecord, "key">;

  constructor() {
    super("datstorage");
    this.version(1).stores({
      files: "id, parentId", // null/boolean fields are not indexable; we filter in memory
      folders: "id, parentId",
      settings: "key",
      vault: "key",
      uploads: "key",
    });
  }
}

export const db = new DatDB();

export const DEFAULT_SETTINGS: AppSettings = {
  defaultView: "grid",
  sort: { key: "name", dir: "asc" },
  autoLockMinutes: 15,
};

export async function getSettings(): Promise<AppSettings> {
  const row = await db.settings.get("app");
  return { ...DEFAULT_SETTINGS, ...row?.value };
}

export async function saveSettings(patch: Partial<AppSettings>) {
  const cur = await getSettings();
  await db.settings.put({ key: "app", value: { ...cur, ...patch } });
}
