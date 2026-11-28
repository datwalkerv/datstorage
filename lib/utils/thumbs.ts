import { kindOf } from "./filetype";

/** Kinds that get a picture thumbnail in the grid. */
export const THUMB_KINDS = new Set(["image", "video"]);
export const hasThumbKind = (name: string, mime?: string) => THUMB_KINDS.has(kindOf(name, mime));

const MAX = 320; // Telegram's limit for document thumbs (also ≤200 KB JPEG)

function toJpeg(src: CanvasImageSource, w: number, h: number): Promise<Blob | null> {
  const s = Math.min(1, MAX / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w * s));
  canvas.height = Math.max(1, Math.round(h * s));
  canvas.getContext("2d")!.drawImage(src, 0, 0, canvas.width, canvas.height);
  return new Promise((res) => canvas.toBlob((b) => res(b && b.size <= 200 * 1024 ? b : null), "image/jpeg", 0.8));
}

async function videoFrame(blob: Blob): Promise<Blob | null> {
  const url = URL.createObjectURL(blob);
  const v = document.createElement("video");
  v.muted = true;
  v.playsInline = true;
  v.preload = "auto";
  try {
    await new Promise<void>((res, rej) => {
      const t = setTimeout(() => rej(new Error("timeout")), 8000);
      v.onloadeddata = () => {
        v.currentTime = Math.min(1, (v.duration || 0) / 4); // skip black first frames
      };
      v.onseeked = () => (clearTimeout(t), res());
      v.onerror = () => (clearTimeout(t), rej(new Error("video")));
      v.src = url;
    });
    return await toJpeg(v, v.videoWidth, v.videoHeight);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Small JPEG (≤320px) of an image or a video's early frame; null if the browser can't decode it. */
export async function makeThumb(blob: Blob, name: string, mime?: string): Promise<Blob | null> {
  try {
    const kind = kindOf(name, mime);
    if (kind === "image") {
      const bmp = await createImageBitmap(blob);
      try {
        return await toJpeg(bmp, bmp.width, bmp.height);
      } finally {
        bmp.close();
      }
    }
    if (kind === "video") return await videoFrame(blob);
  } catch {
    // e.g. HEIC/RAW/unsupported codecs: the grid keeps the file icon
  }
  return null;
}
