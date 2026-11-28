"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Clock, Cloud, FolderClosed, Lock, Settings, Star, Trash2 } from "lucide-react";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { ConnectionPill } from "@/components/files/connection-pill";
import { useSession } from "@/stores/session-store";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/", label: "My Files", icon: FolderClosed },
  { href: "/recent", label: "Recent", icon: Clock },
  { href: "/favorites", label: "Favorites", icon: Star },
  { href: "/trash", label: "Trash", icon: Trash2 },
];
const SECONDARY = [
  { href: "/storage", label: "Storage Provider", icon: Cloud },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function Sidebar() {
  const path = usePathname().replace(/\/$/, "") || "/";
  const vault = useSession((s) => s.vault);
  const lock = useSession((s) => s.lock);

  const item = ({ href, label, icon: Icon }: (typeof NAV)[number]) => (
    <Link
      key={href}
      href={href}
      className={cn(
        "flex h-8 items-center gap-2.5 rounded-md px-2.5 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground",
        path === href && "bg-accent font-medium text-foreground",
      )}
    >
      <Icon className="size-4" />
      {label}
    </Link>
  );

  return (
    <aside className="hidden w-60 shrink-0 flex-col border-r bg-sidebar md:flex">
      <div className="flex h-14 items-center gap-2 px-4">
        <Logo />
        <span className="text-[15px] font-semibold tracking-tight">datstorage</span>
      </div>
      <nav className="flex flex-col gap-0.5 px-2 pt-2">{NAV.map(item)}</nav>
      <div className="mx-4 my-3 border-t" />
      <nav className="flex flex-col gap-0.5 px-2">{SECONDARY.map(item)}</nav>
      <div className="mt-auto flex items-center justify-between gap-2 border-t p-3">
        <ConnectionPill />
        {vault === "unlocked" && (
          <Button variant="ghost" size="icon" className="size-8" onClick={() => void lock()} title="Lock datstorage" aria-label="Lock datstorage">
            <Lock className="size-4" />
          </Button>
        )}
      </div>
    </aside>
  );
}

/** Compact nav for small screens. */
export function MobileNav() {
  const path = usePathname().replace(/\/$/, "") || "/";
  return (
    <nav className="flex border-t bg-sidebar md:hidden">
      {[...NAV, SECONDARY[1]].map(({ href, label, icon: Icon }) => (
        <Link key={href} href={href} className={cn("flex flex-1 flex-col items-center gap-0.5 py-2 text-[10px] text-muted-foreground", path === href && "text-foreground")}>
          <Icon className="size-4" />
          {label}
        </Link>
      ))}
    </nav>
  );
}
