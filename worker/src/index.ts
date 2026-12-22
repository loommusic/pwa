/**
 * Loom Edge Audio Worker (Cloudflare Workers Free Tier — 100k req/day FREE, 0 load on Loom API server!)
 * Resolves official ad-free YouTube Music AAC-LC (mp4a.40.2) + SoundCloud fallback at the edge
 * and streams them with CORS + HTTP Range (206) support so iOS Safari & Android PWA <audio>
 * play ad-free, in the background, with Lock Screen controls and Web Audio DSP.
 */

const YT_TV_CLIENT_ID =
  '861556708454-d6dlm3lh05idd8npek18k6be8ba3oc68.apps.googleusercontent.com';
const YT_TV_CLIENT_SECRET = 'SboVhoG9s0rNafixCSGGKXAT';

const WEB_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36';
const VISIONOS_VERSION = '1.02';
const VISIONOS_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 15_7_3) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';
const ANDROID_VR_VERSION = '1.65.10';
const ANDROID_VR_UA =
  'com.google.android.apps.youtube.vr.oculus/1.65.10 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip';
const IOS_VERSION = '20.10.4';
const IOS_UA =
  'com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)';

let cachedVisitor: { id: string; at: number } | null = null;
let cachedScClientId: string | null = null;
const resolvedStreamCache = new Map<string, { url: string; ua: string; at: number }>();
const STREAM_CACHE_TTL_MS = 12 * 60 * 1000;

async function getEdgeCachedStream(
  origin: string,
  key: string
): Promise<{ url: string; ua: string } | null> {
  const mem = resolvedStreamCache.get(key);
  if (mem && Date.now() - mem.at < STREAM_CACHE_TTL_MS) {
    return { url: mem.url, ua: mem.ua };
  }
  try {
    const cache = (caches as unknown as { default?: Cache }).default;
    if (!cache) return null;
    const hit = await cache.match(new Request(`${origin}/__cache/v2/stream/${encodeURIComponent(key)}`));
    if (hit) {
      const data = (await hit.json()) as { url?: string; ua?: string };
      if (data.url && data.ua) {
        resolvedStreamCache.set(key, { url: data.url, ua: data.ua, at: Date.now() });
        return { url: data.url, ua: data.ua };
      }
    }
  } catch {
    // ignore
  }
  return null;
}

async function putEdgeCachedStream(
  origin: string,
  key: string,
  url: string,
  ua: string
): Promise<void> {
  resolvedStreamCache.set(key, { url, ua, at: Date.now() });
  try {
    const cache = (caches as unknown as { default?: Cache }).default;
    if (!cache) return;
    await cache.put(
      new Request(`${origin}/__cache/v2/stream/${encodeURIComponent(key)}`),
      new Response(JSON.stringify({ url, ua }), {
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=720' },
      })
    );
  } catch {
    // ignore
  }
}

async function deleteEdgeCachedStream(origin: string, key: string): Promise<void> {
  resolvedStreamCache.delete(key);
  try {
    const cache = (caches as unknown as { default?: Cache }).default;
    if (cache) {
      await cache.delete(new Request(`${origin}/__cache/v2/stream/${encodeURIComponent(key)}`));
    }
  } catch {
    // ignore
  }
}

function corsHeaders(extra: Record<string, string> = {}): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
    'Access-Control-Allow-Headers': 'Range, Content-Type',
    'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges, Content-Type',
    ...extra,
  };
}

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
    .split(/\s+-\s+/)[0]
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normFull(s: string): string {
  return fold(s)
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseDurMs(s: string): number {
  const parts = s.trim().split(':');
  if (parts.length === 2 && parts.every((p) => /^\d+$/.test(p))) {
    return (Number(parts[0]) * 60 + Number(parts[1])) * 1000;
  }
  if (parts.length === 3 && parts.every((p) => /^\d+$/.test(p))) {
    return (Number(parts[0]) * 3600 + Number(parts[1]) * 60 + Number(parts[2])) * 1000;
  }
  return 0;
}

function scoreCandidate(
  candTitle: string,
  allText: string,
  durMs: number,
  targetTitle: string,
  targetArtist: string,
  targetDurMs: number,
  base: number
): number {
  const tn = normTitle(targetTitle);
  const an = normTitle(targetArtist);
  const ctn = normTitle(candTitle);
  const all = normFull(allText);
  const tLow = fold(targetTitle);
  let score = base;

  if (tn) {
    if (ctn === tn) score += 140;
    else if (ctn.includes(tn) || all.includes(tn)) score += 105;
    else score -= 220;
  }
  if (an) {
    if (all.includes(an)) score += 90;
    else score -= 150;
  }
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
    'cover',
    'acoustic',
    'remix',
    'live',
    'concert',
    'tribute',
    'bercy',
    'accorhotels',
    'accor arena',
    'stade de france',
    'chopped',
    'screwed',
    'type beat',
  ]) {
    if (all.includes(bad) && !tLow.includes(bad)) score -= 250;
  }
  if (targetDurMs > 0 && durMs > 0) {
    const diff = Math.abs(targetDurMs - durMs) / 1000;
    if (diff <= 4) score += 80;
    else if (diff <= 10) score += 45;
    else score -= Math.min(diff, 90);
  }
  return score;
}

function extractVideoId(obj: unknown): string | null {
  if (!obj || typeof obj !== 'object') return null;
  if (Array.isArray(obj)) {
    for (const v of obj) {
      const id = extractVideoId(v);
      if (id) return id;
    }
    return null;
  }
  const rec = obj as Record<string, unknown>;
  if (typeof rec.videoId === 'string' && rec.videoId.length === 11) return rec.videoId;
  for (const v of Object.values(rec)) {
    const id = extractVideoId(v);
    if (id) return id;
  }
  return null;
}

function collectTexts(obj: unknown, out: string[]): void {
  if (!obj || typeof obj !== 'object') return;
  if (Array.isArray(obj)) {
    for (const v of obj) collectTexts(v, out);
    return;
  }
  const rec = obj as Record<string, unknown>;
  if (typeof rec.text === 'string') out.push(rec.text);
  for (const v of Object.values(rec)) collectTexts(v, out);
}

async function getVisitorId(force = false): Promise<string | null> {
  if (cachedVisitor && !force && Date.now() - cachedVisitor.at < 10 * 60 * 1000) {
    return cachedVisitor.id;
  }
  try {
    const res = await fetch('https://www.youtube.com/youtubei/v1/visitor_id?prettyPrint=false', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': ANDROID_VR_UA,
        'X-YouTube-Client-Name': '28',
        'X-YouTube-Client-Version': ANDROID_VR_VERSION,
      },
      body: JSON.stringify({
        context: {
          client: {
            clientName: 'ANDROID_VR',
            clientVersion: ANDROID_VR_VERSION,
            deviceMake: 'Oculus',
            deviceModel: 'Quest 3',
            osName: 'Android',
            osVersion: '12L',
            androidSdkVersion: 32,
            hl: 'en',
            gl: 'US',
          },
        },
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as { responseContext?: { visitorData?: string } };
      if (data.responseContext?.visitorData) {
        cachedVisitor = { id: data.responseContext.visitorData, at: Date.now() };
        return cachedVisitor.id;
      }
    }
  } catch {
    // ignore
  }
  return null;
}

async function findYtmSongIds(
  title: string,
  artist: string,
  targetDurMs: number
): Promise<string[]> {
  const cleanTitle = normTitle(title);
  const queries = [`${title} ${artist}`.trim()];
  if (cleanTitle && cleanTitle !== fold(title).trim()) {
    const q2 = `${cleanTitle} ${artist}`.trim();
    if (!queries.includes(q2)) queries.push(q2);
  }
  const cands: Array<{ vid: string; score: number }> = [];

  for (const query of queries) {
    // Tier 1: YouTube Music official Songs ONLY (SOCS=CAI skips EU consent wall!)
    try {
      const res = await fetch('https://music.youtube.com/youtubei/v1/search?prettyPrint=false', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': WEB_UA,
          Origin: 'https://music.youtube.com',
          Cookie: 'SOCS=CAI',
        },
        body: JSON.stringify({
          context: {
            client: { clientName: 'WEB_REMIX', clientVersion: '1.20250317.01.00', hl: 'en', gl: 'US' },
          },
          query,
          params: 'EgWKAQIIAWoKEAkQBRAKEAMQBA%3D%3D',
        }),
      });
      if (res.ok) {
        const json = await res.json();
        const walk = (o: unknown) => {
          if (!o || typeof o !== 'object') return;
          if (Array.isArray(o)) {
            o.forEach(walk);
            return;
          }
          const rec = o as Record<string, unknown>;
          if (rec.musicResponsiveListItemRenderer) {
            const r = rec.musicResponsiveListItemRenderer as Record<string, unknown>;
            const vid = extractVideoId(r);
            if (vid) {
              const texts: string[] = [];
              collectTexts(r, texts);
              let durMs = 0;
              for (const t of texts) {
                const d = parseDurMs(t);
                if (d > 0) durMs = d;
              }
              const sc = scoreCandidate(
                texts[0] || '',
                texts.join(' '),
                durMs,
                title,
                artist,
                targetDurMs,
                145
              );
              cands.push({ vid, score: sc });
            }
          }
          Object.values(rec).forEach(walk);
        };
        walk(json);
      }
    } catch {
      // ignore
    }

    if (cands.some((c) => c.score >= 220)) break;
  }

  cands.sort((a, b) => b.score - a.score);
  const ids: string[] = [];
  for (const c of cands) {
    if (c.score < 180) continue;
    if (!ids.includes(c.vid)) ids.push(c.vid);
    if (ids.length >= 3) break;
  }
  return ids;
}

async function findYtWebIds(
  title: string,
  artist: string,
  targetDurMs: number
): Promise<string[]> {
  const cleanTitle = normTitle(title);
  const query = `${cleanTitle || title} ${artist}`.trim();
  const cands: Array<{ vid: string; score: number }> = [];
  try {
    const res = await fetch('https://www.youtube.com/youtubei/v1/search?prettyPrint=false', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': WEB_UA,
        Cookie: 'SOCS=CAI',
      },
      body: JSON.stringify({
        context: {
          client: { clientName: 'WEB', clientVersion: '2.20250319.01.00', hl: 'en', gl: 'US' },
        },
        query,
      }),
    });
    if (res.ok) {
      const json = await res.json();
      const walkWeb = (o: unknown) => {
        if (!o || typeof o !== 'object') return;
        if (Array.isArray(o)) {
          o.forEach(walkWeb);
          return;
        }
        const rec = o as Record<string, unknown>;
        if (rec.videoRenderer) {
          const r = rec.videoRenderer as Record<string, unknown>;
          const vid = typeof r.videoId === 'string' && r.videoId.length === 11 ? r.videoId : null;
          if (vid) {
            const tTexts: string[] = [];
            collectTexts(r.title, tTexts);
            const oTexts: string[] = [];
            collectTexts(r.ownerText, oTexts);
            const dTexts: string[] = [];
            collectTexts(r.lengthText, dTexts);
            const tStr = tTexts[0] || '';
            const oStr = oTexts[0] || '';
            const durMs = parseDurMs(dTexts[0] || '');
            let sc = scoreCandidate(
              tStr,
              `${tStr} ${oStr}`,
              durMs,
              title,
              artist,
              targetDurMs,
              80
            );
            // Boost official artist channel / Topic channel
            const oLow = normFull(oStr);
            const aLow = normTitle(artist);
            if (aLow && (oLow === aLow || oLow === `${aLow} topic` || oLow.includes(aLow))) {
              sc += 70;
            }
            cands.push({ vid, score: sc });
          }
        }
        Object.values(rec).forEach(walkWeb);
      };
      walkWeb(json);
    }
  } catch {
    // ignore
  }
  cands.sort((a, b) => b.score - a.score);
  const ids: string[] = [];
  for (const c of cands) {
    if (c.score < 160) continue;
    if (!ids.includes(c.vid)) ids.push(c.vid);
    if (ids.length >= 3) break;
  }
  return ids;
}

async function resolveAndFetchStream(
  videoId: string,
  reqRange: string | null,
  debug: boolean,
  debugLog?: string[]
): Promise<{ response?: Response; url?: string } | null> {
  const initialVisitor = await getVisitorId(false);

  const tryClient = async (c: {
    name: string;
    cid: string;
    ver: string;
    ua: string;
    visitor: string | null;
    clientObj: Record<string, unknown>;
  }): Promise<{ response?: Response; url?: string } | null> => {
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'User-Agent': c.ua,
        'X-YouTube-Client-Name': c.cid,
        'X-YouTube-Client-Version': c.ver,
      };
      if (c.visitor) headers['X-Goog-Visitor-Id'] = c.visitor;
      const res = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          videoId,
          context: { client: c.clientObj },
          contentCheckOk: true,
          racyCheckOk: true,
        }),
      });
      if (!res.ok) {
        debugLog?.push(`${c.name}(${videoId}): HTTP ${res.status}`);
        return null;
      }
      const data = (await res.json()) as {
        playabilityStatus?: { status?: string; reason?: string };
        streamingData?: {
          adaptiveFormats?: Array<{
            url?: string;
            mimeType?: string;
            itag?: number;
            bitrate?: number;
          }>;
        };
      };
      const ps = data.playabilityStatus;
      const fmts = (data.streamingData?.adaptiveFormats ?? [])
        .filter((f) => {
          if (!f.url || !f.mimeType?.startsWith('audio/mp4')) return false;
          if (f.itag === 139 || f.mimeType.includes('mp4a.40.5')) return false;
          return true;
        })
        .sort((a, b) => (b.bitrate ?? 0) - (a.bitrate ?? 0));
      debugLog?.push(
        `${c.name}(${videoId}): status=${ps?.status} reason=${ps?.reason || ''} fmts=${fmts.length}`
      );
      if (!fmts[0]?.url) return null;

      // Send ONLY User-Agent + Range to googlevideo (matching Desktop & Android — no Origin/Referer!)
      const streamHeaders: Record<string, string> = {
        'User-Agent': c.ua,
        Range: debug ? 'bytes=0-1023' : reqRange || 'bytes=0-',
      };
      let upstream = await fetch(fmts[0].url, { headers: streamHeaders });
      if (!upstream.ok && upstream.status !== 206) {
        upstream = await fetch(fmts[0].url, {
          headers: { 'User-Agent': c.ua, Range: reqRange || 'bytes=0-1048575' },
        });
      }
      debugLog?.push(`${c.name}_stream(${videoId}): HTTP ${upstream.status}`);
      if (!upstream.ok && upstream.status !== 206) {
        return null;
      }
      if (debug) {
        return { url: fmts[0].url };
      }
      resolvedStreamCache.set(videoId, { url: fmts[0].url, ua: c.ua, at: Date.now() });

      const outHeaders: Record<string, string> = {
        'Content-Type': upstream.headers.get('Content-Type') || 'audio/mp4',
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'no-store',
      };
      const cl = upstream.headers.get('Content-Length');
      if (cl) outHeaders['Content-Length'] = cl;
      const cr = upstream.headers.get('Content-Range');
      if (cr) outHeaders['Content-Range'] = cr;

      return {
        response: new Response(upstream.body, {
          status: upstream.status,
          headers: corsHeaders(outHeaders),
        }),
      };
    } catch (err) {
      debugLog?.push(`${c.name}(${videoId}): err=${String(err)}`);
    }
    return null;
  };

  // 1. VISIONOS with cached visitorData, then force-refreshed visitorData
  for (const forceRefresh of [false, true]) {
    const v = forceRefresh ? await getVisitorId(true) : initialVisitor;
    const hit = await tryClient({
      name: forceRefresh ? 'VISIONOS_FRESH' : 'VISIONOS',
      cid: '101',
      ver: VISIONOS_VERSION,
      ua: VISIONOS_UA,
      visitor: v,
      clientObj: {
        clientName: 'VISIONOS',
        clientVersion: VISIONOS_VERSION,
        deviceMake: 'Apple',
        deviceModel: 'RealityDevice17,1',
        osName: 'visionOS',
        osVersion: '26.5.23O471',
        userAgent: VISIONOS_UA,
        ...(v ? { visitorData: v } : {}),
        hl: 'en',
        gl: 'US',
      },
    });
    if (hit) return hit;
  }

  // 2. IOS client fallback (high reliability on tracks where VISIONOS/ANDROID_VR get LOGIN_REQUIRED or 403)
  const vNow = cachedVisitor?.id ?? null;
  const iosHit = await tryClient({
    name: 'IOS',
    cid: '5',
    ver: IOS_VERSION,
    ua: IOS_UA,
    visitor: vNow,
    clientObj: {
      clientName: 'IOS',
      clientVersion: IOS_VERSION,
      deviceMake: 'Apple',
      deviceModel: 'iPhone16,2',
      osName: 'iPhone',
      osVersion: '18.3.2.22D82',
      ...(vNow ? { visitorData: vNow } : {}),
      hl: 'en',
      gl: 'US',
    },
  });
  if (iosHit) return iosHit;

  // 3. ANDROID_VR fallback
  return tryClient({
    name: 'ANDROID_VR',
    cid: '28',
    ver: ANDROID_VR_VERSION,
    ua: ANDROID_VR_UA,
    visitor: vNow,
    clientObj: {
      clientName: 'ANDROID_VR',
      clientVersion: ANDROID_VR_VERSION,
      deviceMake: 'Oculus',
      deviceModel: 'Quest 3',
      osName: 'Android',
      osVersion: '12L',
      androidSdkVersion: 32,
      ...(vNow ? { visitorData: vNow } : {}),
      hl: 'en',
      gl: 'US',
    },
  });
}

async function getSoundCloudClientId(): Promise<string | null> {
  if (cachedScClientId) return cachedScClientId;
  try {
    const html = await (await fetch('https://soundcloud.com', { headers: { 'User-Agent': WEB_UA } })).text();
    const scripts = [...html.matchAll(/https:\/\/a-v2\.sndcdn\.com\/assets\/[^"]+\.js/g)].map((m) => m[0]);
    for (const s of scripts.slice(-5).reverse()) {
      const js = await (await fetch(s, { headers: { 'User-Agent': WEB_UA } })).text();
      const m = js.match(/client_id\s*:\s*"([a-zA-Z0-9]{20,40})"/);
      if (m?.[1]) {
        cachedScClientId = m[1];
        return cachedScClientId;
      }
    }
  } catch {
    // ignore
  }
  return null;
}

async function resolveSoundCloudStream(
  title: string,
  artist: string,
  targetDurMs: number
): Promise<{ url: string; title: string; user: string; verified: boolean } | null> {
  const cid = await getSoundCloudClientId();
  if (!cid) return null;
  const q = encodeURIComponent(`${title} ${artist}`.trim());
  try {
    const res = await fetch(
      `https://api-v2.soundcloud.com/search/tracks?q=${q}&client_id=${cid}&limit=8`,
      { headers: { 'User-Agent': WEB_UA } }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      collection?: Array<{
        title?: string;
        duration?: number;
        full_duration?: number;
        policy?: string;
        track_authorization?: string;
        user?: { username?: string; verified?: boolean; followers_count?: number };
        media?: {
          transcodings?: Array<{
            url?: string;
            snipped?: boolean;
            format?: { protocol?: string; mime_type?: string };
          }>;
        };
      }>;
    };
    const items = (data.collection ?? []).filter(
      (it) => it.policy !== 'SNIP' && (it.duration || 0) >= 45_000
    );
    const tn = normTitle(title);
    const tnSingular = tn.endsWith('s') && tn.length > 3 ? tn.slice(0, -1) : tn;
    const tLow = fold(title);
    const artistLow = normTitle(artist);

    const ranked = items
      .map((it) => {
        const scTitleRaw = it.title || '';
        const scTitleNorm = normTitle(scTitleRaw);
        const scUser = normFull(it.user?.username || '');
        let sc = scoreCandidate(
          scTitleRaw,
          `${scTitleRaw} ${it.user?.username || ''}`,
          it.duration || 0,
          title,
          artist,
          targetDurMs,
          80
        );
        // Handle slight singular/plural difference (e.g. "Frontières" vs official PNL "Frontière")
        if (tnSingular && (scTitleNorm === tnSingular || scTitleNorm === `${tnSingular}s`) && sc < 150) {
          sc += 260;
        }
        const isOfficialUser =
          artistLow.length > 0 && (scUser === artistLow || scUser.includes(artistLow));
        if (isOfficialUser) sc += 90;
        if (isOfficialUser && it.user?.verified) sc += 140;
        return { it, sc, isOfficialUser };
      })
      .sort((a, b) => b.sc - a.sc);

    for (const { it, sc, isOfficialUser } of ranked) {
      const scTitle = fold(it.title || '');
      if (scTitle.includes(' x ') && !tLow.includes(' x ')) continue;
      // Only trust SoundCloud if it's the official artist account OR matches duration tightly (±15s)
      const durOk = targetDurMs > 0 && Math.abs(targetDurMs - (it.duration || 0)) <= 15_000;
      if (!isOfficialUser && !durOk) continue;
      if (sc < 195) continue;
      const trans = (it.media?.transcodings ?? []).filter(
        (t) =>
          !t.snipped &&
          Boolean(t.url) &&
          (t.format?.protocol === 'progressive' || t.format?.protocol === 'hls')
      );
      const prog = trans.find((t) => t.format?.protocol === 'progressive');
      const hls = trans.find(
        (t) => t.format?.protocol === 'hls' && t.format?.mime_type?.includes('mp4a.40.2')
      );
      const pick = prog || hls;
      if (!pick?.url) continue;
      const sep = pick.url.includes('?') ? '&' : '?';
      const auth = encodeURIComponent(it.track_authorization || '');
      const stRes = await fetch(
        `${pick.url}${sep}client_id=${cid}&track_authorization=${auth}`,
        { headers: { 'User-Agent': WEB_UA } }
      );
      if (!stRes.ok) continue;
      const stJson = (await stRes.json()) as { url?: string };
      if (stJson.url) {
        return {
          url: stJson.url,
          title: it.title || '',
          user: it.user?.username || '',
          verified: Boolean(it.user?.verified),
        };
      }
    }
  } catch {
    // ignore
  }
  return null;
}

export default {
  async fetch(
    request: Request,
    _env: unknown,
    ctx: { waitUntil: (p: Promise<unknown>) => void }
  ): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders() });
    }
    const url = new URL(request.url);
    if (url.pathname === '/health') {
      return new Response(JSON.stringify({ ok: true }), {
        headers: corsHeaders({ 'Content-Type': 'application/json' }),
      });
    }
    if (url.pathname !== '/audio') {
      return new Response('Not Found', { status: 404, headers: corsHeaders() });
    }

    const title = url.searchParams.get('title') || '';
    const artist = url.searchParams.get('artist') || '';
    const durMs = Number(url.searchParams.get('durationMs') || '0') || 0;
    const debug = url.searchParams.get('debug') === '1';
    const debugLog: string[] = [];
    const vid = url.searchParams.get('videoId') || '';

    const reqRange = request.headers.get('Range');
    const cacheKey = title && artist ? `${normTitle(title)}|${normTitle(artist)}` : vid;

    // Fast-path: reuse cached resolved googlevideo URL so Range #2, #3 & seeks NEVER hit YouTube player again!
    if (!debug) {
      const cached = await getEdgeCachedStream(url.origin, cacheKey);
      if (cached) {
        try {
          const upstream = await fetch(cached.url, {
            headers: { 'User-Agent': cached.ua, Range: reqRange || 'bytes=0-' },
          });
          if (upstream.ok || upstream.status === 206) {
            const outHeaders: Record<string, string> = {
              'Content-Type': upstream.headers.get('Content-Type') || 'audio/mp4',
              'Accept-Ranges': 'bytes',
              'Cache-Control': 'no-store',
              'X-Loom-Cache': 'HIT',
            };
            const cl = upstream.headers.get('Content-Length');
            if (cl) outHeaders['Content-Length'] = cl;
            const cr = upstream.headers.get('Content-Range');
            if (cr) outHeaders['Content-Range'] = cr;
            return new Response(upstream.body, {
              status: upstream.status,
              headers: corsHeaders(outHeaders),
            });
          }
          ctx.waitUntil(deleteEdgeCachedStream(url.origin, cacheKey));
        } catch {
          ctx.waitUntil(deleteEdgeCachedStream(url.origin, cacheKey));
        }
      }
    }

    // Strict 3-tier cascade (matches Desktop & Android!):
    // Tier 1: YouTube Music Official Songs ONLY (NEVER blindly trust catalog videoId which may be a YT Web fan upload!)
    const ytmVids = title ? await findYtmSongIds(title, artist, durMs) : vid.length === 11 ? [vid] : [];
    debugLog.push(`ytmVids=${JSON.stringify(ytmVids)}`);

    for (const candidate of ytmVids) {
      const hit = await resolveAndFetchStream(candidate, reqRange, debug, debugLog);
      if (!hit) continue;
      if (debug) {
        return new Response(JSON.stringify({ ok: true, tier: 'ytm', candidate, debugLog }, null, 2), {
          headers: corsHeaders({ 'Content-Type': 'application/json' }),
        });
      }
      if (hit.response) {
        const mem = resolvedStreamCache.get(candidate);
        if (mem) ctx.waitUntil(putEdgeCachedStream(url.origin, cacheKey, mem.url, mem.ua));
        return hit.response;
      }
    }

    // Tier 2: SoundCloud Official / Verified (beats random YouTube Web fan reuploads!)
    const scHit = await resolveSoundCloudStream(title, artist, durMs);
    if (scHit) {
      if (debug) {
        return new Response(
          JSON.stringify(
            {
              ok: true,
              tier: 'soundcloud',
              source: 'soundcloud',
              scTitle: scHit.title,
              scUser: scHit.user,
              scVerified: scHit.verified,
              scUrl: scHit.url,
              debugLog,
            },
            null,
            2
          ),
          { headers: corsHeaders({ 'Content-Type': 'application/json' }) }
        );
      }
      return new Response(null, {
        status: 302,
        headers: corsHeaders({ Location: scHit.url, 'Cache-Control': 'no-store' }),
      });
    }

    // Tier 3: YouTube Web / passed videoId fallback ONLY if neither YTM Official Songs nor SoundCloud had a match
    const webVids = await findYtWebIds(title, artist, durMs);
    if (vid.length === 11 && !webVids.includes(vid)) webVids.unshift(vid);
    debugLog.push(`webVids=${JSON.stringify(webVids)}`);
    for (const candidate of webVids) {
      const hit = await resolveAndFetchStream(candidate, reqRange, debug, debugLog);
      if (!hit) continue;
      if (debug) {
        return new Response(JSON.stringify({ ok: true, tier: 'ytweb', candidate, debugLog }, null, 2), {
          headers: corsHeaders({ 'Content-Type': 'application/json' }),
        });
      }
      if (hit.response) {
        const mem = resolvedStreamCache.get(candidate);
        if (mem) ctx.waitUntil(putEdgeCachedStream(url.origin, cacheKey, mem.url, mem.ua));
        return hit.response;
      }
    }

    return new Response(JSON.stringify({ error: 'No playable stream found', debugLog }, null, 2), {
      status: 404,
      headers: corsHeaders({ 'Content-Type': 'application/json' }),
    });
  },
};
