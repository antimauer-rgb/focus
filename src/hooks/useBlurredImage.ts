import { useEffect, useState } from "react";

const cache = new Map<string, string>();

/**
 * Blurs an image ONCE on a small canvas and returns a data URL.
 * A live CSS `filter: blur()` on a full-window image is re-rasterised by the GPU on every
 * repaint, which is what made Focus stutter on 8 GB machines — this costs ~10 ms one time.
 */
export function useBlurredImage(src: string, blur: number) {
  const key = `${src}|${blur}`;
  const [url, setUrl] = useState<string | null>(cache.get(key) ?? null);

  useEffect(() => {
    if (cache.has(key)) {
      setUrl(cache.get(key)!);
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      if (cancelled) return;
      try {
        const w = 480;
        const h = Math.round((img.naturalHeight / img.naturalWidth) * w) || 300;
        const c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        const ctx = c.getContext("2d")!;
        const px = Math.max(0, (blur * w) / 1400);
        ctx.filter = `blur(${px}px) saturate(1.25)`;
        // draw oversized so blurred edges don't fade to transparent
        const pad = px * 3;
        ctx.drawImage(img, -pad, -pad, w + pad * 2, h + pad * 2);
        const out = c.toDataURL("image/jpeg", 0.82);
        cache.set(key, out);
        setUrl(out);
      } catch {
        setUrl(src);
      }
    };
    img.onerror = () => !cancelled && setUrl(null);
    img.src = src;
    return () => {
      cancelled = true;
    };
  }, [key, src, blur]);

  return url;
}
