"use client";
import { Download, FolderInput, Info, Pencil, RotateCcw, Star, StarOff, Trash2, X, FolderOpen, Eye } from "lucide-react";
import { ContextMenuItem, ContextMenuSeparator } from "@/components/ui/context-menu";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import type { ItemActions } from "./use-item-actions";
import type { ItemRef } from "@/stores/ui-store";

/**
 * Menu entries for one or more selected items. Rendered either as a context menu or a dropdown,
 * so both share one definition.
 */
export function ItemMenuItems({ variant, items, actions, trashed, favorite }: {
  variant: "context" | "dropdown"; items: ItemRef[]; actions: ItemActions; trashed: boolean; favorite: boolean;
}) {
  const Item = variant === "context" ? ContextMenuItem : DropdownMenuItem;
  const Sep = variant === "context" ? ContextMenuSeparator : DropdownMenuSeparator;
  const single = items.length === 1 ? items[0] : null;
  const files = items.filter((i) => i.type === "file");
  const onlyFiles = files.length === items.length;

  if (trashed)
    return (
      <>
        <Item onSelect={() => void actions.restore(items)}><RotateCcw /> Restore</Item>
        <Sep />
        <Item variant="destructive" onSelect={() => actions.deleteForever(items)}><X /> Delete forever…</Item>
      </>
    );

  return (
    <>
      {single && (
        <Item onSelect={() => actions.open(single)}>
          {single.type === "folder" ? <FolderOpen /> : <Eye />} {single.type === "folder" ? "Open" : "Preview"}
        </Item>
      )}
      {files.length > 0 && <Item onSelect={() => void actions.download(files)}><Download /> Download{files.length > 1 ? ` ${files.length} files` : ""}</Item>}
      {single && <Item onSelect={() => actions.rename(single)}><Pencil /> Rename</Item>}
      <Item onSelect={() => actions.move(items)}><FolderInput /> Move to…</Item>
      {onlyFiles && (
        <Item onSelect={() => void actions.favorite(items, !favorite)}>
          {favorite ? <StarOff /> : <Star />} {favorite ? "Remove from favorites" : "Add to favorites"}
        </Item>
      )}
      {single?.type === "file" && <Item onSelect={() => actions.info(single.id)}><Info /> File info</Item>}
      <Sep />
      <Item variant="destructive" onSelect={() => void actions.trash(items)}><Trash2 /> Move to Trash</Item>
    </>
  );
}
