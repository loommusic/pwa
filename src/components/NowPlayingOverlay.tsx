import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  Flag,
  Heart,
  Laptop2,
  ListMusic,
  Mic2,
  Pause,
  Play,
  Repeat,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
} from 'lucide-react';
import type { ApiLyrics, ApiTrack, SyncedLyricLine } from '../types';
import { FluidAurora, useCoverPalette } from './FluidAurora';

interface Props {
  track: ApiTrack;
  isPlaying: boolean;
  isLoading: boolean;
  positionMs: number;
  durationMs: number;
  shuffle: boolean;
  repeat: boolean;
  isLiked: boolean;
  hasActiveFx: boolean;
  queueCount: number;
  lyrics: ApiLyrics | null;
  lyricsLoading: boolean;
  remoteDeviceName: string | null;
  onClose: () => void;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrev: () => void;
  onSeek: (ms: number) => void;
  onToggleShuffle: () => void;
  onToggleRepeat: () => void;
  onToggleLike: () => void;
  onArtistClick: (artist: string) => void;
  onOpenQueue: () => void;
  onOpenStudio: () => void;
  onOpenConnect: () => void;
  onReportWrongAudio: () => void;
}

function fmt(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, '0')}`;
}

export const NowPlayingOverlay: React.FC<Props> = ({
  track,
  isPlaying,
  isLoading,
  positionMs,
  durationMs,
  shuffle,
  repeat,
  isLiked,
  hasActiveFx,
  queueCount,
  lyrics,
  lyricsLoading,
  remoteDeviceName,
  onClose,
  onTogglePlay,
  onNext,
  onPrev,
  onSeek,
  onToggleShuffle,
  onToggleRepeat,
  onToggleLike,
  onArtistClick,
  onOpenQueue,
  onOpenStudio,
  onOpenConnect,
  onReportWrongAudio,
}) => {
  const [showLyrics, setShowLyrics] = useState(false);
  const [closing, setClosing] = useState(false);
  const palette = useCoverPalette(track.coverUrl, track.id);

  // Smooth 60fps interpolated position for fluid syllable & line sweep
  const anchorRef = useRef({ posMs: positionMs, wallMs: performance.now(), playing: isPlaying });
  useEffect(() => {
    anchorRef.current = { posMs: positionMs, wallMs: performance.now(), playing: isPlaying };
  }, [positionMs, isPlaying]);

  const [smoothPosMs, setSmoothPosMs] = useState(positionMs);

  useEffect(() => {
    if (!showLyrics) {
      setSmoothPosMs(positionMs);
      return;
    }
    let rafId = 0;
    const tick = (now: number) => {
      const a = anchorRef.current;
      const next = a.playing ? a.posMs + (now - a.wallMs) : a.posMs;
      setSmoothPosMs(next);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [showLyrics, positionMs]);

  // Custom Studio Seekbar pointer state
  const seekbarRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [dragFraction, setDragFraction] = useState(0);

  const totalDur = Math.max(durationMs || track.durationMs || 1, 1);
  const currentFraction = dragging
    ? dragFraction
    : Math.max(0, Math.min(1, positionMs / totalDur));

  const calcFraction = (clientX: number) => {
    const el = seekbarRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    return Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
  };

  const handleClose = () => {
    setClosing(true);
    window.setTimeout(onClose, 260);
  };

  const artists = track.artists.length > 0 ? track.artists : ['Unknown artist'];

  return (
    <div className={`np-overlay ${closing ? 'closing' : ''}`}>
      {/* Living 60fps Fluid Aurora Canvas Backdrop */}
      <FluidAurora palette={palette} coverUrl={track.coverUrl} />

      <div className="np-inner">
        {/* Top Bar (matches Android NowPlayingLyricsScreen 1:1) */}
        <div className="np-topbar">
          <button type="button" className="np-back-pill" onClick={handleClose} aria-label="Back">
            <ChevronDown size={18} />
            <span>Back</span>
          </button>

          <div className="np-top-actions">
            <button
              type="button"
              className={`np-glass-sq ${showLyrics ? 'accent' : ''}`}
              onClick={() => setShowLyrics((v) => !v)}
              aria-label="Toggle Lyrics"
              title="Lyrics"
            >
              <Mic2 size={18} />
            </button>
            <button
              type="button"
              className={`np-glass-sq ${hasActiveFx ? 'accent' : ''}`}
              onClick={onOpenStudio}
              aria-label="Studio Tools"
              title="Studio Tools"
            >
              <SlidersHorizontal size={18} />
            </button>
            <button
              type="button"
              className="np-glass-sq"
              onClick={onReportWrongAudio}
              aria-label="Report Wrong Audio"
              title="Report Wrong Audio"
            >
              <Flag size={16} />
            </button>
          </div>
        </div>

        {/* Main Stage: Cover Art OR Classic Synced Lyrics */}
        <div className="np-stage">
          {!showLyrics ? (
            <div className="np-cover-stage" key="cover-stage">
              <div className={`np-cover-art ${isPlaying ? 'playing' : 'paused'}`}>
                {track.coverUrl ? (
                  <img src={track.coverUrl} alt={track.title} />
                ) : (
                  <div className="cover-fallback large">♪</div>
                )}
              </div>

              <div className="np-meta-row">
                <div className="np-meta-text">
                  <div className="np-title">{track.title}</div>
                  <div className="np-artist">
                    {artists.map((art, idx) => (
                      <React.Fragment key={`${art}-${idx}`}>
                        {idx > 0 && ', '}
                        <span
                          className={art !== 'Unknown artist' ? 'np-artist-link' : undefined}
                          onClick={() => {
                            if (art !== 'Unknown artist') onArtistClick(art);
                          }}
                        >
                          {art}
                        </span>
                      </React.Fragment>
                    ))}
                  </div>
                </div>
                <button
                  type="button"
                  className={`np-like-btn ${isLiked ? 'liked' : ''}`}
                  onClick={onToggleLike}
                  aria-label={isLiked ? 'Unlike' : 'Like'}
                >
                  <Heart size={24} fill={isLiked ? 'currentColor' : 'none'} />
                </button>
              </div>
            </div>
          ) : (
            <ClassicLyricsPane
              key="lyrics-stage"
              lyrics={lyrics}
              lyricsLoading={lyricsLoading}
              effectiveMs={Math.max(0, smoothPosMs - (lyrics?.offsetMs ?? 0))}
              onSeek={onSeek}
            />
          )}
        </div>

        {/* Custom Loom Studio Seekbar (smooth pill track + glowing circular thumb) */}
        <div className="np-scrubber-wrap">
          <div
            ref={seekbarRef}
            className={`np-studio-seekbar ${dragging ? 'dragging' : ''}`}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              const f = calcFraction(e.clientX);
              setDragging(true);
              setDragFraction(f);
            }}
            onPointerMove={(e) => {
              if (!dragging) return;
              setDragFraction(calcFraction(e.clientX));
            }}
            onPointerUp={(e) => {
              if (!dragging) return;
              const f = calcFraction(e.clientX);
              setDragging(false);
              onSeek(Math.round(f * totalDur));
            }}
            onPointerCancel={() => setDragging(false)}
          >
            <div className="np-seek-track">
              <div
                className="np-seek-fill"
                style={{ width: `${currentFraction * 100}%` }}
              />
            </div>
            <div
              className="np-seek-thumb"
              style={{ left: `${currentFraction * 100}%` }}
            />
          </div>
          <div className="np-times">
            <span>{fmt(dragging ? dragFraction * totalDur : positionMs)}</span>
            <span>{fmt(totalDur)}</span>
          </div>
        </div>

        {/* Transport Controls */}
        <div className="np-controls">
          <button
            type="button"
            className={`np-ctrl-btn ${shuffle ? 'accent-on' : ''}`}
            onClick={onToggleShuffle}
            aria-label="Shuffle"
          >
            <Shuffle size={21} />
          </button>
          <button
            type="button"
            className="np-ctrl-btn"
            onClick={onPrev}
            aria-label="Previous"
          >
            <SkipBack size={30} fill="currentColor" />
          </button>
          <button
            type="button"
            className="np-play-btn"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Pause' : 'Play'}
          >
            {isLoading ? (
              <span className="np-spinner" />
            ) : isPlaying ? (
              <Pause size={29} fill="currentColor" />
            ) : (
              <Play size={29} fill="currentColor" style={{ marginLeft: 3 }} />
            )}
          </button>
          <button
            type="button"
            className="np-ctrl-btn"
            onClick={onNext}
            aria-label="Next"
          >
            <SkipForward size={30} fill="currentColor" />
          </button>
          <button
            type="button"
            className={`np-ctrl-btn ${repeat ? 'accent-on' : ''}`}
            onClick={onToggleRepeat}
            aria-label="Repeat"
          >
            <Repeat size={21} />
          </button>
        </div>

        {/* Bottom Utility Row: Tools • Devices • Queue (matches Android 1:1) */}
        <div className="np-utility-row">
          <button type="button" className="np-util-pill" onClick={onOpenStudio}>
            <SlidersHorizontal size={15} />
            <span>Tools</span>
          </button>
          <button
            type="button"
            className={`np-util-pill ${remoteDeviceName ? 'accent' : ''}`}
            onClick={onOpenConnect}
          >
            <Laptop2 size={15} />
            <span>{remoteDeviceName ? remoteDeviceName.split(' •')[0] : 'Devices'}</span>
          </button>
          <button type="button" className="np-util-pill" onClick={onOpenQueue}>
            <ListMusic size={15} />
            <span>Queue ({queueCount})</span>
          </button>
        </div>
      </div>
    </div>
  );
};

// ─── Classic Synced Lyrics Pane (Centered + 60fps Word/Syllable Progressive Sweep) ───

const ClassicLyricsPane: React.FC<{
  lyrics: ApiLyrics | null;
  lyricsLoading: boolean;
  effectiveMs: number;
  onSeek: (ms: number) => void;
}> = ({ lyrics, lyricsLoading, effectiveMs, onSeek }) => {
  const activeRef = useRef<HTMLButtonElement | null>(null);
  const syncedLines = useMemo(() => lyrics?.syncedLines ?? [], [lyrics]);

  const activeIdx = useMemo(() => {
    if (!syncedLines.length) return -1;
    let idx = 0;
    for (let i = 0; i < syncedLines.length; i++) {
      if (effectiveMs + 80 >= syncedLines[i].startMs) idx = i;
      else break;
    }
    return idx;
  }, [syncedLines, effectiveMs]);

  useEffect(() => {
    if (activeRef.current) {
      activeRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeIdx]);

  if (lyricsLoading) {
    return (
      <div className="np-lyrics-empty-wrap">
        <span className="np-spinner light" />
      </div>
    );
  }

  if (!lyrics || (syncedLines.length === 0 && !lyrics.plainText)) {
    return (
      <div className="np-lyrics-empty-wrap">
        <p className="np-lyrics-empty">No lyrics available for this track.</p>
      </div>
    );
  }

  if (syncedLines.length === 0 && lyrics.plainText) {
    return (
      <div className="np-lyrics-scroll">
        <div className="np-plain-lyrics">{lyrics.plainText}</div>
      </div>
    );
  }

  return (
    <div className="np-lyrics-scroll">
      {syncedLines.map((line, i) => {
        const isActive = i === activeIdx;
        const isPast = i < activeIdx;
        const nextLineStart = syncedLines[i + 1]?.startMs ?? line.startMs + 4000;
        const dist = Math.abs(i - activeIdx);

        return (
          <button
            key={`${line.startMs}-${i}`}
            ref={isActive ? activeRef : null}
            type="button"
            className={`lyric-line ${isActive ? 'active' : isPast ? 'past' : 'upcoming'} ${dist >= 3 ? 'far' : ''}`}
            onClick={() => onSeek(line.startMs)}
          >
            {line.isInstrumental ? (
              <span className="lyric-dots">• • •</span>
            ) : (
              <LyricLineContent
                line={line}
                nextLineStart={nextLineStart}
                effectiveMs={effectiveMs}
                isActive={isActive}
                isPast={isPast}
              />
            )}
          </button>
        );
      })}
    </div>
  );
};

const LyricLineContent: React.FC<{
  line: SyncedLyricLine;
  nextLineStart: number;
  effectiveMs: number;
  isActive: boolean;
  isPast: boolean;
}> = ({ line, nextLineStart, effectiveMs, isActive, isPast }) => {
  if (!isActive) {
    return <span style={{ color: isPast ? 'rgba(255,255,255,0.40)' : 'rgba(255,255,255,0.34)' }}>{line.text}</span>;
  }

  // Case 1: Rich word + syllable timestamps (matches Android buildLineAnnotatedString)
  if (line.words && line.words.length > 0) {
    return (
      <>
        {line.words.map((word, wi) => (
          <React.Fragment key={wi}>
            {wi > 0 && ' '}
            {word.syllables && word.syllables.length > 0 ? (
              word.syllables.map((syl, si) => {
                const dur = Math.max(60, syl.endMs - syl.startMs);
                const p = Math.max(0, Math.min(1, (effectiveMs - syl.startMs) / dur));
                const alpha = 0.36 + 0.64 * p;
                return (
                  <span key={si} style={{ color: `rgba(255,255,255,${alpha.toFixed(3)})` }}>
                    {syl.text}
                  </span>
                );
              })
            ) : (
              (() => {
                const dur = Math.max(100, word.endMs - word.startMs);
                const p = Math.max(0, Math.min(1, (effectiveMs - word.startMs) / dur));
                const alpha = 0.36 + 0.64 * p;
                return (
                  <span style={{ color: `rgba(255,255,255,${alpha.toFixed(3)})` }}>
                    {word.text}
                  </span>
                );
              })()
            )}
          </React.Fragment>
        ))}
      </>
    );
  }

  // Case 2: Direct syllable array on line
  if (line.syllables && line.syllables.length > 0) {
    return (
      <>
        {line.syllables.map((syl, si) => {
          const dur = Math.max(60, syl.endMs - syl.startMs);
          const p = Math.max(0, Math.min(1, (effectiveMs - syl.startMs) / dur));
          const alpha = 0.36 + 0.64 * p;
          return (
            <span key={si} style={{ color: `rgba(255,255,255,${alpha.toFixed(3)})` }}>
              {syl.text}
            </span>
          );
        })}
      </>
    );
  }

  // Case 3: Line-synced fallback -> smooth continuous 60fps gradient sweep across the line
  const lineEnd = line.endMs && line.endMs > line.startMs ? line.endMs : nextLineStart;
  const dur = Math.max(400, lineEnd - line.startMs);
  const progress = Math.max(0, Math.min(1, (effectiveMs - line.startMs) / dur));
  const pct = (progress * 100).toFixed(1);
  const softPct = Math.min(100, progress * 100 + 12).toFixed(1);

  return (
    <span
      className="lyric-sweep-text"
      style={{
        backgroundImage: `linear-gradient(90deg, #ffffff 0%, #ffffff ${pct}%, rgba(255,255,255,0.36) ${softPct}%, rgba(255,255,255,0.36) 100%)`,
      }}
    >
      {line.text}
    </span>
  );
};
