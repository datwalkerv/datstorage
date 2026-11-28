"use client";
import { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, FileJson, Folder, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { validateExport, type ValidationReport } from "@/lib/import-export/schema";
import { applyImport, type ImportMode } from "@/lib/import-export/import";
import { exportBlob } from "@/lib/import-export/export";
import { verifyFiles } from "@/lib/filesystem/verify";
import { downloadBlob, formatBytes } from "@/lib/utils/format";
import { useSession } from "@/stores/session-store";
import { useUi } from "@/stores/ui-store";
import { cn } from "@/lib/utils";

const MAX_IMPORT_BYTES = 50 * 1024 * 1024;

export function ImportDialog({ onClose }: { onClose: () => void }) {
  const connected = useSession((s) => s.tg === "connected");
  const loadPrefs = useUi((s) => s.loadPrefs);
  const [report, setReport] = useState<ValidationReport | null>(null);
  const [fileName, setFileName] = useState("");
  const [mode, setMode] = useState<ImportMode>("merge");
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [verify, setVerify] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  async function load(file: File) {
    setFileName(file.name);
    if (file.size > MAX_IMPORT_BYTES) return setReport({ ok: false, errors: ["File is too large to be a datstorage export."], warnings: [] });
    try {
      setReport(validateExport(JSON.parse(await file.text())));
    } catch {
      setReport({ ok: false, errors: ["File is not valid JSON."], warnings: [] });
    }
  }

  const data = report?.data;
  const preview = useMemo(() => {
    if (!data) return null;
    const live = data.files.filter((f) => !f.trashedAt);
    return {
      roots: data.folders.filter((f) => f.parentId === null && !f.trashedAt).slice(0, 12),
      rootFiles: live.filter((f) => f.parentId === null).slice(0, 8),
      files: live.length,
      folders: data.folders.filter((f) => !f.trashedAt).length,
      trashed: data.files.length - live.length,
      size: live.reduce((a, f) => a + f.size, 0),
    };
  }, [data]);

  async function run() {
    if (!data) return;
    setBusy("Importing…");
    try {
      const plan = await applyImport(data, mode);
      if (mode === "replace") await loadPrefs();
      const parts = [`Imported ${plan.files.length} files and ${plan.folders.length} folders`];
      if (plan.skippedExistingIds) parts.push(`${plan.skippedExistingIds} already present`);
      if (plan.skippedDuplicateRefs) parts.push(`${plan.skippedDuplicateRefs} duplicate Telegram refs skipped`);
      toast.success(parts.join(" · "));
      if (verify && connected && plan.files.length) {
        setBusy("Verifying Telegram references…");
        const missing = await verifyFiles(plan.files.map((f) => f.id));
        if (missing) toast.warning(`${missing} imported file${missing > 1 ? "s are" : " is"} missing from your Telegram account. They're marked in the list; importing can't restore deleted Telegram files.`);
        else toast.success("All imported files were found on Telegram");
      }
      onClose();
    } catch (e) {
      toast.error(`Import failed, nothing was changed: ${(e as Error).message}`);
    } finally {
      setBusy(null);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Import filesystem</DialogTitle>
          <DialogDescription>Restore folders and file references from a datstorage.json export. Only metadata is imported; file contents stay on Telegram.</DialogDescription>
        </DialogHeader>

        <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-dashed p-3 text-sm hover:bg-accent/50">
          <FileJson className="size-5 text-muted-foreground" />
          <span className="min-w-0 flex-1 truncate">{fileName || "Choose a datstorage.json file…"}</span>
          <input type="file" accept="application/json,.json" className="sr-only" onChange={(e) => e.target.files?.[0] && void load(e.target.files[0])} />
          <span className="text-xs text-muted-foreground">Browse</span>
        </label>

        {report && !report.ok && (
          <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm">
            <p className="mb-1 flex items-center gap-2 font-medium text-destructive"><AlertTriangle className="size-4" /> This file can&apos;t be imported</p>
            <ScrollArea className="max-h-40">
              <ul className="list-disc space-y-0.5 pl-5 text-xs">{report.errors.map((e, i) => <li key={i}>{e}</li>)}</ul>
            </ScrollArea>
          </div>
        )}

        {preview && data && (
          <>
            <div className="rounded-lg border p-3 text-sm">
              <p className="mb-2 flex items-center gap-2 font-medium"><CheckCircle2 className="size-4 text-success" /> Valid export (format v{data.version})</p>
              <p className="text-xs text-muted-foreground">
                {preview.folders} folders · {preview.files} files · {formatBytes(preview.size)}
                {preview.trashed ? ` · ${preview.trashed} in trash` : ""}
                {data.exportedAt && ` · exported ${new Date(data.exportedAt).toLocaleString()}`}
              </p>
              {report?.warnings.map((w, i) => <p key={i} className="mt-1 text-xs text-warning">{w}</p>)}
              <ul className="mt-2 space-y-0.5 text-xs">
                {preview.roots.map((f) => <li key={f.id} className="flex items-center gap-1.5 truncate"><Folder className="size-3.5 text-brand" />{f.name}</li>)}
                {preview.rootFiles.map((f) => <li key={f.id} className="truncate pl-5 text-muted-foreground">{f.name}</li>)}
              </ul>
            </div>

            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Import mode">
              {(["merge", "replace"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={mode === m}
                  onClick={() => (setMode(m), setConfirmReplace(false))}
                  className={cn("rounded-lg border p-3 text-left text-sm transition-colors", mode === m ? "border-ring bg-accent" : "hover:bg-accent/50")}
                >
                  <div className="font-medium capitalize">{m}</div>
                  <div className="text-xs text-muted-foreground">{m === "merge" ? "Add to your current files. Existing items are kept." : "Discard the current index and use this file."}</div>
                </button>
              ))}
            </div>

            {mode === "replace" && (
              <div className="space-y-2 rounded-lg border border-warning/40 bg-warning/5 p-3 text-xs">
                <p>Your current folder structure and index will be removed (files on Telegram are not touched).</p>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Checkbox id="confirm-replace" checked={confirmReplace} onCheckedChange={(v) => setConfirmReplace(v === true)} />
                    <Label htmlFor="confirm-replace" className="text-xs font-normal">I understand</Label>
                  </div>
                  <Button size="sm" variant="outline" onClick={async () => downloadBlob(await exportBlob(), "datstorage-backup.json")}>Export current first</Button>
                </div>
              </div>
            )}

            <div className="flex items-center gap-2">
              <Checkbox id="verify" checked={verify && connected} disabled={!connected} onCheckedChange={(v) => setVerify(v === true)} />
              <Label htmlFor="verify" className="text-xs font-normal text-muted-foreground">
                Verify files still exist on Telegram{!connected && " (connect Telegram first)"}
              </Label>
            </div>
          </>
        )}

        <DialogFooter>
          <Button variant="ghost" onClick={onClose} disabled={!!busy}>Cancel</Button>
          <Button onClick={() => void run()} disabled={!data || !!busy || (mode === "replace" && !confirmReplace)}>
            {busy && <Loader2 className="animate-spin" />} {busy ?? "Import"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
