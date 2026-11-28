"use client";
import { useLiveQuery } from "dexie-react-hooks";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { db } from "@/lib/storage/db";
import { breadcrumb } from "@/lib/filesystem/fs";
import { formatBytes } from "@/lib/utils/format";
import { kindOf } from "@/lib/utils/filetype";
import { FileIcon } from "@/components/files/file-icon";

export function InfoDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const data = useLiveQuery(async () => {
    const f = await db.files.get(id);
    return f ? { f, path: breadcrumb(await db.folders.toArray(), f.parentId) } : null;
  }, [id]);
  const f = data?.f;
  const rows: [string, React.ReactNode][] = f
    ? [
        ["Type", `${kindOf(f.name, f.mime)} · ${f.mime}`],
        ["Size", `${formatBytes(f.size)} (${f.size.toLocaleString()} bytes)`],
        ["Location", ["My Files", ...data!.path.map((p) => p.name)].join(" / ")],
        ["Uploaded", new Date(f.createdAt).toLocaleString()],
        ["Modified", new Date(f.modifiedAt).toLocaleString()],
        ["Telegram", `${f.tg.chatId === "me" ? "Saved Messages" : f.tg.chatId} · message #${f.tg.messageId}${f.tg.dcId ? ` · DC ${f.tg.dcId}` : ""}`],
        ["Status", f.missing ? "Missing on Telegram (last verification)" : f.trashedAt ? "In trash" : "OK"],
        ["datstorage ID", <code key="id" className="text-xs">{f.id}</code>],
        ...(f.checksum ? ([["Checksum", <code key="c" className="break-all text-xs">{f.checksum}</code>]] as [string, React.ReactNode][]) : []),
      ]
    : [];
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 pr-6">
            {f && <FileIcon name={f.name} mime={f.mime} className="size-5" />}
            <span className="truncate">{f?.name ?? "File"}</span>
          </DialogTitle>
        </DialogHeader>
        <dl className="grid grid-cols-[110px_1fr] gap-x-4 gap-y-2 text-sm">
          {rows.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-muted-foreground">{k}</dt>
              <dd className="min-w-0 break-words">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="text-xs text-muted-foreground">Renaming and moving only change datstorage&apos;s index. The Telegram message keeps its original filename.</p>
      </DialogContent>
    </Dialog>
  );
}
