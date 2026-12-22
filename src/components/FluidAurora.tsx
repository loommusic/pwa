import React, { useEffect, useRef, useState } from 'react';

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export interface ExtractedPalette {
  base: RgbColor;
  accents: [RgbColor, RgbColor, RgbColor, RgbColor];
}

const DEFAULT_PALETTE: ExtractedPalette = {
  base: { r: 12, g: 11, b: 18 },
  accents: [
    { r: 238, g: 125, b: 82 },
    { r: 123, g: 97, b: 255 },
    { r: 58, g: 134, b: 255 },
    { r: 224, g: 122, b: 95 },
  ],
};

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      default:
        h = (rn - gn) / d + 4;
        break;
    }
    h /= 6;
  }
  return [h, s, l];
}

function hslToRgb(h: number, s: number, l: number): RgbColor {
  if (s === 0) {
    const v = Math.round(l * 255);
    return { r: v, g: v, b: v };
  }
  const hue2rgb = (p: number, q: number, t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return {
    r: Math.round(hue2rgb(p, q, h + 1 / 3) * 255),
    g: Math.round(hue2rgb(p, q, h) * 255),
    b: Math.round(hue2rgb(p, q, h - 1 / 3) * 255),
  };
}

function boostAccent(c: RgbColor): RgbColor {
  const [h, s, l] = rgbToHsl(c.r, c.g, c.b);
  const ns = Math.min(0.92, Math.max(0.45, s * 1.25));
  const nl = Math.min(0.62, Math.max(0.32, l));
  return hslToRgb(h, ns, nl);
}

function hashSeedPalette(seedStr: string): ExtractedPalette {
  let h = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const baseHue = ((h >>> 0) % 360) / 360;
  return {
    base: hslToRgb(baseHue, 0.35, 0.06),
    accents: [
      hslToRgb(baseHue, 0.72, 0.48),
      hslToRgb((baseHue + 0.14) % 1, 0.68, 0.44),
      hslToRgb((baseHue + 0.52) % 1, 0.65, 0.42),
      hslToRgb((baseHue + 0.82) % 1, 0.70, 0.46),
    ],
  };
}

const paletteCache = new Map<string, ExtractedPalette>();

export function useCoverPalette(coverUrl?: string | null, seedKey?: string): ExtractedPalette {
  const [palette, setPalette] = useState<ExtractedPalette>(() => {
    if (coverUrl && paletteCache.has(coverUrl)) {
      return paletteCache.get(coverUrl)!;
    }
    return seedKey ? hashSeedPalette(seedKey) : DEFAULT_PALETTE;
  });

  useEffect(() => {
    if (!coverUrl) {
      setPalette(seedKey ? hashSeedPalette(seedKey) : DEFAULT_PALETTE);
      return;
    }
    const cached = paletteCache.get(coverUrl);
    if (cached) {
      setPalette(cached);
      return;
    }

    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled) return;
      try {
        const size = 24;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, size, size);
        const data = ctx.getImageData(0, 0, size, size).data;

        const quadrants: Array<{ r: number; g: number; b: number; w: number }> = [
          { r: 0, g: 0, b: 0, w: 0 },
          { r: 0, g: 0, b: 0, w: 0 },
          { r: 0, g: 0, b: 0, w: 0 },
          { r: 0, g: 0, b: 0, w: 0 },
        ];

        for (let y = 0; y < size; y++) {
          for (let x = 0; x < size; x++) {
            const idx = (y * size + x) * 4;
            const r = data[idx];
            const g = data[idx + 1];
            const b = data[idx + 2];
            const [, s, l] = rgbToHsl(r, g, b);
            const weight = 0.25 + s * 2.2 + (l > 0.12 && l < 0.88 ? 0.8 : 0.1);
            const q = (y >= size / 2 ? 2 : 0) + (x >= size / 2 ? 1 : 0);
            quadrants[q].r += r * weight;
            quadrants[q].g += g * weight;
            quadrants[q].b += b * weight;
            quadrants[q].w += weight;
          }
        }

        const accents = quadrants.map((q) =>
          boostAccent({
            r: Math.round(q.r / Math.max(1, q.w)),
            g: Math.round(q.g / Math.max(1, q.w)),
            b: Math.round(q.b / Math.max(1, q.w)),
          })
        ) as [RgbColor, RgbColor, RgbColor, RgbColor];

        const [h0] = rgbToHsl(accents[0].r, accents[0].g, accents[0].b);
        const extracted: ExtractedPalette = {
          base: hslToRgb(h0, 0.35, 0.06),
          accents,
        };
        paletteCache.set(coverUrl, extracted);
        if (!cancelled) setPalette(extracted);
      } catch {
        // CORS-tainted image fallback: deterministic vibrant palette from track seed
        const fallback = hashSeedPalette(seedKey || coverUrl);
        paletteCache.set(coverUrl, fallback);
        if (!cancelled) setPalette(fallback);
      }
    };
    img.onerror = () => {
      if (!cancelled) {
        setPalette(hashSeedPalette(seedKey || coverUrl));
      }
    };
    img.src = coverUrl;

    return () => {
      cancelled = true;
    };
  }, [coverUrl, seedKey]);

  return palette;
}

function rgba(c: RgbColor, a: number): string {
  return `rgba(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)}, ${a})`;
}

function lerpRgb(a: RgbColor, b: RgbColor, t: number): RgbColor {
  return {
    r: a.r + (b.r - a.r) * t,
    g: a.g + (b.g - a.g) * t,
    b: a.b + (b.b - a.b) * t,
  };
}

export const FluidAurora: React.FC<{
  palette: ExtractedPalette;
  coverUrl?: string | null;
}> = ({ palette, coverUrl }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const targetRef = useRef<ExtractedPalette>(palette);
  const currentRef = useRef<ExtractedPalette>(palette);

  useEffect(() => {
    targetRef.current = palette;
  }, [palette]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let timeSec = 0;
    let lastTs = performance.now();

    const resize = () => {
      // Half-resolution canvas is buttery 60fps & ultra-soft like native GPU blur
      const w = Math.max(240, Math.floor(window.innerWidth * 0.5));
      const h = Math.max(360, Math.floor(window.innerHeight * 0.5));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
    };
    resize();
    window.addEventListener('resize', resize);

    const draw = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - lastTs) / 1000));
      lastTs = now;
      timeSec += dt;

      // Smoothly cross-fade palette on track switch
      const cur = currentRef.current;
      const tgt = targetRef.current;
      const blend = Math.min(1, dt * 3.5);
      currentRef.current = {
        base: lerpRgb(cur.base, tgt.base, blend),
        accents: [
          lerpRgb(cur.accents[0], tgt.accents[0], blend),
          lerpRgb(cur.accents[1], tgt.accents[1], blend),
          lerpRgb(cur.accents[2], tgt.accents[2], blend),
          lerpRgb(cur.accents[3], tgt.accents[3], blend),
        ],
      };

      const w = canvas.width;
      const h = canvas.height;
      const maxD = Math.max(w, h);
      const pal = currentRef.current;

      ctx.fillStyle = rgba(pal.base, 1);
      ctx.fillRect(0, 0, w, h);

      // Exact orb trajectories matching Android FluidAuroraBackdrop
      const orbs: Array<[number, number, number, RgbColor, number]> = [
        [
          w * (0.25 + 0.22 * Math.sin(timeSec * 0.38)),
          h * (0.22 + 0.16 * Math.cos(timeSec * 0.31)),
          maxD * 0.72,
          pal.accents[0],
          0.62,
        ],
        [
          w * (0.78 + 0.20 * Math.cos(timeSec * 0.34 + 1.4)),
          h * (0.34 + 0.20 * Math.sin(timeSec * 0.28 + 0.8)),
          maxD * 0.68,
          pal.accents[1],
          0.54,
        ],
        [
          w * (0.32 + 0.24 * Math.cos(timeSec * 0.29 + 2.6)),
          h * (0.76 + 0.16 * Math.sin(timeSec * 0.36 + 1.9)),
          maxD * 0.74,
          pal.accents[2],
          0.52,
        ],
        [
          w * (0.76 + 0.18 * Math.sin(timeSec * 0.42 + 3.8)),
          h * (0.78 + 0.15 * Math.cos(timeSec * 0.33 + 2.1)),
          maxD * 0.66,
          pal.accents[3],
          0.50,
        ],
      ];

      for (const [cx, cy, rad, col, alpha] of orbs) {
        const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
        grad.addColorStop(0, rgba(col, alpha));
        grad.addColorStop(0.5, rgba(col, alpha * 0.36));
        grad.addColorStop(1, rgba(col, 0));
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, cy, rad, 0, Math.PI * 2);
        ctx.fill();
      }

      // Subtle legibility veil
      const veil = ctx.createLinearGradient(0, 0, 0, h);
      veil.addColorStop(0, 'rgba(5, 4, 8, 0.18)');
      veil.addColorStop(1, 'rgba(5, 4, 8, 0.38)');
      ctx.fillStyle = veil;
      ctx.fillRect(0, 0, w, h);

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <div className="fluid-aurora-wrap" aria-hidden="true">
      {coverUrl && (
        <div
          className="fluid-aurora-cover-blur"
          style={{ backgroundImage: `url(${coverUrl})` }}
        />
      )}
      <canvas ref={canvasRef} className="fluid-aurora-canvas" />
    </div>
  );
};
