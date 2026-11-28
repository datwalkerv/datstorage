"use client";
import { AnimatePresence, motion } from "motion/react";
import { Download, FolderInput, RotateCcw, Star, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useUi } from "@/stores/ui-store";
import { spring } from "@/lib/motion";
import type { ItemActions } from "./use-item-actions";
import type { Entry } from "./item-views";
import type { Scope } from "./use-browser-data";

export function SelectionBar({ scope, actions, entries }: { scope: Scope; actions: ItemActions; entries: Entry[] }) {
  const selection = useUi((s) => s.selection);
  const clear = useUi((s) => s.clearSelection);
  const files = selection.filter((s) => s.type === "file");
  const allFav = files.length > 0 && files.every((r) => entries.find((e) => e.ref.id === r.id)?.file?.favorite);

  return (
    <AnimatePresence initial={false}>
      {selection.length >= 2 && (
        <motion.div key="selection" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={spring} className="overflow-hidden">
          <div className="flex items-center gap-1 border-b bg-accent/40 px-4 py-1.5 text-sm md:px-6" role="toolbar" aria-label="Selection actions">
            <Button variant="ghost" size="icon" className="size-7" onClick={clear} aria-label="Clear selection">
              <X />
            </Button>
            <motion.span key={selection.length} initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} className="mr-2 font-medium tabular-nums">
              {selection.length} selected
            </motion.span>
            {scope === "trash" ? (
              <>
                <Button variant="ghost" size="sm" onClick={() => void actions.restore(selection)}>
                  <RotateCcw /> Restore
                </Button>
                <Button variant="ghost" size="sm" className="text-destructive" onClick={() => actions.deleteForever(selection)}>
                  <Trash2 /> Delete forever
                </Button>
              </>
            ) : (
              <>
                {files.length > 0 && (
                  <Button variant="ghost" size="sm" onClick={() => void actions.download(files)}>
                    <Download /> Download
                  </Button>
                )}
                <Button variant="ghost" size="sm" onClick={() => actions.move(selection)}>
                  <FolderInput /> Move
                </Button>
                {files.length === selection.length && (
                  <Button variant="ghost" size="sm" onClick={() => void actions.favorite(files, !allFav)}>
                    <Star /> {allFav ? "Unfavorite" : "Favorite"}
                  </Button>
                )}
                <Button variant="ghost" size="sm" className="text-destructive" onClick={() => void actions.trash(selection)}>
                  <Trash2 /> Trash
                </Button>
              </>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
