"use client";
/**
 * Press-and-hold to confirm. Adapted from KokonutUI's Hold Button (MIT, https://kokonutui.com),
 * rewritten without `motion`: a rAF loop drives the fill, tw-animate-css animates the label.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, Trash2, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

type Phase = "idle" | "holding" | "done";
const HOLD_KEYS = new Set([" ", "Enter"]);
const DRAIN_MS = 300; // a full fill drains in this long; partial fills proportionally faster
const LABEL_DELAY_MS = 150; // quick taps don't flash "Keep holding"

export function HoldButton({
  children,
  icon: Icon = Trash2,
  holdingLabel = "Keep holding",
  doneLabel = "Done",
  holdMs = 1200,
  resetAfter = 1800,
  disabled,
  className,
  onHoldComplete,
}: {
  children: ReactNode;
  icon?: LucideIcon;
  holdingLabel?: ReactNode;
  doneLabel?: ReactNode;
  holdMs?: number;
  /** ms before returning to idle after completing (e.g. if the action failed and the button is still mounted). */
  resetAfter?: number;
  disabled?: boolean;
  className?: string;
  onHoldComplete: () => void;
}) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [showHolding, setShowHolding] = useState(false);
  const fill = useRef<HTMLSpanElement>(null);
  const progress = useRef(0);
  const raf = useRef(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(() => () => (cancelAnimationFrame(raf.current), timers.current.forEach(clearTimeout)), []);

  const paint = () => fill.current && (fill.current.style.clipPath = `inset(0 ${(1 - progress.current) * 100}% 0 0)`);

  const animateTo = (to: 0 | 1, ms: number, onEnd?: () => void) => {
    cancelAnimationFrame(raf.current);
    const from = progress.current;
    const start = performance.now();
    const tick = (now: number) => {
      const t = ms > 0 ? Math.min(1, (now - start) / ms) : 1;
      const eased = to === 1 ? t : 1 - (1 - t) ** 3; // linear fill, ease-out drain
      progress.current = from + (to - from) * eased;
      paint();
      if (t < 1) raf.current = requestAnimationFrame(tick);
      else onEnd?.();
    };
    raf.current = requestAnimationFrame(tick);
  };

  const later = (fn: () => void, ms: number) => timers.current.push(setTimeout(fn, ms));

  const start = () => {
    if (phase !== "idle" || disabled) return;
    setPhase("holding");
    later(() => setShowHolding(true), LABEL_DELAY_MS);
    animateTo(1, (1 - progress.current) * holdMs, () => {
      setPhase("done");
      onHoldComplete();
      if (resetAfter > 0)
        later(() => {
          progress.current = 0;
          paint();
          setPhase("idle");
        }, resetAfter);
    });
  };

  const end = () => {
    if (phase !== "holding") return;
    timers.current.forEach(clearTimeout);
    timers.current = [];
    setShowHolding(false);
    setPhase("idle");
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    animateTo(0, reduce ? 0 : progress.current * DRAIN_MS);
  };

  const label = phase === "done" ? doneLabel : phase === "holding" && showHolding ? holdingLabel : children;
  const labelKey = phase === "done" ? "done" : phase === "holding" && showHolding ? "holding" : "idle";

  return (
    <button
      type="button"
      disabled={disabled}
      aria-disabled={phase === "done" || undefined}
      data-done={phase === "done" || undefined}
      className={cn(
        "group/hold relative inline-flex h-8 touch-none items-center justify-center overflow-hidden rounded-md border px-3 text-sm font-medium whitespace-nowrap select-none [-webkit-touch-callout:none]",
        "border-destructive/30 bg-destructive/10 text-destructive transition-colors hover:bg-destructive/15",
        "data-[done]:border-destructive data-[done]:bg-destructive data-[done]:text-white",
        "outline-none focus-visible:ring-[3px] focus-visible:ring-destructive/30 disabled:pointer-events-none disabled:opacity-50",
        className,
      )}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        // Touch captures the pointer implicitly; release so sliding off cancels the hold.
        if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
        start();
      }}
      onPointerUp={end}
      onPointerLeave={end}
      onPointerCancel={end}
      onBlur={end}
      onKeyDown={(e) => {
        if (!HOLD_KEYS.has(e.key)) return;
        e.preventDefault(); // no click on Enter, no scroll on Space
        if (!e.repeat) start();
      }}
      onKeyUp={(e) => HOLD_KEYS.has(e.key) && end()}
    >
      <span
        ref={fill}
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-destructive/20 group-data-[done]/hold:opacity-0"
        style={{ clipPath: "inset(0 100% 0 0)" }}
      />
      <span key={labelKey} className="relative flex items-center gap-1.5 duration-200 animate-in fade-in slide-in-from-bottom-2 motion-reduce:animate-none">
        {phase === "done" ? <Check className="size-4" /> : <Icon className="size-4" />}
        {label}
      </span>
      <span aria-live="polite" className="sr-only">{phase === "done" ? doneLabel : ""}</span>
    </button>
  );
}
