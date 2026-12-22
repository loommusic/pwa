import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Pause, Play } from 'lucide-react';
import type { ApiLyrics, ApiTrack, VisualLyricsMode } from '../types';
import { type ExtractedPalette, useCoverPalette } from './FluidAurora';

interface VisualWord {
  text: string;
  startMs: number;
  endMs: number;
  lineIdx: number;
  syllables: Array<{ text: string; startMs: number; endMs: number }>;
}

const TUNNEL_Z_STEP = 3.2;
const TUNNEL_FOCAL = 2.5;

function flattenVisualWords(lyrics: ApiLyrics): VisualWord[] {
  const out: VisualWord[] = [];
  lyrics.syncedLines.forEach((line, lineIdx) => {
    if (line.isInstrumental) return;
    const lineEnd = line.endMs ?? line.startMs + 3000;

    if (line.words && line.words.length > 0) {
      line.words.forEach((w, wi) => {
        const trimmed = w.text.trim();
        if (!trimmed) return;
        const start = w.startMs;
        const nextStart = line.words![wi + 1]?.startMs ?? lineEnd;
        const end = w.endMs > w.startMs ? w.endMs : Math.max(nextStart, start + 220);
        const syls =
          w.syllables && w.syllables.length > 0
            ? w.syllables.map((s) => ({
                text: s.text,
                startMs: s.startMs,
                endMs: Math.max(s.endMs, s.startMs + 50),
              }))
            : [{ text: trimmed, startMs: start, endMs: end }];
        out.push({ text: trimmed, startMs: start, endMs: end, lineIdx, syllables: syls });
      });
    } else if (line.syllables && line.syllables.length > 0) {
      line.syllables.forEach((s, si) => {
        const trimmed = s.text.trim();
        if (!trimmed) return;
        const nextStart = line.syllables![si + 1]?.startMs ?? lineEnd;
        const end = s.endMs > s.startMs ? s.endMs : Math.max(nextStart, s.startMs + 220);
        out.push({
          text: trimmed,
          startMs: s.startMs,
          endMs: end,
          lineIdx,
          syllables: [{ text: trimmed, startMs: s.startMs, endMs: end }],
        });
      });
    } else if (line.text.trim()) {
      // Fallback: distribute words across line duration so Visual Lyrics works even on line-synced tracks
      const tokens = line.text.trim().split(/\s+/).filter(Boolean);
      const span = Math.max(400, lineEnd - line.startMs);
      const step = span / Math.max(1, tokens.length);
      tokens.forEach((tok, ti) => {
        const start = line.startMs + ti * step;
        const end = start + step;
        out.push({
          text: tok,
          startMs: start,
          endMs: end,
          lineIdx,
          syllables: [{ text: tok, startMs: start, endMs: end }],
        });
      });
    }
  });
  return out;
}

function wordWorldPos(idx: number): [number, number, number] {
  const wx = Math.sin(idx * 0.85) * 1.65 + Math.cos(idx * 1.93) * 0.55;
  const wy = Math.cos(idx * 0.62) * 0.95 - Math.sin(idx * 1.47) * 0.4;
  const wz = idx * TUNNEL_Z_STEP;
  return [wx, wy, wz];
}

function smoothstep(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

interface BookSpread {
  topLines: string[];
  centerLeft: string;
  centerRight: string;
  bottomLines: string[];
}

const BOOK_SPREADS: BookSpread[] = [
  {
    topLines: [
      'He walked along the wet avenue where sodium lamps painted thin',
      'ribbons of gold across the dark asphalt. Every doorway held the',
      'warm hum of late conversations drifting up from cellar kitchens,',
      'and somewhere beyond the viaduct a night train gathered speed',
      'toward the coast while paper leaves turned slowly in the gutter',
    ],
    centerLeft: 'quietly along the stone embankment he paused beneath the',
    centerRight: 'and listened to the steady rain falling across the rooftops.',
    bottomLines: [
      'In his coat pocket lay a folded timetable from the previous autumn,',
      'its ink smudged at the creases where his thumb had rested during',
      'the crossing. Nothing in the harbour looked the same after dusk,',
      'yet the iron bollards still smelled faintly of salt and wet rope',
      'as the ferry horn echoed once across the black channel waters.',
    ],
  },
  {
    topLines: [
      'The library smelled faintly of cedar drawers and old linen bindings',
      'stacked three deep along the gallery rail. A ladder rested on brass',
      'rollers beside the tall arched window overlooking the glasshouse,',
      'where condensation traced slow silver threads down each pane',
      'while the curator arranged stamped index cards in timber trays',
    ],
    centerLeft: 'resting behind glass cabinets preserved in silence among',
    centerRight: 'pages no one had opened since the long winter of the flood.',
    bottomLines: [
      'On the oak table lay a brass magnifying lens and a folded chart',
      'of the coastline marked with vermilion ink. Through the corridor',
      'came the muffled chime of the pendulum counting out the quarter',
      'hour, followed by soft floorboards as someone crossed the quiet',
      'reading room toward the iron spiral stair beneath the skylight.',
    ],
  },
  {
    topLines: [
      'At daybreak the fishermen sorted coiled nets along the granite',
      'steps while the lighthouse lamp still revolved against the grey',
      'horizon. Gulls wheeled low over the breakwater, their cries lost',
      'in the steady rush of surf against the outer pilings. A kettle',
      'sang inside the boathouse where tide tables hung on an iron nail',
    ],
    centerLeft: 'watching the pale lanterns drifting outward toward the',
    centerRight: 'before the morning wind rose across the quiet outer harbour.',
    bottomLines: [
      'Two skiffs pushed clear of the slipway, oars dipping cleanly into',
      'the glassy swell as the town behind them woke window by window.',
      'Smoke curled straight upward from the bakery near the quay, and',
      'across the channel the low headland emerged out of silver mist',
      'while the harbour bell tolled once for the departing mail boat.',
    ],
  },
  {
    topLines: [
      'She opened the cedar shutters to the cool mountain air and set',
      'her notebook beside the chipped enamel cup. Far below the terrace',
      'a ribbon of road wound through terraced olive groves toward the',
      'river bridge, where the first delivery van crawled like a beetle',
      'through pockets of white valley fog clinging to the dry stone',
    ],
    centerLeft: 'tracing the faded pencil margin notes written beside the',
    centerRight: 'until the first amber sunlight touched the plaster archway.',
    bottomLines: [
      'Somewhere in the courtyard a radio played an old string quartet',
      'through static, its cadence mingling with the clatter of wooden',
      'crates stacked beside the well. She turned another yellowed leaf',
      'and underlined a single sentence in graphite before closing the',
      'cover gently over the dried lavender stem pressed between pages.',
    ],
  },
];

interface Props {
  track: ApiTrack;
  lyrics: ApiLyrics | null;
  isPlaying: boolean;
  positionMs: number;
  initialMode?: VisualLyricsMode;
  onClose: () => void;
  onTogglePlay: () => void;
}

export const VisualLyricsOverlay: React.FC<Props> = ({
  track,
  lyrics,
  isPlaying,
  positionMs,
  initialMode = 'tunnel',
  onClose,
  onTogglePlay,
}) => {
  const [mode, setMode] = useState<VisualLyricsMode>(initialMode);
  const [closing, setClosing] = useState(false);
  const palette = useCoverPalette(track.coverUrl, track.id);
  const words = useMemo(() => (lyrics ? flattenVisualWords(lyrics) : []), [lyrics]);

  // Smooth 60fps interpolated playback position
  const anchorRef = useRef({ posMs: positionMs, wallMs: performance.now(), playing: isPlaying });
  useEffect(() => {
    anchorRef.current = { posMs: positionMs, wallMs: performance.now(), playing: isPlaying };
  }, [positionMs, isPlaying]);

  const [frameState, setFrameState] = useState({ effectiveMs: positionMs, timeSec: 0 });

  useEffect(() => {
    let rafId = 0;
    let timeSec = 0;
    let lastTs = performance.now();
    const offsetMs = lyrics?.offsetMs ?? 0;

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - lastTs) / 1000));
      lastTs = now;
      timeSec += dt;
      const a = anchorRef.current;
      const interpPos = a.playing ? a.posMs + (now - a.wallMs) : a.posMs;
      const effectiveMs = Math.max(0, interpPos - offsetMs);
      setFrameState({ effectiveMs, timeSec });
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [lyrics?.offsetMs]);

  const handleClose = () => {
    setClosing(true);
    window.setTimeout(onClose, 240);
  };

  const isLight = mode === 'book';

  return (
    <div className={`vl-overlay ${closing ? 'closing' : ''} ${isLight ? 'light-canvas' : 'dark-canvas'}`}>
      {mode === 'tunnel' ? (
        <TunnelCanvas
          words={words}
          effectiveMs={frameState.effectiveMs}
          timeSec={frameState.timeSec}
          palette={palette}
        />
      ) : (
        <BookCanvas
          words={words}
          effectiveMs={frameState.effectiveMs}
          timeSec={frameState.timeSec}
        />
      )}

      {/* Minimal Top Back Pill */}
      <div className="vl-topbar">
        <button
          type="button"
          className={`vl-back-pill ${isLight ? 'light' : 'dark'}`}
          onClick={handleClose}
        >
          <ChevronDown size={17} />
          <span>Back</span>
        </button>
      </div>

      {/* Floating Bottom HUD (matches Android VisualLyricsScreen 1:1) */}
      <div className="vl-hud-wrap">
        <div className={`vl-hud ${isLight ? 'light' : 'dark'}`}>
          {track.coverUrl ? (
            <img src={track.coverUrl} alt={track.title} className="vl-hud-cover" />
          ) : (
            <div className="vl-hud-cover cover-fallback">♪</div>
          )}
          <span className="vl-hud-title">{track.title}</span>
          <button
            type="button"
            className="vl-hud-play"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Pause' : 'Play'}
          >
            {isPlaying ? (
              <Pause size={14} fill="currentColor" />
            ) : (
              <Play size={14} fill="currentColor" style={{ marginLeft: 1 }} />
            )}
          </button>
          <div className="vl-hud-divider" />
          <div className="vl-hud-modes">
            <button
              type="button"
              className={`vl-mode-btn ${mode === 'tunnel' ? 'active' : ''}`}
              onClick={() => setMode('tunnel')}
            >
              Tunnel
            </button>
            <button
              type="button"
              className={`vl-mode-btn ${mode === 'book' ? 'active' : ''}`}
              onClick={() => setMode('book')}
            >
              Book
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

// ─── Mode 1: 3D TUNNEL (Fixed-World 3D Camera Fly-Through + 360° Perimeter Ambilight) ──

const TunnelCanvas: React.FC<{
  words: VisualWord[];
  effectiveMs: number;
  timeSec: number;
  palette: ExtractedPalette;
}> = ({ words, effectiveMs, timeSec, palette }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Find active word index
  let curIdx = -1;
  for (let i = 0; i < words.length; i++) {
    if (effectiveMs + 40 >= words[i].startMs) curIdx = i;
    else break;
  }
  const cur = Math.max(0, curIdx);

  // Compute 3D camera coordinates (exact match with Android TunnelVisualCanvas)
  let camX = 0;
  let camY = 0;
  let camZ = -TUNNEL_FOCAL;

  if (words.length > 0) {
    if (curIdx < 0) {
      const firstStart = Math.max(1, words[0].startMs);
      const approach = Math.max(0, Math.min(1, effectiveMs / firstStart));
      const [wx0, wy0, wz0] = wordWorldPos(0);
      camX = wx0;
      camY = wy0;
      camZ = wz0 - TUNNEL_FOCAL - (1 - smoothstep(approach)) * 6;
    } else {
      const wCur = words[cur];
      const [wxC, wyC, wzC] = wordWorldPos(cur);
      const ageMs = Math.max(0, effectiveMs - wCur.startMs);
      const transDur =
        cur > 0
          ? Math.min(260, Math.max(140, Math.min(320, wCur.startMs - words[cur - 1].startMs)))
          : 240;
      const arrive = Math.max(0, Math.min(1, ageMs / transDur));
      const ease = 1 - Math.pow(1 - arrive, 3);
      const [wxP, wyP, wzP] =
        cur > 0 ? wordWorldPos(cur - 1) : [wxC, wyC, wzC - TUNNEL_Z_STEP];
      const durMs = Math.max(180, wCur.endMs - wCur.startMs);
      const microDriftZ = Math.max(0, Math.min(1, ageMs / durMs)) * 0.28;
      camX = wxP + (wxC - wxP) * ease;
      camY = wyP + (wyC - wyP) * ease;
      camZ = wzP + (wzC - wzP) * ease - TUNNEL_FOCAL + microDriftZ;
    }
  }

  const hitPulse =
    curIdx >= 0 ? Math.exp(-(Math.max(0, effectiveMs - words[curIdx].startMs) / 1000) * 8) : 0;

  // Draw 360° Perimeter Ambilight + 3D Dust Motes + 3D Serif Words on crisp HiDPI Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
    }

    ctx.save();
    ctx.scale(dpr, dpr);

    // Pure obsidian tunnel void
    ctx.fillStyle = '#020204';
    ctx.fillRect(0, 0, w, h);

    const [c0, c1, c2, c3] = palette.accents;
    const rgba = (c: { r: number; g: number; b: number }, a: number) =>
      `rgba(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)}, ${a})`;
    const t = timeSec * 0.95;

    const wTop = 0.18 + 0.1 * (Math.sin(t * 0.72) * 0.5 + 0.5) + hitPulse * 0.06;
    const wRight = 0.24 + 0.12 * (Math.sin(t * 0.72 + 1.57) * 0.5 + 0.5) + hitPulse * 0.08;
    const wBot = 0.24 + 0.12 * (Math.sin(t * 0.72 + 3.14) * 0.5 + 0.5) + hitPulse * 0.08;
    const wLeft = 0.22 + 0.11 * (Math.sin(t * 0.72 + 4.71) * 0.5 + 0.5) + hitPulse * 0.07;

    const bandV = Math.max(58, Math.min(150, h * 0.11));
    const bandH = Math.max(54, Math.min(145, w * 0.11));

    // 4-edge linear ambilight glows
    const gTop = ctx.createLinearGradient(0, 0, 0, bandV);
    gTop.addColorStop(0, rgba(c0, wTop));
    gTop.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gTop;
    ctx.fillRect(0, 0, w, bandV);

    const gBot = ctx.createLinearGradient(0, h - bandV, 0, h);
    gBot.addColorStop(0, 'rgba(0,0,0,0)');
    gBot.addColorStop(1, rgba(c2, wBot));
    ctx.fillStyle = gBot;
    ctx.fillRect(0, h - bandV, w, bandV);

    const gLeft = ctx.createLinearGradient(0, 0, bandH, 0);
    gLeft.addColorStop(0, rgba(c3, wLeft));
    gLeft.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gLeft;
    ctx.fillRect(0, 0, bandH, h);

    const gRight = ctx.createLinearGradient(w - bandH, 0, w, 0);
    gRight.addColorStop(0, 'rgba(0,0,0,0)');
    gRight.addColorStop(1, rgba(c1, wRight));
    ctx.fillStyle = gRight;
    ctx.fillRect(w - bandH, 0, bandH, h);

    // 8 gliding analytical radial border waves hugging ONLY the outer rim
    const rV = Math.max(90, Math.min(190, h * 0.18));
    const rH = Math.max(85, Math.min(185, w * 0.2));
    const waves: Array<[number, number, number, typeof c0, number]> = [
      [w * (0.28 + 0.2 * Math.sin(t * 0.52)), 0, rV, c0, 0.42],
      [w * (0.72 + 0.19 * Math.cos(t * 0.46 + 2.1)), 0, rV, c1, 0.38],
      [w * (0.3 + 0.2 * Math.cos(t * 0.48 + 1.4)), h, rV, c2, 0.46],
      [w * (0.7 + 0.2 * Math.sin(t * 0.54 + 3.6)), h, rV, c3, 0.44],
      [0, h * (0.28 + 0.2 * Math.sin(t * 0.44 + 0.9)), rH, c3, 0.44],
      [0, h * (0.74 + 0.18 * Math.cos(t * 0.5 + 3.1)), rH, c0, 0.4],
      [w, h * (0.3 + 0.2 * Math.cos(t * 0.47 + 2.5)), rH, c1, 0.46],
      [w, h * (0.72 + 0.19 * Math.sin(t * 0.43 + 4.8)), rH, c2, 0.42],
    ];
    for (const [cx, cy, rad, col, alpha] of waves) {
      const gr = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
      gr.addColorStop(0, rgba(col, alpha));
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = gr;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.fill();
    }

    // 3D Fixed-World Dust Motes projected through the exact same camera
    const camCell = Math.floor(camZ / 2.2);
    for (let step = camCell + 1; step <= camCell + 12; step++) {
      for (let sub = 0; sub <= 1; sub++) {
        const seed = step * 3.17 + sub * 19.4;
        const pxW = Math.sin(seed) * 5.2;
        const pyW = Math.cos(seed * 1.73) * 3.8;
        const pzW = step * 2.2 + sub * 1.1;
        const dz = pzW - camZ;
        if (dz <= 0.6) continue;
        const persp = TUNNEL_FOCAL / dz;
        const sx = w * 0.5 + (pxW - camX) * persp * (w * 0.16);
        const sy = h * 0.5 + (pyW - camY) * persp * (h * 0.16);
        if (sx < -10 || sx > w + 10 || sy < -10 || sy > h + 10) continue;
        const sz = Math.max(1.5, Math.min(5.5, 2.8 * persp));
        const op =
          Math.max(0, Math.min(0.34, TUNNEL_FOCAL / dz)) *
          Math.max(0, Math.min(1, (dz - 0.6) / 1.4));
        ctx.fillStyle = `rgba(255, 255, 255, ${op})`;
        ctx.beginPath();
        ctx.arc(sx, sy, sz * 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (words.length === 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.4)';
      ctx.font = '700 28px Georgia, "Times New Roman", serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('•  •  •', w * 0.5, h * 0.5);
      ctx.restore();
      return;
    }

    // Fixed-world 3D words projected back-to-front (Painter's algorithm)
    const scale = Math.max(0.75, Math.min(1.45, Math.min(w / 420, h / 780)));
    const startI = Math.max(0, cur - 1);
    const endI = Math.min(words.length - 1, cur + 6);
    const projected: Array<{
      dz: number;
      idx: number;
      sx: number;
      sy: number;
      fontPx: number;
      alpha: number;
    }> = [];

    for (let idx = startI; idx <= endI; idx++) {
      const [wx, wy, wz] = wordWorldPos(idx);
      const dz = wz - camZ;
      if (dz <= 0.35 || dz > TUNNEL_Z_STEP * 7.2) continue;
      const persp = TUNNEL_FOCAL / dz;
      const sx = w * 0.5 + (wx - camX) * persp * (w * 0.18);
      const sy = h * 0.5 + (wy - camY) * persp * (h * 0.16);
      const charCount = Math.max(1, words[idx].text.length);
      const fitScale = Math.max(0.38, Math.min(1.0, 7.5 / charCount));
      const fontPx = Math.max(11, Math.min(82, 54 * scale * persp * fitScale));
      const isActive = idx === curIdx;
      let op: number;
      if (!isActive && dz < 2.35) {
        op = Math.pow(Math.max(0, Math.min(1, (dz - 1.55) / 0.8)), 2) * 0.45;
      } else if (isActive) {
        op = 1;
      } else {
        op = Math.max(0, Math.min(0.85, Math.pow(TUNNEL_FOCAL / dz, 1.65)));
      }
      if (op >= 0.02) {
        projected.push({ dz, idx, sx, sy, fontPx, alpha: op });
      }
    }

    projected.sort((a, b) => b.dz - a.dz);

    ctx.textBaseline = 'middle';
    for (const p of projected) {
      const word = words[p.idx];
      const isActive = p.idx === curIdx;
      ctx.font = `${isActive ? 700 : 400} ${p.fontPx}px Georgia, "Times New Roman", serif`;

      // Auto-fit to max 86% of viewport width so long words never clip
      const fullW = ctx.measureText(word.text).width;
      const maxW = w * 0.86;
      const drawFontPx = fullW > maxW ? p.fontPx * (maxW / fullW) : p.fontPx;
      if (drawFontPx !== p.fontPx) {
        ctx.font = `${isActive ? 700 : 400} ${drawFontPx}px Georgia, "Times New Roman", serif`;
      }

      if (isActive && word.syllables.length > 1) {
        const totalW = ctx.measureText(word.text).width;
        let cursorX = p.sx - totalW * 0.5;
        ctx.textAlign = 'left';
        for (const syl of word.syllables) {
          const lit = effectiveMs + 30 >= syl.startMs;
          ctx.fillStyle = lit
            ? `rgba(255, 255, 255, ${p.alpha})`
            : `rgba(255, 255, 255, ${p.alpha * 0.48})`;
          ctx.fillText(syl.text, cursorX, p.sy);
          cursorX += ctx.measureText(syl.text).width;
        }
      } else {
        ctx.textAlign = 'center';
        ctx.fillStyle = isActive
          ? `rgba(255, 255, 255, ${p.alpha})`
          : `rgba(216, 218, 232, ${p.alpha * 0.8})`;
        ctx.fillText(word.text, p.sx, p.sy);
      }
    }

    ctx.restore();
  }, [words, effectiveMs, timeSec, palette, camX, camY, camZ, cur, curIdx, hitPulse]);

  return <canvas ref={canvasRef} className="vl-tunnel-canvas" />;
};

// ─── Mode 2: VINTAGE BOOK (105ms Stop-Motion Novel Flip + Yellow Stabilo Highlighter) ───

const BookCanvas: React.FC<{
  words: VisualWord[];
  effectiveMs: number;
  timeSec: number;
}> = ({ words, effectiveMs, timeSec }) => {
  let curIdx = -1;
  for (let i = 0; i < words.length; i++) {
    if (effectiveMs + 40 >= words[i].startMs) curIdx = i;
    else break;
  }

  const activeWord = curIdx >= 0 ? words[curIdx].text : words[0]?.text || '• • •';
  // Rapid stop-motion page spread flip every 105ms
  const spreadIdx = Math.floor(timeSec / 0.105) % BOOK_SPREADS.length;
  const spread = BOOK_SPREADS[spreadIdx];

  // Auto-shrink long words cleanly so they never wrap or clip on mobile
  const wordLen = activeWord.length;
  const focusSizePx =
    wordLen <= 7 ? 38 : wordLen <= 11 ? 32 : wordLen <= 15 ? 26 : Math.max(19, Math.floor(340 / wordLen));

  return (
    <div
      className="vl-book-stage"
      style={{ backgroundImage: 'url(./images/book-paper.jpg)' }}
    >
      <div className="vl-book-vignette" />
      <div className="vl-book-page">
        <div className="vl-book-block">
          {spread.topLines.map((line, i) => (
            <div key={i} className="vl-book-line">
              {line}
            </div>
          ))}
        </div>

        <div className="vl-book-center-row">
          <span className="vl-book-context-inline left">{spread.centerLeft}</span>
          <span className="vl-book-highlight-wrap" style={{ fontSize: `${focusSizePx}px` }}>
            <span className="vl-book-highlighter-stroke" aria-hidden="true" />
            <span className="vl-book-focus-word">{activeWord}</span>
          </span>
          <span className="vl-book-context-inline right">{spread.centerRight}</span>
        </div>

        <div className="vl-book-block">
          {spread.bottomLines.map((line, i) => (
            <div key={i} className="vl-book-line">
              {line}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
