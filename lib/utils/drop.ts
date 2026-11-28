/**
 * Collect files from a drag-and-drop, descending into dropped folders where the browser
 * exposes the (non-standard but widely supported) webkitGetAsEntry API.
 */
export async function filesFromDrop(dt: DataTransfer): Promise<{ file: File; relDir?: string[] }[]> {
  const entries = [...dt.items].map((i) => i.webkitGetAsEntry?.()).filter((e): e is FileSystemEntry => !!e);
  if (!entries.length) return [...dt.files].map((file) => ({ file }));
  const out: { file: File; relDir?: string[] }[] = [];
  const walk = async (entry: FileSystemEntry, dir: string[]): Promise<void> => {
    if (entry.isFile) {
      const file = await new Promise<File>((res, rej) => (entry as FileSystemFileEntry).file(res, rej));
      out.push({ file, relDir: dir.length ? dir : undefined });
    } else if (entry.isDirectory) {
      const reader = (entry as FileSystemDirectoryEntry).createReader();
      // readEntries returns batches; keep reading until an empty batch.
      for (;;) {
        const batch = await new Promise<FileSystemEntry[]>((res, rej) => reader.readEntries(res, rej));
        if (!batch.length) break;
        for (const child of batch) await walk(child, [...dir, entry.name]);
      }
    }
  };
  for (const e of entries) await walk(e, []);
  return out;
}
