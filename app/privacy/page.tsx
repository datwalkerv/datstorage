import type { Metadata } from "next";
import { PageFrame } from "@/components/settings/section";

export const metadata: Metadata = { title: "Privacy · datstorage" };

const SECTIONS: [string, string][] = [
  [
    "Files go directly to Telegram",
    "Uploads and downloads travel between your browser and Telegram's servers over MTProto (WebSocket/TLS). This site is static hosting only: it never receives, proxies or stores your files, sessions or passwords.",
  ],
  [
    "What is stored in this browser",
    "IndexedDB holds your folder structure and file metadata (unencrypted), your preferences, and your Telegram session plus API credentials, encrypted with AES-256-GCM using a key derived from your datstorage password (PBKDF2-SHA-256, 600,000 iterations). Your password and Telegram 2FA password are never stored. After you unlock, the derived key is kept for 7 days in a form scripts can use but not read out, so reloads stay unlocked; locking deletes it.",
  ],
  [
    "API credentials",
    "You use your own Telegram API ID and hash from my.telegram.org. They are stored only inside your encrypted vault on this device. Nothing is shared with other datstorage users or bundled into the site.",
  ],
  [
    "Revoking access",
    "Open Telegram → Settings → Devices (Active sessions) and terminate the session named “datstorage (web)”. You can also use “Disconnect Telegram” in Settings, which logs the session out and deletes local credentials.",
  ],
  [
    "Storage size",
    "“Indexed” sizes are the sum of files datstorage knows about. Telegram does not report account storage usage. Each file is limited to 2000 MB (4000 MB with Telegram Premium).",
  ],
  [
    "No tracking",
    "datstorage has no accounts, no backend, no analytics and no cookies. Telegram's own privacy policy applies to the files you store there.",
  ],
];

export default function PrivacyPage() {
  return (
    <PageFrame title="Privacy">
      <div className="max-w-2xl space-y-8 py-8 text-sm leading-relaxed">
        <p className="text-muted-foreground">Where your data lives, and what that means.</p>
        {SECTIONS.map(([title, text]) => (
          <section key={title}>
            <h2 className="font-semibold">{title}</h2>
            <p className="mt-1.5 text-muted-foreground">{text}</p>
          </section>
        ))}
      </div>
    </PageFrame>
  );
}
