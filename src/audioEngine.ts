import Hls from 'hls.js';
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

export interface EngineCallbacks {
  onPlay: () => void;
  onPause: () => void;
  onBuffering: () => void;
  onTime: (posMs: number, durMs: number) => void;
  onEnded: () => void;
  onError: (msg: string) => void;
}

/**
 * Pure HTML5 <audio> + Web Audio DSP engine:
 * - ZERO ads (no YouTube IFrame!)
 * - 100% background playback + iOS / Android Lock Screen controls via MediaSession
 * - Full Speed/Pitch, 10-band EQ, Hall Reverb & Sleeper fade-out
 */
export class LoomIosAudioEngine {
  readonly audio: HTMLAudioElement;
  private callbacks: EngineCallbacks | null = null;
  private currentUrl = '';
  private retryCount = 0;
  private triedHls = false;
  private buffering = false;
  private hls: Hls | null = null;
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

    this.audio.addEventListener('play', () => {
      if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'playing';
      if (this.audio.readyState >= 3) {
        this.buffering = false;
        this.callbacks?.onPlay();
      }
    });
    this.audio.addEventListener('playing', () => {
      this.buffering = false;
      if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'playing';
      this.callbacks?.onPlay();
    });
    this.audio.addEventListener('canplay', () => {
      if (!this.audio.paused) {
        this.buffering = false;
        this.callbacks?.onPlay();
      }
    });
    this.audio.addEventListener('pause', () => {
      this.buffering = false;
      if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused';
      this.callbacks?.onPause();
    });
    this.audio.addEventListener('waiting', () => {
      this.buffering = true;
      this.callbacks?.onBuffering();
    });
    this.audio.addEventListener('timeupdate', () => {
      const dur = Number.isFinite(this.audio.duration) ? Math.floor(this.audio.duration * 1000) : 0;
      const pos = Math.floor(this.audio.currentTime * 1000);
      if (this.buffering && !this.audio.paused && pos > 0) {
        this.buffering = false;
        this.callbacks?.onPlay();
      }
      this.callbacks?.onTime(pos, dur);
      if ('mediaSession' in navigator && 'setPositionState' in navigator.mediaSession && dur > 0) {
        try {
          navigator.mediaSession.setPositionState({
            duration: dur / 1000,
            playbackRate: this.audio.playbackRate || 1,
            position: Math.min(pos / 1000, dur / 1000),
          });
        } catch {
          // ignore
        }
      }
    });
    this.audio.addEventListener('ended', () => this.callbacks?.onEnded());
    this.audio.addEventListener('error', () => {
      if (!this.currentUrl) {
        this.callbacks?.onError('Could not play audio stream');
        return;
      }
      // First retry up to 3 times on Worker URLs (each retry hits a fresh Cloudflare egress IP if one got YT bot-check)
      if (this.retryCount < 3) {
        this.retryCount += 1;
        const sep = this.currentUrl.includes('?') ? '&' : '?';
        const nextUrl = `${this.currentUrl}${sep}_r=${this.retryCount}_${Date.now()}`;
        window.setTimeout(() => {
          if (this.currentUrl && !this.hls) {
            this.audio.src = nextUrl;
            this.audio.load();
            this.audio.play().catch(() => undefined);
          }
        }, 220 * this.retryCount);
        return;
      }
      // If native <audio> still failed (e.g. Android Chrome received a SoundCloud HLS .m3u8 redirect),
      // seamlessly hand off to hls.js on the exact same <audio> element!
      if (!this.triedHls && Hls.isSupported()) {
        this.triedHls = true;
        this.tryAttachHls(this.currentUrl);
        return;
      }
      this.callbacks?.onError('Could not play audio stream');
    });
  }

  private destroyHls(): void {
    if (this.hls) {
      this.hls.destroy();
      this.hls = null;
    }
  }

  private tryAttachHls(url: string): void {
    this.destroyHls();
    const hls = new Hls({ enableWorker: true, lowLatencyMode: false });
    this.hls = hls;
    hls.on(Hls.Events.MANIFEST_PARSED, () => {
      this.audio.play().catch(() => undefined);
    });
    hls.on(Hls.Events.ERROR, (_ev, data) => {
      if (data.fatal) {
        this.destroyHls();
        if (this.retryCount < 2) {
          this.retryCount += 1;
          const sep = url.includes('?') ? '&' : '?';
          this.audio.src = `${url}${sep}_r=${this.retryCount}_${Date.now()}`;
          this.audio.load();
          this.audio.play().catch(() => undefined);
        } else {
          this.callbacks?.onError('Could not play audio stream');
        }
      }
    });
    hls.loadSource(url);
    hls.attachMedia(this.audio);
  }

  setCallbacks(cb: EngineCallbacks): void {
    this.callbacks = cb;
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
      // Fallback gracefully to native HTMLAudioElement
    }
  }

  loadSource(source: ClientAudioSource, track: ApiTrack, fx: StudioFxState, startMs = 0): void {
    this.destroyHls();
    this.updateMediaSession(track);
    this.currentUrl = source.url;
    this.retryCount = 0;
    this.triedHls = false;
    this.buffering = true;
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
        try {
          this.audio.currentTime = startMs / 1000;
        } catch {
          // ignore
        }
      };
      this.audio.addEventListener('loadedmetadata', onMeta);
    }
    this.audio.play().catch(() => undefined);
  }

  play(): void {
    if (this.ctx?.state === 'suspended') this.ctx.resume().catch(() => undefined);
    this.audio.play().catch(() => undefined);
  }

  pause(): void {
    this.audio.pause();
  }

  isPaused(): boolean {
    return this.audio.paused;
  }

  seekMs(ms: number): void {
    try {
      this.audio.currentTime = Math.max(0, ms / 1000);
    } catch {
      // ignore
    }
  }

  setVolume(v: number): void {
    const clamped = Math.max(0, Math.min(1, v));
    this.audio.volume = clamped;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(clamped, this.ctx.currentTime, 0.05);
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

    if (!this.dspReady || !this.ctx) return;
    const now = this.ctx.currentTime;
    this.filters.forEach((f, i) => {
      const gain = fx.eqEnabled ? fx.eqBands[i] ?? 0 : 0;
      f.gain.setTargetAtTime(gain, now, 0.04);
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
