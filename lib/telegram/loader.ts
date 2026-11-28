import { Buffer } from "buffer";

/** Lazily loads GramJS in the browser only (keeps it out of the static prerender and initial bundle). */
export async function getTelegram() {
  const g = globalThis as unknown as { Buffer?: typeof Buffer };
  g.Buffer ??= Buffer; // GramJS uses the Buffer global
  const [tg, sessions] = await Promise.all([import("telegram"), import("telegram/sessions")]);
  return { ...tg, StringSession: sessions.StringSession };
}
