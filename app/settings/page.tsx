"use client";
import { useState, useSyncExternalStore } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { useTheme } from "next-themes";
import { Download, Loader2, Monitor, Moon, ShieldCheck, Sun, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PageFrame, Row, Section } from "@/components/settings/section";
import { TelegramSection } from "@/components/settings/telegram-section";
import { exportJson } from "@/components/files/toolbar";
import { clearAllMetadata } from "@/lib/filesystem/fs";
import { verifyFiles } from "@/lib/filesystem/verify";
import { db, getSettings, saveSettings } from "@/lib/storage/db";
import { maxFileSize } from "@/lib/telegram/upload";
import { toTgError } from "@/lib/telegram/errors";
import { formatBytes } from "@/lib/utils/format";
import { useSession } from "@/stores/session-store";
import { useUi } from "@/stores/ui-store";
import { cn } from "@/lib/utils";
import type { SortKey } from "@/types";

export default function SettingsPage() {
  const { theme, setTheme } = useTheme();
  const { view, setView, sort, setSort, open } = useUi();
  // Theme is only known on the client; avoid a hydration mismatch on the radio state.
  const mounted = useSyncExternalStore(() => () => {}, () => true, () => false);
  const autoLock = useLiveQuery(async () => (await getSettings()).autoLockMinutes);
  const [confirmClear, setConfirmClear] = useState(false);
  const connected = useSession((s) => s.tg === "connected");
  const premium = useSession((s) => s.account?.premium ?? false);
  const [verifying, setVerifying] = useState<string | null>(null);
  const stats = useLiveQuery(async () => {
    const files = await db.files.toArray();
    const live = files.filter((f) => !f.trashedAt);
    return {
      files: live.length,
      size: live.reduce((a, f) => a + f.size, 0),
      trash: files.length - live.length,
      trashSize: files.filter((f) => f.trashedAt).reduce((a, f) => a + f.size, 0),
      missing: files.filter((f) => f.missing).length,
    };
  });

  const verify = async () => {
    setVerifying("Starting…");
    try {
      const n = await verifyFiles(undefined, (d, t) => setVerifying(`${d}/${t}`));
      if (n) toast.warning(`${n} file${n > 1 ? "s" : ""} no longer exist on Telegram and are now marked as missing.`);
      else toast.success("All indexed files exist on Telegram");
    } catch (e) {
      toast.error(toTgError(e).message);
    } finally {
      setVerifying(null);
    }
  };

  return (
    <PageFrame title="Settings">
      <Section title="Appearance" description="Choose how datstorage looks on this device.">
        <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Theme">
          {([["light", "Light", Sun], ["dark", "Dark", Moon], ["system", "System", Monitor]] as const).map(([v, l, Icon]) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={mounted && theme === v}
              onClick={() => setTheme(v)}
              className={cn("flex flex-col items-center gap-2 rounded-lg border bg-card p-4 text-sm transition-colors hover:bg-accent/50", mounted && theme === v && "border-ring bg-accent")}
            >
              <Icon className="size-5" /> {l}
            </button>
          ))}
        </div>
      </Section>

      <Section title="Telegram" description="Files are stored as documents in your own Saved Messages chat.">
        <TelegramSection />
        <Row label="Destination" hint="Saved Messages (your private chat with yourself). Uploaded files appear there and can be opened from any Telegram app." />
        <Row label="File size limit" hint={connected ? (premium ? "Telegram Premium account" : "Upgrade to Telegram Premium for 4000 MB files") : "Depends on your account"}>
          <span className="text-sm font-medium">{formatBytes(maxFileSize(premium), 0)} per file</span>
        </Row>
        <Row label="Auto-lock" hint="Lock after this much inactivity. Postponed while transfers are running.">
          {autoLock !== undefined && (
            <Select value={String(autoLock)} onValueChange={(v) => void saveSettings({ autoLockMinutes: Number(v) })}>
              <SelectTrigger className="w-36" size="sm"><SelectValue /></SelectTrigger>
              <SelectContent>
                {[5, 15, 30, 60, 240, 0].map((m) => <SelectItem key={m} value={String(m)}>{m === 0 ? "Never" : m < 60 ? `${m} minutes` : `${m / 60} hour${m > 60 ? "s" : ""}`}</SelectItem>)}
              </SelectContent>
            </Select>
          )}
        </Row>
      </Section>

      <Section title="Filesystem" description="How files are shown, and your local index. Sizes are what datstorage knows about, not your Telegram account usage — Telegram does not report that.">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {[["Files", stats?.files ?? 0], ["Indexed size", formatBytes(stats?.size ?? 0)], ["In trash", `${stats?.trash ?? 0} · ${formatBytes(stats?.trashSize ?? 0)}`], ["Missing", stats?.missing ?? 0]].map(([l, v]) => (
            <div key={l} className="rounded-lg border bg-card p-4">
              <p className="text-xs text-muted-foreground">{l}</p>
              <p className="mt-1 text-lg font-semibold tabular-nums">{v}</p>
            </div>
          ))}
        </div>
        <Row label="Verify Telegram references" hint="Checks every indexed file still exists in Saved Messages and flags the ones that don't. Nothing is deleted.">
          <Button size="sm" variant="outline" disabled={!connected || !!verifying || !stats?.files} onClick={() => void verify()}>
            {verifying ? <Loader2 className="animate-spin" /> : <ShieldCheck />} {verifying ?? "Verify"}
          </Button>
        </Row>
        <Row label="Default view">
          <Select value={view} onValueChange={(v) => setView(v as "grid" | "list")}>
            <SelectTrigger className="w-36" size="sm"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="grid">Grid</SelectItem><SelectItem value="list">List</SelectItem></SelectContent>
          </Select>
        </Row>
        <Row label="Sort by">
          <Select value={sort.key} onValueChange={(v) => setSort({ ...sort, key: v as SortKey })}>
            <SelectTrigger className="w-32" size="sm"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="name">Name</SelectItem><SelectItem value="modifiedAt">Modified</SelectItem><SelectItem value="size">Size</SelectItem><SelectItem value="type">Type</SelectItem>
            </SelectContent>
          </Select>
          <Select value={sort.dir} onValueChange={(v) => setSort({ ...sort, dir: v as "asc" | "desc" })}>
            <SelectTrigger className="w-32" size="sm"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="asc">Ascending</SelectItem><SelectItem value="desc">Descending</SelectItem></SelectContent>
          </Select>
        </Row>
        <Row label="Back up your index" hint="datstorage.json holds folders, file metadata and Telegram message references — no sessions or passwords.">
          <Button size="sm" variant="outline" onClick={() => void exportJson()}><Download /> Export JSON</Button>
          <Button size="sm" variant="outline" onClick={() => open({ kind: "import" })}><Upload /> Import JSON</Button>
        </Row>
        <Row label="Clear local metadata" hint="Deletes all folders and file records from this browser. Files on Telegram are not deleted; you can re-import a backup.">
          {confirmClear ? (
            <>
              <Button size="sm" variant="ghost" onClick={() => setConfirmClear(false)}>Cancel</Button>
              <Button size="sm" variant="outline" onClick={() => void exportJson()}>Export first</Button>
              <Button size="sm" variant="destructive" onClick={async () => { await clearAllMetadata(); setConfirmClear(false); toast.success("Local index cleared"); }}>Clear everything</Button>
            </>
          ) : (
            <Button size="sm" variant="outline" onClick={() => setConfirmClear(true)}><Trash2 /> Clear…</Button>
          )}
        </Row>
      </Section>
    </PageFrame>
  );
}
