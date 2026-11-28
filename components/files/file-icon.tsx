import { File, FileArchive, FileAudio, FileImage, FileText, FileVideo, FileSpreadsheet, Folder, type LucideIcon } from "lucide-react";
import { kindOf, extOf } from "@/lib/utils/filetype";
import { cn } from "@/lib/utils";
import type { FileKind } from "@/types";

const ICON: Record<FileKind, [LucideIcon, string]> = {
  image: [FileImage, "text-violet-500"],
  video: [FileVideo, "text-rose-500"],
  audio: [FileAudio, "text-amber-500"],
  pdf: [FileText, "text-red-500"],
  text: [FileText, "text-sky-500"],
  archive: [FileArchive, "text-yellow-600"],
  document: [FileSpreadsheet, "text-emerald-500"],
  other: [File, "text-muted-foreground"],
};

export function FileIcon({ name, mime, className }: { name: string; mime?: string; className?: string }) {
  const kind = kindOf(name, mime);
  const [Icon, color] = kind === "document" && /^docx?|odt|rtf|pages$/.test(extOf(name)) ? [FileText, "text-blue-500"] : ICON[kind];
  return <Icon className={cn("shrink-0", color, className)} strokeWidth={1.75} />;
}

export function FolderIcon({ className }: { className?: string }) {
  return <Folder className={cn("shrink-0 fill-brand/20 text-brand drop-shadow-[0_4px_12px_color-mix(in_oklch,var(--brand)_25%,transparent)]", className)} strokeWidth={1.75} />;
}
