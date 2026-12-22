export interface UserProfile {
  id: string;
  username: string;
  email?: string | null;
  displayName?: string | null;
  avatarUrl?: string | null;
  bio?: string | null;
  preferences?: {
    language?: string;
    audioQuality?: 'low' | 'medium' | 'high';
  };
}

export interface ApiTrack {
  id: string;
  title: string;
  artists: string[];
  album?: string | null;
  durationMs: number;
  coverUrl?: string | null;
  genres?: string[];
}

export interface ApiPlaylist {
  id: string;
  name: string;
  description?: string | null;
  coverUrl?: string | null;
  trackCount?: number;
  previewCovers?: string[];
}

export interface ApiPlaylistItem {
  id: string;
  position: number;
  track: ApiTrack;
}

export interface LyricsSyllable {
  text: string;
  startMs: number;
  endMs: number;
}

export interface LyricWord {
  text: string;
  startMs: number;
  endMs: number;
  syllables?: LyricsSyllable[];
}

export interface SyncedLyricLine {
  startMs: number;
  endMs?: number;
  text: string;
  isInstrumental?: boolean;
  words?: LyricWord[];
  syllables?: LyricsSyllable[];
}

export interface ApiLyrics {
  syncType: string;
  offsetMs?: number;
  plainText?: string | null;
  syncedLines: SyncedLyricLine[];
}

export interface ApiWrapped {
  period: string;
  totalMinutes: number;
  totalStreams: number;
  uniqueTracks: number;
  topTrack?: { track: ApiTrack; playCount: number } | null;
  topArtists: Array<{ name: string; playCount: number; minutes?: number }>;
  topTracks: Array<{ track: ApiTrack; playCount: number }>;
}

export interface ApiConnectDevice {
  deviceId: string;
  deviceName: string;
  deviceType: string;
  isActive: boolean;
}

export interface ConnectPlaybackState {
  track?: ApiTrack | null;
  isPlaying: boolean;
  positionMs: number;
  durationMs: number;
  shuffle: boolean;
  repeat: boolean;
}

export interface StudioFxState {
  speed: number;
  preservePitch: boolean;
  reverb: boolean;
  eqEnabled: boolean;
  eqPreset: string;
  eqBands: number[]; // 10 bands, -12..+12 dB
  keepAcrossTracks: boolean;
}

export type VisualLyricsMode = 'tunnel' | 'book';

export interface AccentPreset {
  name: string;
  hex: string;
  hover: string;
  soft: string;
}

// Exact match with Loom Android Theme.kt LOOM_ACCENT_PRESETS
export const ACCENT_PRESETS: AccentPreset[] = [
  { name: 'Loom Peach', hex: '#EE7D52', hover: '#DF6B3E', soft: 'rgba(238, 125, 82, 0.14)' },
  { name: 'Electric Indigo', hex: '#6366F1', hover: '#4F46E5', soft: 'rgba(99, 102, 241, 0.14)' },
  { name: 'Emerald Mint', hex: '#10B981', hover: '#059669', soft: 'rgba(16, 185, 129, 0.14)' },
  { name: 'Rose Crimson', hex: '#F43F5E', hover: '#E11D48', soft: 'rgba(244, 63, 94, 0.14)' },
  { name: 'Cobalt Sky', hex: '#3B82F6', hover: '#2563EB', soft: 'rgba(59, 130, 246, 0.14)' },
  { name: 'Amber Gold', hex: '#F59E0B', hover: '#D97706', soft: 'rgba(245, 158, 11, 0.14)' },
  { name: 'Amethyst', hex: '#A855F7', hover: '#9333EA', soft: 'rgba(168, 85, 247, 0.14)' },
  { name: 'Coral Sunset', hex: '#FB7185', hover: '#F43F5E', soft: 'rgba(251, 113, 133, 0.14)' },
];

export type TabKey = 'home' | 'search' | 'library' | 'wrapped' | 'settings';
