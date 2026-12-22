import { DEFAULT_API_URL, resolveTrackStreamJson } from './api';
import type { ApiTrack } from './types';

// Public CORS-enabled Piped & Invidious instances so the iOS PWA resolves & streams
// 100% directly from the client — ZERO audio traffic transits through the Loom server!
const PIPED_INSTANCES = [
  'https://pipedapi.kavin.rocks',
  'https://pipedapi.adminforge.de',
  'https://api.piped.private.coffee',
  'https://pipedapi.leptons.xyz',
];

const INVIDIOUS_INSTANCES = [
  'https://inv.nadeko.net',
  'https://yewtu.be',
  'https://invidious.nerdvpn.de',
];

function fold(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function normTitle(s: string): string {
  return fold(s)
    .split('(')[0]
    .split('[')[0]
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function scoreCandidate(
  candTitle: string,
  candAuthor: string,
  candDurSec: number,
  targetTitle: string,
  targetArtist: string,
  targetDurMs: number
): number {
  const tn = normTitle(targetTitle);
  const an = normTitle(targetArtist);
  const ctn = normTitle(candTitle);
  const all = fold(`${candTitle} ${candAuthor}`);
  let score = 100;

  if (tn) {
    if (ctn === tn) score += 140;
    else if (ctn.includes(tn) || all.includes(tn)) score += 100;
    else score -= 220;
  }
  if (an) {
    if (all.includes(an)) score += 90;
    else score -= 150;
  }

  const tLow = fold(targetTitle);
  for (const bad of [
    'slowed',
    'sped up',
    'speed up',
    'reverb',
    'nightcore',
    '8d',
    'karaoke',
    'instrumental',
    'mashup',
  ]) {
    if (all.includes(bad) && !tLow.includes(bad)) score -= 250;
  }
  for (const bad of ['live', 'concert', 'remix', 'cover', 'acoustic']) {
    if (all.includes(bad) && !tLow.includes(bad)) score -= 150;
  }

  if (targetDurMs > 0 && candDurSec > 0) {
    const diff = Math.abs(targetDurMs / 1000 - candDurSec);
    if (diff <= 4) score += 80;
    else if (diff <= 10) score += 45;
    else score -= Math.min(diff, 90);
  }
  return score;
}

async function fetchWithTimeout(url: string, ms = 6500): Promise<Response> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { signal: ctrl.signal });
  } finally {
    window.clearTimeout(timer);
  }
}

async function checkOverrideUrl(track: ApiTrack, token: string): Promise<string | null> {
  const params = new URLSearchParams({
    token,
    trackId: track.id,
    title: track.title,
    artist: track.artists[0] ?? '',
  });
  const url = `${DEFAULT_API_URL}/tracks/override?${params.toString()}`;
  try {
    const res = await fetchWithTimeout(url, 3000);
    // HEAD is even lighter, fallback to checking status
    if (res.ok) return url;
  } catch {
    // ignore
  }
  return null;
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
    return checkOverrideUrl(track, token);
  }
  return null;
}

async function resolveViaPiped(track: ApiTrack): Promise<string | null> {
  const artist = track.artists[0] ?? '';
  const query = `${track.title} ${artist}`.trim();

  for (const base of PIPED_INSTANCES) {
    try {
      const searchRes = await fetchWithTimeout(
        `${base}/search?q=${encodeURIComponent(query)}&filter=music_songs`,
        5500
      );
      if (!searchRes.ok) continue;
      const searchData = (await searchRes.json()) as {
        items?: Array<{ url?: string; title?: string; uploaderName?: string; duration?: number }>;
      };
      const items = (searchData.items ?? [])
        .map((it) => {
          const vid = it.url?.split('v=')[1]?.split('&')[0] || '';
          const sc = scoreCandidate(
            it.title || '',
            it.uploaderName || '',
            it.duration || 0,
            track.title,
            artist,
            track.durationMs
          );
          return { vid, sc };
        })
        .filter((x) => x.vid.length === 11 && x.sc >= 160)
        .sort((a, b) => b.sc - a.sc);

      const best = items[0];
      if (!best) continue;

      const stRes = await fetchWithTimeout(`${base}/streams/${best.vid}`, 6000);
      if (!stRes.ok) continue;
      const stData = (await stRes.json()) as {
        audioStreams?: Array<{
          url?: string;
          mimeType?: string;
          codec?: string;
          bitrate?: number;
        }>;
      };
      // Prefer MP4/AAC-LC (mp4a.40.2) — natively supported by iOS Safari!
      const streams = (stData.audioStreams ?? [])
        .filter((s) => Boolean(s.url) && (s.mimeType?.includes('mp4') || s.mimeType?.includes('m4a')))
        .sort((a, b) => (b.bitrate ?? 0) - (a.bitrate ?? 0));
      const pick = streams[0] ?? stData.audioStreams?.find((s) => Boolean(s.url));
      if (pick?.url) return pick.url;
    } catch {
      continue;
    }
  }
  return null;
}

async function resolveViaInvidious(track: ApiTrack): Promise<string | null> {
  const artist = track.artists[0] ?? '';
  const query = `${track.title} ${artist}`.trim();

  for (const base of INVIDIOUS_INSTANCES) {
    try {
      const searchRes = await fetchWithTimeout(
        `${base}/api/v1/search?q=${encodeURIComponent(query)}&type=video`,
        5500
      );
      if (!searchRes.ok) continue;
      const list = (await searchRes.json()) as Array<{
        videoId?: string;
        title?: string;
        author?: string;
        lengthSeconds?: number;
      }>;
      const ranked = (list ?? [])
        .map((it) => ({
          vid: it.videoId || '',
          sc: scoreCandidate(
            it.title || '',
            it.author || '',
            it.lengthSeconds || 0,
            track.title,
            artist,
            track.durationMs
          ),
        }))
        .filter((x) => x.vid.length === 11 && x.sc >= 160)
        .sort((a, b) => b.sc - a.sc);

      const best = ranked[0];
      if (!best) continue;

      const vRes = await fetchWithTimeout(`${base}/api/v1/videos/${best.vid}`, 6000);
      if (!vRes.ok) continue;
      const vData = (await vRes.json()) as {
        adaptiveFormats?: Array<{ url?: string; type?: string; bitrate?: string }>;
      };
      const mp4s = (vData.adaptiveFormats ?? [])
        .filter((f) => Boolean(f.url) && f.type?.startsWith('audio/mp4'))
        .sort((a, b) => Number(b.bitrate || 0) - Number(a.bitrate || 0));
      if (mp4s[0]?.url) return mp4s[0].url;
    } catch {
      continue;
    }
  }
  return null;
}

export interface ClientResolvedAudio {
  url: string;
  corsFriendly: boolean;
}

/**
 * 100% client-side audio resolution for iOS Safari PWA:
 * 0. Custom MP3 override (if admin uploaded one)
 * 1. Direct client-side Piped (music_songs, CORS-open)
 * 2. Direct client-side Invidious (CORS-open)
 * 3. Lightweight JSON-only `/tracks/:id/resolve` URL (audio still streams directly from CDN!)
 */
export async function resolveClientAudioUrl(
  track: ApiTrack,
  token: string,
  quality: 'low' | 'medium' | 'high' = 'high'
): Promise<ClientResolvedAudio> {
  const overrideUrl = await headOverrideUrl(track, token);
  if (overrideUrl) {
    return { url: overrideUrl, corsFriendly: true };
  }

  const pipedUrl = await resolveViaPiped(track);
  if (pipedUrl) {
    return { url: pipedUrl, corsFriendly: false };
  }

  const invUrl = await resolveViaInvidious(track);
  if (invUrl) {
    return { url: invUrl, corsFriendly: false };
  }

  // Last resort: ask server only for a direct CDN URL (tiny JSON, 0 audio bytes through server)
  const directUrl = await resolveTrackStreamJson(token, track.id, quality);
  if (directUrl) {
    return { url: directUrl, corsFriendly: false };
  }

  throw new Error('Could not resolve playable audio stream.');
}
