"use client";
import Link from "next/link";
import { useLiveQuery } from "dexie-react-hooks";
import { ArrowUpDown } from "lucide-react";
import { db } from "@/lib/storage/db";
import { formatBytes } from "@/lib/utils/format";
import { useTransfers } from "@/stores/transfer-store";
import { ConnectionPill } from "./connection-pill";

export function StatusBar() {
  const stats = useLiveQuery(async () => {
    const files = await db.files.filter((f) => !f.trashedAt).toArray();
    const folders = await db.folders.filter((f) => !f.trashedAt).count();
    return { files: files.length, folders, size: files.reduce((a, f) => a + f.size, 0) };
  });
  const items = useTransfers((s) => s.items);
  const setPanelOpen = useTransfers((s) => s.setPanelOpen);
  const active = items.filter((t) => t.status === "running" || t.status === "queued");
  const total = active.reduce((a, t) => a + t.size, 0);
  const done = active.reduce((a, t) => a + t.done, 0);

  return (
    <footer className="flex h-8 shrink-0 items-center gap-4 border-t bg-sidebar px-3 text-xs text-muted-foreground">
      {/* The sidebar already shows the connection on md+; keep it here for mobile only. */}
      <span className="md:hidden"><ConnectionPill compact /></span>
      <Link href="/privacy" className="hover:text-foreground">Privacy</Link>
      <span className="hidden sm:inline">{stats?.files ?? 0} files</span>
      <span className="hidden sm:inline">{stats?.folders ?? 0} folders</span>
      <span title="Total size of your files in datstorage. Telegram gives you unlimited storage (up to 2 GB per file, 4 GB with Premium).">
        {formatBytes(stats?.size ?? 0)} used / ∞
      </span>
      <button type="button" className="ml-auto flex items-center gap-1.5 tabular-nums transition-colors hover:text-foreground" onClick={() => setPanelOpen(true)}>
        {active.length ? <span className="size-1.5 animate-pulse rounded-full bg-foreground" /> : <ArrowUpDown className="size-3.5" />}
        {active.length ? `${active.length} transfer${active.length > 1 ? "s" : ""} · ${total ? Math.floor((done / total) * 100) : 0}%` : "No active transfers"}
      </button>
    </footer>
  );
}
