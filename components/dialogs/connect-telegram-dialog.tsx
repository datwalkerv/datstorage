"use client";
import { useState } from "react";
import { ExternalLink, Loader2, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import * as tg from "@/lib/telegram/client";
import { toTgError } from "@/lib/telegram/errors";
import { MIN_PASSWORD_LENGTH } from "@/lib/vault/vault";
import { useSession } from "@/stores/session-store";

type Step = "creds" | "phone" | "code" | "password" | "vault";

export function ConnectTelegramDialog({ onClose }: { onClose: () => void }) {
  const vault = useSession((s) => s.vault);
  const saveLogin = useSession((s) => s.saveLogin);
  const [step, setStep] = useState<Step>("creds");
  const [apiId, setApiId] = useState("");
  const [apiHash, setApiHash] = useState("");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [codeHash, setCodeHash] = useState("");
  const [viaApp, setViaApp] = useState(false);
  const [twoFa, setTwoFa] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(toTgError(e).message);
    } finally {
      setBusy(false);
    }
  }

  const afterAuth = async () => {
    // Existing unlocked vault → reseal with the same key; otherwise ask for a password.
    if (vault === "unlocked") {
      await saveLogin();
      toast.success("Telegram connected");
      onClose();
    } else setStep("vault");
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    void run(async () => {
      if (step === "creds") {
        await tg.beginLogin({ apiId: Number(apiId.trim()), apiHash: apiHash.trim() });
        setStep("phone");
      } else if (step === "phone") {
        const r = await tg.sendCode(phone);
        setCodeHash(r.phoneCodeHash);
        setViaApp(r.viaApp);
        setStep("code");
      } else if (step === "code") {
        const r = await tg.signInWithCode(phone, codeHash, code);
        if (r === "PASSWORD_NEEDED") setStep("password");
        else await afterAuth();
      } else if (step === "password") {
        await tg.signInWithPassword(twoFa);
        setTwoFa(""); // never keep the 2FA password around
        await afterAuth();
      } else if (step === "vault") {
        if (pw.length < MIN_PASSWORD_LENGTH) throw new Error(`Use at least ${MIN_PASSWORD_LENGTH} characters.`);
        if (pw !== pw2) throw new Error("Passwords don't match.");
        await saveLogin(pw);
        setPw("");
        setPw2("");
        toast.success("Telegram connected and session encrypted");
        onClose();
      }
    });
  };

  const cancel = () => {
    // Abandoning mid-login: drop the half-authorised client so nothing lingers in memory.
    if (step !== "vault" && useSession.getState().tg !== "connected") void tg.disconnect();
    onClose();
  };

  const TITLES: Record<Step, [string, string]> = {
    creds: ["Connect Telegram", "datstorage talks to Telegram directly from your browser using your own API credentials — every user brings their own, so logins are never tied to a shared app."],
    phone: ["Your phone number", "Telegram will send a login code to your Telegram app or by SMS."],
    code: ["Enter the code", viaApp ? "We sent the code to your Telegram app (check the “Telegram” chat)." : "We sent the code by SMS."],
    password: ["Two-step verification", "Your account is protected with an additional password. It's sent to Telegram once via SRP and never stored."],
    vault: ["Protect your files", "Your datstorage password encrypts every file before it leaves your browser, and your Telegram session on this device. Used datstorage before? Enter the same password."],
  };

  return (
    <Dialog open onOpenChange={(o) => !o && step !== "vault" && cancel()}>
      <DialogContent className="sm:max-w-md" onInteractOutside={(e) => e.preventDefault()}>
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{TITLES[step][0]}</DialogTitle>
            <DialogDescription>{TITLES[step][1]}</DialogDescription>
          </DialogHeader>

          {step === "creds" && (
            <>
              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="api-id">API ID</Label>
                  <Input id="api-id" inputMode="numeric" autoFocus value={apiId} onChange={(e) => setApiId(e.target.value)} required />
                </div>
                <div className="col-span-2 space-y-1.5">
                  <Label htmlFor="api-hash">API hash</Label>
                  <Input id="api-hash" autoComplete="off" spellCheck={false} value={apiHash} onChange={(e) => setApiHash(e.target.value)} required />
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                Create them at{" "}
                <a className="inline-flex items-center gap-0.5 underline underline-offset-2" href="https://my.telegram.org/apps" target="_blank" rel="noreferrer noopener">
                  my.telegram.org/apps <ExternalLink className="size-3" />
                </a>
                . They are stored only inside your encrypted vault on this device.
              </p>
            </>
          )}

          {step === "phone" && (
            <div className="space-y-1.5">
              <Label htmlFor="phone">Phone number</Label>
              <Input id="phone" type="tel" autoFocus autoComplete="tel" placeholder="+36 30 123 4567" value={phone} onChange={(e) => setPhone(e.target.value)} required />
            </div>
          )}

          {step === "code" && (
            <div className="space-y-1.5">
              <Label htmlFor="code">Login code</Label>
              <Input id="code" inputMode="numeric" autoComplete="one-time-code" autoFocus value={code} onChange={(e) => setCode(e.target.value)} required className="font-mono tracking-widest" />
              <button type="button" className="text-xs text-muted-foreground underline-offset-2 hover:underline" onClick={() => setStep("phone")}>
                Wrong number or no code? Go back
              </button>
            </div>
          )}

          {step === "password" && (
            <div className="space-y-1.5">
              <Label htmlFor="twofa">Telegram cloud password</Label>
              <Input id="twofa" type="password" autoFocus autoComplete="off" value={twoFa} onChange={(e) => setTwoFa(e.target.value)} required />
            </div>
          )}

          {step === "vault" && (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="vault-pw">datstorage password</Label>
                <Input id="vault-pw" type="password" autoFocus autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} required />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="vault-pw2">Confirm password</Label>
                <Input id="vault-pw2" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} required />
              </div>
              <Alert>
                <ShieldCheck />
                <AlertDescription className="space-y-1 text-xs">
                  <p>If you forget this password, your encrypted files can&apos;t be recovered — not by you, not by Telegram, not by anyone.</p>
                  <p>A longer password protects better: your password-locked key is stored in your Saved Messages so other devices can open your files.</p>
                </AlertDescription>
              </Alert>
            </>
          )}

          {error && (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          )}

          <DialogFooter>
            {step !== "vault" && (
              <Button type="button" variant="ghost" onClick={cancel}>
                Cancel
              </Button>
            )}
            <Button type="submit" disabled={busy}>
              {busy && <Loader2 className="animate-spin" />}
              {step === "vault" ? "Encrypt & finish" : step === "phone" ? "Send code" : "Continue"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
