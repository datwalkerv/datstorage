"use client";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useSession } from "@/stores/session-store";
import { useUi } from "@/stores/ui-store";

/** Shown when the Telegram connection needs attention. Metadata stays browsable either way. */
export function SessionBanner() {
  const tg = useSession((s) => s.tg);
  const err = useSession((s) => s.tgError);
  const reconnect = useSession((s) => s.reconnect);
  const open = useUi((s) => s.open);
  if (tg !== "expired" && tg !== "error") return null;
  return (
    <div className="flex items-center gap-3 border-b bg-destructive/5 px-4 py-2 text-sm">
      <AlertTriangle className="size-4 shrink-0 text-destructive" />
      <span className="min-w-0 flex-1 truncate">{err}</span>
      {tg === "error" ? (
        <Button size="sm" variant="outline" onClick={() => void reconnect()}>
          <RefreshCw /> Reconnect
        </Button>
      ) : (
        <Button size="sm" onClick={() => open({ kind: "connect" })}>
          Sign in again
        </Button>
      )}
    </div>
  );
}
