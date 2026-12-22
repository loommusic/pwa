import type {
  ApiConnectDevice,
  ApiLyrics,
  ApiPlaylist,
  ApiPlaylistItem,
  ApiTrack,
  ApiWrapped,
  UserProfile,
} from './types';

export const DEFAULT_API_URL =
  (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/+$/, '') ||
  'https://api.nordicproject.tech/api/v1';

async function apiFetch<T>(
  path: string,
  token: string | null,
  init: RequestInit = {}
): Promise<T> {
  const headers: Record<string, string> = {
    ...(init.headers as Record<string, string> | undefined),
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (init.body && typeof init.body === 'string' && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(`${DEFAULT_API_URL}${path}`, { ...init, headers });
  const text = await res.text();
  let data: unknown = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = {};
  }
  if (!res.ok) {
    const errObj = data as { error?: string; message?: string };
    throw new Error(errObj.error || errObj.message || `Request failed (${res.status})`);
  }
  return data as T;
}

export async function loginWithPassword(
  email: string,
  password: string
): Promise<{ token: string; user: UserProfile }> {
  return apiFetch('/auth/login', null, {
    method: 'POST',
    body: JSON.stringify({ identifier: email, password }),
  });
}

export async function registerWithPassword(
  email: string,
  username: string,
  password: string
): Promise<{ token: string; user: UserProfile }> {
  return apiFetch('/auth/register', null, {
    method: 'POST',
    body: JSON.stringify({ email, username, password }),
  });
}

export function getOAuthUrl(provider: 'google' | 'discord'): string {
  const redirect = encodeURIComponent(window.location.origin + window.location.pathname);
  return `${DEFAULT_API_URL}/auth/oauth/${provider}?redirect_uri=${redirect}`;
}

export async function fetchMe(token: string): Promise<UserProfile> {
  const res = await apiFetch<{ user: UserProfile }>('/me', token);
  return res.user;
}

export async function logoutRemote(token: string): Promise<void> {
  await apiFetch('/auth/logout', token, { method: 'POST' }).catch(() => undefined);
}

export async function updateProfile(
  token: string,
  patch: { displayName?: string; bio?: string; audioQuality?: 'low' | 'medium' | 'high' }
): Promise<UserProfile> {
  const res = await apiFetch<{ user: UserProfile }>('/me', token, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
  return res.user;
}

export async function searchTracks(token: string, query: string): Promise<ApiTrack[]> {
  const res = await apiFetch<{ tracks?: ApiTrack[] }>(
    `/search?q=${encodeURIComponent(query)}&limit=24`,
    token
  );
  return res.tracks ?? [];
}

export async function fetchRecommendations(token: string): Promise<ApiTrack[]> {
  const res = await apiFetch<{ tracks?: ApiTrack[] }>('/me/recommendations', token);
  return res.tracks ?? [];
}

export async function fetchHistory(token: string): Promise<ApiTrack[]> {
  const res = await apiFetch<{ history?: Array<{ track?: ApiTrack }>; tracks?: ApiTrack[] }>(
    '/me/history?limit=30',
    token
  );
  if (res.tracks) return res.tracks;
  const out: ApiTrack[] = [];
  const seen = new Set<string>();
  for (const h of res.history ?? []) {
    if (h.track && !seen.has(h.track.id)) {
      seen.add(h.track.id);
      out.push(h.track);
    }
  }
  return out;
}

export async function recordHistory(
  token: string,
  track: ApiTrack,
  listenedMs = 15000
): Promise<void> {
  await apiFetch('/me/history', token, {
    method: 'POST',
    body: JSON.stringify({ trackId: track.id, listenedMs }),
  }).catch(() => undefined);
}

export async function fetchTrackRadio(token: string, trackId: string): Promise<ApiTrack[]> {
  const res = await apiFetch<{ tracks?: ApiTrack[] }>(
    `/tracks/${encodeURIComponent(trackId)}/radio?limit=18`,
    token
  );
  return res.tracks ?? [];
}

export async function resolveTrackYouTubeId(
  token: string,
  track: ApiTrack
): Promise<string | null> {
  try {
    const params = new URLSearchParams({
      title: track.title,
      artist: track.artists[0] ?? '',
    });
    const res = await apiFetch<{ videoId?: string }>(
      `/tracks/${encodeURIComponent(track.id)}/yt-id?${params.toString()}`,
      token
    );
    return res.videoId ?? null;
  } catch {
    return null;
  }
}

export async function resolveTrackStreamJson(
  token: string,
  trackId: string,
  quality: 'low' | 'medium' | 'high' = 'high'
): Promise<string | null> {
  try {
    const res = await apiFetch<{ stream?: { url?: string } }>(
      `/tracks/${encodeURIComponent(trackId)}/resolve?quality=${quality}`,
      token
    );
    return res.stream?.url ?? null;
  } catch {
    return null;
  }
}

export async function reportWrongAudio(token: string, track: ApiTrack): Promise<void> {
  await apiFetch(`/tracks/${encodeURIComponent(track.id)}/report`, token, {
    method: 'POST',
    body: JSON.stringify({
      title: track.title,
      artists: track.artists,
      album: track.album ?? null,
      durationMs: track.durationMs,
      coverUrl: track.coverUrl ?? null,
      reason: 'Wrong audio playing (iOS PWA)',
    }),
  });
}

export async function fetchLyrics(token: string, trackId: string): Promise<ApiLyrics | null> {
  try {
    const res = await apiFetch<{ lyrics?: ApiLyrics }>(
      `/lyrics/${encodeURIComponent(trackId)}`,
      token
    );
    return res.lyrics ?? null;
  } catch {
    return null;
  }
}

export async function fetchLikedTracks(token: string): Promise<ApiTrack[]> {
  const res = await apiFetch<{ tracks?: ApiTrack[]; likes?: Array<{ track?: ApiTrack }> }>(
    '/me/likes',
    token
  );
  if (res.tracks) return res.tracks;
  return (res.likes ?? []).map((l) => l.track).filter((t): t is ApiTrack => Boolean(t));
}

export async function toggleLikeTrack(
  token: string,
  trackId: string,
  currentlyLiked: boolean
): Promise<void> {
  await apiFetch(`/me/likes/${encodeURIComponent(trackId)}`, token, {
    method: currentlyLiked ? 'DELETE' : 'PUT',
  });
}

export async function fetchPlaylists(token: string): Promise<ApiPlaylist[]> {
  const res = await apiFetch<{ playlists?: ApiPlaylist[] }>('/playlists', token);
  return res.playlists ?? [];
}

export async function createPlaylist(
  token: string,
  name: string,
  description = ''
): Promise<ApiPlaylist> {
  const res = await apiFetch<{ playlist: ApiPlaylist }>('/playlists', token, {
    method: 'POST',
    body: JSON.stringify({ name, description }),
  });
  return res.playlist;
}

export async function fetchPlaylistDetail(
  token: string,
  playlistId: string
): Promise<{ playlist: ApiPlaylist; items: ApiPlaylistItem[] }> {
  const res = await apiFetch<{ playlist: ApiPlaylist; items?: ApiPlaylistItem[] }>(
    `/playlists/${encodeURIComponent(playlistId)}`,
    token
  );
  return { playlist: res.playlist, items: res.items ?? [] };
}

export async function addTrackToPlaylist(
  token: string,
  playlistId: string,
  trackId: string
): Promise<void> {
  await apiFetch(`/playlists/${encodeURIComponent(playlistId)}/tracks`, token, {
    method: 'POST',
    body: JSON.stringify({ trackId }),
  });
}

export async function removeTrackFromPlaylist(
  token: string,
  playlistId: string,
  itemId: string
): Promise<void> {
  await apiFetch(
    `/playlists/${encodeURIComponent(playlistId)}/tracks/${encodeURIComponent(itemId)}`,
    token,
    { method: 'DELETE' }
  );
}

export async function importPlaylist(
  token: string,
  url: string,
  name?: string
): Promise<{ id: string; status: string }> {
  const res = await apiFetch<{ job: { id: string; status: string } }>('/import/playlist', token, {
    method: 'POST',
    body: JSON.stringify({ url, name: name || undefined }),
  });
  return res.job;
}

export async function fetchWrapped(
  token: string,
  period: '7d' | '30d' | 'all' = '30d'
): Promise<ApiWrapped> {
  const res = await apiFetch<{ wrapped: ApiWrapped }>(`/me/wrapped?period=${period}`, token);
  return res.wrapped;
}

export async function fetchConnectDevices(token: string): Promise<ApiConnectDevice[]> {
  const res = await apiFetch<{ devices?: ApiConnectDevice[] }>('/connect/devices', token);
  return res.devices ?? [];
}

export async function transferConnectPlayback(
  token: string,
  targetDeviceId: string,
  play = true
): Promise<void> {
  await apiFetch('/connect/transfer', token, {
    method: 'POST',
    body: JSON.stringify({ targetDeviceId, play }),
  });
}

export async function sendConnectCommand(
  token: string,
  targetDeviceId: string,
  command: string,
  payload: Record<string, unknown> = {}
): Promise<void> {
  await apiFetch('/connect/command', token, {
    method: 'POST',
    body: JSON.stringify({ targetDeviceId, command, payload }),
  });
}

export function getConnectWsUrl(token: string, deviceId: string, deviceName: string): string {
  const wsBase = DEFAULT_API_URL.replace(/^http/i, 'ws');
  const params = new URLSearchParams({
    token,
    deviceId,
    deviceName,
    deviceType: 'ios',
  });
  return `${wsBase}/connect/ws?${params.toString()}`;
}
