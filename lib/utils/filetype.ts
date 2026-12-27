import type { FileKind } from "@/types";

const EXT: Record<string, FileKind> = {};
const add = (kind: FileKind, exts: string) => exts.split(" ").forEach((e) => (EXT[e] = kind));
add("image", "png jpg jpeg gif webp avif bmp svg ico heic");
add("video", "mp4 webm mov mkv avi m4v ogv");
add("audio", "mp3 wav ogg oga m4a flac aac opus");
add("pdf", "pdf");
add("text", "txt md json csv tsv log xml yml yaml ini toml js ts tsx jsx css html py rs go java c h cpp sh sql");
add("archive", "zip rar 7z tar gz bz2 xz");
add("document", "doc docx xls xlsx ppt pptx odt ods odp rtf pages numbers key");

export function extOf(name: string): string {
  const i = name.lastIndexOf(".");
  return i > 0 ? name.slice(i + 1).toLowerCase() : "";
}

export function kindOf(name: string, mime = ""): FileKind {
  const byExt = EXT[extOf(name)];
  if (byExt) return byExt;
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("video/")) return "video";
  if (mime.startsWith("audio/")) return "audio";
  if (mime === "application/pdf") return "pdf";
  if (mime.startsWith("text/")) return "text";
  return "other";
}

/** macOS AppleDouble sidecar ("._photo.jpg"): Finder metadata, not user content. */
export const isAppleDouble = (name: string) => name.startsWith("._");

/** Kinds the preview panel can render in-browser. Video/audio depend on codec support. */
export const PREVIEWABLE: FileKind[] = ["image", "video", "audio", "pdf", "text"];
