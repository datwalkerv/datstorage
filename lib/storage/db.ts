import Dexie, { type EntityTable } from "dexie";
import type { AppSettings, FileEntry, FolderEntry, UploadResumeRecord, VaultRecord } from "@/types";

type KV<T> = { key: string; value: T };
/** Non-extractable vault key kept across reloads; IndexedDB stores CryptoKey without exposing its bytes. */
export type RememberedKey = { key: CryptoKey; expiresAt: number };

export class DatDB extends Dexie {
  files!: EntityTable<FileEntry, "id">;
  folders!: EntityTable<FolderEntry, "id">;
  settings!: EntityTable<KV<AppSettings>, "key">;
  vault!: EntityTable<KV<VaultRecord | RememberedKey>, "key">;
  uploads!: EntityTable<UploadResumeRecord, "key">;
  /** Grid thumbnails by file id. `blob: null` = checked, file has none (don't ask Telegram again). */
  thumbs!: EntityTable<{ id: string; blob: Blob | null }, "id">;

  constructor() {
    super("datstorage");
    this.version(1).stores({
      files: "id, parentId", // null/boolean fields are not indexable; we filter in memory
      folders: "id, parentId",
      settings: "key",
      vault: "key",
      uploads: "key",
    });
    this.version(2).stores({ thumbs: "id" });
  }
}

export const db = new DatDB();

export const DEFAULT_SETTINGS: AppSettings = {
  defaultView: "grid",
  sort: { key: "name", dir: "asc" },
  autoLockMinutes: 0, // auto-lock clears the remembered 7-day key, so it's opt-in
};

export async function getSettings(): Promise<AppSettings> {
  const row = await db.settings.get("app");
  return { ...DEFAULT_SETTINGS, ...row?.value };
}

export async function saveSettings(patch: Partial<AppSettings>) {
  const cur = await getSettings();
  await db.settings.put({ key: "app", value: { ...cur, ...patch } });
}
