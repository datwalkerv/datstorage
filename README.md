# datstorage

Personal cloud storage that keeps file contents in **your own Telegram Saved Messages** and the folder structure in your browser.
It's a fully static Next.js site: no backend, no API routes, no serverless functions. Files go directly from the browser to Telegram over MTProto (GramJS, WebSocket/TLS).

## Run

```bash
npm install
npm run dev          # http://localhost:3000
npm run build        # static export → out/
npm test             # vitest: vault crypto, import/export validation, filesystem ops
```

Deploy: push to Vercel (framework preset Next.js). The output is plain static files in `out/`, which works on the Hobby plan.

No configuration or env vars. Each user enters their own Telegram API ID/hash (from my.telegram.org/apps) when connecting. They are kept only in that user's encrypted vault in their browser, so no shared app credentials exist in the bundle or tie users together.

## How it works

| Layer | Where | Notes |
|---|---|---|
| File bytes | Telegram Saved Messages | Uploaded as documents with `upload.saveFilePart` / `saveBigFilePart` (512 KB parts, 4 in parallel, 2 files at a time) |
| Folders + metadata | IndexedDB (`lib/storage/db.ts`) | Independent of Telegram (`lib/filesystem`) |
| Telegram session | IndexedDB, **encrypted** | AES-256-GCM, key from PBKDF2-SHA-256 (600k iterations), 16-byte salt, fresh 12-byte IV per write, KDF params bound as AAD (`lib/vault`) |
| Backup | `datstorage.json` | Versioned (v1) with a migration registry (`lib/import-export`) |

Code map: `lib/telegram` (GramJS service: auth, upload, download, delete, verify), `lib/vault`, `lib/filesystem`, `lib/import-export`, `stores/` (Zustand), `components/` (UI), `app/` (routes).

GramJS is loaded on demand. Its Node-only imports are mapped to browser shims via `turbopack.resolveAlias` in `next.config.ts`.

## Limits (all shown in the app)

- Max 2000 MB per file (4000 MB with Telegram Premium). Telegram doesn't report account usage, so "indexed size" is only what datstorage knows about.
- **Rename/move are index-only.** The Telegram message keeps its original filename.
- **Resume:** failed parts retry with backoff (FLOOD_WAIT is honored, and uploads wait for `online` when the network drops). After a page reload the browser no longer holds the file, so re-select the same file and the upload resumes from saved parts while Telegram still keeps them. Closing the tab stops transfers.
- **Downloads** collect into memory. In Chromium, files over 200 MB stream to disk through the File System Access API. Previews are size-capped.
- **Importing JSON restores references, not data.** If a Telegram message was deleted, the file stays gone. "Verify Telegram references" flags missing files.
- **Browser encryption protects data at rest only.** It does not help against malicious JS running in this origin while the app is unlocked. Revoke sessions in Telegram → Settings → Devices.
