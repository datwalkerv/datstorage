import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { createFolder, ensureFolderPath, isSelfOrDescendant, moveItems, restoreItems, trashItems, uniqueName, validateName } from "./fs";
import { db } from "@/lib/storage/db";

describe("fs pure helpers", () => {
  it("uniqueName", () => {
    expect(uniqueName("a.txt", ["A.TXT", "a (1).txt"])).toBe("a (2).txt");
    expect(uniqueName("Docs", [])).toBe("Docs");
  });
  it("validateName", () => {
    expect(() => validateName(" ")).toThrow();
    expect(() => validateName("a/b")).toThrow();
    expect(validateName(" ok ")).toBe("ok");
  });
  it("isSelfOrDescendant", () => {
    const f = [{ id: "a", parentId: null }, { id: "b", parentId: "a" }, { id: "c", parentId: "b" }];
    expect(isSelfOrDescendant(f, "a", "c")).toBe(true);
    expect(isSelfOrDescendant(f, "c", "a")).toBe(false);
    expect(isSelfOrDescendant(f, "a", null)).toBe(false);
  });
});

describe("fs db ops", () => {
  it("rejects moving a folder into its descendant; trash/restore subtree", async () => {
    const a = await createFolder("A", null);
    const b = await createFolder("B", a.id);
    await expect(moveItems([], [a.id], b.id)).rejects.toThrow(/itself/);
    await trashItems([], [a.id]);
    expect((await db.folders.get(b.id))!.trashedAt).not.toBeNull();
    await restoreItems([], [a.id]);
    expect((await db.folders.get(b.id))!.trashedAt).toBeNull();
    const a2 = await createFolder("A", null);
    expect(a2.name).toBe("A (1)");
  });

  it("concurrent ensureFolderPath calls share one folder", async () => {
    const ids = await Promise.all([ensureFolderPath(["Race", "Sub"], null), ensureFolderPath(["Race", "Sub"], null)]);
    expect(ids[0]).toBe(ids[1]);
    expect(await db.folders.filter((f) => f.name.startsWith("Race")).count()).toBe(1);
  });
});
