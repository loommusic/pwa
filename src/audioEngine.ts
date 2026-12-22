import type { ClientAudioSource } from './audioResolver';
import type { ApiTrack, StudioFxState } from './types';

export const EQ_FREQS = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];

export const EQ_PRESETS: Record<string, number[]> = {
  Flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  'Bass Boost': [6, 5, 4, 2, 0, 0, 0, 0, 0, 0],
  'Sub Bass': [8, 6, 3, 0, -1, 0, 0, 0, 1, 1],
  Vocals: [-2, -1, 0, 2, 4, 4, 3, 1, 0, -1],
  Treble: [0, 0, 0, 0, 0, 1, 3, 5, 6, 6],
  Loudness: [5, 4, 2, 0, -1, 0, 1, 3, 5, 4],
  Headphones: [3, 2, 1, 0, 0, 1, 2, 3, 2, 1],
  'Hip-Hop': [6, 5, 3, 1, -1, 0, 1, 2, 3, 2],
  Electronic: [5, 4, 2, 0, -1, 1, 2, 3, 4, 5],
  Pop: [1, 2, 3, 2, 0, 0, 1, 2, 3, 2],
  Rock: [4, 3, 1, 0, -1, 1, 3, 4, 3, 2],
};

export const DEFAULT_FX: StudioFxState = {
  speed: 1.0,
  preservePitch: true,
  reverb: false,
  eqEnabled: false,
  eqPreset: 'Flat',
  eqBands: [...EQ_PRESETS.Flat],
  keepAcrossTracks: false,
};

interface YTPlayer {
  loadVideoById(arg: { videoId: string; startSeconds?: number }): void;
  playVideo(): void;
  pauseVideo(): void;
  stopVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  setVolume(vol: number): void;
  setPlaybackRate(rate: number): void;
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
}

declare global {
  interface Window {
    YT?: {
      Player: new (
        el: HTMLElement | string,
        opts: {
          height: string | number;
          width: string | number;
          videoId?: string;
          playerVars?: Record<string, number | string>;
          events?: {
            onReady?: () => void;
            onStateChange?: (e: { data: number }) => void;
            onError?: (e: { data: number }) => void;
          };
        }
      ) => YTPlayer;
      PlayerState: { ENDED: 0; PLAYING: 1; PAUSED: 2; BUFFERING: 3 };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

export interface EngineCallbacks {
  onPlay: () => void;
  onPause: () => void;
  onBuffering: () => void;
  onTime: (posMs: number, durMs: number) => void;
  onEnded: () => void;
  onError: (msg: string) => void;
}

let ytApiPromise: Promise<void> | null = null;
function loadYouTubeIframeApi(): Promise<void> {
  if (window.YT?.Player) return Promise.resolve();
  if (ytApiPromise) return ytApiPromise;
  ytApiPromise = new Promise((resolve) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prev?.();
      resolve();
    };
    const tag = document.createElement('script');
    tag.src = 'https://www.youtube.com/iframe_api';
    document.head.appendChild(tag);
  });
  return ytApiPromise;
}

export class LoomIosAudioEngine {
  readonly audio: HTMLAudioElement;
  private mode: 'html5' | 'youtube' = 'youtube';
  private ytPlayer: YTPlayer | null = null;
  private ytReady = false;
  private pendingYtLoad: { videoId: string; startSec: number; fx: StudioFxState } | null = null;
  private ytPollId: number | null = null;
  private callbacks: EngineCallbacks | null = null;

  private ctx: AudioContext | null = null;
  private filters: BiquadFilterNode[] = [];
  private dryGain: GainNode | null = null;
  private wetGain: GainNode | null = null;
  private masterGain: GainNode | null = null;
  private dspReady = false;

  constructor() {
    this.audio = new Audio();
    this.audio.preload = 'auto';
    this.audio.setAttribute('playsinline', 'true');
    this.audio.setAttribute('webkit-playsinline', 'true');

    // Bind HTML5 events
    this.audio.addEventListener('play', () => {
      if (this.mode === 'html5') this.callbacks?.onPlay();
    });
    this.audio.addEventListener('pause', () => {
      if (this.mode === 'html5') this.callbacks?.onPause();
    });
    this.audio.addEventListener('waiting', () => {
      if (this.mode === 'html5') this.callbacks?.onBuffering();
    });
    this.audio.addEventListener('timeupdate', () => {
      if (this.mode === 'html5') {
        const dur = Number.isFinite(this.audio.duration) ? Math.floor(this.audio.duration * 1000) : 0;
        this.callbacks?.onTime(Math.floor(this.audio.currentTime * 1000), dur);
      }
    });
    this.audio.addEventListener('ended', () => {
      if (this.mode === 'html5') this.callbacks?.onEnded();
    });
    this.audio.addEventListener('error', () => {
      if (this.mode === 'html5') this.callbacks?.onError('Audio playback error');
    });

    // Pre-initialize hidden 1x1 YouTube IFrame player for instant playback
    this.initYouTubePlayer();
  }

  setCallbacks(cb: EngineCallbacks): void {
    this.callbacks = cb;
  }

  private initYouTubePlayer(): void {
    loadYouTubeIframeApi().then(() => {
      if (this.ytPlayer || !window.YT?.Player) return;
      let host = document.getElementById('loom-yt-host');
      if (!host) {
        host = document.createElement('div');
        host.id = 'loom-yt-host';
        host.style.cssText =
          'position:fixed;width:1px;height:1px;opacity:0.001;pointer-events:none;bottom:0;right:0;overflow:hidden;';
        document.body.appendChild(host);
      }
      this.ytPlayer = new window.YT.Player(host, {
        height: 1,
        width: 1,
        playerVars: {
          autoplay: 1,
          controls: 0,
          disablekb: 1,
          fs: 0,
          iv_load_policy: 3,
          modestbranding: 1,
          playsinline: 1,
          rel: 0,
        },
        events: {
          onReady: () => {
            this.ytReady = true;
            if (this.pendingYtLoad) {
              const p = this.pendingYtLoad;
              this.pendingYtLoad = null;
              this.ytPlayer?.loadVideoById({ videoId: p.videoId, startSeconds: p.startSec });
              this.applyFx(p.fx);
            }
          },
          onStateChange: (e) => {
            if (this.mode !== 'youtube') return;
            if (e.data === 1) {
              this.callbacks?.onPlay();
              this.startYtPolling();
            } else if (e.data === 2) {
              this.callbacks?.onPause();
              this.stopYtPolling();
            } else if (e.data === 3) {
              this.callbacks?.onBuffering();
            } else if (e.data === 0) {
              this.stopYtPolling();
              this.callbacks?.onEnded();
            }
          },
          onError: () => {
            if (this.mode === 'youtube') {
              this.callbacks?.onError('YouTube could not play this track');
            }
          },
        },
      });
    });
  }

  private startYtPolling(): void {
    if (this.ytPollId !== null) return;
    this.ytPollId = window.setInterval(() => {
      if (this.mode !== 'youtube' || !this.ytPlayer || !this.ytReady) return;
      try {
        const pos = Math.floor((this.ytPlayer.getCurrentTime() || 0) * 1000);
        const dur = Math.floor((this.ytPlayer.getDuration() || 0) * 1000);
        this.callbacks?.onTime(pos, dur);
      } catch {
        // ignore
      }
    }, 180);
  }

  private stopYtPolling(): void {
    if (this.ytPollId !== null) {
      window.clearInterval(this.ytPollId);
      this.ytPollId = null;
    }
  }

  private ensureDsp(): void {
    if (this.dspReady) {
      if (this.ctx?.state === 'suspended') this.ctx.resume().catch(() => undefined);
      return;
    }
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const source = ctx.createMediaElementSource(this.audio);
      const filters = EQ_FREQS.map((freq, idx) => {
        const f = ctx.createBiquadFilter();
        f.type = idx === 0 ? 'lowshelf' : idx === EQ_FREQS.length - 1 ? 'highshelf' : 'peaking';
        f.frequency.value = freq;
        f.Q.value = 1.1;
        f.gain.value = 0;
        return f;
      });
      const dryGain = ctx.createGain();
      const wetGain = ctx.createGain();
      const masterGain = ctx.createGain();
      dryGain.gain.value = 1;
      wetGain.gain.value = 0;
      masterGain.gain.value = 1;

      const convolver = ctx.createConvolver();
      const rate = ctx.sampleRate;
      const len = Math.floor(rate * 2.2);
      const impulse = ctx.createBuffer(2, len, rate);
      for (let ch = 0; ch < 2; ch++) {
        const data = impulse.getChannelData(ch);
        for (let i = 0; i < len; i++) {
          data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.8);
        }
      }
      convolver.buffer = impulse;

      let node: AudioNode = source;
      for (const f of filters) {
        node.connect(f);
        node = f;
      }
      node.connect(dryGain);
      node.connect(convolver);
      convolver.connect(wetGain);
      dryGain.connect(masterGain);
      wetGain.connect(masterGain);
      masterGain.connect(ctx.destination);

      this.ctx = ctx;
      this.filters = filters;
      this.dryGain = dryGain;
      this.wetGain = wetGain;
      this.masterGain = masterGain;
      this.dspReady = true;
    } catch {
      // Fallback to native audio
    }
  }

  loadSource(source: ClientAudioSource, track: ApiTrack, fx: StudioFxState, startMs = 0): void {
    this.updateMediaSession(track);
    if (source.kind === 'html5') {
      this.stopYtPolling();
      try { this.ytPlayer?.pauseVideo(); } catch { /* ignore */ }
      this.mode = 'html5';
      if (source.corsFriendly) {
        this.audio.crossOrigin = 'anonymous';
        this.ensureDsp();
      } else {
        this.audio.removeAttribute('crossorigin');
      }
      this.audio.src = source.url;
      this.applyFx(fx);
      this.audio.load();
      if (startMs > 1200) {
        const onMeta = () => {
          this.audio.removeEventListener('loadedmetadata', onMeta);
          try { this.audio.currentTime = startMs / 1000; } catch { /* ignore */ }
        };
        this.audio.addEventListener('loadedmetadata', onMeta);
      }
      this.audio.play().catch(() => undefined);
    } else {
      this.audio.pause();
      this.mode = 'youtube';
      const startSec = startMs > 1200 ? Math.floor(startMs / 1000) : 0;
      if (this.ytPlayer && this.ytReady) {
        this.ytPlayer.loadVideoById({ videoId: source.videoId, startSeconds: startSec });
        this.ytPlayer.playVideo();
        this.applyFx(fx);
      } else {
        this.pendingYtLoad = { videoId: source.videoId, startSec, fx };
        this.initYouTubePlayer();
      }
    }
  }

  play(): void {
    if (this.mode === 'html5') {
      this.audio.play().catch(() => undefined);
    } else if (this.ytPlayer && this.ytReady) {
      this.ytPlayer.playVideo();
    }
  }

  pause(): void {
    if (this.mode === 'html5') {
      this.audio.pause();
    } else if (this.ytPlayer && this.ytReady) {
      this.ytPlayer.pauseVideo();
    }
  }

  isPaused(): boolean {
    if (this.mode === 'html5') return this.audio.paused;
    if (this.ytPlayer && this.ytReady) {
      try {
        return this.ytPlayer.getPlayerState() !== 1;
      } catch {
        return true;
      }
    }
    return true;
  }

  seekMs(ms: number): void {
    const sec = Math.max(0, ms / 1000);
    if (this.mode === 'html5') {
      try { this.audio.currentTime = sec; } catch { /* ignore */ }
    } else if (this.ytPlayer && this.ytReady) {
      try { this.ytPlayer.seekTo(sec, true); } catch { /* ignore */ }
    }
  }

  setVolume(v: number): void {
    const clamped = Math.max(0, Math.min(1, v));
    this.audio.volume = clamped;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(clamped, this.ctx.currentTime, 0.05);
    }
    if (this.ytPlayer && this.ytReady) {
      try { this.ytPlayer.setVolume(Math.round(clamped * 100)); } catch { /* ignore */ }
    }
  }

  applyFx(fx: StudioFxState): void {
    const rate = Math.max(0.5, Math.min(2.0, fx.speed));
    const el = this.audio as HTMLAudioElement & {
      preservesPitch?: boolean;
      webkitPreservesPitch?: boolean;
    };
    el.playbackRate = rate;
    el.preservesPitch = fx.preservePitch;
    el.webkitPreservesPitch = fx.preservePitch;

    if (this.ytPlayer && this.ytReady) {
      try {
        // Snap to YouTube's supported playback rates (0.5, 0.75, 1, 1.25, 1.5, 2)
        const supported = [0.5, 0.75, 1, 1.25, 1.5, 2];
        const closest = supported.reduce((a, b) => (Math.abs(b - rate) < Math.abs(a - rate) ? b : a));
        this.ytPlayer.setPlaybackRate(closest);
      } catch {
        // ignore
      }
    }

    if (!this.dspReady || !this.ctx) return;
    const now = this.ctx.currentTime;
    this.filters.forEach((f, i) => {
      f.gain.setTargetAtTime(fx.eqEnabled ? fx.eqBands[i] ?? 0 : 0, now, 0.04);
    });
    if (this.dryGain && this.wetGain) {
      this.dryGain.gain.setTargetAtTime(fx.reverb ? 0.72 : 1.0, now, 0.06);
      this.wetGain.gain.setTargetAtTime(fx.reverb ? 0.42 : 0.0, now, 0.06);
    }
  }

  updateMediaSession(track: ApiTrack): void {
    if (!('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: track.title,
        artist: track.artists.join(', ') || 'Unknown artist',
        album: track.album || 'Loom',
        artwork: track.coverUrl
          ? [{ src: track.coverUrl, sizes: '512x512', type: 'image/jpeg' }]
          : [{ src: './icons/icon-512.png', sizes: '512x512', type: 'image/png' }],
      });
    } catch {
      // ignore
    }
  }

  bindMediaSessionHandlers(handlers: {
    onPlay: () => void;
    onPause: () => void;
    onNext: () => void;
    onPrev: () => void;
    onSeek: (ms: number) => void;
  }): void {
    if (!('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.setActionHandler('play', handlers.onPlay);
      navigator.mediaSession.setActionHandler('pause', handlers.onPause);
      navigator.mediaSession.setActionHandler('nexttrack', handlers.onNext);
      navigator.mediaSession.setActionHandler('previoustrack', handlers.onPrev);
      navigator.mediaSession.setActionHandler('seekto', (d) => {
        if (typeof d.seekTime === 'number') handlers.onSeek(d.seekTime * 1000);
      });
    } catch {
      // ignore
    }
  }
}
