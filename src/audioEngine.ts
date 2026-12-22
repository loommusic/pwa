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

export class LoomIosAudioEngine {
  readonly audio: HTMLAudioElement;
  private ctx: AudioContext | null = null;
  private source: MediaElementAudioSourceNode | null = null;
  private filters: BiquadFilterNode[] = [];
  private dryGain: GainNode | null = null;
  private wetGain: GainNode | null = null;
  private convolver: ConvolverNode | null = null;
  private masterGain: GainNode | null = null;
  private dspReady = false;

  constructor() {
    this.audio = new Audio();
    this.audio.preload = 'auto';
    // Critical for iOS Safari inline playback
    this.audio.setAttribute('playsinline', 'true');
    this.audio.setAttribute('webkit-playsinline', 'true');
  }

  private ensureDsp(): void {
    if (this.dspReady) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => undefined);
      }
      return;
    }
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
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
      convolver.buffer = this.buildReverbImpulse(ctx, 2.2, 2.8);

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
      this.source = source;
      this.filters = filters;
      this.dryGain = dryGain;
      this.wetGain = wetGain;
      this.convolver = convolver;
      this.masterGain = masterGain;
      this.dspReady = true;
    } catch {
      // Fallback gracefully to native HTMLAudioElement playback without DSP
    }
  }

  private buildReverbImpulse(ctx: AudioContext, seconds: number, decay: number): AudioBuffer {
    const rate = ctx.sampleRate;
    const len = Math.floor(rate * seconds);
    const impulse = ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
      }
    }
    return impulse;
  }

  loadAndPlay(
    url: string,
    track: ApiTrack,
    fx: StudioFxState,
    startMs = 0,
    corsFriendly = false
  ): void {
    if (corsFriendly) {
      this.audio.crossOrigin = 'anonymous';
      this.ensureDsp();
    } else {
      this.audio.removeAttribute('crossorigin');
    }
    this.audio.src = url;
    this.applyFx(fx);
    this.audio.load();
    if (startMs > 1200) {
      const onLoaded = () => {
        this.audio.removeEventListener('loadedmetadata', onLoaded);
        try {
          this.audio.currentTime = startMs / 1000;
        } catch {
          // ignore
        }
      };
      this.audio.addEventListener('loadedmetadata', onLoaded);
    }
    this.audio.play().catch(() => undefined);
    this.updateMediaSession(track);
  }

  play(): void {
    this.ensureDsp();
    this.audio.play().catch(() => undefined);
  }

  pause(): void {
    this.audio.pause();
  }

  seekMs(ms: number): void {
    if (!Number.isFinite(ms)) return;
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
    const el = this.audio as HTMLAudioElement & {
      preservesPitch?: boolean;
      webkitPreservesPitch?: boolean;
    };
    el.playbackRate = Math.max(0.5, Math.min(2.0, fx.speed));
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
          ? [
              { src: track.coverUrl, sizes: '512x512', type: 'image/jpeg' },
            ]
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
      // ignore unsupported handlers
    }
  }
}
