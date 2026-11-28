"use client";
import { useState } from "react";
import { Loader2, LockKeyhole } from "lucide-react";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useSession } from "@/stores/session-store";
import { VaultError } from "@/lib/vault/vault";

export function UnlockScreen() {
  const unlock = useSession((s) => s.unlock);
  const forget = useSession((s) => s.forget);
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmForget, setConfirmForget] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!pw) return;
    setBusy(true);
    setError(null);
    try {
      await unlock(pw);
    } catch (err) {
      setError(err instanceof VaultError ? err.message : "Could not unlock.");
      setPw("");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex h-full items-center justify-center bg-sidebar p-6">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center gap-3 text-center">
          <Logo className="size-10" />
          <h1 className="text-xl font-semibold tracking-tight">Unlock datstorage</h1>
          <p className="text-sm text-muted-foreground">Your Telegram session is encrypted on this device. Enter your datstorage password to unlock it.</p>
        </div>
        <form onSubmit={submit} className="space-y-3 rounded-xl border bg-card p-5 shadow-xs">
          <div className="space-y-1.5">
            <Label htmlFor="unlock-pw">Password</Label>
            <Input id="unlock-pw" type="password" autoFocus autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} aria-invalid={!!error} />
            {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
          </div>
          <Button type="submit" className="w-full" disabled={busy || !pw}>
            {busy ? <Loader2 className="animate-spin" /> : <LockKeyhole />} Unlock
          </Button>
        </form>
        <div className="mt-6 text-center text-xs text-muted-foreground">
          {!confirmForget ? (
            <button type="button" className="underline-offset-4 hover:underline" onClick={() => setConfirmForget(true)}>
              Forgot your password?
            </button>
          ) : (
            <div className="space-y-2 rounded-lg border bg-card p-3 text-left">
              <p>
                The password can&apos;t be recovered. You can remove the encrypted session from this browser and sign in to Telegram again. Your folders and file index are kept.
                The old session stays active on Telegram until you end it in <b>Telegram → Settings → Devices</b>.
              </p>
              <div className="flex justify-end gap-2">
                <Button size="sm" variant="ghost" onClick={() => setConfirmForget(false)}>Cancel</Button>
                <Button size="sm" variant="destructive" onClick={() => void forget(false)}>Remove stored session</Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
