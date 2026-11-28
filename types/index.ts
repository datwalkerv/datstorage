export type ID = string;

/** Pointer to the Telegram message that holds a file's bytes. */
export interface TelegramRef {
  /** "me" = Saved Messages. Kept as a string so future chats (channels) fit. */
  chatId: string;
  messageId: number;
  /** Document id/accessHash as decimal strings (int64 doesn't fit in JS numbers). */
  documentId?: string;
  accessHash?: string;
  dcId?: number;
}

export interface FileEntry {
  id: ID;
  name: string;
  ext: string;
  mime: string;
  size: number;
  createdAt: number; // upload time
  modifiedAt: number;
  parentId: ID | null;
  favorite: boolean;
  trashedAt: number | null;
  lastOpenedAt: number | null;
  checksum?: string; // "sha256:<hex>"
  tg: TelegramRef;
  /** Set by "verify Telegram refs" when the message no longer exists. */
  missing?: boolean;
  /** Present when the bytes on Telegram are encrypted (see lib/crypto/file-crypto.ts). */
  enc?: { v: 1; nonce: string; headerLen: number };
}

export interface FolderEntry {
  id: ID;
  name: string;
  parentId: ID | null;
  createdAt: number;
  modifiedAt: number;
  trashedAt: number | null;
}

export type ViewMode = "grid" | "list";
export type SortKey = "name" | "modifiedAt" | "size" | "type";
export interface SortPref {
  key: SortKey;
  dir: "asc" | "desc";
}
export type FileKind = "image" | "video" | "audio" | "pdf" | "text" | "archive" | "document" | "other";

export interface FsSettings {
  defaultView: ViewMode;
  sort: SortPref;
}

export interface AppSettings extends FsSettings {
  autoLockMinutes: number; // 0 = never
}

export interface VaultRecord {
  v: 1;
  kdf: "PBKDF2-SHA256";
  iter: number;
  salt: string; // base64, 16 bytes
  iv: string; // base64, 12 bytes
  ct: string; // base64 AES-256-GCM ciphertext+tag
  createdAt: number;
  updatedAt: number;
}

/** What lives inside the vault once decrypted. Never persisted in plaintext. */
export interface VaultSecret {
  session: string;
  apiId: number;
  apiHash: string;
  /** Account file-encryption key (base64, 32 bytes). Also stored in Saved Messages, password-encrypted. */
  fileKey?: string;
}

/** Persisted state for resuming an interrupted upload after a reload. */
export interface UploadResumeRecord {
  key: string; // name|size|lastModified
  fileId: string; // int64 decimal string chosen for SaveBigFilePart
  partSize: number;
  totalParts: number;
  doneParts: number[];
  parentId: ID | null;
  updatedAt: number;
  /** Encrypted uploads: the file nonce and plaintext header must match to resume. */
  nonce?: string;
  header?: Uint8Array<ArrayBuffer>;
}

export interface ExportV1 {
  format: "datstorage";
  version: 1;
  exportedAt: string;
  settings: FsSettings;
  folders: FolderEntry[];
  files: FileEntry[];
}
