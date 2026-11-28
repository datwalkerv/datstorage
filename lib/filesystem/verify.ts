import { db } from "@/lib/storage/db";
import { findMissing } from "@/lib/telegram/files";
import type { ID } from "@/types";

/** Check the given files (default: all) against Telegram and flag missing ones. Returns the missing count. */
export async function verifyFiles(ids?: ID[], onProgress?: (done: number, total: number) => void): Promise<number> {
  const files = ids ? (await db.files.bulkGet(ids)).filter((f) => !!f) : await db.files.toArray();
  const missing = await findMissing(files, onProgress);
  await db.transaction("rw", db.files, async () => {
    for (const f of files) if (!!f.missing !== missing.has(f.id)) await db.files.update(f.id, { missing: missing.has(f.id) });
  });
  return missing.size;
}
