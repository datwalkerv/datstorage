"use client";
import { create } from "zustand";
import { getSettings, saveSettings } from "@/lib/storage/db";
import type { FileKind, ID, SortPref, ViewMode } from "@/types";

export type ItemRef = { type: "file" | "folder"; id: ID };

export type DialogState =
  | { kind: "none" }
  | { kind: "connect" }
  | { kind: "newFolder"; parentId: ID | null }
  | { kind: "rename"; item: ItemRef }
  | { kind: "move"; items: ItemRef[] }
  | { kind: "info"; id: ID }
  | { kind: "import" }
  | { kind: "changePassword" }
  | { kind: "deleteForever"; items: ItemRef[] };

interface UiStore {
  view: ViewMode;
  sort: SortPref;
  search: string;
  kind: FileKind | "all";
  selection: ItemRef[];
  anchor: ItemRef | null;
  previewId: ID | null;
  dialog: DialogState;
  loadPrefs(): Promise<void>;
  setView(v: ViewMode): void;
  setSort(s: SortPref): void;
  setSearch(s: string): void;
  setKind(k: FileKind | "all"): void;
  select(items: ItemRef[], anchor?: ItemRef | null): void;
  clearSelection(): void;
  setPreview(id: ID | null): void;
  open(d: DialogState): void;
  close(): void;
}

export const useUi = create<UiStore>((set) => ({
  view: "grid",
  sort: { key: "name", dir: "asc" },
  search: "",
  kind: "all",
  selection: [],
  anchor: null,
  previewId: null,
  dialog: { kind: "none" },
  async loadPrefs() {
    const s = await getSettings();
    set({ view: s.defaultView, sort: s.sort });
  },
  setView(view) {
    set({ view });
    void saveSettings({ defaultView: view });
  },
  setSort(sort) {
    set({ sort });
    void saveSettings({ sort });
  },
  setSearch: (search) => set({ search }),
  setKind: (kind) => set({ kind }),
  select: (selection, anchor) => set((s) => ({ selection, anchor: anchor === undefined ? s.anchor : anchor })),
  clearSelection: () => set({ selection: [], anchor: null }),
  setPreview: (previewId) => set({ previewId }),
  open: (dialog) => set({ dialog }),
  close: () => set({ dialog: { kind: "none" } }),
}));

export const sameRef = (a: ItemRef, b: ItemRef) => a.type === b.type && a.id === b.id;
