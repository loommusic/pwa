import { DEFAULT_API_URL, resolveTrackStreamJson } from './api';
import type { ApiTrack } from './types';

// Optional Cloudflare Edge Audio Worker URL (free tier: 100k req/day, 0 load on Loom API server, 0 ads, full background playback!)
const AUDIO_WORKER_URL = (
  (import.meta.env.VITE_AUDIO_WORKER_URL as string | undefined) || ''
).replace(/\/+$/, '');

export interface ClientAudioSource {
  kind: 'html5';
  url: string;
  corsFriendly: boolean;
}

async function headOverrideUrl(track: ApiTrack, token: string): Promise<string | null> {
  const params = new URLSearchParams({
    token,
    trackId: track.id,
    title: track.title,
    artist: track.artists[0] ?? '',
  });
  const url = `${DEFAULT_API_URL}/tracks/override?${params.toString()}`;
  try {
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), 2500);
    const res = await fetch(url, { method: 'HEAD', signal: ctrl.signal });
    window.clearTimeout(timer);
    if (res.ok) return url;
  } catch {
    // ignore
  }
  return null;
}

/**
 * Pure ad-free HTML5 <audio> resolution (NO YouTube IFrame -> ZERO ads + 100% background playback + Lock Screen controls!):
 * - Tier 0: Custom MP3 override uploaded via Report Wrong Audio
 * - Tier 1: Cloudflare Edge Audio Worker (if VITE_AUDIO_WORKER_URL is configured — 0 load on Loom server, CORS-open for EQ/Reverb!)
 * - Tier 2: Direct CDN stream URL from lightweight JSON `/tracks/:id/resolve` (0 audio bytes through Loom server!)
 */
export async function resolveClientAudioSource(
  track: ApiTrack,
  token: string,
  quality: 'low' | 'medium' | 'high' = 'high'
): Promise<ClientAudioSource> {
  const overrideUrl = await headOverrideUrl(track, token);
  if (overrideUrl) {
    return { kind: 'html5', url: overrideUrl, corsFriendly: true };
  }

  if (AUDIO_WORKER_URL) {
    const params = new URLSearchParams({
      title: track.title,
      artist: track.artists[0] ?? '',
      durationMs: String(track.durationMs || 0),
    });
    if (track.id.startsWith('yt:') && track.id.length === 14) {
      params.set('videoId', track.id.slice(3));
    }
    return {
      kind: 'html5',
      url: `${AUDIO_WORKER_URL}/audio?${params.toString()}`,
      corsFriendly: true,
    };
  }

  const directUrl = await resolveTrackStreamJson(token, track.id, quality);
  if (directUrl) {
    return { kind: 'html5', url: directUrl, corsFriendly: false };
  }

  throw new Error('Could not resolve ad-free audio stream.');
}
