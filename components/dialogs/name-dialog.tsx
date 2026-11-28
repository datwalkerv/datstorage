"use client";
import { useState } from "react";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** Single text-field dialog used for New Folder and Rename. */
export function NameDialog({ title, description, initial, confirm, onSubmit, onClose }: {
  title: string; description?: string; initial: string; confirm: string;
  onSubmit: (name: string) => Promise<void>; onClose: () => void;
}) {
  const [name, setName] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Pre-select the base name (without extension), like desktop file managers.
  const selectBase = (el: HTMLInputElement | null) => {
    if (!el || el.dataset.sel) return;
    el.dataset.sel = "1";
    const dot = initial.lastIndexOf(".");
    requestAnimationFrame(() => el.setSelectionRange(0, dot > 0 ? dot : initial.length));
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              await onSubmit(name);
              onClose();
            } catch (err) {
              setError((err as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            {description && <DialogDescription>{description}</DialogDescription>}
          </DialogHeader>
          <Input ref={selectBase} autoFocus value={name} onChange={(e) => (setName(e.target.value), setError(null))} aria-invalid={!!error} aria-label="Name" />
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={busy || !name.trim()}>{confirm}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
