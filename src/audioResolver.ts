import { DEFAULT_API_URL, resolveTrackYouTubeId } from './api';
import type { ApiTrack } from './types';

export type ClientAudioSource =
  | { kind: 'html5'; url: string; corsFriendly: boolean }
  | { kind: 'youtube'; videoId: string };

const ytIdCache = new Map<string, string>();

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
 * 100% client-side playback resolution (ZERO external audio bandwidth on the Loom server):
 * - Tier 0: Custom MP3 override (if admin uploaded one) -> HTML5 <audio>
 * - Tier 1: Official YouTube IFrame Player API -> plays directly from YouTube's global CDN in browser!
 */
export async function resolveClientAudioSource(
  track: ApiTrack,
  token: string
): Promise<ClientAudioSource> {
  const overrideUrl = await headOverrideUrl(track, token);
  if (overrideUrl) {
    return { kind: 'html5', url: overrideUrl, corsFriendly: true };
  }

  if (track.id.startsWith('yt:') && track.id.length === 14) {
    return { kind: 'youtube', videoId: track.id.slice(3) };
  }

  const cached = ytIdCache.get(track.id);
  if (cached) {
    return { kind: 'youtube', videoId: cached };
  }

  const videoId = await resolveTrackYouTubeId(token, track);
  if (videoId) {
    ytIdCache.set(track.id, videoId);
    return { kind: 'youtube', videoId };
  }

  throw new Error('Could not find a playable YouTube match for this track.');
}
