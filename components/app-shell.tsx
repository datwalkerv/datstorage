"use client";
import { useEffect } from "react";
import { Loader2 } from "lucide-react";
import { Sidebar, MobileNav } from "@/components/sidebar/sidebar";
import { StatusBar } from "@/components/files/status-bar";
import { TransferPanel } from "@/components/upload/transfer-panel";
import { DialogHost } from "@/components/dialogs/dialog-host";
import { UnlockScreen } from "@/components/dialogs/unlock-screen";
import { Landing } from "@/components/landing/landing";
import { SessionBanner } from "@/components/files/session-banner";
import { useSession } from "@/stores/session-store";
import { useUi } from "@/stores/ui-store";
import { hasActiveTransfers } from "@/stores/transfer-store";
import { useAutoLock } from "./use-auto-lock";

export function AppShell({ children }: { children: React.ReactNode }) {
  const vault = useSession((s) => s.vault);
  const init = useSession((s) => s.init);
  const loadPrefs = useUi((s) => s.loadPrefs);
  useAutoLock();

  useEffect(() => {
    void init();
    void loadPrefs();
    // Ask the browser not to evict our IndexedDB under storage pressure.
    void navigator.storage?.persist?.();
    // Closing the tab kills in-flight transfers (the browser holds the bytes), so warn first.
    const warn = (e: BeforeUnloadEvent) => {
      if (hasActiveTransfers()) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [init, loadPrefs]);

  if (vault === "loading")
    return (
      <div className="flex h-full items-center justify-center text-muted-foreground">
        <Loader2 className="size-5 animate-spin" />
      </div>
    );
  if (vault === "locked") return <UnlockScreen />;
  if (vault === "none") return <Landing />; // not signed in yet: present the app, connecting opens the app

  return (
    <div className="flex h-full flex-col">
      <div className="flex min-h-0 flex-1">
        <Sidebar />
        <main className="flex min-w-0 flex-1 flex-col">
          <SessionBanner />
          {children}
        </main>
      </div>
      <StatusBar />
      <MobileNav />
      <TransferPanel />
      <DialogHost />
    </div>
  );
}
