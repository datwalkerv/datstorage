"use client";
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useSession } from "@/stores/session-store";

export function ChangePasswordDialog({ onClose }: { onClose: () => void }) {
  const change = useSession((s) => s.changePassword);
  const [oldPw, setOld] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (pw !== pw2) return setError("New passwords don't match.");
            setBusy(true);
            setError(null);
            try {
              await change(oldPw, pw);
              toast.success("Password changed — session re-encrypted with a new key");
              onClose();
            } catch (err) {
              setError((err as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <DialogHeader>
            <DialogTitle>Change datstorage password</DialogTitle>
            <DialogDescription>Your session is decrypted with the current password and re-encrypted with a key derived from the new one (new salt and IV).</DialogDescription>
          </DialogHeader>
          {([["Current password", oldPw, setOld, "current-password"], ["New password", pw, setPw, "new-password"], ["Confirm new password", pw2, setPw2, "new-password"]] as const).map(([label, v, setV, ac], i) => (
            <div key={label} className="space-y-1.5">
              <Label htmlFor={`cp-${i}`}>{label}</Label>
              <Input id={`cp-${i}`} type="password" autoFocus={i === 0} autoComplete={ac} value={v} onChange={(e) => setV(e.target.value)} required />
            </div>
          ))}
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={busy}>{busy && <Loader2 className="animate-spin" />} Change password</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
