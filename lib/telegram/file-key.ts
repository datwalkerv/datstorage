import { newRawFileKey } from "@/lib/crypto/file-crypto";
import { openWithPassword, sealWithPassword, VaultError } from "@/lib/vault/vault";
import { getClient } from "./client";
import { getTelegram } from "./loader";

/**
 * The account's file key is kept in Saved Messages, encrypted with the datstorage password
 * (same PBKDF2 + AES-GCM format as the local vault). Any device can recover it after signing
 * in to Telegram and entering the password; Telegram only ever sees ciphertext.
 */
const PREFIX = "datstorage-key:v1:";
const NOTE = "\n\n🔐 datstorage encryption key (password-protected). Don't delete this message: without it your encrypted files can't be opened on a new device.";

async function findKeyMessage() {
  const { Api } = await getTelegram();
  const me = new Api.InputPeerSelf();
  const isKey = (m: unknown): m is InstanceType<typeof Api.Message> => m instanceof Api.Message && m.message.startsWith(PREFIX);
  // Pinned first (we pin it), then full-text search as a fallback — creating a second key would split files across keys.
  const pinned = await getClient().getMessages(me, { filter: new Api.InputMessagesFilterPinned(), limit: 50 });
  return pinned.find(isKey) ?? (await getClient().getMessages(me, { search: "datstorage-key", limit: 20 })).find(isKey);
}

const encode = async (password: string, fileKey: string) => PREFIX + JSON.stringify(await sealWithPassword(password, { fileKey })) + NOTE;

/** Read the file key from Saved Messages (throws WRONG_PASSWORD if it was sealed with another password), or create one. */
export async function loadOrCreateFileKey(password: string): Promise<string> {
  const msg = await findKeyMessage();
  if (msg) {
    const v = (await openWithPassword(password, JSON.parse(msg.message.slice(PREFIX.length).split("\n")[0]))) as { fileKey?: unknown };
    if (typeof v?.fileKey !== "string") throw new VaultError("The stored encryption key is unreadable.", "CORRUPT");
    return v.fileKey;
  }
  const fileKey = newRawFileKey();
  const sent = await getClient().sendMessage("me", { message: await encode(password, fileKey) });
  await getClient().pinMessage("me", sent, { notify: false }).catch(() => {}); // pin is only a lookup aid
  return fileKey;
}

/** After a password change: re-encrypt the stored key with the new password. */
export async function rewrapFileKey(password: string, fileKey: string) {
  const msg = await findKeyMessage();
  const text = await encode(password, fileKey);
  if (msg) await getClient().editMessage("me", { message: msg.id, text });
  else await getClient().pinMessage("me", await getClient().sendMessage("me", { message: text }), { notify: false }).catch(() => {});
}
