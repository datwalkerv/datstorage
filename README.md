<div align="center">

<img src="./app/icon.svg" width="10%" alt="datstorage" style="border-radius: 16px; box-shadow: 0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -2px rgba(0, 0, 0, 0.05);" />

# datstorage

**Unlimited cloud storage, hiding in your Telegram**

 Store everything. Pay nothing. Own it all

</div>

<!-- ![datstorage home page](./public/screens/landing.jpg) -->

## ✨ Key Features

- **📨 Stored in Your Own Telegram**: Files are uploaded as documents to your Saved Messages chat, straight from your browser to Telegram. Nothing passes through a server in between.
- **🔒 End-to-End Encrypted**: Every file is encrypted with AES-256-GCM in your browser before upload. Telegram only stores unreadable data under a random name, and only your password can open it.
- **🗂️ Real Folders**: Create, rename and nest folders, drag files between them, and drop whole folders in to upload them with their structure intact.
- **⚡ Fast, Resumable Uploads**: Files go up in 512 KB parts, 4 at a time, two files at once. Network drops and rate limits are retried automatically, and a big upload picks up where it left off when you re-select the same file.
- **👀 Built-in Previews**: Open images, videos, audio, PDFs and text files right in the app.
- **⭐ Favorites, Recent & Trash**: Star the files you need often, find what you opened lately, and restore anything you deleted by mistake.
- **🔐 Encrypted Session**: Your Telegram login is stored encrypted on your device with a password only you know. Stay unlocked for 7 days, or lock it yourself any time.
- **📦 JSON Backup**: Export your folders and file index to `datstorage.json` and import it on another device or browser.
- **✅ Verify References**: Check that every file in your index still exists on Telegram, and see which ones are missing.
- **📏 Big Files**: Upload files up to 2 GB each, or 4 GB with Telegram Premium. There's no cap on how many.
- **🌗 Light & Dark**: Pick a theme, or follow your system.
- **🕵️ Full Privacy**: Every user connects with their own Telegram API keys. Only you and Telegram ever see your files.

## 🛠️ Technology Stack

- **Framework**: [Next.js 16 (App Router, static export)](https://nextjs.org/)
- **Runtime & View Library**: [React 19](https://react.dev/)
- **Styling**: [Tailwind CSS v4](https://tailwindcss.com/)
- **UI Primitives**: [Radix UI](https://www.radix-ui.com/) via [shadcn/ui](https://ui.shadcn.com/)
- **Type Safety**: [TypeScript](https://www.typescriptlang.org/)
- **Telegram**: [GramJS](https://gram.js.org/) over MTProto (WebSocket/TLS)
- **Local Database**: [Dexie](https://dexie.org/) on IndexedDB
- **State**: [Zustand](https://zustand.docs.pmnd.rs/)
- **Encryption**: [Web Crypto API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Crypto_API)
- **Testing**: [Vitest](https://vitest.dev/)
- **Fonts**: [Geist](https://vercel.com/font)

## 📂 How It Works

### Storage
- File contents live in your Telegram Saved Messages, encrypted in 512 KB chunks (AES-256-GCM) with the thumbnail sealed inside. Your file key is locked with your password and kept in Saved Messages, so any device can open your files after you sign in. Folders, names and other metadata live in your browser's IndexedDB.
- Renaming and moving only change your index. On Telegram, encrypted files just have a random `.bin` name.
- Telegram doesn't report how much space an account uses, so "indexed" size only counts the files datstorage knows about.

### Uploads & Downloads
- Files over 10 MB use Telegram's big-file upload. Finished parts are saved, so after a reload you can re-select the same file and it resumes while Telegram still keeps those parts.
- Closing the tab stops transfers. The browser no longer holds the file after a reload, which is why it has to be re-selected.
- Downloads are collected in memory. In Chromium, files over 200 MB stream straight to disk instead.

### Your Session
- Your Telegram session and API keys are encrypted with AES-256-GCM, using a key made from your password with PBKDF2-SHA-256 (600,000 rounds).
- After you unlock, that key is kept in the browser for 7 days in a form scripts can use but can't read out, so reloads don't ask for your password. Locking or forgetting the session deletes it.
- Importing a JSON backup restores references, not files. If a Telegram message was deleted, that file is gone.

## ⚖️ Privacy

- datstorage has **no backend, no accounts, no database server, no analytics and no cookies**.
- Your files go directly from your browser to Telegram. The site's host never sees them.
- Your folder index, encrypted session and settings are stored in your own browser only.
- Telegram's own privacy policy applies to the files you store there.

## 💛 Donate

If you enjoy datstorage, you can support it with crypto:

- **BTC**: `bc1qf2pnd0uglrq58h0vnvh5p0rajz8w8lgdey00zc`
- **SOL**: `DNf9BRzBXEfudCw8g6JXQ3wJjZ5Su1ddfL5Pchkcyaf5`

<br>

**Store everything. Pay nothing. Own it all. 📦**  
*Your files. Your Telegram. No server.*
