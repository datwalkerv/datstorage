"use client";
import { useState, useSyncExternalStore } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { useTheme } from "next-themes";
import { Download, Monitor, Moon, Sun, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PageFrame, Row, Section } from "@/components/settings/section";
import { TelegramSection } from "@/components/settings/telegram-section";
import { exportJson } from "@/components/files/toolbar";
import { clearAllMetadata } from "@/lib/filesystem/fs";
import { getSettings, saveSettings } from "@/lib/storage/db";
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

      <Section title="Telegram" description="Your connection, account and locally stored session.">
        <TelegramSection />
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

      <Section title="Filesystem" description="How files are shown, and your local index.">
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

      <Section title="Privacy" description="Where your data lives and what that means.">
        <div className="space-y-4 rounded-lg border bg-card p-5 text-sm leading-relaxed [&_h3]:font-medium [&_p]:text-muted-foreground">
          <div><h3>Files go directly to Telegram</h3><p>Uploads and downloads travel between your browser and Telegram&apos;s servers over MTProto (WebSocket/TLS). This site is static hosting only: it never receives, proxies or stores your files, sessions or passwords.</p></div>
          <div><h3>What is stored in this browser</h3><p>IndexedDB holds your folder structure and file metadata (unencrypted), your preferences, and your Telegram session plus API credentials — encrypted with AES-256-GCM using a key derived from your datstorage password (PBKDF2-SHA-256, 600,000 iterations). Your password, the derived key and your Telegram 2FA password are never stored.</p></div>
          <div><h3>Limits of browser encryption</h3><p>Encryption protects the session at rest — for example if someone copies your browser profile. It cannot protect against malicious JavaScript running on this site (a compromised deployment or a malicious extension) while datstorage is unlocked. Lock datstorage or use auto-lock on shared machines.</p></div>
          <div><h3>API credentials</h3><p>You use your own Telegram API ID/hash from my.telegram.org. They are stored only inside your encrypted vault on this device. Nothing is shared with other datstorage users or bundled into the site.</p></div>
          <div><h3>Revoking access</h3><p>Open Telegram → Settings → Devices (Active sessions) and terminate the session named “datstorage (web)”. You can also use “Disconnect Telegram” above, which logs the session out and deletes local credentials.</p></div>
          <div><h3>Storage size</h3><p>“Indexed” sizes are the sum of files datstorage knows about. Telegram does not report account storage usage. Each file is limited to 2000 MB (4000 MB with Telegram Premium).</p></div>
        </div>
      </Section>
    </PageFrame>
  );
}
