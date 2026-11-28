"use client";
import { create } from "zustand";
import { db, type RememberedKey } from "@/lib/storage/db";
import { changeVaultPassword, createVault, openVault, resealVault, unlockVault } from "@/lib/vault/vault";
import * as tg from "@/lib/telegram/client";
import { toTgError } from "@/lib/telegram/errors";
import type { VaultRecord, VaultSecret } from "@/types";

/**
 * Vault + Telegram connection lifecycle.
 * vault:  loading → none | locked ⇄ unlocked
 * tg:     disconnected → connecting → connected | expired | error
 * The decrypted secret lives only in memory. The derived AES key is also remembered in IndexedDB
 * (non-extractable, 7-day sliding expiry) so reloads stay unlocked; locking or forgetting clears it.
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
const REMEMBER_KEY = "remember";
const REMEMBER_MS = 7 * 24 * 60 * 60 * 1000;
const readVault = async () => (await db.vault.get(VAULT_KEY))?.value as VaultRecord | undefined;
const writeVault = (value: VaultRecord) => db.vault.put({ key: VAULT_KEY, value });
const remember = (key: CryptoKey) => db.vault.put({ key: REMEMBER_KEY, value: { key, expiresAt: Date.now() + REMEMBER_MS } });
const forgetKey = () => db.vault.delete(REMEMBER_KEY);
let initOnce: Promise<void> | undefined; // StrictMode runs effects twice; don't connect twice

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

    init() {
      return (initOnce ??= (async () => {
        const record = await readVault();
        if (!record) return set({ vault: "none" });
        const rem = (await db.vault.get(REMEMBER_KEY))?.value as RememberedKey | undefined;
        if (rem && rem.expiresAt > Date.now()) {
          try {
            const secret = await openVault(rem.key, record);
            await remember(rem.key); // sliding: 7 days from last use
            set({ vault: "unlocked", key: rem.key, secret });
            void connect(secret);
            return;
          } catch {
            // vault was re-keyed elsewhere or the key is stale — fall through to the password prompt
          }
        }
        if (rem) await forgetKey();
        set({ vault: "locked" });
      })());
    },

    async unlock(password) {
      const record = await readVault();
      if (!record) return set({ vault: "none" });
      const { secret, key } = await unlockVault(password, record); // throws VaultError; record untouched
      await remember(key);
      set({ vault: "unlocked", key, secret });
      void connect(secret);
    },

    async lock() {
      await forgetKey();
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
        await remember(v.key);
        set({ key: v.key, secret });
      }
      set({ vault: "unlocked", tg: "connected", tgError: null, account: tg.getAccount() });
    },

    async changePassword(oldPw, newPw) {
      const record = await readVault();
      if (!record) throw new Error("No stored credentials.");
      const v = await changeVaultPassword(oldPw, newPw, record);
      await writeVault(v.record);
      await remember(v.key);
      set({ key: v.key });
    },

    async forget(revoke) {
      if (revoke) await tg.logOut();
      else await tg.disconnect();
      await db.vault.bulkDelete([VAULT_KEY, REMEMBER_KEY]);
      set({ vault: "none", key: null, secret: null, tg: "disconnected", account: null, tgError: null });
    },
  };
});
