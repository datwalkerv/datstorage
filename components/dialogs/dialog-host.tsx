"use client";
import { toast } from "sonner";
import { useUi } from "@/stores/ui-store";
import { createFolder, renameFile, renameFolder } from "@/lib/filesystem/fs";
import { db } from "@/lib/storage/db";
import { useLiveQuery } from "dexie-react-hooks";
import { ConnectTelegramDialog } from "./connect-telegram-dialog";
import { NameDialog } from "./name-dialog";
import { MoveDialog } from "./move-dialog";
import { InfoDialog } from "./info-dialog";
import { ImportDialog } from "./import-dialog";
import { ChangePasswordDialog } from "./change-password-dialog";
import { DeleteDialog } from "./delete-dialog";

/** Renders whichever global dialog is open in the UI store. */
export function DialogHost() {
  const d = useUi((s) => s.dialog);
  const close = useUi((s) => s.close);
  const renameTarget = useLiveQuery(async () => {
    if (d.kind !== "rename") return null;
    return d.item.type === "file" ? await db.files.get(d.item.id) : await db.folders.get(d.item.id);
  }, [d]);

  switch (d.kind) {
    case "connect":
      return <ConnectTelegramDialog onClose={close} />;
    case "newFolder":
      return (
        <NameDialog
          title="New folder"
          initial="Untitled folder"
          confirm="Create"
          onClose={close}
          onSubmit={async (n) => {
            await createFolder(n, d.parentId);
            toast.success("Folder created");
          }}
        />
      );
    case "rename":
      if (!renameTarget) return null;
      return (
        <NameDialog
          key={renameTarget.id}
          title={`Rename ${d.item.type}`}
          description={d.item.type === "file" ? "Only the name in datstorage changes; the Telegram message keeps its original filename." : undefined}
          initial={renameTarget.name}
          confirm="Rename"
          onClose={close}
          onSubmit={(n) => (d.item.type === "file" ? renameFile(d.item.id, n) : renameFolder(d.item.id, n))}
        />
      );
    case "move":
      return <MoveDialog items={d.items} onClose={close} />;
    case "info":
      return <InfoDialog id={d.id} onClose={close} />;
    case "import":
      return <ImportDialog onClose={close} />;
    case "changePassword":
      return <ChangePasswordDialog onClose={close} />;
    case "deleteForever":
      return <DeleteDialog items={d.items} onClose={close} />;
    default:
      return null;
  }
}
