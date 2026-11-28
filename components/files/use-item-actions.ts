"use client";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { db } from "@/lib/storage/db";
import { restoreItems, setFavorite, touchOpened, trashItems } from "@/lib/filesystem/fs";
import { useSession } from "@/stores/session-store";
import { useTransfers } from "@/stores/transfer-store";
import { useUi, type ItemRef } from "@/stores/ui-store";

const split = (items: ItemRef[]) => [items.filter((i) => i.type === "file").map((i) => i.id), items.filter((i) => i.type === "folder").map((i) => i.id)] as const;

/** All item operations in one place so context menus, toolbar and keyboard shortcuts behave the same. */
export function useItemActions() {
  const router = useRouter();
  const ui = useUi();
  const download = useTransfers((s) => s.download);

  const requireTelegram = () => {
    const tg = useSession.getState().tg;
    if (tg === "connected") return true;
    toast.error("Connect Telegram first", { action: { label: "Connect", onClick: () => ui.open({ kind: "connect" }) } });
    return false;
  };

  return {
    open(item: ItemRef) {
      if (item.type === "folder") {
        ui.clearSelection();
        router.push(`/?f=${item.id}`);
      } else {
        ui.setPreview(item.id);
        void touchOpened(item.id);
      }
    },
    async download(items: ItemRef[]) {
      if (!requireTelegram()) return;
      const [fileIds] = split(items);
      for (const f of await db.files.bulkGet(fileIds)) if (f) void download(f);
    },
    rename: (item: ItemRef) => ui.open({ kind: "rename", item }),
    move: (items: ItemRef[]) => ui.open({ kind: "move", items }),
    info: (id: string) => ui.open({ kind: "info", id }),
    async favorite(items: ItemRef[], value: boolean) {
      await setFavorite(split(items)[0], value);
    },
    async trash(items: ItemRef[]) {
      const [files, folders] = split(items);
      await trashItems(files, folders);
      ui.clearSelection();
      toast(`Moved ${items.length} item${items.length > 1 ? "s" : ""} to Trash`, {
        action: { label: "Undo", onClick: () => void restoreItems(files, folders) },
      });
    },
    async restore(items: ItemRef[]) {
      const [files, folders] = split(items);
      await restoreItems(files, folders);
      ui.clearSelection();
      toast.success(`Restored ${items.length} item${items.length > 1 ? "s" : ""}`);
    },
    deleteForever: (items: ItemRef[]) => ui.open({ kind: "deleteForever", items }),
    requireTelegram,
  };
}
export type ItemActions = ReturnType<typeof useItemActions>;
