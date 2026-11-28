"use client";
import { AnimatePresence, motion } from "motion/react";
import { ArrowDown, ArrowUp, Check, ChevronDown, RotateCcw, X, AlertCircle, Ban } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { formatBytes, formatDuration } from "@/lib/utils/format";
import { useTransfers, type Transfer } from "@/stores/transfer-store";
import { cn } from "@/lib/utils";
import { soft, spring } from "@/lib/motion";

function Row({ t }: { t: Transfer }) {
  const cancel = useTransfers((s) => s.cancel);
  const retry = useTransfers((s) => s.retry);
  const pct = t.size ? Math.min(100, (t.done / t.size) * 100) : 0;
  const active = t.status === "running" || t.status === "queued";
  const Dir = t.kind === "upload" ? ArrowUp : ArrowDown;

  let detail: string;
  if (t.status === "queued") detail = `${formatBytes(t.size)} · Waiting`;
  else if (t.status === "running") detail = t.note ?? `${formatBytes(t.done)} of ${formatBytes(t.size)}${t.speed > 0 ? ` · ${formatBytes(t.speed)}/s · ${formatDuration(t.eta)} left` : ""}`;
  else if (t.status === "done") detail = `${formatBytes(t.size)} · ${t.kind === "upload" ? "Uploaded" : "Downloaded"}`;
  else if (t.status === "cancelled") detail = "Cancelled";
  else detail = t.error ?? "Failed";

  return (
    <motion.li layout="position" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={spring} className="flex items-center gap-3 px-4 py-2.5">
      <div
        className={cn(
          "grid size-7 shrink-0 place-items-center rounded-full bg-muted transition-colors",
          t.status === "done" && "bg-success/15 text-success",
          t.status === "error" && "bg-destructive/10 text-destructive",
        )}
      >
        {/* keyed so the status icon pops when it changes (e.g. arrow → check) */}
        <motion.span key={t.status} initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={spring}>
          {t.status === "done" ? (
            <Check className="size-3.5" />
          ) : t.status === "error" ? (
            <AlertCircle className="size-3.5" />
          ) : t.status === "cancelled" ? (
            <Ban className="size-3.5" />
          ) : (
            <Dir className="size-3.5" />
          )}
        </motion.span>
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm" title={t.name}>
          {t.name}
        </p>
        <p className={cn("truncate text-xs text-muted-foreground", t.status === "error" && "text-destructive")} title={detail}>
          {detail}
        </p>
        {t.status === "running" && <Progress value={pct} className="mt-1.5 h-1 [&>*]:duration-500 [&>*]:ease-out" />}
      </div>
      {t.status === "running" && <span className="w-9 text-right text-xs text-muted-foreground tabular-nums">{Math.floor(pct)}%</span>}
      {active ? (
        <Button variant="ghost" size="icon" className="size-7" onClick={() => cancel(t.id)} aria-label={`Cancel ${t.name}`}>
          <X />
        </Button>
      ) : (t.status === "error" || t.status === "cancelled") && (t.file || t.entry) ? (
        <Button variant="ghost" size="icon" className="size-7" onClick={() => retry(t.id)} aria-label={`Retry ${t.name}`}>
          <RotateCcw />
        </Button>
      ) : null}
    </motion.li>
  );
}

export function TransferPanel() {
  const { items, panelOpen, setPanelOpen, clearFinished } = useTransfers();
  const active = items.filter((t) => t.status === "running" || t.status === "queued").length;
  const failed = items.filter((t) => t.status === "error").length;

  return (
    <AnimatePresence>
      {panelOpen && items.length > 0 && (
        <motion.section
          initial={{ opacity: 0, y: 24, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 16, scale: 0.98, transition: { duration: 0.15 } }}
          transition={soft}
          className="fixed right-4 bottom-12 z-30 flex max-h-[60vh] w-[min(420px,calc(100vw-2rem))] origin-bottom-right flex-col overflow-hidden rounded-2xl border bg-popover/95 shadow-pop backdrop-blur-xl"
          aria-label="Transfers"
        >
          <header className="flex items-center gap-2 border-b px-4 py-2.5">
            <p className="flex-1 text-sm font-medium">
              {active ? `${active} transfer${active > 1 ? "s" : ""} in progress` : "Transfers"}
              {failed > 0 && <span className="ml-2 text-xs text-destructive">{failed} failed</span>}
            </p>
            <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={clearFinished} disabled={items.length === active}>
              Clear finished
            </Button>
            <Button variant="ghost" size="icon" className="size-7" onClick={() => setPanelOpen(false)} aria-label="Hide transfers">
              <ChevronDown />
            </Button>
          </header>
          <ul className="divide-y overflow-y-auto">
            {items
              .slice()
              .reverse()
              .map((t) => (
                <Row key={t.id} t={t} />
              ))}
          </ul>
          <footer className="border-t px-4 py-2 text-[11px] text-muted-foreground">Files travel directly between your browser and Telegram. Keep this tab open until transfers finish.</footer>
        </motion.section>
      )}
    </AnimatePresence>
  );
}
