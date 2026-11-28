import { describe, expect, it } from "vitest";
import { changeVaultPassword, createVault, openVault, openWithPassword, resealVault, sealWithPassword, unlockVault, VaultError } from "./vault";

const secret = { session: "1BQANOTREAL", apiId: 12345, apiHash: "abcdef" };
const ITER = 100_000; // keep tests fast; production uses 600k

describe("vault", () => {
  it("round-trips and never stores plaintext", async () => {
    const { record } = await createVault("correct horse", secret, ITER);
    expect(JSON.stringify(record)).not.toContain(secret.session);
    expect(JSON.stringify(record)).not.toContain("correct horse");
    expect((await unlockVault("correct horse", record)).secret).toEqual(secret);
  });

  it("opens with the remembered key, rejects a different one", async () => {
    const a = await createVault("correct horse", secret, ITER);
    const b = await createVault("correct horse", secret, ITER);
    expect(await openVault(a.key, a.record)).toEqual(secret);
    await expect(openVault(b.key, a.record)).rejects.toMatchObject({ code: "WRONG_PASSWORD" });
  });

  it("seals arbitrary values with a password (file key in Telegram)", async () => {
    const rec = await sealWithPassword("correct horse", { fileKey: "abc" }, ITER);
    expect(JSON.stringify(rec)).not.toContain("abc");
    expect(await openWithPassword("correct horse", rec)).toEqual({ fileKey: "abc" });
    await expect(openWithPassword("wrong", rec)).rejects.toMatchObject({ code: "WRONG_PASSWORD" });
  });

  it("wrong password fails with WRONG_PASSWORD and leaves record intact", async () => {
    const { record } = await createVault("correct horse", secret, ITER);
    const before = JSON.stringify(record);
    await expect(unlockVault("wrong password", record)).rejects.toMatchObject({ code: "WRONG_PASSWORD" });
    expect(JSON.stringify(record)).toBe(before);
  });

  it("uses fresh salt and IV each time", async () => {
    const a = await createVault("correct horse", secret, ITER);
    const b = await resealVault(a.key, a.record, secret);
    expect(b.iv).not.toBe(a.record.iv);
    expect(b.salt).toBe(a.record.salt);
    const c = await createVault("correct horse", secret, ITER);
    expect(c.record.salt).not.toBe(a.record.salt);
    expect((await unlockVault("correct horse", b)).secret).toEqual(secret);
  });

  it("rejects tampered KDF metadata (bound as AAD)", async () => {
    const { record } = await createVault("correct horse", secret, ITER);
    await expect(unlockVault("correct horse", { ...record, iter: ITER + 1 })).rejects.toBeInstanceOf(VaultError);
    await expect(unlockVault("correct horse", { ...record, v: 2 })).rejects.toMatchObject({ code: "CORRUPT" });
    await expect(unlockVault("correct horse", { ...record, iter: 10 })).rejects.toMatchObject({ code: "CORRUPT" });
  });

  it("changes password", async () => {
    const { record } = await createVault("correct horse", secret, ITER);
    const { record: next } = await changeVaultPassword("correct horse", "battery staple", record);
    await expect(unlockVault("correct horse", next)).rejects.toMatchObject({ code: "WRONG_PASSWORD" });
    expect((await unlockVault("battery staple", next)).secret).toEqual(secret);
  });

  it("rejects passwords under 4 characters, accepts 4", async () => {
    await expect(createVault("abc", secret, ITER)).rejects.toMatchObject({ code: "WEAK_PASSWORD" });
    expect((await unlockVault("abcd", (await createVault("abcd", secret, ITER)).record)).secret).toEqual(secret);
  });
});
