"use client";
import { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Loader2, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PageFrame, Row, Section } from "@/components/settings/section";
import { TelegramSection } from "@/components/settings/telegram-section";
import { db } from "@/lib/storage/db";
import { verifyFiles } from "@/lib/filesystem/verify";
import { maxFileSize } from "@/lib/telegram/upload";
import { toTgError } from "@/lib/telegram/errors";
import { formatBytes } from "@/lib/utils/format";
import { useSession } from "@/stores/session-store";

export default function StoragePage() {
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
    <PageFrame title="Storage Provider">
      <Section title="Telegram" description="Files are stored as documents in your own Saved Messages chat.">
        <TelegramSection />
        <Row label="Destination" hint="Saved Messages (your private chat with yourself). Uploaded files appear there and can be opened from any Telegram app." />
        <Row label="File size limit" hint={connected ? (premium ? "Telegram Premium account" : "Upgrade to Telegram Premium for 4000 MB files") : "Depends on your account"}>
          <span className="text-sm font-medium">{formatBytes(maxFileSize(premium), 0)} per file</span>
        </Row>
      </Section>
      <Section title="Index" description="What datstorage knows about. This is not your Telegram account usage — Telegram does not report that.">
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
      </Section>
    </PageFrame>
  );
}
