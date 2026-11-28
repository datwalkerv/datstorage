"use client";
import { motion } from "motion/react";
import { ArrowRight, Eye, FolderTree, Infinity as InfinityIcon, KeyRound, Lock, RotateCcw, Server, ShieldCheck, Star, Zap } from "lucide-react";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { DialogHost } from "@/components/dialogs/dialog-host";
import { useUi } from "@/stores/ui-store";
import { easeOut, fadeUp } from "@/lib/motion";
import { AppPreview } from "./app-preview";

const FEATURES = [
  { icon: InfinityIcon, title: "Unlimited storage", text: "Telegram has no total storage cap. Keep everything, with files up to 2 GB each (4 GB with Premium)." },
  { icon: Lock, title: "End-to-end encrypted", text: "Every file is encrypted with AES-256-GCM in your browser before upload. Telegram only stores unreadable data." },
  { icon: FolderTree, title: "Real folders", text: "Create, nest and rename folders, drag files between them, or drop a whole folder in and keep its structure." },
  { icon: Zap, title: "Fast, resumable uploads", text: "Parallel 512 KB parts, automatic retries on flaky networks, and big uploads pick up where they left off." },
  { icon: Eye, title: "Built-in previews", text: "Thumbnails in the grid, plus images, videos, audio, PDFs and text right in the app." },
  { icon: Star, title: "Favorites, Recent & Trash", text: "Star what you use often, jump back to what you opened lately, restore what you deleted by mistake." },
  { icon: RotateCcw, title: "Backup & any device", text: "Export your index to JSON, sign in on another device with the same password, and everything opens there too." },
  { icon: KeyRound, title: "Your own keys", text: "You connect with your own Telegram API keys. No shared app, no middleman, nothing tying your account to anyone else's." },
];

const STEPS = [
  { n: "1", title: "Get your API keys", text: "Create an API ID and hash at my.telegram.org in under a minute. They stay encrypted on your device." },
  { n: "2", title: "Sign in & set a password", text: "Log in to Telegram right here, then pick a datstorage password. It locks your session and your files." },
  { n: "3", title: "Drop your files", text: "They're encrypted in your browser and land in your own Saved Messages. That's your drive now." },
];

const FAQ = [
  ["Is it really unlimited?", "Telegram doesn't cap how much you store in total. The only limit is per file: 2 GB, or 4 GB with Telegram Premium."],
  ["Can Telegram see my files?", "No. Files are encrypted before they leave your browser and uploaded under random names. Telegram stores ciphertext it can't open."],
  ["What if I forget my password?", "Your encrypted files can't be recovered: not by you, Telegram, or us. Pick something you'll remember, or keep it in a password manager."],
  ["Is there a server or account?", "No. datstorage is a static site. Your browser talks to Telegram directly, and there's no datstorage account, database or analytics."],
];

const section = { initial: "hidden", whileInView: "show", viewport: { once: true, margin: "-80px" }, variants: { show: { transition: { staggerChildren: 0.07 } } } } as const;

export function Landing() {
  const open = useUi((s) => s.open);
  const connect = () => open({ kind: "connect" });

  return (
    <div className="h-full overflow-y-auto scroll-smooth bg-background">
      <header className="sticky top-0 z-30 border-b bg-background/75 backdrop-blur-xl">
        <nav className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-4 md:px-6">
          <a href="#top" className="flex items-center gap-2 text-[15px] font-semibold tracking-tight"><Logo /> datstorage</a>
          <div className="hidden items-center gap-5 text-sm text-muted-foreground md:flex">
            <a href="#features" className="transition-colors hover:text-foreground">Features</a>
            <a href="#how" className="transition-colors hover:text-foreground">How it works</a>
            <a href="#privacy" className="transition-colors hover:text-foreground">Privacy</a>
            <a href="#faq" className="transition-colors hover:text-foreground">FAQ</a>
          </div>
          <Button size="sm" className="ml-auto" onClick={connect}>Connect Telegram <ArrowRight /></Button>
        </nav>
      </header>

      <main id="top">
        {/* Hero */}
        <section className="relative overflow-hidden">
          <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_70%_55%_at_50%_0%,color-mix(in_oklch,var(--foreground)_10%,transparent),transparent)]" />
          <motion.div {...section} animate="show" className="relative mx-auto max-w-6xl px-4 pt-20 pb-16 text-center md:px-6 md:pt-28">
            <motion.p variants={fadeUp} className="mx-auto inline-flex items-center gap-2 rounded-full border bg-card/70 px-3 py-1 text-xs text-muted-foreground shadow-card">
              <ShieldCheck className="size-3.5" /> Free · Unlimited · End-to-end encrypted
            </motion.p>
            <motion.h1 variants={fadeUp} className="mx-auto mt-6 max-w-4xl text-4xl font-semibold tracking-tight text-balance md:text-[3.5rem] md:leading-[1.08]">
              Unlimited cloud storage,
              <br className="hidden sm:block" /> hiding in your Telegram.
              <span className="mt-3 block text-2xl text-muted-foreground md:text-4xl">Store everything. Pay nothing. Own it all.</span>
            </motion.h1>
            <motion.p variants={fadeUp} className="mx-auto mt-5 max-w-xl text-base text-pretty text-muted-foreground md:text-lg">
              datstorage turns your own Telegram into an encrypted drive, with real folders, previews and fast uploads, right in your browser.
            </motion.p>
            <motion.div variants={fadeUp} className="mt-8 flex flex-wrap justify-center gap-3">
              <Button size="lg" onClick={connect}>Connect Telegram <ArrowRight /></Button>
              <Button size="lg" variant="outline" asChild><a href="#how">How it works</a></Button>
            </motion.div>
            <motion.div initial={{ opacity: 0, y: 40, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.8, delay: 0.25, ease: easeOut }} className="relative mx-auto mt-16 max-w-5xl">
              <div aria-hidden className="absolute -inset-x-10 -top-10 bottom-0 -z-10 rounded-[3rem] bg-[radial-gradient(closest-side,color-mix(in_oklch,var(--foreground)_8%,transparent),transparent)]" />
              <AppPreview />
            </motion.div>
          </motion.div>
        </section>

        {/* Features */}
        <motion.section id="features" {...section} className="mx-auto max-w-6xl scroll-mt-14 px-4 py-20 md:px-6">
          <motion.h2 variants={fadeUp} className="text-center text-3xl font-semibold tracking-tight md:text-4xl">Everything a drive should do</motion.h2>
          <motion.p variants={fadeUp} className="mx-auto mt-3 max-w-lg text-center text-muted-foreground">Built like a real file manager, not a chat with attachments.</motion.p>
          <div className="mt-12 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURES.map(({ icon: Icon, title, text }) => (
              <motion.div key={title} variants={fadeUp} className="group rounded-2xl border bg-card p-5 shadow-card transition-[transform,box-shadow,border-color] duration-200 hover:-translate-y-0.5 hover:border-foreground/15 hover:shadow-lift">
                <span className="grid size-9 place-items-center rounded-lg border bg-background shadow-card transition-transform group-hover:scale-105"><Icon className="size-4" /></span>
                <h3 className="mt-4 font-medium">{title}</h3>
                <p className="mt-1.5 text-sm text-muted-foreground">{text}</p>
              </motion.div>
            ))}
          </div>
        </motion.section>

        {/* How it works */}
        <motion.section id="how" {...section} className="mx-auto max-w-6xl scroll-mt-14 px-4 py-20 md:px-6">
          <motion.h2 variants={fadeUp} className="text-center text-3xl font-semibold tracking-tight md:text-4xl">Up and running in three steps</motion.h2>
          <div className="mt-12 grid gap-3 md:grid-cols-3">
            {STEPS.map((s) => (
              <motion.div key={s.n} variants={fadeUp} className="rounded-2xl border bg-card p-6 shadow-card">
                <span className="font-mono text-sm text-muted-foreground">0{s.n}</span>
                <h3 className="mt-3 text-lg font-medium">{s.title}</h3>
                <p className="mt-1.5 text-sm text-muted-foreground">{s.text}</p>
              </motion.div>
            ))}
          </div>
        </motion.section>

        {/* Privacy */}
        <motion.section id="privacy" {...section} className="mx-auto max-w-6xl scroll-mt-14 px-4 py-20 md:px-6">
          <motion.div variants={fadeUp} className="relative overflow-hidden rounded-3xl border bg-card p-8 shadow-lift md:p-12">
            <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_60%_80%_at_100%_0%,color-mix(in_oklch,var(--foreground)_7%,transparent),transparent)]" />
            <div className="relative grid gap-10 md:grid-cols-2">
              <div>
                <h2 className="text-3xl font-semibold tracking-tight md:text-4xl">Only you can open your files</h2>
                <p className="mt-4 text-muted-foreground">Encryption happens on your device with a key locked by your password. Not Telegram, not your host, not us: nobody else can read what you store.</p>
              </div>
              <ul className="space-y-4 text-sm">
                {[
                  [Lock, "AES-256-GCM encryption in your browser, with thumbnails sealed inside each file."],
                  [Server, "No backend at all. Files travel straight between your browser and Telegram."],
                  [KeyRound, "Your session and API keys stay encrypted on your device (PBKDF2, 600,000 rounds)."],
                  [ShieldCheck, "No accounts, no analytics, no cookies. Revoke access any time in Telegram."],
                ].map(([Icon, text]) => {
                  const I = Icon as typeof Lock;
                  return (
                    <li key={text as string} className="flex gap-3">
                      <span className="grid size-7 shrink-0 place-items-center rounded-md border bg-background"><I className="size-3.5" /></span>
                      <span className="pt-1 text-muted-foreground">{text as string}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          </motion.div>
        </motion.section>

        {/* FAQ */}
        <motion.section id="faq" {...section} className="mx-auto max-w-3xl scroll-mt-14 px-4 py-20 md:px-6">
          <motion.h2 variants={fadeUp} className="text-center text-3xl font-semibold tracking-tight md:text-4xl">Questions</motion.h2>
          <div className="mt-10 space-y-2">
            {FAQ.map(([q, a]) => (
              <motion.details key={q} variants={fadeUp} className="group rounded-xl border bg-card px-5 py-4 shadow-card open:shadow-lift">
                <summary className="flex cursor-pointer list-none items-center justify-between font-medium">
                  {q}
                  <span className="text-muted-foreground transition-transform duration-200 group-open:rotate-45">+</span>
                </summary>
                <p className="mt-2 text-sm text-muted-foreground">{a}</p>
              </motion.details>
            ))}
          </div>
        </motion.section>

        {/* Final CTA */}
        <motion.section {...section} className="mx-auto max-w-6xl px-4 pt-10 pb-24 text-center md:px-6">
          <motion.h2 variants={fadeUp} className="text-3xl font-semibold tracking-tight md:text-5xl">Store everything. Keep it yours.</motion.h2>
          <motion.div variants={fadeUp} className="mt-8">
            <Button size="lg" onClick={connect}>Connect Telegram <ArrowRight /></Button>
          </motion.div>
        </motion.section>
      </main>

      <footer className="border-t">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-4 px-4 py-6 text-xs text-muted-foreground md:px-6">
          <span className="flex items-center gap-2"><Logo className="size-4" /> datstorage</span>
          <a href="#privacy" className="hover:text-foreground">Privacy</a>
          <span className="ml-auto">Your files. Your Telegram. No server.</span>
        </div>
      </footer>

      <DialogHost />
    </div>
  );
}
