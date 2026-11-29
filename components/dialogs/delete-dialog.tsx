"use client";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { HoldButton } from "@/components/ui/hold-button";
import { collectSubtree, deleteForever } from "@/lib/filesystem/delete";
import { formatBytes } from "@/lib/utils/format";
import { toTgError } from "@/lib/telegram/errors";
import { useSession } from "@/stores/session-store";
import { useUi, type ItemRef } from "@/stores/ui-store";

export function DeleteDialog({ items, onClose }: { items: ItemRef[]; onClose: () => void }) {
  const connected = useSession((s) => s.tg === "connected");
  const clearSelection = useUi((s) => s.clearSelection);
  const [summary, setSummary] = useState<{ files: number; size: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const fileIds = items.filter((i) => i.type === "file").map((i) => i.id);
  const folderIds = items.filter((i) => i.type === "folder").map((i) => i.id);

  useEffect(() => {
    void collectSubtree(fileIds, folderIds).then(({ files }) => setSummary({ files: files.length, size: files.reduce((a, f) => a + f.size, 0) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const go = async (fromTelegram: boolean) => {
    setBusy(true);
    try {
      const n = await deleteForever(fileIds, folderIds, fromTelegram);
      toast.success(fromTelegram ? `Deleted ${n} file${n === 1 ? "" : "s"} from Telegram` : `Removed ${n} file${n === 1 ? "" : "s"} from the index`);
      clearSelection();
      onClose();
    } catch (e) {
      toast.error(`Delete failed: ${toTgError(e).message}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Delete forever?</DialogTitle>
          <DialogDescription>
            {summary ? `${summary.files} file${summary.files === 1 ? "" : "s"} (${formatBytes(summary.size)})` : "…"}
            {folderIds.length ? ` in ${folderIds.length} folder${folderIds.length > 1 ? "s" : ""}` : ""} will be deleted from your Telegram Saved Messages and removed from datstorage.
            This cannot be undone — importing a JSON backup later will not bring the files back.
          </DialogDescription>
        </DialogHeader>
        {!connected && <p className="text-sm text-muted-foreground">Telegram is not connected, so files can only be removed from the index for now.</p>}
        <DialogFooter className="gap-2 sm:justify-between">
          <Button variant="ghost" disabled={busy} onClick={() => void go(false)} title="Keeps the messages in Telegram">
            Remove from index only
          </Button>
          <div className="flex flex-wrap justify-end gap-2 sm:ml-auto">
            <Button variant="outline" disabled={busy} onClick={onClose}>Cancel</Button>
            <HoldButton className="h-9" disabled={busy || !connected} doneLabel="Deleting…" onHoldComplete={() => void go(true)}>
              Hold to delete forever
            </HoldButton>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
