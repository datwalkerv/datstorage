import type { TelegramClient } from "telegram";
import { getTelegram } from "./loader";
import { TgError, toTgError } from "./errors";

/**
 * Thin service around one GramJS client. The browser talks MTProto over WSS straight to
 * Telegram's *.web.telegram.org endpoints — nothing passes through our hosting.
 * The session string only leaves this module via `exportSession()` (to be encrypted by the vault).
 */

export interface TgAccount {
  id: string;
  firstName: string;
  lastName?: string;
  username?: string;
  phone?: string;
  premium: boolean;
}

export interface ApiCreds {
  apiId: number;
  apiHash: string;
}

let client: TelegramClient | null = null;
let creds: ApiCreds | null = null;
let account: TgAccount | null = null;

export const getClient = (): TelegramClient => {
  if (!client) throw new TgError("SESSION_EXPIRED", "Telegram is not connected.");
  return client;
};
export const getAccount = () => account;
export const getCreds = () => creds;

async function makeClient(session: string, c: ApiCreds) {
  const tg = await getTelegram();
  const cl = new tg.TelegramClient(new tg.StringSession(session), c.apiId, c.apiHash, {
    connectionRetries: 5,
    retryDelay: 1500,
    autoReconnect: true,
    useWSS: true, // browsers can only speak WebSocket; WSS works from http://localhost too
    floodSleepThreshold: 60, // GramJS sleeps through FLOOD_WAIT ≤ 60s automatically
    deviceModel: "datstorage (web)",
    systemVersion: typeof navigator !== "undefined" ? navigator.platform || "Browser" : "Browser",
    appVersion: "1.0",
  });
  cl.setLogLevel("error" as never); // GramJS logs can include request dumps; keep them quiet
  return cl;
}

function toAccount(u: { id: { toString(): string }; firstName?: string; lastName?: string; username?: string; phone?: string; premium?: boolean }): TgAccount {
  return { id: u.id.toString(), firstName: u.firstName ?? "", lastName: u.lastName, username: u.username, phone: u.phone, premium: !!u.premium };
}

async function loadMe() {
  const me = await getClient().getMe();
  account = toAccount(me as never);
  return account;
}

/* ---------------- login flow ---------------- */

export async function beginLogin(c: ApiCreds) {
  await disconnect();
  if (!Number.isInteger(c.apiId) || c.apiId <= 0 || !/^[0-9a-f]{32}$/i.test(c.apiHash)) throw new TgError("API_ID_INVALID", "API ID must be a number and API hash a 32-character hex string.");
  creds = c;
  client = await makeClient("", c);
  try {
    await client.connect();
  } catch (e) {
    throw toTgError(e);
  }
}

export async function sendCode(phone: string): Promise<{ phoneCodeHash: string; viaApp: boolean }> {
  try {
    const r = await getClient().sendCode({ apiId: creds!.apiId, apiHash: creds!.apiHash }, phone.replace(/[\s()-]/g, ""));
    return { phoneCodeHash: r.phoneCodeHash, viaApp: r.isCodeViaApp };
  } catch (e) {
    throw toTgError(e);
  }
}

/** Returns "PASSWORD_NEEDED" when the account has two-step verification. */
export async function signInWithCode(phone: string, phoneCodeHash: string, code: string): Promise<TgAccount | "PASSWORD_NEEDED"> {
  const { Api } = await getTelegram();
  try {
    const r = await getClient().invoke(new Api.auth.SignIn({ phoneNumber: phone.replace(/[\s()-]/g, ""), phoneCodeHash, phoneCode: code.trim() }));
    if (r instanceof Api.auth.AuthorizationSignUpRequired) throw new TgError("SIGN_UP_REQUIRED", "No Telegram account for this number. Create one in the Telegram app first.");
    return await loadMe();
  } catch (e) {
    const err = toTgError(e);
    if (err.code === "PASSWORD_NEEDED") return "PASSWORD_NEEDED";
    throw err;
  }
}

/** Two-step verification (SRP). The password is used once and never stored. */
export async function signInWithPassword(password: string): Promise<TgAccount> {
  const { Api } = await getTelegram();
  const { computeCheck } = await import("telegram/Password");
  try {
    const pw = await getClient().invoke(new Api.account.GetPassword());
    await getClient().invoke(new Api.auth.CheckPassword({ password: await computeCheck(pw, password) }));
    return await loadMe();
  } catch (e) {
    throw toTgError(e);
  }
}

/* ---------------- session lifecycle ---------------- */

/** Reconnect with a stored session and verify it is still authorised. */
export async function resumeSession(session: string, c: ApiCreds): Promise<TgAccount> {
  await disconnect();
  creds = c;
  client = await makeClient(session, c);
  try {
    await client.connect();
    if (!(await client.checkAuthorization())) throw new TgError("SESSION_EXPIRED", "Your Telegram session was revoked or expired. Sign in again.");
    return await loadMe();
  } catch (e) {
    const err = toTgError(e);
    if (err.code === "SESSION_EXPIRED") await disconnect();
    throw err;
  }
}

export function exportSession(): string {
  return getClient().session.save() as unknown as string;
}

export async function disconnect() {
  const c = client;
  client = null;
  account = null;
  if (c) await c.destroy().catch(() => {});
}

/** Revoke this session on Telegram's side, then drop the client. */
export async function logOut() {
  const { Api } = await getTelegram();
  if (client) await client.invoke(new Api.auth.LogOut()).catch(() => {});
  await disconnect();
}

export const isConnected = () => !!client?.connected;
