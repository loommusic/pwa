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

export interface SyncedLyricLine {
  startMs: number;
  endMs?: number;
  text: string;
  isInstrumental?: boolean;
  syllables?: LyricsSyllable[];
}

export interface ApiLyrics {
  syncType: string;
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

export interface AccentPreset {
  name: string;
  hex: string;
  hover: string;
  soft: string;
}

export const ACCENT_PRESETS: AccentPreset[] = [
  { name: 'Peach', hex: '#EE7D52', hover: '#DE6A3E', soft: 'rgba(238, 125, 82, 0.14)' },
  { name: 'Rose', hex: '#E11D48', hover: '#BE123C', soft: 'rgba(225, 29, 72, 0.14)' },
  { name: 'Violet', hex: '#7C3AED', hover: '#6D28D9', soft: 'rgba(124, 58, 237, 0.14)' },
  { name: 'Ocean', hex: '#2563EB', hover: '#1D4ED8', soft: 'rgba(37, 99, 235, 0.14)' },
  { name: 'Emerald', hex: '#059669', hover: '#047857', soft: 'rgba(5, 150, 105, 0.14)' },
  { name: 'Amber', hex: '#D97706', hover: '#B45309', soft: 'rgba(217, 119, 6, 0.14)' },
  { name: 'Teal', hex: '#0D9488', hover: '#0F766E', soft: 'rgba(13, 148, 136, 0.14)' },
  { name: 'Crimson', hex: '#DC2626', hover: '#B91C1C', soft: 'rgba(220, 38, 38, 0.14)' },
];

export type TabKey = 'home' | 'search' | 'library' | 'wrapped' | 'settings';
