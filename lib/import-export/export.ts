import { db, getSettings } from "@/lib/storage/db";
import type { ExportV1 } from "@/types";
import { CURRENT_VERSION } from "./migrations";

/** Snapshot of the filesystem. Contains metadata and Telegram message refs only — never sessions or credentials. */
export async function buildExport(): Promise<ExportV1> {
  const [folders, files, s] = await Promise.all([db.folders.toArray(), db.files.toArray(), getSettings()]);
  return {
    format: "datstorage",
    version: CURRENT_VERSION as 1,
    exportedAt: new Date().toISOString(),
    settings: { defaultView: s.defaultView, sort: s.sort },
    folders,
    // `missing` is a local verification flag, not part of the format.
    files: files.map((f) => {
      const { missing, ...rest } = f;
      void missing;
      return rest;
    }),
  };
}

export async function exportBlob(): Promise<Blob> {
  return new Blob([JSON.stringify(await buildExport(), null, 2)], { type: "application/json" });
}
