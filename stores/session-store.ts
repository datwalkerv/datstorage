"use client";
import { create } from "zustand";
import { db, type RememberedKey } from "@/lib/storage/db";
import { toast } from "sonner";
import { changeVaultPassword, checkPasswordStrength, createVault, openVault, resealVault, unlockVault, VaultError } from "@/lib/vault/vault";
import { importFileKey, setFileKey } from "@/lib/crypto/file-crypto";
import { loadOrCreateFileKey, rewrapFileKey } from "@/lib/telegram/file-key";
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

  /** Put the account file key (from the decrypted vault) into memory for upload/download. */
  async function applyFileKey(secret: VaultSecret | null) {
    setFileKey(secret?.fileKey ? await importFileKey(secret.fileKey) : null);
  }

  /** Vaults from before file encryption: fetch/create the key once we're online, then store it in the vault. */
  async function ensureFileKey(password: string) {
    const { secret: s, key } = get();
    if (!s || s.fileKey || !key || get().tg !== "connected") return;
    try {
      const secret = { ...s, fileKey: await loadOrCreateFileKey(password) };
      const rec = await readVault();
      if (rec) await writeVault(await resealVault(key, rec, secret));
      set({ secret });
      await applyFileKey(secret);
    } catch (e) {
      toast.error(
        e instanceof VaultError && e.code === "WRONG_PASSWORD"
          ? "Your files are encrypted with the datstorage password from another device. Change this device's password to that one to upload and open files."
          : `Couldn't set up file encryption: ${toTgError(e).message}`,
      );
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
            if (!secret.fileKey) throw new Error("password needed once to set up file encryption");
            await remember(rem.key); // sliding: 7 days from last use
            await applyFileKey(secret);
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
      await applyFileKey(secret);
      set({ vault: "unlocked", key, secret });
      void connect(secret).then(() => ensureFileKey(password));
    },

    async lock() {
      await forgetKey();
      setFileKey(null);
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
      let secret: VaultSecret = { session: tg.exportSession(), apiId: creds.apiId, apiHash: creds.apiHash, fileKey: get().secret?.fileKey };
      const existing = await readVault();
      const { key } = get();
      if (existing && key && !password) {
        await writeVault(await resealVault(key, existing, secret));
      } else {
        if (!password) throw new Error("Create a datstorage password to protect your session.");
        checkPasswordStrength(password);
        try {
          // Returning user (new device / cleared browser): the key in Saved Messages must open with this password.
          secret = { ...secret, fileKey: await loadOrCreateFileKey(password) };
        } catch (e) {
          if (e instanceof VaultError && e.code === "WRONG_PASSWORD") throw new Error("This Telegram account already has encrypted datstorage files. Enter the datstorage password you used before.");
          throw e;
        }
        const v = await createVault(password, secret);
        await writeVault(v.record);
        await remember(v.key);
        set({ key: v.key });
      }
      set({ secret });
      await applyFileKey(secret);
      set({ vault: "unlocked", tg: "connected", tgError: null, account: tg.getAccount() });
    },

    async changePassword(oldPw, newPw) {
      const record = await readVault();
      if (!record) throw new Error("No stored credentials.");
      const fileKey = get().secret?.fileKey;
      if (fileKey && get().tg !== "connected") throw new Error("Connect Telegram first: the encryption key in your Saved Messages has to be re-locked with the new password.");
      const v = await changeVaultPassword(oldPw, newPw, record); // verifies the old password
      if (fileKey) await rewrapFileKey(newPw, fileKey);
      await writeVault(v.record);
      await remember(v.key);
      set({ key: v.key });
    },

    async forget(revoke) {
      if (revoke) await tg.logOut();
      else await tg.disconnect();
      await db.vault.bulkDelete([VAULT_KEY, REMEMBER_KEY]);
      setFileKey(null);
      set({ vault: "none", key: null, secret: null, tg: "disconnected", account: null, tgError: null });
    },
  };
});
