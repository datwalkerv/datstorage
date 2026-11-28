"use client";
import { create } from "zustand";
import { db } from "@/lib/storage/db";
import { changeVaultPassword, createVault, resealVault, unlockVault } from "@/lib/vault/vault";
import * as tg from "@/lib/telegram/client";
import { toTgError } from "@/lib/telegram/errors";
import type { VaultRecord, VaultSecret } from "@/types";

/**
 * Vault + Telegram connection lifecycle.
 * vault:  loading → none | locked ⇄ unlocked
 * tg:     disconnected → connecting → connected | expired | error
 * The derived AES key and decrypted secret live only in this in-memory store while unlocked.
 */
export type VaultState = "loading" | "none" | "locked" | "unlocked";
export type TgState = "disconnected" | "connecting" | "connected" | "expired" | "error";

interface SessionStore {
  vault: VaultState;
  tg: TgState;
  tgError: string | null;
  account: tg.TgAccount | null;
  key: CryptoKey | null;
  secret: VaultSecret | null;

  init(): Promise<void>;
  unlock(password: string): Promise<void>;
  lock(): Promise<void>;
  reconnect(): Promise<void>;
  /** After a successful Telegram login: persist session (new vault if password given, else reseal existing). */
  saveLogin(password?: string): Promise<void>;
  changePassword(oldPw: string, newPw: string): Promise<void>;
  /** Delete local encrypted credentials. `revoke` also logs this session out on Telegram. */
  forget(revoke: boolean): Promise<void>;
}

const VAULT_KEY = "telegram";
const readVault = async () => (await db.vault.get(VAULT_KEY))?.value;
const writeVault = (value: VaultRecord) => db.vault.put({ key: VAULT_KEY, value });

export const useSession = create<SessionStore>((set, get) => {
  async function connect(secret: VaultSecret) {
    set({ tg: "connecting", tgError: null });
    try {
      const account = await tg.resumeSession(secret.session, { apiId: secret.apiId, apiHash: secret.apiHash });
      set({ tg: "connected", account });
    } catch (e) {
      const err = toTgError(e);
      set({ tg: err.code === "SESSION_EXPIRED" ? "expired" : "error", tgError: err.message, account: null });
    }
  }

  return {
    vault: "loading",
    tg: "disconnected",
    tgError: null,
    account: null,
    key: null,
    secret: null,

    async init() {
      if (get().vault !== "loading") return;
      set({ vault: (await readVault()) ? "locked" : "none" });
    },

    async unlock(password) {
      const record = await readVault();
      if (!record) return set({ vault: "none" });
      const { secret, key } = await unlockVault(password, record); // throws VaultError; record untouched
      set({ vault: "unlocked", key, secret });
      void connect(secret);
    },

    async lock() {
      await tg.disconnect();
      set({ vault: (await readVault()) ? "locked" : "none", key: null, secret: null, tg: "disconnected", account: null, tgError: null });
    },

    async reconnect() {
      const s = get().secret;
      if (s) await connect(s);
    },

    async saveLogin(password) {
      const creds = tg.getCreds();
      if (!creds) throw new Error("No Telegram login in progress.");
      const secret: VaultSecret = { session: tg.exportSession(), apiId: creds.apiId, apiHash: creds.apiHash };
      const existing = await readVault();
      const { key } = get();
      if (existing && key && !password) {
        await writeVault(await resealVault(key, existing, secret));
        set({ secret });
      } else {
        if (!password) throw new Error("Create a datstorage password to protect your session.");
        const v = await createVault(password, secret);
        await writeVault(v.record);
        set({ key: v.key, secret });
      }
      set({ vault: "unlocked", tg: "connected", tgError: null, account: tg.getAccount() });
    },

    async changePassword(oldPw, newPw) {
      const record = await readVault();
      if (!record) throw new Error("No stored credentials.");
      const v = await changeVaultPassword(oldPw, newPw, record);
      await writeVault(v.record);
      set({ key: v.key });
    },

    async forget(revoke) {
      if (revoke) await tg.logOut();
      else await tg.disconnect();
      await db.vault.delete(VAULT_KEY);
      set({ vault: "none", key: null, secret: null, tg: "disconnected", account: null, tgError: null });
    },
  };
});
