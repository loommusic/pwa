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
  Sparkles,
} from 'lucide-react';
import type { ApiLyrics, ApiTrack } from '../types';

interface Props {
  track: ApiTrack;
  isPlaying: boolean;
  isLoading: boolean;
  positionMs: number;
  durationMs: number;
  shuffle: boolean;
  repeat: boolean;
  isLiked: boolean;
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
  onOpenQueue,
  onOpenStudio,
  onOpenConnect,
  onReportWrongAudio,
}) => {
  const [viewMode, setViewMode] = useState<'cover' | 'lyrics' | 'visual'>('cover');
  const [visualStyle, setVisualStyle] = useState<'tunnel' | 'book'>('tunnel');
  const activeLineRef = useRef<HTMLButtonElement | null>(null);

  const syncedLines = useMemo(() => lyrics?.syncedLines ?? [], [lyrics]);
  const hasSyllables = useMemo(
    () => syncedLines.some((l) => (l.syllables?.length ?? 0) > 0),
    [syncedLines]
  );

  const activeIndex = useMemo(() => {
    if (!syncedLines.length) return -1;
    let idx = -1;
    for (let i = 0; i < syncedLines.length; i++) {
      if (positionMs + 120 >= syncedLines[i].startMs) idx = i;
      else break;
    }
    return idx;
  }, [syncedLines, positionMs]);

  useEffect(() => {
    if (viewMode === 'lyrics' && activeLineRef.current) {
      activeLineRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeIndex, viewMode]);

  const activeWord = useMemo(() => {
    const line = syncedLines[activeIndex];
    if (!line?.syllables?.length) return line?.text || '';
    const found =
      line.syllables.find((s) => positionMs >= s.startMs && positionMs <= s.endMs) ||
      [...line.syllables].reverse().find((s) => positionMs >= s.startMs) ||
      line.syllables[0];
    return found?.text?.trim() || line.text;
  }, [syncedLines, activeIndex, positionMs]);

  const totalDur = Math.max(durationMs || track.durationMs || 1, 1);

  return (
    <div className="np-overlay">
      {/* Animated blurred cover aurora background */}
      <div
        className="np-bg"
        style={{
          backgroundImage: track.coverUrl ? `url(${track.coverUrl})` : undefined,
        }}
      />
      <div className="np-scrim" />

      <div className="np-inner">
        {/* Header */}
        <div className="np-header">
          <button type="button" className="icon-btn ghost-light" onClick={onClose} aria-label="Close">
            <ChevronDown size={24} />
          </button>
          <div className="np-header-title">
            <span className="np-header-sub">
              {remoteDeviceName ? `Listening on ${remoteDeviceName}` : 'Now Playing'}
            </span>
            <span className="np-header-album">{track.album || 'Loom'}</span>
          </div>
          <button
            type="button"
            className="icon-btn ghost-light"
            onClick={onReportWrongAudio}
            title="Report Wrong Audio"
          >
            <Flag size={18} />
          </button>
        </div>

        {/* Center Stage: Cover / Lyrics / Visual Lyrics */}
        <div className="np-stage">
          {viewMode === 'cover' && (
            <div className="np-cover-wrap">
              <div className={`np-cover-art ${isPlaying ? 'playing' : ''}`}>
                {track.coverUrl ? (
                  <img src={track.coverUrl} alt={track.title} />
                ) : (
                  <div className="cover-fallback large">♪</div>
                )}
              </div>
            </div>
          )}

          {viewMode === 'lyrics' && (
            <div className="np-lyrics-scroll">
              {lyricsLoading ? (
                <div className="np-lyrics-empty">Loading lyrics...</div>
              ) : syncedLines.length > 0 ? (
                syncedLines.map((line, i) => {
                  const isActive = i === activeIndex;
                  const isPast = i < activeIndex;
                  return (
                    <button
                      key={`${line.startMs}-${i}`}
                      ref={isActive ? activeLineRef : null}
                      type="button"
                      className={`lyric-line ${isActive ? 'active' : isPast ? 'past' : ''}`}
                      onClick={() => onSeek(line.startMs)}
                    >
                      {line.text || '•••'}
                    </button>
                  );
                })
              ) : lyrics?.plainText ? (
                <div className="np-plain-lyrics">{lyrics.plainText}</div>
              ) : (
                <div className="np-lyrics-empty">Lyrics unavailable for this track.</div>
              )}
            </div>
          )}

          {viewMode === 'visual' && (
            <div className={`np-visual-stage ${visualStyle}`}>
              {!hasSyllables ? (
                <div className="np-lyrics-empty">
                  Syllable-synced lyrics required for Visual Lyrics.
                </div>
              ) : visualStyle === 'tunnel' ? (
                <div className="visual-tunnel">
                  <div className="tunnel-prev">
                    {syncedLines[activeIndex - 1]?.text || ''}
                  </div>
                  <div className="tunnel-active">{activeWord || '♪'}</div>
                  <div className="tunnel-next">
                    {syncedLines[activeIndex + 1]?.text || ''}
                  </div>
                </div>
              ) : (
                <div className="visual-book">
                  <div className="book-page">
                    <div className="book-context">
                      {syncedLines[activeIndex - 1]?.text || ' '}
                    </div>
                    <div className="book-focus">
                      <span className="book-highlighter">{activeWord || '♪'}</span>
                    </div>
                    <div className="book-context">
                      {syncedLines[activeIndex + 1]?.text || ' '}
                    </div>
                  </div>
                </div>
              )}
              {hasSyllables && (
                <div className="visual-mode-pills">
                  <button
                    type="button"
                    className={visualStyle === 'tunnel' ? 'active' : ''}
                    onClick={() => setVisualStyle('tunnel')}
                  >
                    Tunnel
                  </button>
                  <button
                    type="button"
                    className={visualStyle === 'book' ? 'active' : ''}
                    onClick={() => setVisualStyle('book')}
                  >
                    Book
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Track Info + Like */}
        <div className="np-meta-row">
          <div className="np-meta-text">
            <div className="np-title">{track.title}</div>
            <div className="np-artist">{track.artists.join(', ') || 'Unknown artist'}</div>
          </div>
          <button
            type="button"
            className={`icon-btn ghost-light ${isLiked ? 'liked' : ''}`}
            onClick={onToggleLike}
          >
            <Heart size={22} fill={isLiked ? 'currentColor' : 'none'} />
          </button>
        </div>

        {/* Scrubber */}
        <div className="np-scrubber">
          <input
            type="range"
            min={0}
            max={totalDur}
            value={Math.min(positionMs, totalDur)}
            onChange={(e) => onSeek(Number(e.target.value))}
          />
          <div className="np-times">
            <span>{fmt(positionMs)}</span>
            <span>{fmt(totalDur)}</span>
          </div>
        </div>

        {/* Transport */}
        <div className="np-controls">
          <button
            type="button"
            className={`icon-btn ghost-light ${shuffle ? 'accent-on' : ''}`}
            onClick={onToggleShuffle}
          >
            <Shuffle size={20} />
          </button>
          <button type="button" className="icon-btn ghost-light" onClick={onPrev}>
            <SkipBack size={28} fill="currentColor" />
          </button>
          <button
            type="button"
            className="np-play-btn"
            onClick={onTogglePlay}
            disabled={isLoading}
          >
            {isPlaying ? (
              <Pause size={28} fill="currentColor" />
            ) : (
              <Play size={28} fill="currentColor" style={{ marginLeft: 3 }} />
            )}
          </button>
          <button type="button" className="icon-btn ghost-light" onClick={onNext}>
            <SkipForward size={28} fill="currentColor" />
          </button>
          <button
            type="button"
            className={`icon-btn ghost-light ${repeat ? 'accent-on' : ''}`}
            onClick={onToggleRepeat}
          >
            <Repeat size={20} />
          </button>
        </div>

        {/* Bottom Tool Bar */}
        <div className="np-footer-tools">
          <button
            type="button"
            className={`tool-pill ${viewMode === 'lyrics' ? 'active' : ''}`}
            onClick={() => setViewMode(viewMode === 'lyrics' ? 'cover' : 'lyrics')}
          >
            <Mic2 size={18} />
          </button>
          <button
            type="button"
            className={`tool-pill ${viewMode === 'visual' ? 'active' : ''}`}
            onClick={() => setViewMode(viewMode === 'visual' ? 'cover' : 'visual')}
          >
            <Sparkles size={18} />
          </button>
          <button type="button" className="tool-pill" onClick={onOpenStudio}>
            <SlidersHorizontal size={18} />
          </button>
          <button
            type="button"
            className={`tool-pill ${remoteDeviceName ? 'active' : ''}`}
            onClick={onOpenConnect}
          >
            <Laptop2 size={18} />
          </button>
          <button type="button" className="tool-pill" onClick={onOpenQueue}>
            <ListMusic size={18} />
          </button>
        </div>
      </div>
    </div>
  );
};
