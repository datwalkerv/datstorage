import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { validateExport } from "./schema";
import { migrate } from "./migrations";
import { applyImport, planImport } from "./import";
import { buildExport } from "./export";
import { db } from "@/lib/storage/db";
import type { ExportV1, FileEntry, FolderEntry } from "@/types";

const folder = (id: string, parentId: string | null, name = id): FolderEntry => ({ id, name, parentId, createdAt: 1, modifiedAt: 1, trashedAt: null });
const file = (id: string, parentId: string | null, msg: number, name = id + ".txt"): FileEntry => ({
  id, name, ext: "txt", mime: "text/plain", size: 10, createdAt: 1, modifiedAt: 1, parentId, favorite: false, trashedAt: null, lastOpenedAt: null,
  tg: { chatId: "me", messageId: msg },
});
const doc = (folders: FolderEntry[], files: FileEntry[]): ExportV1 => ({
  format: "datstorage", version: 1, exportedAt: "x", settings: { defaultView: "list", sort: { key: "size", dir: "desc" } }, folders, files,
});

describe("validateExport", () => {
  it("accepts a valid doc", () => {
    const r = validateExport(doc([folder("a", null)], [file("f", "a", 5)]));
    expect(r.ok).toBe(true);
    expect(r.data!.files[0].tg.messageId).toBe(5);
  });
  it("keeps encryption metadata (needed to decrypt) through backup", () => {
    const enc = { v: 1 as const, nonce: "AAAAAAAAAAA=", headerLen: 8 };
    const r = validateExport(doc([], [{ ...file("f", null, 5), enc }]));
    expect(r.data!.files[0].enc).toEqual(enc);
  });
  it("rejects wrong format / future version", () => {
    expect(validateExport({ format: "x", version: 1 }).ok).toBe(false);
    expect(validateExport({ ...doc([], []), version: 99 }).errors[0]).toMatch(/v99/);
  });
  it("detects duplicate IDs", () => {
    expect(validateExport(doc([folder("a", null)], [file("a", null, 1)])).errors.join()).toMatch(/Duplicate ID "a"/);
  });
  it("detects dangling parents and cycles", () => {
    expect(validateExport(doc([], [file("f", "nope", 1)])).errors.join()).toMatch(/missing folder/);
    expect(validateExport(doc([folder("a", "b"), folder("b", "a")], [])).errors.join()).toMatch(/cycle/);
  });
  it("requires a Telegram reference", () => {
    const bad = { ...file("f", null, 1), tg: { chatId: "me", messageId: 0 } };
    expect(validateExport(doc([], [bad])).ok).toBe(false);
  });
});

describe("migrate", () => {
  it("chains registered steps", () => {
    const out = migrate({ version: 0, a: 1 }, { 0: (d) => ({ ...d, b: 2 }) }, 1);
    expect(out).toEqual({ version: 1, a: 1, b: 2 });
    expect(() => migrate({ version: 0 }, {}, 1)).toThrow(/No migration/);
  });
});

describe("planImport merge", () => {
  it("skips existing ids and duplicate telegram refs, renames clashes", () => {
    const local = { folders: [folder("a", null, "Docs")], files: [file("x", null, 7, "n.txt")] };
    const plan = planImport(doc([folder("a", null), folder("b", null, "Docs")], [file("x", null, 1), file("y", null, 7), file("z", null, 8, "n.txt")]), "merge", local);
    expect(plan.skippedExistingIds).toBe(2);
    expect(plan.skippedDuplicateRefs).toBe(1);
    expect(plan.folders.map((f) => f.name)).toEqual(["Docs (1)"]);
    expect(plan.files.map((f) => f.name)).toEqual(["n (1).txt"]);
  });
});

describe("export → import round trip (IndexedDB)", () => {
  it("replace restores identical tree", async () => {
    const d = doc([folder("a", null), folder("b", "a")], [file("f1", "b", 3), file("f2", null, 4)]);
    await applyImport(validateExport(d).data!, "replace");
    const out = await buildExport();
    expect(out.folders).toEqual(d.folders);
    expect(out.files).toEqual(d.files);
    expect(out.settings).toEqual(d.settings);
    // re-import the export as merge → nothing new
    const plan = await applyImport(validateExport(JSON.parse(JSON.stringify(out))).data!, "merge");
    expect(plan.files.length + plan.folders.length).toBe(0);
    expect(await db.files.count()).toBe(2);
  });
});
