"use client";
import { useEffect } from "react";
import { getSettings } from "@/lib/storage/db";
import { useSession } from "@/stores/session-store";
import { hasActiveTransfers } from "@/stores/transfer-store";

/** Lock the vault after N idle minutes (setting; 0 = never). Postponed while transfers run. */
export function useAutoLock() {
  const vault = useSession((s) => s.vault);
  const lock = useSession((s) => s.lock);
  useEffect(() => {
    if (vault !== "unlocked") return;
    let last = Date.now();
    let minutes = 15;
    void getSettings().then((s) => (minutes = s.autoLockMinutes));
    const bump = () => (last = Date.now());
    const events = ["pointerdown", "keydown", "wheel", "pointermove"] as const;
    events.forEach((e) => window.addEventListener(e, bump, { passive: true }));
    const timer = setInterval(() => {
      if (minutes > 0 && Date.now() - last > minutes * 60_000) {
        if (hasActiveTransfers()) bump();
        else void lock();
      }
    }, 15_000);
    return () => {
      clearInterval(timer);
      events.forEach((e) => window.removeEventListener(e, bump));
    };
  }, [vault, lock]);
}
