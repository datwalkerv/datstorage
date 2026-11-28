"use client";
import { useState } from "react";
import { KeyRound, Lock, LogOut, Plug, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useSession } from "@/stores/session-store";
import { useUi } from "@/stores/ui-store";
import { hasActiveTransfers } from "@/stores/transfer-store";
import { Row } from "./section";

const STATUS = { connected: "Connected", connecting: "Connecting…", disconnected: "Not connected", expired: "Session expired or revoked", error: "Connection error" } as const;

/** Connection + credential vault management, shared by Settings and Storage Provider. */
export function TelegramSection() {
  const { tg, account, vault, tgError, reconnect, lock, forget } = useSession();
  const open = useUi((s) => s.open);
  const [confirm, setConfirm] = useState<null | "logout" | "forget">(null);

  const guard = (fn: () => void) => () => {
    if (hasActiveTransfers()) return toast.error("Wait for transfers to finish first.");
    fn();
  };

  return (
    <>
      <Row
        label={STATUS[tg]}
        hint={
          account ? (
            <>
              {[account.firstName, account.lastName].filter(Boolean).join(" ")}
              {account.username && ` · @${account.username}`}
              {account.phone && ` · +${account.phone.replace(/^(\d{2,3})\d+(\d{2})$/, "$1•••••$2")}`}
              {account.premium && " · Premium"}
            </>
          ) : (
            tgError ?? (vault === "none" ? "Sign in with your Telegram account to upload and download files." : undefined)
          )
        }
      >
        {(tg === "disconnected" || tg === "expired") && (vault === "none" || vault === "unlocked") && (
          <Button size="sm" onClick={() => open({ kind: "connect" })}><Plug /> {tg === "expired" ? "Sign in again" : "Connect Telegram"}</Button>
        )}
        {tg === "error" && <Button size="sm" variant="outline" onClick={() => void reconnect()}><RefreshCw /> Reconnect</Button>}
        {tg === "connected" && <Button size="sm" variant="outline" onClick={guard(() => void reconnect())}><RefreshCw /> Reconnect</Button>}
      </Row>

      {vault === "unlocked" && (
        <>
          <Row label="Lock datstorage" hint="Disconnects and forgets the decryption key until you enter your password again.">
            <Button size="sm" variant="outline" onClick={guard(() => void lock())}><Lock /> Lock now</Button>
          </Row>
          <Row label="datstorage password" hint="Re-encrypts the stored session with a new key.">
            <Button size="sm" variant="outline" onClick={() => open({ kind: "changePassword" })}><KeyRound /> Change password</Button>
          </Row>
          <Row label="Disconnect Telegram" hint="Logs this session out on Telegram's side and deletes the encrypted session from this browser.">
            {confirm === "logout" ? (
              <>
                <Button size="sm" variant="ghost" onClick={() => setConfirm(null)}>Cancel</Button>
                <Button size="sm" variant="destructive" onClick={guard(() => void forget(true).then(() => toast.success("Logged out of Telegram")))}>Log out</Button>
              </>
            ) : (
              <Button size="sm" variant="outline" onClick={() => setConfirm("logout")}><LogOut /> Disconnect</Button>
            )}
          </Row>
          <Row label="Remove local credentials" hint="Deletes the encrypted session here but leaves it active on Telegram (end it later under Settings → Devices).">
            {confirm === "forget" ? (
              <>
                <Button size="sm" variant="ghost" onClick={() => setConfirm(null)}>Cancel</Button>
                <Button size="sm" variant="destructive" onClick={guard(() => void forget(false))}>Remove</Button>
              </>
            ) : (
              <Button size="sm" variant="outline" onClick={() => setConfirm("forget")}><Trash2 /> Remove</Button>
            )}
          </Row>
        </>
      )}
    </>
  );
}
