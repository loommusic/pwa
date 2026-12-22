import React from 'react';
import {
  Flag,
  Heart,
  Laptop2,
  ListPlus,
  Moon,
  Plus,
  Radio,
  SkipForward,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import { EQ_FREQS, EQ_PRESETS } from '../audioEngine';
import type { ApiConnectDevice, ApiPlaylist, ApiTrack, StudioFxState } from '../types';

export const TrackActionSheet: React.FC<{
  track: ApiTrack;
  isLiked: boolean;
  removableItemId?: string | null;
  onClose: () => void;
  onPlayNext: () => void;
  onAddToQueue: () => void;
  onStartRadio: () => void;
  onToggleLike: () => void;
  onAddToPlaylist: () => void;
  onReportWrongAudio: () => void;
  onRemoveFromPlaylist?: () => void;
}> = ({
  track,
  isLiked,
  removableItemId,
  onClose,
  onPlayNext,
  onAddToQueue,
  onStartRadio,
  onToggleLike,
  onAddToPlaylist,
  onReportWrongAudio,
  onRemoveFromPlaylist,
}) => (
  <div className="sheet-backdrop" onClick={onClose}>
    <div className="sheet-panel" onClick={(e) => e.stopPropagation()}>
      <div className="sheet-handle" />
      <div className="sheet-track-head">
        {track.coverUrl ? (
          <img src={track.coverUrl} alt={track.title} className="sheet-cover" />
        ) : (
          <div className="sheet-cover cover-fallback">♪</div>
        )}
        <div className="sheet-track-meta">
          <div className="sheet-track-title">{track.title}</div>
          <div className="sheet-track-artist">{track.artists.join(', ') || 'Unknown artist'}</div>
        </div>
      </div>

      <div className="sheet-actions">
        <button type="button" onClick={() => { onPlayNext(); onClose(); }}>
          <SkipForward size={18} />
          <span>Play Next</span>
        </button>
        <button type="button" onClick={() => { onAddToQueue(); onClose(); }}>
          <ListPlus size={18} />
          <span>Add to Queue</span>
        </button>
        <button type="button" onClick={() => { onStartRadio(); onClose(); }}>
          <Radio size={18} />
          <span>Start Track Radio</span>
        </button>
        <button type="button" onClick={() => { onToggleLike(); onClose(); }}>
          <Heart size={18} fill={isLiked ? 'currentColor' : 'none'} />
          <span>{isLiked ? 'Remove from Liked Songs' : 'Add to Liked Songs'}</span>
        </button>
        <button type="button" onClick={onAddToPlaylist}>
          <Plus size={18} />
          <span>Add to Playlist</span>
        </button>
        <button
          type="button"
          className="danger"
          onClick={() => { onReportWrongAudio(); onClose(); }}
        >
          <Flag size={18} />
          <span>Report Wrong Audio</span>
        </button>
        {removableItemId && onRemoveFromPlaylist && (
          <button
            type="button"
            className="danger"
            onClick={() => { onRemoveFromPlaylist(); onClose(); }}
          >
            <Trash2 size={18} />
            <span>Remove from Playlist</span>
          </button>
        )}
      </div>
    </div>
  </div>
);

export const StudioToolsSheet: React.FC<{
  fx: StudioFxState;
  sleepRemainingSec: number | null;
  sleepEndOfTrack: boolean;
  onChangeFx: (next: StudioFxState) => void;
  onSetSleepMinutes: (minutes: number | null) => void;
  onToggleSleepEndOfTrack: () => void;
  onClose: () => void;
}> = ({
  fx,
  sleepRemainingSec,
  sleepEndOfTrack,
  onChangeFx,
  onSetSleepMinutes,
  onToggleSleepEndOfTrack,
  onClose,
}) => {
  const [tab, setTab] = React.useState<'speed' | 'eq' | 'sleeper'>('speed');

  const fmtTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const r = sec % 60;
    return `${m}:${r.toString().padStart(2, '0')}`;
  };

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet-panel tall" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <div className="sheet-title-row">
          <h3>Studio Tools</h3>
          <button type="button" className="icon-btn" onClick={onClose}>
            <X size={20} />
          </button>
        </div>

        <div className="segmented-tabs">
          <button type="button" className={tab === 'speed' ? 'active' : ''} onClick={() => setTab('speed')}>
            Speed &amp; FX
          </button>
          <button type="button" className={tab === 'eq' ? 'active' : ''} onClick={() => setTab('eq')}>
            Equalizer
          </button>
          <button type="button" className={tab === 'sleeper' ? 'active' : ''} onClick={() => setTab('sleeper')}>
            Sleeper
          </button>
        </div>

        {tab === 'speed' && (
          <div className="studio-section">
            <div className="preset-grid">
              {[
                { label: 'Normal', speed: 1.0, preservePitch: true, reverb: false },
                { label: 'Slowed', speed: 0.85, preservePitch: false, reverb: true },
                { label: 'Sped Up', speed: 1.2, preservePitch: false, reverb: false },
                { label: 'Nightcore', speed: 1.3, preservePitch: false, reverb: false },
              ].map((p) => (
                <button
                  key={p.label}
                  type="button"
                  className={`chip-btn ${Math.abs(fx.speed - p.speed) < 0.02 && fx.reverb === p.reverb ? 'active' : ''}`}
                  onClick={() =>
                    onChangeFx({
                      ...fx,
                      speed: p.speed,
                      preservePitch: p.preservePitch,
                      reverb: p.reverb,
                    })
                  }
                >
                  {p.label}
                </button>
              ))}
            </div>

            <div className="slider-row">
              <div className="slider-head">
                <span>Playback Speed</span>
                <strong>{fx.speed.toFixed(2)}×</strong>
              </div>
              <input
                type="range"
                min={0.5}
                max={1.6}
                step={0.05}
                value={fx.speed}
                onChange={(e) => onChangeFx({ ...fx, speed: Number(e.target.value) })}
              />
            </div>

            <label className="toggle-row">
              <span>Preserve Pitch</span>
              <input
                type="checkbox"
                checked={fx.preservePitch}
                onChange={(e) => onChangeFx({ ...fx, preservePitch: e.target.checked })}
              />
            </label>
            <label className="toggle-row">
              <span>Hall Reverb</span>
              <input
                type="checkbox"
                checked={fx.reverb}
                onChange={(e) => onChangeFx({ ...fx, reverb: e.target.checked })}
              />
            </label>
            <label className="toggle-row">
              <span>Keep FX Across Tracks</span>
              <input
                type="checkbox"
                checked={fx.keepAcrossTracks}
                onChange={(e) => onChangeFx({ ...fx, keepAcrossTracks: e.target.checked })}
              />
            </label>
          </div>
        )}

        {tab === 'eq' && (
          <div className="studio-section">
            <label className="toggle-row">
              <span>Enable 10-Band Equalizer</span>
              <input
                type="checkbox"
                checked={fx.eqEnabled}
                onChange={(e) => onChangeFx({ ...fx, eqEnabled: e.target.checked })}
              />
            </label>
            <div className="preset-grid">
              {Object.keys(EQ_PRESETS).map((name) => (
                <button
                  key={name}
                  type="button"
                  className={`chip-btn ${fx.eqPreset === name && fx.eqEnabled ? 'active' : ''}`}
                  onClick={() =>
                    onChangeFx({
                      ...fx,
                      eqEnabled: true,
                      eqPreset: name,
                      eqBands: [...EQ_PRESETS[name]],
                    })
                  }
                >
                  {name}
                </button>
              ))}
            </div>
            <div className="eq-bars">
              {EQ_FREQS.map((freq, idx) => (
                <div key={freq} className="eq-col">
                  <input
                    type="range"
                    min={-12}
                    max={12}
                    step={1}
                    value={fx.eqBands[idx] ?? 0}
                    onChange={(e) => {
                      const next = [...fx.eqBands];
                      next[idx] = Number(e.target.value);
                      onChangeFx({ ...fx, eqEnabled: true, eqPreset: 'Custom', eqBands: next });
                    }}
                  />
                  <span>{freq >= 1000 ? `${freq / 1000}k` : freq}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'sleeper' && (
          <div className="studio-section">
            <div className="sleeper-banner">
              <Moon size={20} />
              <div>
                <strong>
                  {sleepEndOfTrack
                    ? 'Stopping at end of track'
                    : sleepRemainingSec !== null
                      ? `Stopping in ${fmtTimer(sleepRemainingSec)}`
                      : 'Sleep Timer Off'}
                </strong>
                <span>Gentle 5-second fade-out before pausing.</span>
              </div>
            </div>
            <div className="preset-grid">
              {[10, 15, 30, 45, 60, 90].map((min) => (
                <button
                  key={min}
                  type="button"
                  className="chip-btn"
                  onClick={() => onSetSleepMinutes(min)}
                >
                  {min} min
                </button>
              ))}
            </div>
            <button
              type="button"
              className={`secondary-btn full ${sleepEndOfTrack ? 'active-outline' : ''}`}
              onClick={onToggleSleepEndOfTrack}
            >
              End of Current Track
            </button>
            {(sleepRemainingSec !== null || sleepEndOfTrack) && (
              <button
                type="button"
                className="danger-btn full"
                onClick={() => onSetSleepMinutes(null)}
              >
                Cancel Sleep Timer
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export const ConnectSheet: React.FC<{
  devices: ApiConnectDevice[];
  myDeviceId: string;
  remoteTargetId: string | null;
  online: boolean;
  onSelectDevice: (deviceId: string) => void;
  onClose: () => void;
}> = ({ devices, myDeviceId, remoteTargetId, online, onSelectDevice, onClose }) => (
  <div className="sheet-backdrop" onClick={onClose}>
    <div className="sheet-panel" onClick={(e) => e.stopPropagation()}>
      <div className="sheet-handle" />
      <div className="sheet-title-row">
        <h3>Loom Connect</h3>
        <span className={`status-dot ${online ? 'on' : ''}`}>{online ? 'Live' : 'Offline'}</span>
      </div>
      <div className="device-list">
        <button
          type="button"
          className={`device-row ${remoteTargetId === null ? 'active' : ''}`}
          onClick={() => { onSelectDevice(myDeviceId); onClose(); }}
        >
          <Smartphone size={20} />
          <div className="device-meta">
            <strong>This iPhone</strong>
            <span>{remoteTargetId === null ? 'Playing here' : 'Switch playback here'}</span>
          </div>
        </button>
        {devices
          .filter((d) => d.deviceId !== myDeviceId)
          .map((d) => (
            <button
              key={d.deviceId}
              type="button"
              className={`device-row ${remoteTargetId === d.deviceId ? 'active' : ''}`}
              onClick={() => { onSelectDevice(d.deviceId); onClose(); }}
            >
              {d.deviceType === 'desktop' ? <Laptop2 size={20} /> : <Smartphone size={20} />}
              <div className="device-meta">
                <strong>{d.deviceName}</strong>
                <span>
                  {remoteTargetId === d.deviceId ? 'Controlling remotely' : 'Stream on this device'}
                </span>
              </div>
            </button>
          ))}
        {devices.filter((d) => d.deviceId !== myDeviceId).length === 0 && (
          <div className="empty-hint">
            Open Loom on your PC or Android phone with the same account to control playback here.
          </div>
        )}
      </div>
    </div>
  </div>
);

export const QueueSheet: React.FC<{
  queue: ApiTrack[];
  currentTrackId: string | null;
  onPlayTrack: (track: ApiTrack) => void;
  onRemoveAt: (idx: number) => void;
  onClose: () => void;
}> = ({ queue, currentTrackId, onPlayTrack, onRemoveAt, onClose }) => (
  <div className="sheet-backdrop" onClick={onClose}>
    <div className="sheet-panel tall" onClick={(e) => e.stopPropagation()}>
      <div className="sheet-handle" />
      <div className="sheet-title-row">
        <h3>Up Next ({queue.length})</h3>
        <button type="button" className="icon-btn" onClick={onClose}>
          <X size={20} />
        </button>
      </div>
      <div className="queue-scroll">
        {queue.map((t, i) => (
          <div
            key={`${t.id}-${i}`}
            className={`queue-row ${t.id === currentTrackId ? 'active' : ''}`}
          >
            <button type="button" className="queue-main" onClick={() => onPlayTrack(t)}>
              {t.coverUrl ? (
                <img src={t.coverUrl} alt={t.title} />
              ) : (
                <div className="cover-fallback tiny">♪</div>
              )}
              <div>
                <div className="track-title">{t.title}</div>
                <div className="track-artist">{t.artists.join(', ')}</div>
              </div>
            </button>
            <button type="button" className="icon-btn" onClick={() => onRemoveAt(i)}>
              <X size={16} />
            </button>
          </div>
        ))}
      </div>
    </div>
  </div>
);

export const PlaylistPickerSheet: React.FC<{
  playlists: ApiPlaylist[];
  onPick: (playlist: ApiPlaylist) => void;
  onClose: () => void;
}> = ({ playlists, onPick, onClose }) => (
  <div className="sheet-backdrop" onClick={onClose}>
    <div className="sheet-panel" onClick={(e) => e.stopPropagation()}>
      <div className="sheet-handle" />
      <div className="sheet-title-row">
        <h3>Add to Playlist</h3>
        <button type="button" className="icon-btn" onClick={onClose}>
          <X size={20} />
        </button>
      </div>
      <div className="sheet-actions">
        {playlists.map((pl) => (
          <button
            key={pl.id}
            type="button"
            onClick={() => {
              onPick(pl);
              onClose();
            }}
          >
            <Plus size={18} />
            <span>{pl.name}</span>
          </button>
        ))}
        {playlists.length === 0 && (
          <div className="empty-hint">Create a playlist in Library first.</div>
        )}
      </div>
    </div>
  </div>
);
