"use client";
import { useSession } from "@/stores/session-store";
import { useUi } from "@/stores/ui-store";
import { cn } from "@/lib/utils";

const LABEL = { connected: "Connected", connecting: "Connecting…", disconnected: "Not connected", expired: "Session expired", error: "Connection error" } as const;
const DOT = { connected: "bg-success", connecting: "bg-warning animate-pulse", disconnected: "bg-muted-foreground/40", expired: "bg-destructive", error: "bg-destructive" } as const;

export function ConnectionPill({ compact }: { compact?: boolean }) {
  const tg = useSession((s) => s.tg);
  const account = useSession((s) => s.account);
  const open = useUi((s) => s.open);
  const clickable = tg === "disconnected" || tg === "expired";
  return (
    <button
      type="button"
      disabled={!clickable}
      onClick={() => open({ kind: "connect" })}
      className={cn("flex min-w-0 items-center gap-2 rounded-md text-xs text-muted-foreground", clickable && "hover:text-foreground", !compact && "px-1 py-1")}
      title={tg === "connected" ? "Telegram connected" : clickable ? "Connect Telegram" : LABEL[tg]}
    >
      <span className={cn("size-2 shrink-0 rounded-full", DOT[tg])} />
      <span className="truncate">{tg === "connected" && account && !compact ? `${account.firstName || account.username || "Telegram"}` : `Telegram · ${LABEL[tg]}`}</span>
    </button>
  );
}
