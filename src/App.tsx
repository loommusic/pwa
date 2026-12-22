import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  Check,
  Download,
  Heart,
  Home,
  Laptop2,
  Library,
  LogOut,
  Moon,
  MoreHorizontal,
  Pause,
  Play,
  Plus,
  Search,
  Shuffle,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import * as api from './api';
import { DEFAULT_FX, LoomIosAudioEngine } from './audioEngine';
import { resolveClientAudioSource } from './audioResolver';
import { AuthScreen } from './components/AuthScreen';
import { NowPlayingOverlay } from './components/NowPlayingOverlay';
import { PlatformGate } from './components/PlatformGate';
import {
  ConnectSheet,
  PlaylistPickerSheet,
  QueueSheet,
  StudioToolsSheet,
  TrackActionSheet,
} from './components/Sheets';
import { VisualLyricsOverlay } from './components/VisualLyricsOverlay';
import { detectPlatform } from './platform';
import {
  ACCENT_PRESETS,
  type ApiConnectDevice,
  type ApiLyrics,
  type ApiPlaylist,
  type ApiPlaylistItem,
  type ApiTrack,
  type ApiWrapped,
  type StudioFxState,
  type TabKey,
  type UserProfile,
  type VisualLyricsMode,
} from './types';

const STORAGE_TOKEN = 'loom_pwa_token';
const STORAGE_DARK = 'loom_pwa_dark';
const STORAGE_ACCENT = 'loom_pwa_accent';
const STORAGE_DEVICE_ID = 'loom_pwa_device_id';
const STORAGE_SEARCHES = 'loom_pwa_recent_searches';

function getOrCreateDeviceId(): string {
  const existing = localStorage.getItem(STORAGE_DEVICE_ID);
  if (existing) return existing;
  const id = `ios-${Math.random().toString(36).slice(2, 10)}-${Date.now().toString(36)}`;
  localStorage.setItem(STORAGE_DEVICE_ID, id);
  return id;
}

const GENRES: Array<{ name: string; gradient: string }> = [
  { name: 'Rap', gradient: 'linear-gradient(135deg, #F97316, #DC2626)' },
  { name: 'Pop', gradient: 'linear-gradient(135deg, #EC4899, #8B5CF6)' },
  { name: 'Electronic', gradient: 'linear-gradient(135deg, #06B6D4, #2563EB)' },
  { name: 'R&B', gradient: 'linear-gradient(135deg, #9333EA, #DB2777)' },
  { name: 'Rock', gradient: 'linear-gradient(135deg, #EF4444, #991B1B)' },
  { name: 'Afrobeats', gradient: 'linear-gradient(135deg, #10B981, #047857)' },
  { name: 'Jazz', gradient: 'linear-gradient(135deg, #D97706, #92400E)' },
  { name: 'Indie', gradient: 'linear-gradient(135deg, #6366F1, #3B82F6)' },
];

export const App: React.FC = () => {
  const platform = useMemo(() => detectPlatform(), []);

  const [darkMode, setDarkMode] = useState<boolean>(
    () => localStorage.getItem(STORAGE_DARK) === '1'
  );
  const [accentHex, setAccentHex] = useState<string>(
    () => localStorage.getItem(STORAGE_ACCENT) || ACCENT_PRESETS[0].hex
  );

  useEffect(() => {
    const preset = ACCENT_PRESETS.find((p) => p.hex === accentHex) ?? ACCENT_PRESETS[0];
    const root = document.documentElement;
    root.dataset.theme = darkMode ? 'dark' : 'light';
    root.style.setProperty('--accent', preset.hex);
    root.style.setProperty('--accent-hover', preset.hover);
    root.style.setProperty('--accent-soft', preset.soft);
    const meta = document.getElementById('meta-theme-color');
    if (meta) meta.setAttribute('content', darkMode ? '#0E0E13' : '#FFFFFF');
    localStorage.setItem(STORAGE_DARK, darkMode ? '1' : '0');
    localStorage.setItem(STORAGE_ACCENT, preset.hex);
  }, [darkMode, accentHex]);

  // STRICT PLATFORM GATE: Only iOS / Android Standalone PWA runs the web app!
  if (platform.mode !== 'ios-standalone') {
    return <PlatformGate platform={platform} />;
  }

  return (
    <LoomIosApp
      darkMode={darkMode}
      setDarkMode={setDarkMode}
      accentHex={accentHex}
      setAccentHex={setAccentHex}
    />
  );
};

const LoomIosApp: React.FC<{
  darkMode: boolean;
  setDarkMode: (v: boolean) => void;
  accentHex: string;
  setAccentHex: (hex: string) => void;
}> = ({ darkMode, setDarkMode, accentHex, setAccentHex }) => {
  const engineRef = useRef<LoomIosAudioEngine | null>(null);
  if (!engineRef.current) engineRef.current = new LoomIosAudioEngine();
  const engine = engineRef.current;

  const myDeviceId = useMemo(() => getOrCreateDeviceId(), []);
  const wsRef = useRef<WebSocket | null>(null);

  // Session & Hydration
  const [token, setToken] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const urlTok = params.get('token');
    if (urlTok) {
      localStorage.setItem(STORAGE_TOKEN, urlTok);
      window.history.replaceState({}, '', '/');
      return urlTok;
    }
    return localStorage.getItem(STORAGE_TOKEN);
  });
  const [user, setUser] = useState<UserProfile | null>(null);
  const [booting, setBooting] = useState<boolean>(Boolean(token));

  // Navigation & Library Data
  const [tab, setTab] = useState<TabKey>('home');
  const [prevTab, setPrevTab] = useState<TabKey>('home');
  const [libSub, setLibSub] = useState<'playlists' | 'likes' | 'recent'>('playlists');
  const [recommendations, setRecommendations] = useState<ApiTrack[]>([]);
  const [recentTracks, setRecentTracks] = useState<ApiTrack[]>([]);
  const [likedTracks, setLikedTracks] = useState<ApiTrack[]>([]);
  const [playlists, setPlaylists] = useState<ApiPlaylist[]>([]);
  const [activePlaylist, setActivePlaylist] = useState<{
    playlist: ApiPlaylist;
    items: ApiPlaylistItem[];
  } | null>(null);
  const [activeArtist, setActiveArtist] = useState<{
    name: string;
    coverUrl: string | null;
    tracks: ApiTrack[];
    loading: boolean;
  } | null>(null);

  // Search
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<ApiTrack[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [recentSearches, setRecentSearches] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_SEARCHES) || '[]');
    } catch {
      return [];
    }
  });

  // Wrapped
  const [wrappedPeriod, setWrappedPeriod] = useState<'7d' | '30d' | 'all'>('30d');
  const [wrapped, setWrapped] = useState<ApiWrapped | null>(null);

  // Playback & Lyrics
  const [currentTrack, setCurrentTrack] = useState<ApiTrack | null>(null);
  const [queue, setQueue] = useState<ApiTrack[]>([]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [audioLoading, setAudioLoading] = useState(false);
  const [positionMs, setPositionMs] = useState(0);
  const [durationMs, setDurationMs] = useState(0);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState(false);
  const [lyrics, setLyrics] = useState<ApiLyrics | null>(null);
  const [lyricsLoading, setLyricsLoading] = useState(false);
  const [fx, setFx] = useState<StudioFxState>(DEFAULT_FX);

  // Sleeper
  const [sleepEndAt, setSleepEndAt] = useState<number | null>(null);
  const [sleepRemainingSec, setSleepRemainingSec] = useState<number | null>(null);
  const [sleepEndOfTrack, setSleepEndOfTrack] = useState(false);

  // Loom Connect
  const [connectDevices, setConnectDevices] = useState<ApiConnectDevice[]>([]);
  const [connectOnline, setConnectOnline] = useState(false);
  const [remoteTargetId, setRemoteTargetId] = useState<string | null>(null);

  // Overlays & Modals
  const [nowPlayingOpen, setNowPlayingOpen] = useState(false);
  const [visualLyricsMode, setVisualLyricsMode] = useState<VisualLyricsMode | null>(null);
  const [studioOpen, setStudioOpen] = useState(false);
  const [connectOpen, setConnectOpen] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  const [actionTarget, setActionTarget] = useState<{
    track: ApiTrack;
    removableItemId?: string | null;
  } | null>(null);
  const [playlistPickerTrack, setPlaylistPickerTrack] = useState<ApiTrack | null>(null);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [importUrl, setImportUrl] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [displayNameDraft, setDisplayNameDraft] = useState('');
  const [toast, setToast] = useState<{ msg: string; err?: boolean } | null>(null);

  const likedIds = useMemo(() => new Set(likedTracks.map((t) => t.id)), [likedTracks]);
  const hasActiveFx =
    Math.abs(fx.speed - 1.0) > 0.01 ||
    fx.reverb ||
    fx.eqEnabled ||
    sleepRemainingSec !== null ||
    sleepEndOfTrack;

  const showToast = useCallback((msg: string, err = false) => {
    setToast({ msg, err });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2800);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Hydrate initial data
  const hydrate = useCallback(async (tok: string) => {
    try {
      const me = await api.fetchMe(tok);
      setUser(me);
      setDisplayNameDraft(me.displayName || me.username);
      const [recs, hist, likes, pls, devs] = await Promise.all([
        api.fetchRecommendations(tok).catch(() => []),
        api.fetchHistory(tok).catch(() => []),
        api.fetchLikedTracks(tok).catch(() => []),
        api.fetchPlaylists(tok).catch(() => []),
        api.fetchConnectDevices(tok).catch(() => []),
      ]);
      setRecommendations(recs);
      setRecentTracks(hist);
      setLikedTracks(likes);
      setPlaylists(pls);
      setConnectDevices(devs);
    } catch {
      localStorage.removeItem(STORAGE_TOKEN);
      setToken(null);
      setUser(null);
    } finally {
      setBooting(false);
    }
  }, []);

  useEffect(() => {
    if (token) hydrate(token);
    else setBooting(false);
  }, [token, hydrate]);

  // Wrapped loader
  useEffect(() => {
    if (tab === 'wrapped' && token) {
      api.fetchWrapped(token, wrappedPeriod).then(setWrapped).catch(() => undefined);
    }
  }, [tab, wrappedPeriod, token]);

  // Broadcast playback state over Loom Connect
  const broadcastConnect = useCallback(
    (overrides?: Partial<{ isPlaying: boolean; positionMs: number; track: ApiTrack | null }>) => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN || remoteTargetId) return;
      const tr = overrides?.track !== undefined ? overrides.track : currentTrack;
      if (!tr) return;
      ws.send(
        JSON.stringify({
          type: 'state_sync',
          state: {
            track: tr,
            isPlaying: overrides?.isPlaying ?? isPlaying,
            positionMs: overrides?.positionMs ?? positionMs,
            durationMs: durationMs || tr.durationMs,
            shuffle,
            repeat,
          },
        })
      );
    },
    [currentTrack, isPlaying, positionMs, durationMs, shuffle, repeat, remoteTargetId]
  );

  // Play track locally or on remote Loom Connect target
  const playTrackLocal = useCallback(
    (track: ApiTrack, newQueue?: ApiTrack[], startMs = 0) => {
      if (!token) return;
      let nextFx = fx;
      if (!fx.keepAcrossTracks && (fx.speed !== 1.0 || fx.reverb)) {
        nextFx = { ...fx, speed: 1.0, preservePitch: true, reverb: false };
        setFx(nextFx);
      }
      if (newQueue) setQueue(newQueue);
      setCurrentTrack(track);
      setAudioLoading(true);
      setPositionMs(startMs);
      setDurationMs(track.durationMs || 0);
      setRecentTracks((prev) => [track, ...prev.filter((t) => t.id !== track.id)].slice(0, 30));

      resolveClientAudioSource(track, token)
        .then((source) => {
          engine.loadSource(source, track, nextFx, startMs);
        })
        .catch(() => {
          setAudioLoading(false);
          setIsPlaying(false);
          showToast(`Could not resolve audio for "${track.title}"`, true);
        });

      setLyrics(null);
      setLyricsLoading(true);
      api
        .fetchLyrics(token, track.id)
        .then((l) => setLyrics(l))
        .finally(() => setLyricsLoading(false));

      api.recordHistory(token, track, 15000);
      broadcastConnect({ track, isPlaying: true, positionMs: startMs });
    },
    [token, fx, user, engine, broadcastConnect, showToast]
  );

  const playTrack = useCallback(
    (track: ApiTrack, newQueue?: ApiTrack[]) => {
      if (remoteTargetId && token) {
        const sendQueue = (newQueue ?? queue).slice(0, 25);
        setCurrentTrack(track);
        if (newQueue) setQueue(newQueue);
        setIsPlaying(true);
        setPositionMs(0);
        setDurationMs(track.durationMs || 0);
        const ws = wsRef.current;
        const payload = { track, queue: sendQueue, positionMs: 0, play: true };
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(
            JSON.stringify({
              type: 'command',
              targetDeviceId: remoteTargetId,
              command: 'play_track',
              payload,
            })
          );
        } else {
          api.sendConnectCommand(token, remoteTargetId, 'play_track', payload);
        }
        return;
      }
      playTrackLocal(track, newQueue);
    },
    [remoteTargetId, token, queue, playTrackLocal]
  );

  const playNext = useCallback(() => {
    if (remoteTargetId && token) {
      api.sendConnectCommand(token, remoteTargetId, 'next');
      return;
    }
    if (!queue.length) return;
    const curIdx = currentTrack ? queue.findIndex((t) => t.id === currentTrack.id) : -1;
    const nextIdx =
      shuffle && queue.length > 1
        ? (curIdx + 1 + Math.floor(Math.random() * (queue.length - 1))) % queue.length
        : (curIdx + 1) % queue.length;
    playTrackLocal(queue[nextIdx]);
  }, [remoteTargetId, token, queue, currentTrack, shuffle, playTrackLocal]);

  const playPrev = useCallback(() => {
    if (remoteTargetId && token) {
      api.sendConnectCommand(token, remoteTargetId, 'prev');
      return;
    }
    if (positionMs > 3500) {
      engine.seekMs(0);
      setPositionMs(0);
      return;
    }
    if (!queue.length) return;
    const curIdx = currentTrack ? queue.findIndex((t) => t.id === currentTrack.id) : 0;
    const prevIdx = curIdx <= 0 ? queue.length - 1 : curIdx - 1;
    playTrackLocal(queue[prevIdx]);
  }, [remoteTargetId, token, positionMs, engine, queue, currentTrack, playTrackLocal]);

  const togglePlay = useCallback(() => {
    if (remoteTargetId && token) {
      const next = !isPlaying;
      setIsPlaying(next);
      api.sendConnectCommand(token, remoteTargetId, next ? 'play' : 'pause');
      return;
    }
    if (!currentTrack) return;
    if (engine.isPaused()) {
      engine.play();
    } else {
      engine.pause();
    }
  }, [remoteTargetId, token, isPlaying, currentTrack, engine]);

  const seekTo = useCallback(
    (ms: number) => {
      setPositionMs(ms);
      if (remoteTargetId && token) {
        api.sendConnectCommand(token, remoteTargetId, 'seek', { positionMs: ms });
        return;
      }
      engine.seekMs(ms);
    },
    [remoteTargetId, token, engine]
  );

  // Unified Audio Engine callbacks + MediaSession
  useEffect(() => {
    engine.setCallbacks({
      onPlay: () => {
        setIsPlaying(true);
        setAudioLoading(false);
      },
      onPause: () => setIsPlaying(false),
      onBuffering: () => setAudioLoading(true),
      onTime: (pos, dur) => {
        setPositionMs(pos);
        if (dur > 0) setDurationMs(dur);
      },
      onEnded: () => {
        if (sleepEndOfTrack) {
          setSleepEndOfTrack(false);
          setIsPlaying(false);
          engine.setVolume(1);
          showToast('Sleep timer ended — playback paused');
          return;
        }
        if (repeat && currentTrack) {
          playTrackLocal(currentTrack);
        } else {
          playNext();
        }
      },
      onError: (msg) => {
        setAudioLoading(false);
        setIsPlaying(false);
        showToast(msg, true);
      },
    });

    engine.bindMediaSessionHandlers({
      onPlay: () => engine.play(),
      onPause: () => engine.pause(),
      onNext: playNext,
      onPrev: playPrev,
      onSeek: seekTo,
    });
  }, [
    engine,
    repeat,
    currentTrack,
    sleepEndOfTrack,
    playNext,
    playPrev,
    playTrackLocal,
    seekTo,
    showToast,
  ]);

  // Sleeper countdown & gentle 5s fade-out
  useEffect(() => {
    if (!sleepEndAt) {
      setSleepRemainingSec(null);
      return;
    }
    const id = window.setInterval(() => {
      const remMs = sleepEndAt - Date.now();
      if (remMs <= 0) {
        engine.pause();
        engine.setVolume(1);
        setSleepEndAt(null);
        setSleepRemainingSec(null);
        showToast('Sleep timer ended — playback paused');
      } else {
        setSleepRemainingSec(Math.ceil(remMs / 1000));
        if (remMs <= 5000) {
          engine.setVolume(Math.max(0.05, remMs / 5000));
        }
      }
    }, 500);
    return () => window.clearInterval(id);
  }, [sleepEndAt, engine, showToast]);

  // Loom Connect WebSocket
  useEffect(() => {
    if (!token || !user) return;
    const ws = new WebSocket(api.getConnectWsUrl(token, myDeviceId, 'Mobile (Loom PWA)'));
    wsRef.current = ws;

    ws.onopen = () => setConnectOnline(true);
    ws.onclose = () => setConnectOnline(false);
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === 'devices' && Array.isArray(msg.devices)) {
          setConnectDevices(msg.devices);
        } else if (msg.type === 'state_sync' && msg.fromDeviceId === remoteTargetId && msg.state) {
          if (msg.state.track) setCurrentTrack(msg.state.track);
          setIsPlaying(Boolean(msg.state.isPlaying));
          setPositionMs(Number(msg.state.positionMs) || 0);
          if (msg.state.durationMs) setDurationMs(Number(msg.state.durationMs));
        } else if (msg.type === 'command') {
          if (msg.command === 'play_track' && msg.payload?.track) {
            setRemoteTargetId(null);
            playTrackLocal(msg.payload.track, msg.payload.queue, msg.payload.positionMs || 0);
          } else if (msg.command === 'play') {
            setRemoteTargetId(null);
            engine.play();
          } else if (msg.command === 'pause') {
            engine.pause();
          } else if (msg.command === 'next') {
            playNext();
          } else if (msg.command === 'prev') {
            playPrev();
          } else if (msg.command === 'seek' && typeof msg.payload?.positionMs === 'number') {
            engine.seekMs(msg.payload.positionMs);
          }
        }
      } catch {
        // ignore malformed frame
      }
    };

    return () => {
      ws.close();
      wsRef.current = null;
    };
  }, [token, user, myDeviceId, remoteTargetId, engine, playTrackLocal, playNext, playPrev]);

  const handleSelectConnectDevice = async (deviceId: string) => {
    if (!token) return;
    if (deviceId === myDeviceId) {
      setRemoteTargetId(null);
      await api.transferConnectPlayback(token, myDeviceId, true).catch(() => undefined);
      if (currentTrack) playTrackLocal(currentTrack, undefined, positionMs);
      showToast('Listening on this device');
      return;
    }
    engine.pause();
    setRemoteTargetId(deviceId);
    if (currentTrack) {
      await api
        .sendConnectCommand(token, deviceId, 'play_track', {
          track: currentTrack,
          queue: queue.slice(0, 25),
          positionMs,
          play: true,
        })
        .catch(() => undefined);
    }
    await api.transferConnectPlayback(token, deviceId, true).catch(() => undefined);
    const targetName = connectDevices.find((d) => d.deviceId === deviceId)?.deviceName || 'device';
    showToast(`Listening on ${targetName}`);
  };

  const runSearch = async (q: string) => {
    const clean = q.trim();
    if (!clean || !token) return;
    setSearchQuery(clean);
    setSearchLoading(true);
    const nextHist = [
      clean,
      ...recentSearches.filter((s) => s.toLowerCase() !== clean.toLowerCase()),
    ].slice(0, 8);
    setRecentSearches(nextHist);
    localStorage.setItem(STORAGE_SEARCHES, JSON.stringify(nextHist));
    try {
      const tracks = await api.searchTracks(token, clean);
      setSearchResults(tracks);
    } catch {
      showToast('Search failed', true);
    } finally {
      setSearchLoading(false);
    }
  };

  const handleToggleLike = async (track: ApiTrack) => {
    if (!token) return;
    const isLiked = likedIds.has(track.id);
    setLikedTracks((prev) =>
      isLiked ? prev.filter((t) => t.id !== track.id) : [track, ...prev]
    );
    try {
      await api.toggleLikeTrack(token, track.id, isLiked);
    } catch {
      showToast('Could not update Liked Songs', true);
    }
  };

  const handleStartRadio = async (track: ApiTrack) => {
    if (!token) return;
    playTrack(track, [track]);
    showToast(`Starting radio from "${track.title}"...`);
    try {
      const radio = await api.fetchTrackRadio(token, track.id);
      if (radio.length) {
        setQueue((prev) => [...prev, ...radio.filter((r) => !prev.some((p) => p.id === r.id))]);
        showToast(`Radio ready • ${radio.length} tracks`);
      }
    } catch {
      // ignore
    }
  };

  const handleReportWrongAudio = async (track: ApiTrack) => {
    if (!token) return;
    showToast(`Reporting "${track.title}"...`);
    try {
      await api.reportWrongAudio(token, track);
      showToast('Reported wrong audio — thank you!');
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Report failed', true);
    }
  };

  const openArtist = async (artistName: string) => {
    const clean = artistName.trim();
    if (!clean || !token) return;
    setNowPlayingOpen(false);
    setVisualLyricsMode(null);
    setActivePlaylist(null);
    setActiveArtist({ name: clean, coverUrl: null, tracks: [], loading: true });
    try {
      const results = await api.searchTracks(token, clean);
      const low = clean.toLowerCase();
      const filtered = results.filter((t) =>
        t.artists.some((a) => {
          const al = a.toLowerCase();
          return al === low || al.includes(low) || low.includes(al);
        })
      );
      const tracks = filtered.length ? filtered : results;
      setActiveArtist({
        name: clean,
        coverUrl: tracks[0]?.coverUrl ?? null,
        tracks,
        loading: false,
      });
    } catch {
      setActiveArtist((prev) => (prev ? { ...prev, loading: false } : null));
    }
  };

  const openPlaylist = async (pl: ApiPlaylist) => {
    if (!token) return;
    try {
      const detail = await api.fetchPlaylistDetail(token, pl.id);
      setActivePlaylist(detail);
    } catch {
      showToast('Failed to open playlist', true);
    }
  };

  const handleCreatePlaylist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !newPlaylistName.trim()) return;
    try {
      const pl = await api.createPlaylist(token, newPlaylistName.trim());
      setPlaylists((prev) => [pl, ...prev]);
      setNewPlaylistName('');
      setShowCreateModal(false);
      showToast(`Created "${pl.name}"`);
    } catch {
      showToast('Could not create playlist', true);
    }
  };

  const handleImportPlaylist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !importUrl.trim()) return;
    try {
      await api.importPlaylist(token, importUrl.trim());
      setImportUrl('');
      setShowImportModal(false);
      showToast('Import started — refreshing library shortly');
      window.setTimeout(() => {
        api.fetchPlaylists(token).then(setPlaylists).catch(() => undefined);
      }, 3000);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Import failed', true);
    }
  };

  const handleSignOut = async () => {
    if (token) await api.logoutRemote(token);
    engine.pause();
    localStorage.removeItem(STORAGE_TOKEN);
    setToken(null);
    setUser(null);
    setCurrentTrack(null);
  };

  const heroCovers = useMemo(() => {
    const urls: string[] = [];
    for (const t of [...recentTracks, ...recommendations]) {
      if (t.coverUrl && !urls.includes(t.coverUrl)) urls.push(t.coverUrl);
      if (urls.length >= 3) break;
    }
    return urls;
  }, [recentTracks, recommendations]);

  if (booting) {
    return (
      <div className="splash-shell">
        <div className="gate-logo-badge">
          <img src="./icons/loom-white.svg" alt="Loom" />
        </div>
        <div className="splash-spinner" />
      </div>
    );
  }

  if (!token || !user) {
    return (
      <AuthScreen
        onSuccess={(tok, u) => {
          localStorage.setItem(STORAGE_TOKEN, tok);
          setToken(tok);
          setUser(u);
          setBooting(true);
          hydrate(tok);
        }}
      />
    );
  }

  const greeting = (() => {
    const h = new Date().getHours();
    if (h < 12) return 'Good morning';
    if (h < 18) return 'Good afternoon';
    return 'Good evening';
  })();

  const remoteDeviceName = remoteTargetId
    ? connectDevices.find((d) => d.deviceId === remoteTargetId)?.deviceName || 'Remote device'
    : null;

  const libSubIdx = libSub === 'playlists' ? 0 : libSub === 'likes' ? 1 : 2;
  const wrappedIdx = wrappedPeriod === '7d' ? 0 : wrappedPeriod === '30d' ? 1 : 2;

  const renderTrackRow = (
    track: ApiTrack,
    list: ApiTrack[],
    removableItemId?: string | null
  ) => {
    const isCurrent = currentTrack?.id === track.id;
    return (
      <div
        key={removableItemId || track.id}
        className={`track-row ${isCurrent ? 'active' : ''}`}
      >
        <button type="button" className="track-row-main" onClick={() => playTrack(track, list)}>
          <div className="track-cover-wrap">
            {track.coverUrl ? (
              <img src={track.coverUrl} alt={track.title} className="track-cover" loading="lazy" />
            ) : (
              <div className="track-cover cover-fallback">♪</div>
            )}
            {isCurrent && isPlaying && (
              <div className="eq-playing-bars" aria-hidden="true">
                <span />
                <span />
                <span />
              </div>
            )}
          </div>
          <div className="track-text">
            <div className="track-title">{track.title}</div>
            <div className="track-artist">
              {track.artists.length > 0
                ? track.artists.map((a, idx) => (
                    <React.Fragment key={`${a}-${idx}`}>
                      {idx > 0 && ', '}
                      <span
                        className="artist-link"
                        onClick={(e) => {
                          e.stopPropagation();
                          openArtist(a);
                        }}
                      >
                        {a}
                      </span>
                    </React.Fragment>
                  ))
                : 'Unknown artist'}
            </div>
          </div>
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-label="Track options"
          onClick={() => setActionTarget({ track, removableItemId })}
        >
          <MoreHorizontal size={18} />
        </button>
      </div>
    );
  };

  return (
    <div className="app-shell">
      {/* Crisp Android-Style Top Header */}
      <header className="ios-topbar">
        <div className="topbar-left">
          <span
            className="brand-logo-mask"
            aria-hidden="true"
            style={{
              WebkitMaskImage: 'url(./icons/loom-white.svg)',
              maskImage: 'url(./icons/loom-white.svg)',
            }}
          />
          <span className="brand-wordmark">Loom</span>
        </div>
        <div className="topbar-right">
          <button
            type="button"
            className={`icon-btn ${remoteTargetId ? 'accent-text' : ''}`}
            onClick={() => setConnectOpen(true)}
            aria-label="Loom Connect"
          >
            <Laptop2 size={20} />
          </button>
          <button
            type="button"
            className={`avatar-btn ${tab === 'settings' ? 'active-ring' : ''}`}
            onClick={() => {
              setActivePlaylist(null);
              setActiveArtist(null);
              if (tab !== 'settings') {
                setPrevTab(tab);
                setTab('settings');
              } else {
                setTab(prevTab);
              }
            }}
            aria-label="Settings"
          >
            {user.avatarUrl ? (
              <img src={user.avatarUrl} alt={user.username} />
            ) : (
              <span>{(user.displayName || user.username).slice(0, 1).toUpperCase()}</span>
            )}
          </button>
        </div>
      </header>

      {/* Main Scrollable Content */}
      <main className={`ios-content ${currentTrack ? 'has-mini' : ''}`}>
        {activeArtist ? (
          <div className="page-stack fade-slide-in" key={`artist-${activeArtist.name}`}>
            <button
              type="button"
              className="back-link"
              onClick={() => setActiveArtist(null)}
            >
              <ArrowLeft size={18} />
              <span>Back</span>
            </button>
            <div className="artist-hero">
              {activeArtist.coverUrl ? (
                <img src={activeArtist.coverUrl} alt={activeArtist.name} className="artist-hero-img" />
              ) : (
                <div className="artist-hero-img cover-fallback large">
                  {activeArtist.name.slice(0, 1).toUpperCase()}
                </div>
              )}
              <div className="artist-hero-info">
                <span className="artist-badge">Artist</span>
                <h1>{activeArtist.name}</h1>
                <div className="hero-actions">
                  <button
                    type="button"
                    className="primary-btn small"
                    onClick={() => {
                      if (activeArtist.tracks.length) {
                        playTrack(activeArtist.tracks[0], activeArtist.tracks);
                      }
                    }}
                  >
                    <Play size={14} fill="currentColor" />
                    <span>Play</span>
                  </button>
                  <button
                    type="button"
                    className="secondary-btn small"
                    onClick={() => {
                      if (activeArtist.tracks.length) {
                        setShuffle(true);
                        const idx = Math.floor(Math.random() * activeArtist.tracks.length);
                        playTrack(activeArtist.tracks[idx], activeArtist.tracks);
                      }
                    }}
                  >
                    <Shuffle size={14} />
                    <span>Shuffle</span>
                  </button>
                </div>
              </div>
            </div>
            <section className="section">
              <h2 className="section-title">Top Songs</h2>
              {activeArtist.loading ? (
                <div className="empty-card">Loading artist discography...</div>
              ) : (
                <div className="track-list">
                  {activeArtist.tracks.map((t) => renderTrackRow(t, activeArtist.tracks))}
                </div>
              )}
            </section>
          </div>
        ) : tab === 'home' ? (
          <div className="page-stack fade-slide-in" key="tab-home">
            {/* Editorial Frosted Grain Hero Banner (Matches Android HomeScreen 1:1!) */}
            <div className="flow-editorial-hero">
              <div
                className="flow-editorial-bg"
                style={{ backgroundImage: 'url(./images/playlist-empty.jpg)' }}
              />
              <div className="flow-editorial-overlay" />
              <div className="flow-editorial-body">
                <div className="flow-editorial-top">
                  <span className="flow-pill">
                    <Sparkles size={12} />
                    <span>{greeting}, {user.displayName || user.username}</span>
                  </span>
                  {heroCovers.length > 0 && (
                    <div className="flow-cover-stack">
                      {heroCovers.map((url, idx) => (
                        <img
                          key={url}
                          src={url}
                          alt=""
                          style={{ zIndex: 3 - idx }}
                        />
                      ))}
                    </div>
                  )}
                </div>
                <h2>My Flow</h2>
                <p>Endless tracks tailored to your listening vibe.</p>
                <div className="flow-editorial-actions">
                  <button
                    type="button"
                    className="primary-btn small"
                    onClick={() => {
                      const pool = recommendations.length ? recommendations : recentTracks;
                      if (pool.length) {
                        playTrack(pool[0], pool);
                      } else {
                        setTab('search');
                      }
                    }}
                  >
                    <Play size={14} fill="currentColor" />
                    <span>Play Flow</span>
                  </button>
                  <button
                    type="button"
                    className="secondary-btn small"
                    onClick={() => {
                      const pool = recommendations.length ? recommendations : recentTracks;
                      if (pool.length) {
                        setShuffle(true);
                        const idx = Math.floor(Math.random() * pool.length);
                        playTrack(pool[idx], pool);
                      }
                    }}
                  >
                    <Shuffle size={14} />
                    <span>Shuffle</span>
                  </button>
                </div>
              </div>
            </div>

            {recentTracks.length > 0 && (
              <section className="section">
                <h2 className="section-title">Jump Back In</h2>
                <div className="quick-grid">
                  {recentTracks.slice(0, 6).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      className={`quick-card ${currentTrack?.id === t.id ? 'active' : ''}`}
                      onClick={() => playTrack(t, recentTracks)}
                    >
                      {t.coverUrl ? (
                        <img src={t.coverUrl} alt={t.title} loading="lazy" />
                      ) : (
                        <div className="cover-fallback small">♪</div>
                      )}
                      <span>{t.title}</span>
                    </button>
                  ))}
                </div>
              </section>
            )}

            <section className="section">
              <h2 className="section-title">Picked For You</h2>
              <div className="track-list">
                {(recommendations.length ? recommendations : recentTracks)
                  .slice(0, 14)
                  .map((t, _, arr) => renderTrackRow(t, arr))}
              </div>
              {recommendations.length === 0 && recentTracks.length === 0 && (
                <div className="empty-card">
                  Search for your favorite tracks to personalize your home feed.
                </div>
              )}
            </section>
          </div>
        ) : tab === 'search' ? (
          <div className="page-stack fade-slide-in" key="tab-search">
            <h1 className="page-heading">Search</h1>
            <form
              className="search-bar"
              onSubmit={(e) => {
                e.preventDefault();
                runSearch(searchQuery);
              }}
            >
              <Search size={18} className="search-icon" />
              <input
                type="search"
                placeholder="Songs, artists, albums..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery && (
                <button
                  type="button"
                  className="search-clear-btn"
                  aria-label="Clear search"
                  onClick={() => {
                    setSearchQuery('');
                    setSearchResults([]);
                  }}
                >
                  <X size={16} />
                </button>
              )}
            </form>

            {searchLoading ? (
              <div className="empty-card">Searching catalog...</div>
            ) : searchResults.length > 0 ? (
              <>
                <section className="section">
                  <h2 className="section-title">Top Result</h2>
                  <div
                    className="top-result-card"
                    onClick={() => playTrack(searchResults[0], searchResults)}
                  >
                    {searchResults[0].coverUrl ? (
                      <img src={searchResults[0].coverUrl} alt={searchResults[0].title} />
                    ) : (
                      <div className="cover-fallback large">♪</div>
                    )}
                    <div className="top-result-meta">
                      <div className="top-result-title">{searchResults[0].title}</div>
                      <div className="top-result-artist">
                        {searchResults[0].artists.join(', ') || 'Unknown artist'}
                      </div>
                      <div className="hero-actions" style={{ marginTop: 10 }}>
                        <button
                          type="button"
                          className="primary-btn small"
                          onClick={(e) => {
                            e.stopPropagation();
                            playTrack(searchResults[0], searchResults);
                          }}
                        >
                          <Play size={14} fill="currentColor" />
                          <span>Play</span>
                        </button>
                        <button
                          type="button"
                          className="secondary-btn small"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleStartRadio(searchResults[0]);
                          }}
                        >
                          <span>Radio</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </section>
                <section className="section">
                  <h2 className="section-title">Songs</h2>
                  <div className="track-list">
                    {searchResults.map((t) => renderTrackRow(t, searchResults))}
                  </div>
                </section>
              </>
            ) : (
              <>
                {recentSearches.length > 0 && (
                  <section className="section">
                    <h2 className="section-title">Recent Searches</h2>
                    <div className="chip-wrap">
                      {recentSearches.map((q) => (
                        <button
                          key={q}
                          type="button"
                          className="chip-btn"
                          onClick={() => runSearch(q)}
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                  </section>
                )}
                <section className="section">
                  <h2 className="section-title">Browse Genres</h2>
                  <div className="genre-grid">
                    {GENRES.map((g) => (
                      <button
                        key={g.name}
                        type="button"
                        className="genre-card"
                        style={{ background: g.gradient }}
                        onClick={() => runSearch(g.name)}
                      >
                        <span>{g.name}</span>
                      </button>
                    ))}
                  </div>
                </section>
              </>
            )}
          </div>
        ) : tab === 'library' ? (
          <div className="page-stack fade-slide-in" key="tab-library">
            {activePlaylist ? (
              <>
                <button
                  type="button"
                  className="back-link"
                  onClick={() => setActivePlaylist(null)}
                >
                  <ArrowLeft size={18} />
                  <span>Library</span>
                </button>
                <div className="playlist-hero">
                  <h2>{activePlaylist.playlist.name}</h2>
                  <span>{activePlaylist.items.length} tracks</span>
                  <div className="hero-actions">
                    <button
                      type="button"
                      className="primary-btn"
                      onClick={() => {
                        const list = activePlaylist.items.map((i) => i.track);
                        if (list.length) playTrack(list[0], list);
                      }}
                    >
                      <Play size={16} fill="currentColor" />
                      <span>Play</span>
                    </button>
                    <button
                      type="button"
                      className="secondary-btn"
                      onClick={() => {
                        const list = activePlaylist.items.map((i) => i.track);
                        if (list.length) {
                          setShuffle(true);
                          playTrack(list[Math.floor(Math.random() * list.length)], list);
                        }
                      }}
                    >
                      <Shuffle size={16} />
                      <span>Shuffle</span>
                    </button>
                  </div>
                </div>
                <div className="track-list">
                  {activePlaylist.items.map((item) =>
                    renderTrackRow(
                      item.track,
                      activePlaylist.items.map((i) => i.track),
                      item.id
                    )
                  )}
                </div>
              </>
            ) : (
              <>
                <div className="row-between">
                  <h1 className="page-heading">Library</h1>
                  <div className="row-gap">
                    <button
                      type="button"
                      className="secondary-btn small"
                      onClick={() => setShowImportModal(true)}
                    >
                      <Download size={14} />
                      <span>Import</span>
                    </button>
                    <button
                      type="button"
                      className="primary-btn small"
                      onClick={() => setShowCreateModal(true)}
                    >
                      <Plus size={14} />
                      <span>New</span>
                    </button>
                  </div>
                </div>

                {/* Animated Sliding Pill Segmented Control */}
                <div className="segmented-tabs cols-3">
                  <div
                    className="segmented-indicator"
                    style={{ transform: `translateX(${libSubIdx * 100}%)` }}
                  />
                  <button
                    type="button"
                    className={libSub === 'playlists' ? 'active' : ''}
                    onClick={() => setLibSub('playlists')}
                  >
                    Playlists
                  </button>
                  <button
                    type="button"
                    className={libSub === 'likes' ? 'active' : ''}
                    onClick={() => setLibSub('likes')}
                  >
                    Liked ({likedTracks.length})
                  </button>
                  <button
                    type="button"
                    className={libSub === 'recent' ? 'active' : ''}
                    onClick={() => setLibSub('recent')}
                  >
                    Recent
                  </button>
                </div>

                {libSub === 'playlists' && (
                  <div className="playlist-grid fade-slide-in" key="lib-pl">
                    <button
                      type="button"
                      className="playlist-card"
                      onClick={() => setLibSub('likes')}
                    >
                      <div className="playlist-art liked-art-tile">
                        <img src="./images/gradient.jpeg" alt="Liked Songs" />
                        <span className="liked-art-heart" aria-hidden="true">
                          <Heart size={38} fill="#ffffff" color="#ffffff" />
                        </span>
                      </div>
                      <div className="playlist-name">Liked Songs</div>
                      <div className="playlist-sub">{likedTracks.length} songs</div>
                    </button>
                    {playlists.map((pl) => {
                      const covers = (pl.previewCovers ?? []).filter(Boolean).slice(0, 4);
                      return (
                        <button
                          key={pl.id}
                          type="button"
                          className="playlist-card"
                          onClick={() => openPlaylist(pl)}
                        >
                          <div className="playlist-art">
                            {covers.length >= 4 ? (
                              <div className="mosaic-4">
                                {covers.map((c, ci) => (
                                  <img key={ci} src={c} alt="" loading="lazy" />
                                ))}
                              </div>
                            ) : pl.coverUrl ? (
                              <img src={pl.coverUrl} alt={pl.name} loading="lazy" />
                            ) : (
                              <img src="./images/playlist-empty.jpg" alt={pl.name} />
                            )}
                          </div>
                          <div className="playlist-name">{pl.name}</div>
                          <div className="playlist-sub">{pl.trackCount ?? 0} songs</div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {libSub === 'likes' && (
                  <div className="track-list fade-slide-in" key="lib-likes">
                    {likedTracks.map((t) => renderTrackRow(t, likedTracks))}
                    {likedTracks.length === 0 && (
                      <div className="empty-card">Tracks you like will appear here.</div>
                    )}
                  </div>
                )}

                {libSub === 'recent' && (
                  <div className="track-list fade-slide-in" key="lib-recent">
                    {recentTracks.map((t) => renderTrackRow(t, recentTracks))}
                    {recentTracks.length === 0 && (
                      <div className="empty-card">Your listening history will appear here.</div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        ) : tab === 'wrapped' ? (
          <div className="page-stack fade-slide-in" key="tab-wrapped">
            <h1 className="page-heading">Your Wrapped</h1>
            <div className="segmented-tabs cols-3">
              <div
                className="segmented-indicator"
                style={{ transform: `translateX(${wrappedIdx * 100}%)` }}
              />
              {(['7d', '30d', 'all'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  className={wrappedPeriod === p ? 'active' : ''}
                  onClick={() => setWrappedPeriod(p)}
                >
                  {p === '7d' ? '7 Days' : p === '30d' ? '30 Days' : 'All Time'}
                </button>
              ))}
            </div>
            {wrapped ? (
              <>
                <div className="wrapped-hero">
                  <div className="wrapped-stat">
                    <strong>{Math.round(wrapped.totalMinutes)}</strong>
                    <span>Minutes</span>
                  </div>
                  <div className="wrapped-stat">
                    <strong>{wrapped.totalStreams}</strong>
                    <span>Streams</span>
                  </div>
                  <div className="wrapped-stat">
                    <strong>{wrapped.uniqueTracks}</strong>
                    <span>Unique Songs</span>
                  </div>
                </div>
                {wrapped.topTrack && (
                  <section className="section">
                    <h2 className="section-title">Top #1 Most Played</h2>
                    <div
                      className="wrapped-top-card"
                      onClick={() =>
                        playTrack(wrapped.topTrack!.track, [wrapped.topTrack!.track])
                      }
                    >
                      {wrapped.topTrack.track.coverUrl ? (
                        <img
                          src={wrapped.topTrack.track.coverUrl}
                          alt={wrapped.topTrack.track.title}
                        />
                      ) : (
                        <div className="cover-fallback large">♪</div>
                      )}
                      <span className="wrapped-rank-badge">#1 Most Played</span>
                      <strong>{wrapped.topTrack.track.title}</strong>
                      <span className="wrapped-top-artist">
                        {wrapped.topTrack.track.artists.join(', ')}
                      </span>
                      <span className="wrapped-top-plays">
                        {wrapped.topTrack.playCount} plays
                      </span>
                    </div>
                  </section>
                )}
                {wrapped.topArtists.length > 0 && (
                  <section className="section">
                    <h2 className="section-title">Top Artists</h2>
                    <div className="artist-rank-list">
                      {wrapped.topArtists.slice(0, 6).map((a, i) => (
                        <button
                          key={a.name}
                          type="button"
                          className="artist-rank-row"
                          onClick={() => openArtist(a.name)}
                        >
                          <span className="rank-num">{i + 1}</span>
                          <strong>{a.name}</strong>
                          <span className="rank-plays">{a.playCount} plays</span>
                        </button>
                      ))}
                    </div>
                  </section>
                )}
              </>
            ) : (
              <div className="empty-card">Loading your listening stats...</div>
            )}
          </div>
        ) : (
          <div className="page-stack fade-slide-in" key="tab-settings">
            <button
              type="button"
              className="back-link"
              onClick={() => setTab(prevTab === 'settings' ? 'home' : prevTab)}
            >
              <ArrowLeft size={18} />
              <span>Back</span>
            </button>
            <h1 className="page-heading">Settings</h1>

            <section className="settings-card">
              <h3>Appearance</h3>
              <div className="segmented-tabs cols-2">
                <div
                  className="segmented-indicator"
                  style={{ transform: `translateX(${darkMode ? 100 : 0}%)` }}
                />
                <button
                  type="button"
                  className={!darkMode ? 'active' : ''}
                  onClick={() => setDarkMode(false)}
                >
                  <Sun size={14} />
                  <span>Light</span>
                </button>
                <button
                  type="button"
                  className={darkMode ? 'active' : ''}
                  onClick={() => setDarkMode(true)}
                >
                  <Moon size={14} />
                  <span>Dark</span>
                </button>
              </div>

              <div className="settings-sublabel">Accent Color</div>
              <div className="accent-swatches">
                {ACCENT_PRESETS.map((p) => {
                  const selected = accentHex === p.hex;
                  return (
                    <button
                      key={p.hex}
                      type="button"
                      className={`swatch ${selected ? 'active' : ''}`}
                      style={{ backgroundColor: p.hex }}
                      aria-label={p.name}
                      title={p.name}
                      onClick={() => setAccentHex(p.hex)}
                    >
                      {selected && <Check size={16} color="#fff" strokeWidth={3} />}
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="settings-card">
              <h3>Profile</h3>
              <div className="profile-form">
                <input
                  type="text"
                  value={displayNameDraft}
                  onChange={(e) => setDisplayNameDraft(e.target.value)}
                  placeholder="Display name"
                />
                <button
                  type="button"
                  className="primary-btn small"
                  onClick={async () => {
                    try {
                      const updated = await api.updateProfile(token, {
                        displayName: displayNameDraft.trim(),
                      });
                      setUser(updated);
                      showToast('Profile saved');
                    } catch {
                      showToast('Could not update profile', true);
                    }
                  }}
                >
                  Save
                </button>
              </div>
            </section>

            <button type="button" className="danger-btn full" onClick={handleSignOut}>
              <LogOut size={16} />
              <span>Sign Out</span>
            </button>
          </div>
        )}
      </main>

      {/* Floating Mini Player (Matches Android PlayerChrome.kt 1:1!) */}
      {currentTrack && !nowPlayingOpen && !visualLyricsMode && (
        <div className="mini-player" onClick={() => setNowPlayingOpen(true)}>
          <div className="mini-player-row">
            {currentTrack.coverUrl ? (
              <img src={currentTrack.coverUrl} alt={currentTrack.title} className="mini-cover" />
            ) : (
              <div className="mini-cover cover-fallback">♪</div>
            )}
            <div className="mini-meta">
              <div className="mini-title">{currentTrack.title}</div>
              <div className={`mini-sub ${remoteDeviceName ? 'accent-text' : ''}`}>
                {remoteDeviceName
                  ? `Listening on ${remoteDeviceName}`
                  : currentTrack.artists.join(', ') || 'Unknown artist'}
              </div>
            </div>
            <div className="mini-actions">
              <button
                type="button"
                className={`mini-icon-btn ${hasActiveFx ? 'accent-text' : ''}`}
                aria-label="Studio Tools"
                onClick={(e) => {
                  e.stopPropagation();
                  setStudioOpen(true);
                }}
              >
                <SlidersHorizontal size={17} />
              </button>
              <button
                type="button"
                className="mini-play-btn"
                aria-label={isPlaying ? 'Pause' : 'Play'}
                onClick={(e) => {
                  e.stopPropagation();
                  togglePlay();
                }}
              >
                {audioLoading ? (
                  <span className="mini-spinner" />
                ) : isPlaying ? (
                  <Pause size={17} fill="currentColor" />
                ) : (
                  <Play size={17} fill="currentColor" style={{ marginLeft: 2 }} />
                )}
              </button>
              <button
                type="button"
                className="mini-icon-btn"
                aria-label="Next"
                onClick={(e) => {
                  e.stopPropagation();
                  playNext();
                }}
              >
                <SkipForward size={18} fill="currentColor" />
              </button>
            </div>
          </div>
          <div className="mini-progress-track">
            <div
              className="mini-progress-fill"
              style={{
                width: `${Math.min(100, (positionMs / Math.max(durationMs || currentTrack.durationMs || 1, 1)) * 100)}%`,
              }}
            />
          </div>
        </div>
      )}

      {/* 4-Tab Android-Style Bottom Navigation Bar (Settings is in Top-Right Profile Avatar!) */}
      <nav className="ios-tabbar">
        {(
          [
            { key: 'home', label: 'Home', Icon: Home },
            { key: 'search', label: 'Search', Icon: Search },
            { key: 'library', label: 'Library', Icon: Library },
            { key: 'wrapped', label: 'Wrapped', Icon: BarChart3 },
          ] as const
        ).map(({ key, label, Icon }) => {
          const active = tab === key && !activeArtist;
          return (
            <button
              key={key}
              type="button"
              className={`tab-item ${active ? 'active' : ''}`}
              onClick={() => {
                setActivePlaylist(null);
                setActiveArtist(null);
                setTab(key);
              }}
            >
              <span className="tab-pill-bg">
                <Icon size={20} strokeWidth={active ? 2.4 : 1.9} />
              </span>
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      {/* Fullscreen Now Playing + Classic Synced Lyrics */}
      {nowPlayingOpen && currentTrack && (
        <NowPlayingOverlay
          track={currentTrack}
          isPlaying={isPlaying}
          isLoading={audioLoading}
          positionMs={positionMs}
          durationMs={durationMs}
          shuffle={shuffle}
          repeat={repeat}
          isLiked={likedIds.has(currentTrack.id)}
          hasActiveFx={hasActiveFx}
          queueCount={queue.length}
          lyrics={lyrics}
          lyricsLoading={lyricsLoading}
          remoteDeviceName={remoteDeviceName}
          onClose={() => setNowPlayingOpen(false)}
          onTogglePlay={togglePlay}
          onNext={playNext}
          onPrev={playPrev}
          onSeek={seekTo}
          onToggleShuffle={() => setShuffle((s) => !s)}
          onToggleRepeat={() => setRepeat((r) => !r)}
          onToggleLike={() => handleToggleLike(currentTrack)}
          onArtistClick={(art) => openArtist(art)}
          onOpenQueue={() => setQueueOpen(true)}
          onOpenStudio={() => setStudioOpen(true)}
          onOpenConnect={() => setConnectOpen(true)}
          onReportWrongAudio={() => handleReportWrongAudio(currentTrack)}
        />
      )}

      {/* Standalone Fullscreen Visual Lyrics Stage (Tunnel & Book — launched from Studio Tools) */}
      {visualLyricsMode && currentTrack && (
        <VisualLyricsOverlay
          track={currentTrack}
          lyrics={lyrics}
          isPlaying={isPlaying}
          positionMs={positionMs}
          initialMode={visualLyricsMode}
          onClose={() => setVisualLyricsMode(null)}
          onTogglePlay={togglePlay}
        />
      )}

      {/* Modals & Sheets */}
      {actionTarget && (
        <TrackActionSheet
          track={actionTarget.track}
          isLiked={likedIds.has(actionTarget.track.id)}
          removableItemId={actionTarget.removableItemId}
          onClose={() => setActionTarget(null)}
          onPlayNext={() => {
            setQueue((prev) => {
              const curIdx = currentTrack ? prev.findIndex((t) => t.id === currentTrack.id) : -1;
              const copy = [...prev];
              copy.splice(Math.max(0, curIdx + 1), 0, actionTarget.track);
              return copy;
            });
            showToast(`Playing "${actionTarget.track.title}" next`);
          }}
          onAddToQueue={() => {
            setQueue((prev) => [...prev, actionTarget.track]);
            showToast(`Added "${actionTarget.track.title}" to queue`);
          }}
          onStartRadio={() => handleStartRadio(actionTarget.track)}
          onToggleLike={() => handleToggleLike(actionTarget.track)}
          onAddToPlaylist={() => {
            const tr = actionTarget.track;
            setActionTarget(null);
            setPlaylistPickerTrack(tr);
          }}
          onReportWrongAudio={() => handleReportWrongAudio(actionTarget.track)}
          onRemoveFromPlaylist={
            actionTarget.removableItemId && activePlaylist
              ? async () => {
                  await api
                    .removeTrackFromPlaylist(
                      token,
                      activePlaylist.playlist.id,
                      actionTarget.removableItemId!
                    )
                    .catch(() => undefined);
                  setActivePlaylist((prev) =>
                    prev
                      ? {
                          ...prev,
                          items: prev.items.filter((i) => i.id !== actionTarget.removableItemId),
                        }
                      : null
                  );
                }
              : undefined
          }
        />
      )}

      {studioOpen && (
        <StudioToolsSheet
          fx={fx}
          hasTrack={Boolean(currentTrack)}
          hasSyncedLyrics={Boolean(lyrics?.syncedLines?.length)}
          sleepRemainingSec={sleepRemainingSec}
          sleepEndOfTrack={sleepEndOfTrack}
          onChangeFx={(next) => {
            setFx(next);
            engine.applyFx(next);
          }}
          onSetSleepMinutes={(mins) => {
            setSleepEndOfTrack(false);
            if (mins === null) {
              setSleepEndAt(null);
              engine.setVolume(1);
              showToast('Sleep timer cancelled');
            } else {
              setSleepEndAt(Date.now() + mins * 60 * 1000);
              showToast(`Sleep timer set for ${mins} min`);
            }
          }}
          onToggleSleepEndOfTrack={() => {
            setSleepEndAt(null);
            setSleepEndOfTrack((v) => !v);
          }}
          onOpenVisualLyrics={(mode) => setVisualLyricsMode(mode)}
          onClose={() => setStudioOpen(false)}
        />
      )}

      {connectOpen && (
        <ConnectSheet
          devices={connectDevices}
          myDeviceId={myDeviceId}
          remoteTargetId={remoteTargetId}
          online={connectOnline}
          onSelectDevice={handleSelectConnectDevice}
          onClose={() => setConnectOpen(false)}
        />
      )}

      {queueOpen && (
        <QueueSheet
          queue={queue}
          currentTrackId={currentTrack?.id ?? null}
          onPlayTrack={(t) => playTrack(t)}
          onRemoveAt={(idx) => setQueue((prev) => prev.filter((_, i) => i !== idx))}
          onClose={() => setQueueOpen(false)}
        />
      )}

      {playlistPickerTrack && (
        <PlaylistPickerSheet
          playlists={playlists}
          onPick={async (pl) => {
            await api
              .addTrackToPlaylist(token, pl.id, playlistPickerTrack.id)
              .then(() => showToast(`Added to "${pl.name}"`))
              .catch(() => showToast('Failed to add to playlist', true));
          }}
          onClose={() => setPlaylistPickerTrack(null)}
        />
      )}

      {showCreateModal && (
        <div className="sheet-backdrop" onClick={() => setShowCreateModal(false)}>
          <form
            className="sheet-panel"
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleCreatePlaylist}
          >
            <div className="sheet-handle" />
            <h3>New Playlist</h3>
            <input
              type="text"
              placeholder="Playlist name"
              value={newPlaylistName}
              onChange={(e) => setNewPlaylistName(e.target.value)}
              autoFocus
              required
            />
            <button type="submit" className="primary-btn full">
              Create
            </button>
          </form>
        </div>
      )}

      {showImportModal && (
        <div className="sheet-backdrop" onClick={() => setShowImportModal(false)}>
          <form
            className="sheet-panel"
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleImportPlaylist}
          >
            <div className="sheet-handle" />
            <h3>Import Playlist</h3>
            <input
              type="url"
              placeholder="Paste Spotify, YouTube or Apple Music URL"
              value={importUrl}
              onChange={(e) => setImportUrl(e.target.value)}
              autoFocus
              required
            />
            <button type="submit" className="primary-btn full">
              Start Import
            </button>
          </form>
        </div>
      )}

      {toast && <div className={`ios-toast ${toast.err ? 'err' : ''}`}>{toast.msg}</div>}
    </div>
  );
};
