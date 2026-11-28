import { Clock, FolderClosed, Lock, Play, Search, Settings, Star, Trash2, Upload } from "lucide-react";
import { Logo } from "@/components/logo";
import { FileIcon, FolderIcon } from "@/components/files/file-icon";

/** Static, fake-data replica of the app UI for the landing page (no stores, no Telegram). */
const ITEMS: { name: string; meta: string; folder?: boolean; photo?: string; video?: boolean }[] = [
  { name: "Photos", meta: "Today", folder: true },
  { name: "Projects", meta: "Yesterday", folder: true },
  { name: "Documents", meta: "Mon", folder: true },
  { name: "lisbon-sunset.jpg", meta: "4.2 MB · Today", photo: "from-amber-200 via-rose-400 to-indigo-600" },
  { name: "trailer-final.mp4", meta: "1.3 GB · Today", photo: "from-sky-300 via-blue-600 to-slate-900", video: true },
  { name: "mountains.heic", meta: "3.1 MB · Sun", photo: "from-emerald-200 via-teal-500 to-slate-800" },
  { name: "invoice-2026.pdf", meta: "182 KB · Fri" },
  { name: "backup.zip", meta: "820 MB · Thu" },
];

export function AppPreview() {
  return (
    <div className="overflow-hidden rounded-2xl border bg-background shadow-pop" aria-hidden>
      {/* window chrome */}
      <div className="flex h-9 items-center gap-1.5 border-b bg-sidebar px-4">
        {["bg-red-400/80", "bg-amber-400/80", "bg-emerald-400/80"].map((c) => <span key={c} className={`size-2.5 rounded-full ${c}`} />)}
        <span className="mx-auto rounded-md bg-background/60 px-16 py-0.5 text-[10px] text-muted-foreground">storage.datwalkerv.app</span>
      </div>
      <div className="flex h-[420px] text-left">
        <aside className="hidden w-44 shrink-0 flex-col border-r bg-sidebar p-2 sm:flex">
          <div className="flex items-center gap-2 px-2 py-2 text-[13px] font-semibold"><Logo className="size-5" /> datstorage</div>
          {[[FolderClosed, "My Files"], [Clock, "Recent"], [Star, "Favorites"], [Trash2, "Trash"], [Settings, "Settings"]].map(([Icon, l], i) => {
            const I = Icon as typeof Star;
            return (
              <div key={l as string} className={`mt-0.5 flex h-7 items-center gap-2 rounded-md px-2 text-xs ${i === 0 ? "bg-accent font-medium text-foreground shadow-card" : "text-muted-foreground"}`}>
                <I className="size-3.5" /> {l as string}
              </div>
            );
          })}
          <div className="mt-auto flex items-center gap-2 border-t px-1 pt-2">
            <span className="grid size-6 place-items-center rounded-full bg-gradient-to-b from-foreground/15 to-foreground/5 text-[10px] font-semibold">A</span>
            <span className="min-w-0 flex-1 truncate text-[11px]">Alex<span className="block text-[10px] text-muted-foreground">Telegram connected</span></span>
            <Lock className="size-3.5 text-muted-foreground" />
          </div>
        </aside>
        <div className="relative flex min-w-0 flex-1 flex-col">
          <div className="flex items-center gap-2 border-b px-4 py-2.5">
            <span className="mr-auto text-[13px] font-semibold">My Files</span>
            <span className="hidden h-7 w-48 items-center gap-1.5 rounded-md border bg-card/60 px-2 text-[11px] text-muted-foreground md:flex"><Search className="size-3" /> Search all files</span>
            <span className="flex h-7 items-center gap-1 rounded-md bg-primary px-2.5 text-[11px] font-medium text-primary-foreground"><Upload className="size-3" /> Upload</span>
          </div>
          <div className="grid flex-1 grid-cols-2 content-start gap-2.5 overflow-hidden p-4 md:grid-cols-4">
            {ITEMS.map((it) => (
              <div key={it.name} className="rounded-xl border bg-card p-2 shadow-card">
                <div className={`relative flex aspect-[4/3] items-center justify-center overflow-hidden rounded-lg ${it.photo ? `bg-gradient-to-br ${it.photo}` : "bg-gradient-to-b from-foreground/[0.035] to-transparent"}`}>
                  {it.folder ? <FolderIcon className="size-9" /> : !it.photo && <FileIcon name={it.name} className="size-8" />}
                  {it.video && <span className="grid size-6 place-items-center rounded-full bg-black/55 text-white"><Play className="size-3 translate-x-px fill-current" /></span>}
                </div>
                <p className="mt-1.5 truncate text-[11px] font-medium">{it.name}</p>
                <p className="truncate text-[10px] text-muted-foreground">{it.meta}</p>
              </div>
            ))}
          </div>
          {/* floating transfer card */}
          <div className="absolute right-4 bottom-10 w-60 rounded-xl border bg-popover/95 p-3 shadow-pop backdrop-blur-xl">
            <p className="text-[11px] font-medium">Encrypting & uploading…</p>
            <p className="truncate text-[10px] text-muted-foreground">trailer-final.mp4 · 18.4 MB/s</p>
            <div className="mt-2 h-1 overflow-hidden rounded-full bg-muted"><div className="h-full w-[68%] rounded-full bg-foreground" /></div>
          </div>
          <div className="flex h-7 items-center gap-3 border-t bg-sidebar px-3 text-[10px] text-muted-foreground">
            <span>128 files</span><span>14 folders</span><span>46.8 GB used / ∞</span>
            <span className="ml-auto">1 transfer · 68%</span>
          </div>
        </div>
      </div>
    </div>
  );
}
