/** Normalised Telegram errors. Never include session data in messages. */
export type TgErrorCode =
  | "PHONE_INVALID"
  | "CODE_INVALID"
  | "CODE_EXPIRED"
  | "PASSWORD_INVALID"
  | "PASSWORD_NEEDED"
  | "SIGN_UP_REQUIRED"
  | "API_ID_INVALID"
  | "SESSION_EXPIRED"
  | "FLOOD_WAIT"
  | "NETWORK"
  | "FILE_TOO_BIG"
  | "NOT_FOUND"
  | "CANCELLED"
  | "UNKNOWN";

export class TgError extends Error {
  constructor(
    public code: TgErrorCode,
    message: string,
    public seconds?: number,
  ) {
    super(message);
  }
}

const SESSION_DEAD = ["AUTH_KEY_UNREGISTERED", "SESSION_REVOKED", "SESSION_EXPIRED", "USER_DEACTIVATED", "USER_DEACTIVATED_BAN", "AUTH_KEY_INVALID", "AUTH_KEY_PERM_EMPTY"];

export function toTgError(e: unknown): TgError {
  if (e instanceof TgError) return e;
  const err = e as { errorMessage?: string; message?: string; seconds?: number; name?: string };
  const m = err?.errorMessage ?? "";
  if (err?.name === "AbortError") return new TgError("CANCELLED", "Cancelled.");
  if (typeof err?.seconds === "number" || m.startsWith("FLOOD_WAIT") || m.startsWith("FLOOD_PREMIUM_WAIT"))
    return new TgError("FLOOD_WAIT", `Telegram rate limit — retry in ${err.seconds ?? "a few"} seconds.`, err.seconds);
  if (m === "PHONE_NUMBER_INVALID" || m === "PHONE_NUMBER_BANNED") return new TgError("PHONE_INVALID", m === "PHONE_NUMBER_BANNED" ? "This phone number is banned by Telegram." : "Invalid phone number. Use international format, e.g. +36301234567.");
  if (m === "PHONE_CODE_INVALID" || m === "PHONE_CODE_EMPTY") return new TgError("CODE_INVALID", "The code is incorrect.");
  if (m === "PHONE_CODE_EXPIRED") return new TgError("CODE_EXPIRED", "The code expired. Request a new one.");
  if (m === "PASSWORD_HASH_INVALID") return new TgError("PASSWORD_INVALID", "Incorrect two-step verification password.");
  if (m === "SESSION_PASSWORD_NEEDED") return new TgError("PASSWORD_NEEDED", "Two-step verification password required.");
  if (m === "API_ID_INVALID" || m === "API_ID_PUBLISHED_FLOOD") return new TgError("API_ID_INVALID", "Telegram rejected the API ID / API hash. Check them at my.telegram.org.");
  if (SESSION_DEAD.includes(m)) return new TgError("SESSION_EXPIRED", "Your Telegram session was revoked or expired. Sign in again.");
  if (m === "FILE_PARTS_INVALID" || m === "FILE_PART_TOO_BIG" || m === "FILE_PART_SIZE_INVALID") return new TgError("FILE_TOO_BIG", "File exceeds Telegram's size limit.");
  const msg = err?.message ?? String(e);
  if (/disconnect|timeout|websocket|network|not connected|connection/i.test(msg)) return new TgError("NETWORK", "Connection to Telegram lost. Check your network.");
  return new TgError("UNKNOWN", m || msg || "Unknown Telegram error.");
}

export const isRetryable = (e: TgError) => e.code === "NETWORK" || e.code === "FLOOD_WAIT" || e.code === "UNKNOWN";
