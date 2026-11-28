"use client";
import { useState } from "react";
import { motion, useAnimate } from "motion/react";
import { Loader2, LockKeyhole } from "lucide-react";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useSession } from "@/stores/session-store";
import { VaultError } from "@/lib/vault/vault";
import { easeOut, fadeUp } from "@/lib/motion";

export function UnlockScreen() {
  const unlock = useSession((s) => s.unlock);
  const forget = useSession((s) => s.forget);
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmForget, setConfirmForget] = useState(false);
  const [form, animate] = useAnimate<HTMLFormElement>();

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
      void animate(form.current, { x: [0, -10, 9, -6, 4, -2, 0] }, { duration: 0.45, ease: "easeOut" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative flex h-full items-center justify-center overflow-hidden bg-sidebar p-6">
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_60%_50%_at_50%_0%,color-mix(in_oklch,var(--foreground)_9%,transparent),transparent)]" />
      <motion.div className="relative w-full max-w-sm" initial="hidden" animate="show" variants={{ show: { transition: { staggerChildren: 0.08 } } }}>
        <motion.div variants={fadeUp} className="mb-8 flex flex-col items-center gap-3 text-center">
          <motion.div initial={{ scale: 0.6, opacity: 0, rotate: -8 }} animate={{ scale: 1, opacity: 1, rotate: 0 }} transition={{ duration: 0.5, ease: easeOut }}>
            <Logo className="size-12 drop-shadow-xl" />
          </motion.div>
          <h1 className="text-xl font-semibold tracking-tight">Unlock datstorage</h1>
          <p className="text-sm text-muted-foreground">Your Telegram session is encrypted on this device. Enter your datstorage password to unlock it.</p>
        </motion.div>
        <motion.div variants={fadeUp}>
          <form ref={form} onSubmit={submit} className="space-y-3 rounded-2xl border bg-card/80 p-5 shadow-pop backdrop-blur-xl">
            <div className="space-y-1.5">
              <Label htmlFor="unlock-pw">Password</Label>
              <Input id="unlock-pw" type="password" autoFocus autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} aria-invalid={!!error} />
              {error && (
                <p className="text-sm text-destructive" role="alert">
                  {error}
                </p>
              )}
            </div>
            <Button type="submit" className="w-full" disabled={busy || !pw}>
              {busy ? <Loader2 className="animate-spin" /> : <LockKeyhole />} Unlock
            </Button>
          </form>
        </motion.div>
        <motion.div variants={fadeUp} className="mt-6 text-center text-xs text-muted-foreground">
          {!confirmForget ? (
            <button type="button" className="underline-offset-4 hover:underline" onClick={() => setConfirmForget(true)}>
              Forgot your password?
            </button>
          ) : (
            <div className="space-y-2 rounded-lg border bg-card p-3 text-left">
              <p>
                The password can&apos;t be recovered. You can remove the encrypted session from this browser and sign in to Telegram again. Your folders and file index are kept. The old session stays
                active on Telegram until you end it in <b>Telegram → Settings → Devices</b>.
              </p>
              <div className="flex justify-end gap-2">
                <Button size="sm" variant="ghost" onClick={() => setConfirmForget(false)}>
                  Cancel
                </Button>
                <Button size="sm" variant="destructive" onClick={() => void forget(false)}>
                  Remove stored session
                </Button>
              </div>
            </div>
          )}
        </motion.div>
      </motion.div>
    </div>
  );
}
