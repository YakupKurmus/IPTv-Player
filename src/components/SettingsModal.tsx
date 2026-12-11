import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  AudioWaveform,
  BookOpen,
  Bug,
  Check,
  ChevronRight,
  CircleDot,
  Clock,
  Cloud,
  Cpu,
  Database,
  Download,
  ExternalLink,
  FileText,
  Folder,
  Gamepad2,
  Globe,
  HelpCircle,
  Home,
  LayoutPanelLeft,
  Link,
  ListOrdered,
  Lock,
  Minus,
  Monitor,
  Palette,
  Play,
  Plus,
  RefreshCw,
  Settings,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Subtitles,
  Tv,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { testProxyServer } from '../services/iptvApi';
import type {
  AccentColorPreset,
  AspectRatioMode,
  BufferPreset,
  ChannelSorting,
  ExternalPlayerMode,
  FontScalePreset,
  RemoteBackAction,
  RemoteLeftRightAction,
  RemoteOkAction,
  RemoteUpDownAction,
} from '../types/iptv';
import { PlaylistBadgeIcon } from './MediaCards';
import { PlaylistEditor } from './PlaylistEditor';

const APP_VERSION = '1.5.6';

type SettingsPage =
  | 'root'
  | 'add-playlist'
  | 'playlist-detail'
  | 'playlists-options'
  | 'general'
  | 'logs'
  | 'ui'
  | 'home-sections'
  | 'player'
  | 'remote'
  | 'epg'
  | 'epg-add'
  | 'parental'
  | 'backup'
  | 'dvr'
  | 'vpn'
  | 'trakt'
  | 'opensubtitles'
  | 'updates'
  | 'help'
  | 'changelog';

const REFRESH_STEPS: Array<{ value: 'manual' | '1h' | '6h' | '12h' | '24h'; label: string }> = [
  { value: 'manual', label: 'Manuell' },
  { value: '1h', label: 'Alle 1 Std.' },
  { value: '6h', label: 'Alle 6 Std.' },
  { value: '12h', label: 'Alle 12 Std.' },
  { value: '24h', label: 'Täglich' },
];

const BUFFER_PRESETS: Array<{ value: BufferPreset; label: string; sub: string; sec: number }> = [
  { value: 'none', label: 'Keiner (Sofortstart)', sub: '150 ms — schnellstes Umschalten', sec: 1 },
  { value: 'small', label: 'Klein (Empfohlen)', sub: '250 ms — sehr schnell & stabil', sec: 2 },
  { value: 'normal', label: 'Normal', sub: '600 ms — ausgewogen', sec: 4 },
  { value: 'large', label: 'Groß', sub: '1,5 s — für schwächeres WLAN', sec: 8 },
  { value: 'very-large', label: 'Sehr groß', sub: '2,5 s — maximale Stabilität', sec: 14 },
];

const ACCENT_SWATCHES: Array<{ id: AccentColorPreset; label: string; hex: string }> = [
  { id: 'blue', label: 'Apple Blau', hex: '#0a84ff' },
  { id: 'red', label: 'Rubinrot', hex: '#ff3b30' },
  { id: 'teal', label: 'Smaragd', hex: '#14b8a6' },
  { id: 'purple', label: 'Violett', hex: '#bf5af2' },
  { id: 'amber', label: 'Gold', hex: '#ff9f0a' },
];

const LANGUAGES = ['Deutsch', 'Türkisch', 'Englisch', 'Französisch', 'Spanisch', 'Original'];

const Toggle: React.FC<{ on: boolean; onToggle: () => void; ariaLabel?: string }> = ({
  on,
  onToggle,
  ariaLabel,
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={on}
    aria-label={ariaLabel}
    className={`toggle-switch ${on ? 'on' : ''}`}
    onClick={onToggle}
  >
    <span className="toggle-knob" />
  </button>
);

export const SettingsModal: React.FC = () => {
  const {
    activeModal,
    setActiveModal,
    playlists,
    epgSources,
    settings,
    updateSettings,
    addManualEpgSource,
    refreshAllPlaylists,
    refreshAllEpg,
    clearEpgCache,
    clearTempCache,
    exportBackup,
    importBackup,
    parentalUnlocked,
    unlockParental,
    lockParental,
    showToast,
    isSyncing,
    debugLogs,
  } = useApp();

  const initialPage: SettingsPage =
    activeModal?.type === 'add-playlist'
      ? 'add-playlist'
      : ((activeModal?.type === 'settings' && activeModal.page) as SettingsPage) || 'root';

  const initialPlaylistId =
    activeModal?.type === 'settings' && activeModal.playlistId
      ? activeModal.playlistId
      : null;

  const [stack, setStack] = useState<SettingsPage[]>([initialPage]);
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(initialPlaylistId);

  // Manual EPG form
  const [epgName, setEpgName] = useState('');
  const [epgUrlInput, setEpgUrlInput] = useState('');

  // Parental PIN gate & editor
  const [pinEntry, setPinEntry] = useState('');
  const [newPinDraft, setNewPinDraft] = useState(settings.parentalPin || '0000');

  // In-app Update checker & Android/Fire TV direct installer
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [latestRelease, setLatestRelease] = useState<{
    version: string;
    title: string;
    htmlUrl: string;
    apkUrl: string | null;
  } | null>(null);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [apkProgress, setApkProgress] = useState<{
    status: string;
    percent: number;
    message: string;
  } | null>(null);

  const backupInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onProgress = (evt: Event) => {
      const detail = (evt as CustomEvent<{ status: string; percent: number; message?: string }>).detail;
      if (!detail) return;
      setApkProgress({
        status: detail.status,
        percent: detail.percent || 0,
        message: detail.message || '',
      });
      if (detail.status === 'error' && detail.message) {
        showToast({ variant: 'error', message: detail.message });
      } else if (detail.status === 'permission' && detail.message) {
        showToast({ variant: 'info', message: detail.message });
      }
    };
    window.addEventListener('emsny-update-progress', onProgress);
    return () => window.removeEventListener('emsny-update-progress', onProgress);
  }, [showToast]);

  const checkForUpdates = async () => {
    setCheckingUpdate(true);
    setUpdateError(null);
    try {
      const res = await fetch('https://api.github.com/repos/YakupKurmus/IPTv-Player/releases/latest', {
        headers: { Accept: 'application/vnd.github+json' },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as {
        tag_name?: string;
        name?: string;
        html_url?: string;
        assets?: Array<{ name: string; browser_download_url: string }>;
      };
      const ver = (data.tag_name || '').replace(/^v/i, '');
      const apkAsset = (data.assets || []).find((a) => a.name.toLowerCase().endsWith('.apk'));
      setLatestRelease({
        version: ver || APP_VERSION,
        title: data.name || `Emsny-IpTv ${data.tag_name || ''}`,
        htmlUrl: data.html_url || 'https://github.com/YakupKurmus/IPTv-Player/releases/latest',
        apkUrl: apkAsset?.browser_download_url || null,
      });
    } catch (err) {
      setUpdateError(
        err instanceof Error ? err.message : 'Update-Prüfung fehlgeschlagen (keine Verbindung).'
      );
    } finally {
      setCheckingUpdate(false);
    }
  };

  if (!activeModal || (activeModal.type !== 'settings' && activeModal.type !== 'add-playlist')) {
    return null;
  }

  const page = stack[stack.length - 1];
  const pushPage = (next: SettingsPage) => setStack((s) => [...s, next]);
  const popPage = () => {
    if (stack.length > 1) {
      setStack((s) => s.slice(0, -1));
    } else {
      setActiveModal(null);
    }
  };

  const closeAll = () => setActiveModal(null);

  const pageTitleMap: Record<SettingsPage, string> = {
    root: 'Einstellungen',
    'add-playlist': 'Playlist hinzufügen',
    'playlist-detail':
      playlists.find((p) => p.id === selectedPlaylistId)?.name
        ? `${playlists.find((p) => p.id === selectedPlaylistId)!.name} bearbeiten`
        : 'Wiedergabeliste bearbeiten',
    'playlists-options': 'Kanalliste & Sortierung',
    general: 'Allgemein',
    logs: 'Protokolle',
    ui: 'Erscheinungsbild',
    'home-sections': 'Startseitenbereiche',
    player: 'Wiedergabe & Player',
    remote: 'Fernbedienung & Touch',
    epg: 'EPG / TV-Guide',
    'epg-add': 'EPG-Quelle hinzufügen',
    parental: 'Jugendschutz',
    backup: 'Backup & Wiederherstellung',
    dvr: 'Aufnahmen (DVR)',
    vpn: 'VPN-Einstellungen',
    trakt: 'Trakt',
    opensubtitles: 'OpenSubtitles.com',
    updates: 'App-Update',
    help: 'Hilfe & Steuerung',
    changelog: 'Änderungsprotokoll',
  };

  const handleBackupDownload = () => {
    const json = exportBackup();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `emsny-iptv-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast({ variant: 'success', message: 'Backup-Datei heruntergeladen' });
  };

  const handleBackupUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        importBackup(String(reader.result || ''));
      } catch (err) {
        showToast({
          variant: 'error',
          message: 'Backup konnte nicht geladen werden',
          subMessage: err instanceof Error ? err.message : undefined,
        });
      }
    };
    reader.readAsText(file);
  };

  const refreshIdx = Math.max(
    0,
    REFRESH_STEPS.findIndex((r) => r.value === settings.refreshInterval)
  );

  const selectedPlaylist = playlists.find((p) => p.id === selectedPlaylistId);

  // Parental PIN gate when Settings Lock is enabled
  const isSettingsLocked =
    settings.parentalEnabled && settings.parentalLockSettings && !parentalUnlocked;

  return (
    <div className="modal-backdrop" onClick={closeAll}>
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()} role="dialog">
        <div className="modal-sheet-grabber" />
        <div className="modal-header">
          {stack.length > 1 && !isSettingsLocked && (
            <button className="modal-back-btn" onClick={popPage} aria-label="Zurück">
              <ArrowLeft size={15} />
            </button>
          )}
          <h2 className="modal-title">
            {isSettingsLocked ? 'Jugendschutz-PIN' : pageTitleMap[page]}
          </h2>
          <button className="modal-close-x" onClick={closeAll} aria-label="Schließen">
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          {/* ================= PIN LOCK GATE ================= */}
          {isSettingsLocked ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: '8px 0' }}>
              <div className="settings-hint" style={{ fontSize: 13, margin: 0 }}>
                Die Einstellungen sind durch deinen Jugendschutz-PIN geschützt. Bitte gib deinen 4-stelligen PIN ein.
              </div>
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                className="modal-input"
                placeholder="PIN eingeben (Standard: 0000)"
                value={pinEntry}
                onChange={(e) => setPinEntry(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    if (unlockParental(pinEntry)) setPinEntry('');
                  }
                }}
              />
              <button
                type="button"
                className="modal-primary-btn accent"
                onClick={() => {
                  if (unlockParental(pinEntry)) setPinEntry('');
                }}
              >
                Entsperren
              </button>
            </div>
          ) : (
            <>
              {/* ================= ROOT SETTINGS ================= */}
              {page === 'root' && (
                <>
                  <div>
                    <div className="settings-group-label">Emsny-IpTv</div>
                    <div className="settings-group">
                      <div className="settings-row">
                        <div className="settings-row-left">
                          <span
                            className="settings-icon-circle"
                            style={{
                              background: 'rgba(10, 132, 255, 0.18)',
                              color: 'var(--accent-blue)',
                            }}
                          >
                            <Sparkles size={14} />
                          </span>
                          <div>
                            <div>Emsny-IpTv Pro</div>
                            <div className="settings-row-sub">
                              Alle Funktionen aktiv · macOS, iOS, Windows, Android TV &amp; Web
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div>
                    <div className="settings-group-label">Wiedergabelisten</div>
                    <div className="settings-group">
                      {playlists.map((pl) => (
                        <button
                          key={pl.id}
                          className="settings-row"
                          onClick={() => {
                            setSelectedPlaylistId(pl.id);
                            pushPage('playlist-detail');
                          }}
                        >
                          <div className="settings-row-left">
                            <PlaylistBadgeIcon color={pl.color} size={24} />
                            <span>{pl.name}</span>
                          </div>
                          <ChevronRight size={15} color="var(--text-muted)" />
                        </button>
                      ))}
                      <button className="settings-row" onClick={() => pushPage('add-playlist')}>
                        <div className="settings-row-left">
                          <span className="settings-icon-circle">
                            <Plus size={14} />
                          </span>
                          <span>Wiedergabeliste hinzufügen</span>
                        </div>
                        <ChevronRight size={15} color="var(--text-muted)" />
                      </button>
                      <button className="settings-row" onClick={() => pushPage('playlists-options')}>
                        <div className="settings-row-left">
                          <span className="settings-icon-circle">
                            <ListOrdered size={14} />
                          </span>
                          <span>Kanalliste &amp; Sortierung</span>
                        </div>
                        <ChevronRight size={15} color="var(--text-muted)" />
                      </button>
                    </div>
                  </div>

                  <div>
                    <div className="settings-group-label">Einstellungen</div>
                    <div className="settings-group">
                      <button className="settings-row" onClick={() => pushPage('general')}>
                        <div className="settings-row-left">
                          <span className="settings-icon-circle">
                            <Settings size={14} />
                          </span>
                          <span>Allgemein</span>
                        </div>
                        <ChevronRight size={15} color="var(--text-muted)" />
                      </button>
                      <button className="settings-row" onClick={() => pushPage('ui')}>
                        <div className="settings-row-left">
                          <span className="settings-icon-circle">
                            <Palette size={14} />
                          </span>
                          <span>Erscheinungsbild</span>
                        </div>
                        <ChevronRight size={15} color="var(--text-muted)" />
                      </button>
                      <button className="settings-row" onClick={() => pushPage('player')}>
                        <div className="settings-row-left">
                          <span className="settings-icon-circle">
                            <Play size={14} />
                          </span>
                          <span>Wiedergabe &amp; Player</span>
                        </div>
                        <ChevronRight size={15} color="var(--text-muted)" />
                      </button>
                      <button className="settings-row" onClick={() => pushPage('remote')}>
                        <div className="settings-row-left">
                          <span className="settings-icon-circle">
                            <Gamepad2 size={14} />
                          </span>
                          <span>Fernbedienung &amp; Touch</span>
                        </div>
                        <ChevronRight size={15} color="var(--text-muted)" />
                      </button>
                      <button className="settings-row" onClick={() => pushPage('epg')}>
                        <div className="settings-row-left">
                          <span className="settings-icon-circle">
                            <BookOpen size={14} />
                          </span>
                          <span>EPG / TV-Guide</span>
                        </div>
                        <ChevronRight size={15} color="var(--text-muted)" />
                      </button>
                      <button className="settings-row" onClick={() => pushPage('dvr')}>
                        <div className="settings-row-left">
                          <span className="settings-icon-circle">
                            <CircleDot size={14} />
                          </span>
                          <span>Aufnahmen (DVR)</span>
                        </div>
                        <ChevronRight size={15} color="var(--text-muted)" />
                      </button>
                      <button className="settings-row" onClick={() => pushPage('parental')}>
                        <div className="settings-row-left">
                          <span className="settings-icon-circle">
                            <Lock size={14} />
                          </span>
                          <span>Jugendschutz</span>
                        </div>
                        <ChevronRight size={15} color="var(--text-muted)" />
                      </button>
                      <button className="settings-row" onClick={() => pushPage('backup')}>
                        <div className="settings-row-left">
                          <span className="settings-icon-circle">
                            <Cloud size={14} />
                          </span>
                          <span>Backup &amp; Wiederherstellung</span>
                        </div>
                        <ChevronRight size={15} color="var(--text-muted)" />
                      </button>
                    </div>
                  </div>

                  <div>
                    <div className="settings-group-label">Netzwerk &amp; Integrationen</div>
                    <div className="settings-group">
                      <div className="settings-row">
                        <div className="settings-row-left">
                          <span className="settings-icon-circle">
                            <Shield size={14} />
                          </span>
                          <span>VPN</span>
                        </div>
                        <Toggle
                          on={settings.vpnEnabled}
                          onToggle={() => updateSettings({ vpnEnabled: !settings.vpnEnabled })}
                        />
                      </div>
                      <button className="settings-row" onClick={() => pushPage('vpn')}>
                        <div className="settings-row-left">
                          <span className="settings-icon-circle">
                            <Globe size={14} />
                          </span>
                          <span>VPN-Einstellungen</span>
                        </div>
                        <ChevronRight size={15} color="var(--text-muted)" />
                      </button>
                      <button className="settings-row" onClick={() => pushPage('trakt')}>
                        <div className="settings-row-left">
                          <span
                            className="settings-icon-circle"
                            style={{ background: '#9f1239', color: '#fff' }}
                          >
                            T
                          </span>
                          <span>Trakt</span>
                        </div>
                        <ChevronRight size={15} color="var(--text-muted)" />
                      </button>
                      <button className="settings-row" onClick={() => pushPage('opensubtitles')}>
                        <div className="settings-row-left">
                          <span className="settings-icon-circle">
                            <Subtitles size={14} />
                          </span>
                          <span>OpenSubtitles.com</span>
                        </div>
                        <ChevronRight size={15} color="var(--text-muted)" />
                      </button>
                    </div>
                  </div>

                  <div>
                    <div className="settings-group-label">Support &amp; Info</div>
                    <div className="settings-group">
                      <button
                        className="settings-row"
                        onClick={() => {
                          pushPage('updates');
                          void checkForUpdates();
                        }}
                      >
                        <div className="settings-row-left">
                          <span
                            className="settings-icon-circle"
                            style={{ background: 'rgba(10, 132, 255, 0.18)', color: 'var(--accent-blue)' }}
                          >
                            <Download size={14} />
                          </span>
                          <div>
                            <div>Nach App-Update suchen</div>
                            <div className="settings-row-sub">Direkt updaten ohne Deinstallation</div>
                          </div>
                        </div>
                        <ChevronRight size={15} color="var(--text-muted)" />
                      </button>
                      <button className="settings-row" onClick={() => pushPage('help')}>
                        <div className="settings-row-left">
                          <span className="settings-icon-circle">
                            <HelpCircle size={14} />
                          </span>
                          <span>Hilfe &amp; Steuerung</span>
                        </div>
                        <ChevronRight size={15} color="var(--text-muted)" />
                      </button>
                      <button className="settings-row" onClick={() => pushPage('changelog')}>
                        <div className="settings-row-left">
                          <span className="settings-icon-circle">
                            <FileText size={14} />
                          </span>
                          <span>Änderungsprotokoll</span>
                        </div>
                        <ChevronRight size={15} color="var(--text-muted)" />
                      </button>
                    </div>
                  </div>

                  <div style={{ textAlign: 'center', fontSize: 11, color: 'var(--text-muted)', paddingTop: 4 }}>
                    Emsny-IpTv {APP_VERSION} (macOS · iOS · Windows · Linux · Android TV · Web)
                  </div>
                </>
              )}

              {/* ================= ADD PLAYLIST ================= */}
              {page === 'add-playlist' && <PlaylistEditor mode="add" onDone={closeAll} />}

              {/* ================= PLAYLIST DETAIL / EDIT ================= */}
              {page === 'playlist-detail' && selectedPlaylist && (
                <PlaylistEditor mode="edit" playlist={selectedPlaylist} onDone={popPage} />
              )}

              {/* ================= PLAYLISTS & CHANNEL LIST OPTIONS ================= */}
              {page === 'playlists-options' && (
                <>
                  <div>
                    <div className="settings-group-label">Kanalsortierung</div>
                    <div className="settings-group">
                      {(
                        [
                          { id: 'playlist', label: 'Standard (Reihenfolge der Playlist)' },
                          { id: 'name-asc', label: 'Nach Name (A → Z)' },
                          { id: 'name-desc', label: 'Nach Name (Z → A)' },
                        ] as Array<{ id: ChannelSorting; label: string }>
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          className="settings-row"
                          onClick={() => updateSettings({ channelSorting: opt.id })}
                        >
                          <span>{opt.label}</span>
                          <span
                            className={`radio-dot ${settings.channelSorting === opt.id ? 'checked' : ''}`}
                          />
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="settings-group-label">Anzeige in Kanallisten</div>
                    <div className="settings-group">
                      <div className="settings-row">
                        <span>Kanalnummern anzeigen (#1, #2, …)</span>
                        <Toggle
                          on={settings.showChannelNumbers}
                          onToggle={() =>
                            updateSettings({ showChannelNumbers: !settings.showChannelNumbers })
                          }
                        />
                      </div>
                      <div className="settings-row">
                        <span>Fortschrittsbalken laufender Sendungen</span>
                        <Toggle
                          on={settings.showChannelProgress}
                          onToggle={() =>
                            updateSettings({ showChannelProgress: !settings.showChannelProgress })
                          }
                        />
                      </div>
                      <div className="settings-row">
                        <span>Namen bereinigen (Präfixe/Tags entfernen)</span>
                        <Toggle
                          on={settings.cleanNames}
                          onToggle={() => updateSettings({ cleanNames: !settings.cleanNames })}
                        />
                      </div>
                    </div>
                  </div>
                </>
              )}

              {/* ================= GENERAL SETTINGS ================= */}
              {page === 'general' && (
                <>
                  <div>
                    <div className="settings-group-label">Beim App-Start</div>
                    <div className="settings-group">
                      {(
                        [
                          { id: 'start', label: 'Startseite öffnen' },
                          { id: 'lastChannel', label: 'Letzten Kanal automatisch abspielen' },
                          { id: 'epg', label: 'TV-Guide (EPG) öffnen' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          className="settings-row"
                          onClick={() => updateSettings({ startAction: opt.id })}
                        >
                          <span>{opt.label}</span>
                          <span
                            className={`radio-dot ${settings.startAction === opt.id ? 'checked' : ''}`}
                          />
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="settings-group-label">Synchronisation &amp; Verhalten</div>
                    <div className="stepper-bar">
                      <button
                        className="stepper-btn"
                        onClick={() => {
                          const prev = REFRESH_STEPS[Math.max(0, refreshIdx - 1)];
                          updateSettings({ refreshInterval: prev.value });
                        }}
                      >
                        <Minus size={15} />
                      </button>
                      <span className="stepper-val">{REFRESH_STEPS[refreshIdx]?.label}</span>
                      <button
                        className="stepper-btn"
                        onClick={() => {
                          const next =
                            REFRESH_STEPS[Math.min(REFRESH_STEPS.length - 1, refreshIdx + 1)];
                          updateSettings({ refreshInterval: next.value });
                        }}
                      >
                        <Plus size={15} />
                      </button>
                    </div>
                    <div className="settings-group" style={{ marginTop: 8 }}>
                      <div className="settings-row">
                        <span>Playlists beim App-Start aktualisieren</span>
                        <Toggle
                          on={settings.updatePlaylistsOnStart}
                          onToggle={() =>
                            updateSettings({
                              updatePlaylistsOnStart: !settings.updatePlaylistsOnStart,
                            })
                          }
                        />
                      </div>
                      <div className="settings-row">
                        <span>Beenden mit Zurück-Taste bestätigen</span>
                        <Toggle
                          on={settings.confirmExitOnBack}
                          onToggle={() =>
                            updateSettings({ confirmExitOnBack: !settings.confirmExitOnBack })
                          }
                        />
                      </div>
                    </div>
                    <button
                      className="modal-primary-btn"
                      style={{
                        marginTop: 8,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 7,
                      }}
                      disabled={isSyncing}
                      onClick={() => void refreshAllPlaylists()}
                    >
                      <RefreshCw size={14} className={isSyncing ? 'spin' : ''} />
                      <span>
                        {isSyncing ? 'Synchronisiere…' : 'Alle Playlists jetzt synchronisieren'}
                      </span>
                    </button>
                  </div>

                  <div>
                    <div className="settings-group-label">Uhrzeitformat</div>
                    <div className="settings-group">
                      <button
                        className="settings-row"
                        onClick={() => updateSettings({ clockFormat: '24h' })}
                      >
                        <span>24-Stunden-Format (20:15)</span>
                        <span
                          className={`radio-dot ${settings.clockFormat === '24h' ? 'checked' : ''}`}
                        />
                      </button>
                      <button
                        className="settings-row"
                        onClick={() => updateSettings({ clockFormat: '12h' })}
                      >
                        <span>12-Stunden-Format (8:15 PM)</span>
                        <span
                          className={`radio-dot ${settings.clockFormat === '12h' ? 'checked' : ''}`}
                        />
                      </button>
                    </div>
                  </div>

                  <div>
                    <div className="settings-group-label">Web-Proxy Server (für iPhone Safari)</div>
                    <input
                      id="settings-proxy-url-input"
                      className="modal-input"
                      placeholder="https://emsny-proxy.deinname.workers.dev"
                      value={settings.customProxyUrl}
                      onChange={(e) => updateSettings({ customProxyUrl: e.target.value })}
                    />
                    <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                      <button
                        id="settings-test-proxy-btn"
                        type="button"
                        className="modal-primary-btn accent"
                        style={{ height: 36, fontSize: 12.5 }}
                        disabled={!settings.customProxyUrl.trim()}
                        onClick={async () => {
                          const res = await testProxyServer(settings.customProxyUrl);
                          showToast({
                            variant: res.ok ? 'success' : 'error',
                            message: res.ok
                              ? `Proxy verbunden (${res.service})`
                              : `Proxy-Fehler: ${res.error}`,
                          });
                        }}
                      >
                        Proxy testen
                      </button>
                      {settings.customProxyUrl && (
                        <button
                          type="button"
                          className="modal-primary-btn"
                          style={{ height: 36, fontSize: 12.5, width: 'auto', padding: '0 14px' }}
                          onClick={() => updateSettings({ customProxyUrl: '' })}
                        >
                          Leeren
                        </button>
                      )}
                    </div>
                  </div>

                  <div>
                    <div className="settings-group-label">User-Agent</div>
                    <input
                      className="modal-input"
                      placeholder="z. B. VLC/3.0.18 LibVLC/3.0.18"
                      value={settings.userAgent}
                      onChange={(e) => updateSettings({ userAgent: e.target.value })}
                    />
                    <div className="settings-hint">
                      Wird bei allen Playlist-, EPG- und Stream-Anfragen mitgesendet.
                    </div>
                  </div>

                  <div>
                    <div className="settings-group-label">Xtream &amp; Live-Stream-Format</div>
                    <div className="settings-group">
                      <div className="settings-row">
                        <div className="settings-row-left">
                          <span className="settings-icon-circle">
                            <Link size={14} />
                          </span>
                          <span>Remote-Einstellungen verwenden</span>
                        </div>
                        <Toggle
                          on={settings.xtreamRemoteSettings}
                          onToggle={() =>
                            updateSettings({
                              xtreamRemoteSettings: !settings.xtreamRemoteSettings,
                            })
                          }
                        />
                      </div>
                      <button
                        className="settings-row"
                        onClick={() => updateSettings({ preferredLiveFormat: 'm3u8' })}
                      >
                        <span>HLS / M3U8 (.m3u8 — Empfohlen)</span>
                        <span
                          className={`radio-dot ${settings.preferredLiveFormat === 'm3u8' ? 'checked' : ''}`}
                        />
                      </button>
                      <button
                        className="settings-row"
                        onClick={() => updateSettings({ preferredLiveFormat: 'ts' })}
                      >
                        <span>MPEG-TS (.ts)</span>
                        <span
                          className={`radio-dot ${settings.preferredLiveFormat === 'ts' ? 'checked' : ''}`}
                        />
                      </button>
                    </div>
                  </div>

                  <div>
                    <div className="settings-group-label">Speicher aufräumen &amp; Protokolle</div>
                    <div className="settings-group">
                      <button className="settings-row" onClick={clearTempCache}>
                        <div className="settings-row-left">
                          <span className="settings-icon-circle">
                            <Folder size={14} />
                          </span>
                          <span>Playlist-Cache &amp; temporäre Dateien</span>
                        </div>
                        <ChevronRight size={15} color="var(--text-muted)" />
                      </button>
                      <button className="settings-row" onClick={clearEpgCache}>
                        <div className="settings-row-left">
                          <span className="settings-icon-circle">
                            <BookOpen size={14} />
                          </span>
                          <span>EPG-Daten leeren</span>
                        </div>
                        <ChevronRight size={15} color="var(--text-muted)" />
                      </button>
                      <button
                        className="settings-row"
                        onClick={() => showToast({ variant: 'info', message: 'TMDB-Cache geleert' })}
                      >
                        <div className="settings-row-left">
                          <span className="settings-icon-circle">
                            <Database size={14} />
                          </span>
                          <span>TMDB-Metadaten leeren</span>
                        </div>
                        <ChevronRight size={15} color="var(--text-muted)" />
                      </button>
                      <div className="settings-row">
                        <div className="settings-row-left">
                          <span className="settings-icon-circle">
                            <Bug size={14} />
                          </span>
                          <span>Debug-Modus</span>
                        </div>
                        <Toggle
                          on={settings.debugMode}
                          onToggle={() => updateSettings({ debugMode: !settings.debugMode })}
                        />
                      </div>
                      <button className="settings-row" onClick={() => pushPage('logs')}>
                        <div className="settings-row-left">
                          <span className="settings-icon-circle">
                            <FileText size={14} />
                          </span>
                          <span>Protokolle anzeigen</span>
                        </div>
                        <ChevronRight size={15} color="var(--text-muted)" />
                      </button>
                    </div>
                  </div>
                </>
              )}

              {/* ================= DEBUG LOGS ================= */}
              {page === 'logs' && (
                <div
                  style={{
                    background: 'var(--bg-modal-group)',
                    borderRadius: 12,
                    padding: 12,
                    fontFamily: 'monospace',
                    fontSize: 11,
                    lineHeight: 1.5,
                    maxHeight: 380,
                    overflowY: 'auto',
                  }}
                >
                  {debugLogs.map((l, idx) => (
                    <div key={idx}>{l}</div>
                  ))}
                </div>
              )}

              {/* ================= APPEARANCE / UI SETTINGS ================= */}
              {page === 'ui' && (
                <>
                  <div>
                    <div className="settings-group-label">Thema</div>
                    <div className="settings-group">
                      {(
                        [
                          { id: 'system', label: 'System' },
                          { id: 'dark', label: 'Dunkel (Apple TV Graphite)' },
                          { id: 'light', label: 'Hell' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          className="settings-row"
                          onClick={() => updateSettings({ theme: opt.id })}
                        >
                          <span>{opt.label}</span>
                          <span
                            className={`radio-dot ${settings.theme === opt.id ? 'checked' : ''}`}
                          />
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="settings-group-label">Akzentfarbe</div>
                    <div className="settings-group">
                      <div className="accent-swatch-row">
                        {ACCENT_SWATCHES.map((sw) => (
                          <button
                            key={sw.id}
                            type="button"
                            className={`accent-swatch-btn ${settings.accentColor === sw.id ? 'active' : ''}`}
                            style={{ background: sw.hex }}
                            title={sw.label}
                            aria-label={sw.label}
                            onClick={() => updateSettings({ accentColor: sw.id })}
                          >
                            {settings.accentColor === sw.id && <Check size={15} />}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div>
                    <div className="settings-group-label">Schriftgröße</div>
                    <div className="settings-group">
                      {(
                        [
                          { id: 'small', label: 'Klein (90%)' },
                          { id: 'normal', label: 'Normal (100%)' },
                          { id: 'large', label: 'Groß (112%)' },
                          { id: 'xlarge', label: 'Sehr groß (124% — ideal für TV)' },
                        ] as Array<{ id: FontScalePreset; label: string }>
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          className="settings-row"
                          onClick={() => updateSettings({ fontSizeScale: opt.id })}
                        >
                          <span>{opt.label}</span>
                          <span
                            className={`radio-dot ${settings.fontSizeScale === opt.id ? 'checked' : ''}`}
                          />
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="settings-group-label">Player-Overlay (OSD)</div>
                    <div className="settings-group">
                      <div className="settings-row">
                        <div className="settings-row-left">
                          <span className="settings-icon-circle">
                            <Clock size={14} />
                          </span>
                          <span>Uhrzeit im Player anzeigen</span>
                        </div>
                        <Toggle
                          on={settings.showClockInPlayer}
                          onToggle={() =>
                            updateSettings({ showClockInPlayer: !settings.showClockInPlayer })
                          }
                        />
                      </div>
                      <div className="settings-row">
                        <div className="settings-row-left">
                          <span className="settings-icon-circle">
                            <Cpu size={14} />
                          </span>
                          <span>Startzeit &amp; Puffer-Anzeige (⚡ / Puffer)</span>
                        </div>
                        <Toggle
                          on={settings.showStreamTelemetry}
                          onToggle={() =>
                            updateSettings({ showStreamTelemetry: !settings.showStreamTelemetry })
                          }
                        />
                      </div>
                      <div className="settings-row">
                        <div className="settings-row-left">
                          <span className="settings-icon-circle">
                            <Tv size={14} />
                          </span>
                          <span>Fernbedienungs-Hinweiszeile auf TV</span>
                        </div>
                        <Toggle
                          on={settings.showTvRemoteHints}
                          onToggle={() =>
                            updateSettings({ showTvRemoteHints: !settings.showTvRemoteHints })
                          }
                        />
                      </div>
                    </div>
                    <div style={{ marginTop: 8 }}>
                      <div className="settings-group-label">HUD-Ausblendzeit</div>
                      <div className="stepper-bar">
                        <button
                          className="stepper-btn"
                          onClick={() =>
                            updateSettings({
                              hudTimeoutSec: Math.max(2, (settings.hudTimeoutSec || 5) - 1),
                            })
                          }
                        >
                          <Minus size={15} />
                        </button>
                        <span className="stepper-val">{settings.hudTimeoutSec || 5} Sekunden</span>
                        <button
                          className="stepper-btn"
                          onClick={() =>
                            updateSettings({
                              hudTimeoutSec: Math.min(15, (settings.hudTimeoutSec || 5) + 1),
                            })
                          }
                        >
                          <Plus size={15} />
                        </button>
                      </div>
                    </div>
                  </div>

                  <div>
                    <div className="settings-group-label">TV-Guide &amp; Logos</div>
                    <div className="settings-group">
                      <button
                        className="settings-row"
                        onClick={() => updateSettings({ epgStyle: 'colorful' })}
                      >
                        <span>EPG-Stil: Farbenfroh</span>
                        <span
                          className={`radio-dot ${settings.epgStyle === 'colorful' ? 'checked' : ''}`}
                        />
                      </button>
                      <button
                        className="settings-row"
                        onClick={() => updateSettings({ epgStyle: 'grayscale' })}
                      >
                        <span>EPG-Stil: Graustufen</span>
                        <span
                          className={`radio-dot ${settings.epgStyle === 'grayscale' ? 'checked' : ''}`}
                        />
                      </button>
                      <button
                        className="settings-row"
                        onClick={() => updateSettings({ epgLayout: 'list' })}
                      >
                        <span>EPG-Layout: Liste</span>
                        <span
                          className={`radio-dot ${settings.epgLayout === 'list' ? 'checked' : ''}`}
                        />
                      </button>
                      <button
                        className="settings-row"
                        onClick={() => updateSettings({ epgLayout: 'grid' })}
                      >
                        <span>EPG-Layout: Zeitleiste (Gitter)</span>
                        <span
                          className={`radio-dot ${settings.epgLayout === 'grid' ? 'checked' : ''}`}
                        />
                      </button>
                      <div className="settings-row">
                        <span>Zwei-Zeilen-Sendungstitel</span>
                        <Toggle
                          on={settings.twoLineProgramTitles}
                          onToggle={() =>
                            updateSettings({ twoLineProgramTitles: !settings.twoLineProgramTitles })
                          }
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <div className="settings-group-label">Startseite &amp; Seitenleiste</div>
                    <div className="settings-group">
                      <button className="settings-row" onClick={() => pushPage('home-sections')}>
                        <div className="settings-row-left">
                          <span className="settings-icon-circle">
                            <Home size={14} />
                          </span>
                          <span>Startseitenbereiche anpassen</span>
                        </div>
                        <ChevronRight size={15} color="var(--text-muted)" />
                      </button>
                      <div className="settings-row">
                        <div className="settings-row-left">
                          <span className="settings-icon-circle">
                            <LayoutPanelLeft size={14} />
                          </span>
                          <span>Favoriten in Seitenleiste anzeigen</span>
                        </div>
                        <Toggle
                          on={settings.showFavoritesInSidebar}
                          onToggle={() =>
                            updateSettings({
                              showFavoritesInSidebar: !settings.showFavoritesInSidebar,
                            })
                          }
                        />
                      </div>
                      <div className="settings-row">
                        <div className="settings-row-left">
                          <span className="settings-icon-circle">
                            <LayoutPanelLeft size={14} />
                          </span>
                          <span>Abschnitte standardmäßig erweitern</span>
                        </div>
                        <Toggle
                          on={settings.expandSectionsByDefault}
                          onToggle={() =>
                            updateSettings({
                              expandSectionsByDefault: !settings.expandSectionsByDefault,
                            })
                          }
                        />
                      </div>
                      <div className="settings-row">
                        <div className="settings-row-left">
                          <span className="settings-icon-circle">
                            <SlidersHorizontal size={14} />
                          </span>
                          <span>Ähnliche Elemente gruppieren</span>
                        </div>
                        <Toggle
                          on={settings.groupSimilarItems}
                          onToggle={() =>
                            updateSettings({ groupSimilarItems: !settings.groupSimilarItems })
                          }
                        />
                      </div>
                    </div>
                  </div>
                </>
              )}

              {/* ================= HOME SECTIONS ================= */}
              {page === 'home-sections' && (
                <div className="settings-group">
                  {(
                    [
                      { key: 'continueWatching', label: 'Weiterschauen' },
                      { key: 'epgPreview', label: 'TV-Guide Vorschau' },
                      { key: 'favoriteMovies', label: 'Lieblingsfilme' },
                      { key: 'popularSeries', label: 'Beliebte Serien' },
                    ] as const
                  ).map((sec) => (
                    <div key={sec.key} className="settings-row">
                      <span>{sec.label}</span>
                      <Toggle
                        on={settings.homeSections[sec.key]}
                        onToggle={() =>
                          updateSettings({
                            homeSections: {
                              ...settings.homeSections,
                              [sec.key]: !settings.homeSections[sec.key],
                            },
                          })
                        }
                      />
                    </div>
                  ))}
                </div>
              )}

              {/* ================= PLAYBACK / PLAYER SETTINGS ================= */}
              {page === 'player' && (
                <>
                  <div>
                    <div className="settings-group-label">Puffergröße (Buffer Size)</div>
                    <div className="settings-group">
                      {BUFFER_PRESETS.map((bp) => (
                        <button
                          key={bp.value}
                          className="settings-row"
                          onClick={() =>
                            updateSettings({ bufferPreset: bp.value, bufferDurationSec: bp.sec })
                          }
                        >
                          <div>
                            <div>{bp.label}</div>
                            <div className="settings-row-sub">{bp.sub}</div>
                          </div>
                          <span
                            className={`radio-dot ${settings.bufferPreset === bp.value ? 'checked' : ''}`}
                          />
                        </button>
                      ))}
                    </div>
                    <div className="settings-hint">
                      Steuert sowohl den Hardware-ExoPlayer (Android/TV) als auch die Schnellstart-HLS/TS-Engine (macOS, iOS, Windows, Web).
                    </div>
                  </div>

                  <div>
                    <div className="settings-group-label">Video- &amp; Audio-Decoder</div>
                    <div className="settings-group">
                      <button
                        className="settings-row"
                        onClick={() =>
                          updateSettings({ videoDecoder: 'hardware', hardwareDecoding: true })
                        }
                      >
                        <div className="settings-row-left">
                          <span className="settings-icon-circle">
                            <Cpu size={14} />
                          </span>
                          <div>
                            <div>Video-Decoder: Hardware</div>
                            <div className="settings-row-sub">GPU / MediaCodec (Empfohlen)</div>
                          </div>
                        </div>
                        <span
                          className={`radio-dot ${settings.videoDecoder === 'hardware' ? 'checked' : ''}`}
                        />
                      </button>
                      <button
                        className="settings-row"
                        onClick={() =>
                          updateSettings({ videoDecoder: 'software', hardwareDecoding: false })
                        }
                      >
                        <div className="settings-row-left">
                          <span className="settings-icon-circle">
                            <Cpu size={14} />
                          </span>
                          <div>
                            <div>Video-Decoder: Software</div>
                            <div className="settings-row-sub">Falls Hardware-Bild flackert</div>
                          </div>
                        </div>
                        <span
                          className={`radio-dot ${settings.videoDecoder === 'software' ? 'checked' : ''}`}
                        />
                      </button>
                      <button
                        className="settings-row"
                        onClick={() =>
                          updateSettings({
                            audioDecoder:
                              settings.audioDecoder === 'hardware' ? 'software' : 'hardware',
                          })
                        }
                      >
                        <div className="settings-row-left">
                          <span className="settings-icon-circle">
                            <AudioWaveform size={14} />
                          </span>
                          <div>
                            <div>
                              Audio-Decoder:{' '}
                              {settings.audioDecoder === 'hardware' ? 'Hardware' : 'Software'}
                            </div>
                            <div className="settings-row-sub">Tippen zum Wechseln</div>
                          </div>
                        </div>
                        <ChevronRight size={15} color="var(--text-muted)" />
                      </button>
                      <div className="settings-row">
                        <div className="settings-row-left">
                          <span className="settings-icon-circle">
                            <AudioWaveform size={14} />
                          </span>
                          <div>
                            <div>Audio-Passthrough (Dolby / DTS)</div>
                            <div className="settings-row-sub">Direkt an AVR / Soundbar</div>
                          </div>
                        </div>
                        <Toggle
                          on={settings.audioPassthrough}
                          onToggle={() =>
                            updateSettings({ audioPassthrough: !settings.audioPassthrough })
                          }
                        />
                      </div>
                      <div className="settings-row">
                        <div className="settings-row-left">
                          <span className="settings-icon-circle">
                            <Tv size={14} />
                          </span>
                          <div>
                            <div>Tunnelierte Wiedergabe (Android TV)</div>
                            <div className="settings-row-sub">Bessere 4K/HDR-A/V-Synchronität</div>
                          </div>
                        </div>
                        <Toggle
                          on={settings.tunneledPlayback}
                          onToggle={() =>
                            updateSettings({ tunneledPlayback: !settings.tunneledPlayback })
                          }
                        />
                      </div>
                      <div className="settings-row">
                        <div className="settings-row-left">
                          <span className="settings-icon-circle">
                            <Monitor size={14} />
                          </span>
                          <span>Auto Frame Rate (AFR)</span>
                        </div>
                        <Toggle
                          on={settings.adaptiveFrameRate}
                          onToggle={() =>
                            updateSettings({ adaptiveFrameRate: !settings.adaptiveFrameRate })
                          }
                        />
                      </div>
                      <div className="settings-row">
                        <div className="settings-row-left">
                          <span className="settings-icon-circle">
                            <AudioWaveform size={14} />
                          </span>
                          <span>Atmos-Unterstützung (VOD &amp; Live)</span>
                        </div>
                        <Toggle
                          on={settings.atmosVod || settings.atmosLive}
                          onToggle={() => {
                            const next = !(settings.atmosVod || settings.atmosLive);
                            updateSettings({ atmosVod: next, atmosLive: next });
                          }}
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <div className="settings-group-label">Audio-Synchronisation (Offset)</div>
                    <div className="stepper-bar">
                      <button
                        className="stepper-btn"
                        onClick={() =>
                          updateSettings({
                            audioOffsetMs: Math.max(-500, (settings.audioOffsetMs || 0) - 25),
                          })
                        }
                      >
                        <Minus size={15} />
                      </button>
                      <span className="stepper-val">
                        {settings.audioOffsetMs > 0 ? `+${settings.audioOffsetMs}` : settings.audioOffsetMs || 0}{' '}
                        ms
                      </span>
                      <button
                        className="stepper-btn"
                        onClick={() =>
                          updateSettings({
                            audioOffsetMs: Math.min(500, (settings.audioOffsetMs || 0) + 25),
                          })
                        }
                      >
                        <Plus size={15} />
                      </button>
                    </div>
                  </div>

                  <div>
                    <div className="settings-group-label">Standard-Bildformat (Display Mode)</div>
                    <div className="settings-group">
                      {(
                        [
                          { id: 'fit', label: 'Normal (Original-Seitenverhältnis)' },
                          { id: 'fill', label: 'Vollbild / Zoom (Schwarze Balken entfernen)' },
                          { id: 'stretch', label: '16:9 Strecken (An Bildschirm anpassen)' },
                        ] as Array<{ id: AspectRatioMode; label: string }>
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          className="settings-row"
                          onClick={() => updateSettings({ defaultAspectRatio: opt.id })}
                        >
                          <span>{opt.label}</span>
                          <span
                            className={`radio-dot ${settings.defaultAspectRatio === opt.id ? 'checked' : ''}`}
                          />
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="settings-group-label">Externer Player (Android / TV)</div>
                    <div className="settings-group">
                      {(
                        [
                          { id: 'never', label: 'Deaktiviert (Interner Hardware-Player)' },
                          { id: 'vod', label: 'Nur für Filme & Serien (VOD)' },
                          { id: 'always', label: 'Immer externen Player öffnen (VLC / MX)' },
                        ] as Array<{ id: ExternalPlayerMode; label: string }>
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          className="settings-row"
                          onClick={() => updateSettings({ useExternalPlayer: opt.id })}
                        >
                          <div className="settings-row-left">
                            <span className="settings-icon-circle">
                              <ExternalLink size={13} />
                            </span>
                            <span>{opt.label}</span>
                          </div>
                          <span
                            className={`radio-dot ${settings.useExternalPlayer === opt.id ? 'checked' : ''}`}
                          />
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="settings-group-label">Stream-Stabilität &amp; VOD</div>
                    <div className="settings-group">
                      <div className="settings-row">
                        <span>Automatisch neu verbinden bei Abbruch</span>
                        <Toggle
                          on={settings.autoReconnectStream}
                          onToggle={() =>
                            updateSettings({
                              autoReconnectStream: !settings.autoReconnectStream,
                            })
                          }
                        />
                      </div>
                      <div className="settings-row">
                        <span>Automatischer M3U8 ↔ TS Fallback</span>
                        <Toggle
                          on={settings.fallbackPlayer}
                          onToggle={() =>
                            updateSettings({ fallbackPlayer: !settings.fallbackPlayer })
                          }
                        />
                      </div>
                      <div className="settings-row">
                        <span>Nächste Folge automatisch abspielen</span>
                        <Toggle
                          on={settings.autoPlayNextEpisode}
                          onToggle={() =>
                            updateSettings({ autoPlayNextEpisode: !settings.autoPlayNextEpisode })
                          }
                        />
                      </div>
                      <div className="settings-row">
                        <span>Button für nächste Episode anzeigen</span>
                        <Toggle
                          on={settings.showNextEpisodeButton}
                          onToggle={() =>
                            updateSettings({
                              showNextEpisodeButton: !settings.showNextEpisodeButton,
                            })
                          }
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <div className="settings-group-label">Kanalumschaltverzögerung</div>
                    <div className="stepper-bar">
                      <button
                        className="stepper-btn"
                        onClick={() =>
                          updateSettings({
                            channelSwitchDelayMs: Math.max(0, settings.channelSwitchDelayMs - 100),
                          })
                        }
                      >
                        <Minus size={15} />
                      </button>
                      <span className="stepper-val">{settings.channelSwitchDelayMs} ms</span>
                      <button
                        className="stepper-btn"
                        onClick={() =>
                          updateSettings({
                            channelSwitchDelayMs: Math.min(2000, settings.channelSwitchDelayMs + 100),
                          })
                        }
                      >
                        <Plus size={15} />
                      </button>
                    </div>
                  </div>

                  <div>
                    <div className="settings-group-label">Web / Desktop Engine</div>
                    <div className="settings-group">
                      <button
                        className="settings-row"
                        onClick={() => updateSettings({ playerEngine: 'hlsjs' })}
                      >
                        <span>HLS.js / MPEG-TS Schnellstart (Empfohlen)</span>
                        <span
                          className={`radio-dot ${settings.playerEngine === 'hlsjs' ? 'checked' : ''}`}
                        />
                      </button>
                      <button
                        className="settings-row"
                        onClick={() => updateSettings({ playerEngine: 'native' })}
                      >
                        <span>HTML5 / AVPlayer (Nativ)</span>
                        <span
                          className={`radio-dot ${settings.playerEngine === 'native' ? 'checked' : ''}`}
                        />
                      </button>
                    </div>
                  </div>

                  <div>
                    <div className="settings-group-label">Bevorzugte Audio-Sprache</div>
                    <select
                      className="modal-input"
                      value={settings.preferredAudioLang}
                      onChange={(e) => updateSettings({ preferredAudioLang: e.target.value })}
                    >
                      {LANGUAGES.map((l) => (
                        <option key={l} value={l} style={{ background: '#1c1c1f' }}>
                          {l}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <div className="settings-group-label">Bevorzugte Untertitel-Sprache</div>
                    <select
                      className="modal-input"
                      value={settings.preferredSubtitleLang}
                      onChange={(e) => updateSettings({ preferredSubtitleLang: e.target.value })}
                    >
                      {LANGUAGES.map((l) => (
                        <option key={l} value={l} style={{ background: '#1c1c1f' }}>
                          {l}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <div className="settings-group-label">Untertitel Schriftgröße</div>
                    <div className="stepper-bar">
                      <button
                        className="stepper-btn"
                        onClick={() =>
                          updateSettings({
                            subtitleFontSizePx: Math.max(12, settings.subtitleFontSizePx - 2),
                          })
                        }
                      >
                        <Minus size={15} />
                      </button>
                      <span className="stepper-val">{settings.subtitleFontSizePx}px</span>
                      <button
                        className="stepper-btn"
                        onClick={() =>
                          updateSettings({
                            subtitleFontSizePx: Math.min(44, settings.subtitleFontSizePx + 2),
                          })
                        }
                      >
                        <Plus size={15} />
                      </button>
                    </div>
                  </div>
                </>
              )}

              {/* ================= REMOTE CONTROL & TOUCH GESTURES ================= */}
              {page === 'remote' && (
                <>
                  <div>
                    <div className="settings-group-label">TV-Fernbedienung: Pfeil ↑ / ↓ im Player</div>
                    <div className="settings-group">
                      {(
                        [
                          { id: 'zap', label: 'Kanal wechseln (↑ Vorheriger · ↓ Nächster)' },
                          { id: 'zap-reverse', label: 'Kanal wechseln umgekehrt (↑ Nächster · ↓ Vorheriger)' },
                          { id: 'list', label: 'Kanalliste öffnen' },
                        ] as Array<{ id: RemoteUpDownAction; label: string }>
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          className="settings-row"
                          onClick={() => updateSettings({ remoteUpDownAction: opt.id })}
                        >
                          <span>{opt.label}</span>
                          <span
                            className={`radio-dot ${settings.remoteUpDownAction === opt.id ? 'checked' : ''}`}
                          />
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="settings-group-label">TV-Fernbedienung: Pfeil ← / → (Live-TV)</div>
                    <div className="settings-group">
                      {(
                        [
                          { id: 'list', label: 'Kanalliste & Kategorien öffnen' },
                          { id: 'hud', label: 'Steuerung (HUD) einblenden' },
                          { id: 'zap', label: 'Kanal wechseln (← / →)' },
                        ] as Array<{ id: RemoteLeftRightAction; label: string }>
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          className="settings-row"
                          onClick={() => updateSettings({ remoteLeftRightAction: opt.id })}
                        >
                          <span>{opt.label}</span>
                          <span
                            className={`radio-dot ${settings.remoteLeftRightAction === opt.id ? 'checked' : ''}`}
                          />
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="settings-group-label">TV-Fernbedienung: OK / Enter-Taste</div>
                    <div className="settings-group">
                      {(
                        [
                          { id: 'hud', label: 'Player-Steuerung öffnen & fokussieren' },
                          { id: 'list', label: 'Direkt Kanalliste öffnen' },
                          { id: 'playpause', label: 'Direkt Play / Pause umschalten' },
                        ] as Array<{ id: RemoteOkAction; label: string }>
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          className="settings-row"
                          onClick={() => updateSettings({ remoteOkAction: opt.id })}
                        >
                          <span>{opt.label}</span>
                          <span
                            className={`radio-dot ${settings.remoteOkAction === opt.id ? 'checked' : ''}`}
                          />
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="settings-group-label">Zurück-Taste im Vollbild-Player</div>
                    <div className="settings-group">
                      {(
                        [
                          { id: 'close', label: 'Sofort Player schließen' },
                          { id: 'confirm', label: '2× Zurück drücken zum Schließen (Schutz)' },
                        ] as Array<{ id: RemoteBackAction; label: string }>
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          className="settings-row"
                          onClick={() => updateSettings({ remoteBackAction: opt.id })}
                        >
                          <span>{opt.label}</span>
                          <span
                            className={`radio-dot ${settings.remoteBackAction === opt.id ? 'checked' : ''}`}
                          />
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="settings-group-label">Ziffern-Eingabe (0–9) Verzögerung</div>
                    <div className="stepper-bar">
                      <button
                        className="stepper-btn"
                        onClick={() =>
                          updateSettings({
                            numericZapTimeoutMs: Math.max(
                              600,
                              (settings.numericZapTimeoutMs || 1200) - 200
                            ),
                          })
                        }
                      >
                        <Minus size={15} />
                      </button>
                      <span className="stepper-val">{settings.numericZapTimeoutMs || 1200} ms</span>
                      <button
                        className="stepper-btn"
                        onClick={() =>
                          updateSettings({
                            numericZapTimeoutMs: Math.min(
                              3000,
                              (settings.numericZapTimeoutMs || 1200) + 200
                            ),
                          })
                        }
                      >
                        <Plus size={15} />
                      </button>
                    </div>
                  </div>

                  <div>
                    <div className="settings-group-label">Mobile Touch-Gesten (iPhone &amp; Android)</div>
                    <div className="settings-group">
                      <div className="settings-row">
                        <span>Hoch-/Runterwischen für Kanalwechsel</span>
                        <Toggle
                          on={settings.touchSwipeZap}
                          onToggle={() =>
                            updateSettings({ touchSwipeZap: !settings.touchSwipeZap })
                          }
                        />
                      </div>
                      <div className="settings-row">
                        <span>Doppeltipp links/rechts (±10 s / Kanal)</span>
                        <Toggle
                          on={settings.touchDoubleTapAction}
                          onToggle={() =>
                            updateSettings({
                              touchDoubleTapAction: !settings.touchDoubleTapAction,
                            })
                          }
                        />
                      </div>
                    </div>
                  </div>
                </>
              )}

              {/* ================= EPG SETTINGS ================= */}
              {page === 'epg' && (
                <>
                  <div>
                    <div className="settings-group-label">Aktualisierung</div>
                    <div className="settings-group">
                      <div className="settings-row">
                        <div className="settings-row-left">
                          <span className="settings-icon-circle">
                            <RefreshCw size={14} />
                          </span>
                          <span>Automatisch aktualisieren</span>
                        </div>
                        <Toggle
                          on={settings.epgAutoRefresh}
                          onToggle={() =>
                            updateSettings({ epgAutoRefresh: !settings.epgAutoRefresh })
                          }
                        />
                      </div>
                      <div className="settings-row">
                        <div className="settings-row-left">
                          <span className="settings-icon-circle">
                            <RefreshCw size={14} />
                          </span>
                          <span>Beim App-Start aktualisieren</span>
                        </div>
                        <Toggle
                          on={settings.epgUpdateOnStart}
                          onToggle={() =>
                            updateSettings({ epgUpdateOnStart: !settings.epgUpdateOnStart })
                          }
                        />
                      </div>
                      <button className="settings-row" onClick={() => void refreshAllEpg()}>
                        <div className="settings-row-left">
                          <span className="settings-icon-circle">
                            <RefreshCw size={14} />
                          </span>
                          <span>EPG jetzt aktualisieren</span>
                        </div>
                        <ChevronRight size={15} color="var(--text-muted)" />
                      </button>
                      <button className="settings-row" onClick={clearEpgCache}>
                        <div className="settings-row-left">
                          <span className="settings-icon-circle">
                            <X size={14} />
                          </span>
                          <span>EPG-Cache leeren</span>
                        </div>
                        <ChevronRight size={15} color="var(--text-muted)" />
                      </button>
                      <button className="settings-row" onClick={() => pushPage('epg-add')}>
                        <div className="settings-row-left">
                          <span className="settings-icon-circle">
                            <Plus size={14} />
                          </span>
                          <span>EPG-Quelle hinzufügen</span>
                        </div>
                        <ChevronRight size={15} color="var(--text-muted)" />
                      </button>
                    </div>
                  </div>

                  <div>
                    <div className="settings-group-label">EPG-Zeitversatz (Time Offset)</div>
                    <div className="stepper-bar">
                      <button
                        className="stepper-btn"
                        onClick={() =>
                          updateSettings({
                            epgTimeOffsetMin: Math.max(-180, (settings.epgTimeOffsetMin || 0) - 15),
                          })
                        }
                      >
                        <Minus size={15} />
                      </button>
                      <span className="stepper-val">
                        {settings.epgTimeOffsetMin > 0
                          ? `+${settings.epgTimeOffsetMin}`
                          : settings.epgTimeOffsetMin || 0}{' '}
                        Minuten
                      </span>
                      <button
                        className="stepper-btn"
                        onClick={() =>
                          updateSettings({
                            epgTimeOffsetMin: Math.min(180, (settings.epgTimeOffsetMin || 0) + 15),
                          })
                        }
                      >
                        <Plus size={15} />
                      </button>
                    </div>
                    <div className="settings-hint">
                      Korrigiert Zeitzonen-Abweichungen (z. B. +60 Min. oder −60 Min.) sofort im gesamten TV-Guide.
                    </div>
                  </div>

                  <div>
                    <div className="settings-group-label">EPG-Intervall &amp; Verlauf</div>
                    <div className="stepper-bar" style={{ marginBottom: 8 }}>
                      <button
                        className="stepper-btn"
                        onClick={() =>
                          updateSettings({
                            epgUpdateIntervalHours: Math.max(
                              2,
                              (settings.epgUpdateIntervalHours || 12) - 2
                            ),
                          })
                        }
                      >
                        <Minus size={15} />
                      </button>
                      <span className="stepper-val">
                        Intervall: alle {settings.epgUpdateIntervalHours || 12} Std.
                      </span>
                      <button
                        className="stepper-btn"
                        onClick={() =>
                          updateSettings({
                            epgUpdateIntervalHours: Math.min(
                              48,
                              (settings.epgUpdateIntervalHours || 12) + 2
                            ),
                          })
                        }
                      >
                        <Plus size={15} />
                      </button>
                    </div>
                    <div className="stepper-bar">
                      <button
                        className="stepper-btn"
                        onClick={() =>
                          updateSettings({
                            epgPastDays: Math.max(1, (settings.epgPastDays || 2) - 1),
                          })
                        }
                      >
                        <Minus size={15} />
                      </button>
                      <span className="stepper-val">
                        Vergangene Tage behalten: {settings.epgPastDays || 2} Tage
                      </span>
                      <button
                        className="stepper-btn"
                        onClick={() =>
                          updateSettings({
                            epgPastDays: Math.min(7, (settings.epgPastDays || 2) + 1),
                          })
                        }
                      >
                        <Plus size={15} />
                      </button>
                    </div>
                  </div>

                  {epgSources.filter((s) => s.origin === 'manual').length > 0 && (
                    <div>
                      <div className="settings-group-label">Manuell hinzugefügt</div>
                      <div className="settings-group">
                        {epgSources
                          .filter((s) => s.origin === 'manual')
                          .map((src) => (
                            <div key={src.id} className="settings-row">
                              <div className="settings-row-left">
                                <span
                                  className="settings-icon-circle"
                                  style={{ background: '#e11d48', color: '#fff' }}
                                >
                                  <BookOpen size={13} />
                                </span>
                                <div style={{ minWidth: 0 }}>
                                  <div
                                    style={{
                                      overflow: 'hidden',
                                      textOverflow: 'ellipsis',
                                      whiteSpace: 'nowrap',
                                    }}
                                  >
                                    {src.name}
                                  </div>
                                  <div className="settings-row-sub">
                                    {src.status === 'error'
                                      ? src.errorMessage || 'Download fehlgeschlagen'
                                      : src.status === 'loading'
                                      ? 'Synchronisiere...'
                                      : `${src.programCount || 0} Sendungen`}
                                  </div>
                                </div>
                              </div>
                            </div>
                          ))}
                      </div>
                    </div>
                  )}

                  <div>
                    <div className="settings-group-label">Aus Wiedergabelisten</div>
                    <div className="settings-group">
                      {epgSources
                        .filter((s) => s.origin === 'playlist')
                        .map((src) => (
                          <div key={src.id} className="settings-row">
                            <div className="settings-row-left">
                              <PlaylistBadgeIcon color="#14b8a6" size={24} />
                              <div>
                                <div>{src.name}</div>
                                <div className="settings-row-sub">
                                  {src.status === 'error'
                                    ? src.errorMessage || 'Download fehlgeschlagen'
                                    : `${src.programCount || 0} Sendungen synchronisiert`}
                                </div>
                              </div>
                            </div>
                          </div>
                        ))}
                    </div>
                  </div>
                </>
              )}

              {/* ================= ADD MANUAL EPG ================= */}
              {page === 'epg-add' && (
                <>
                  <input
                    className="modal-input"
                    placeholder="Name (z. B. DE/TR XMLTV)"
                    value={epgName}
                    onChange={(e) => setEpgName(e.target.value)}
                  />
                  <input
                    className="modal-input"
                    placeholder="https://example.com/epg.xml.gz"
                    value={epgUrlInput}
                    onChange={(e) => setEpgUrlInput(e.target.value)}
                  />
                  <button
                    className="modal-primary-btn accent"
                    disabled={!epgUrlInput.trim()}
                    onClick={async () => {
                      await addManualEpgSource(epgName || epgUrlInput, epgUrlInput);
                      setEpgName('');
                      setEpgUrlInput('');
                      popPage();
                    }}
                  >
                    Quelle speichern &amp; laden
                  </button>
                </>
              )}

              {/* ================= PARENTAL CONTROL ================= */}
              {page === 'parental' && (
                <>
                  <div>
                    <div className="settings-group-label">Jugendschutz</div>
                    <div className="settings-group">
                      <div className="settings-row">
                        <div className="settings-row-left">
                          <span className="settings-icon-circle">
                            <Lock size={14} />
                          </span>
                          <span>Jugendschutz aktivieren</span>
                        </div>
                        <Toggle
                          on={settings.parentalEnabled}
                          onToggle={() =>
                            updateSettings({ parentalEnabled: !settings.parentalEnabled })
                          }
                        />
                      </div>
                      <div className="settings-row">
                        <span>Erwachsenenkategorien ausblenden (18+ / XXX)</span>
                        <Toggle
                          on={settings.parentalLockAdultCategories}
                          onToggle={() =>
                            updateSettings({
                              parentalLockAdultCategories: !settings.parentalLockAdultCategories,
                            })
                          }
                        />
                      </div>
                      <div className="settings-row">
                        <span>Einstellungen mit PIN schützen</span>
                        <Toggle
                          on={settings.parentalLockSettings}
                          onToggle={() =>
                            updateSettings({
                              parentalLockSettings: !settings.parentalLockSettings,
                            })
                          }
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <div className="settings-group-label">Jugendschutz-PIN festlegen</div>
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={6}
                      className="modal-input"
                      placeholder="4-stelliger PIN (z. B. 0000)"
                      value={newPinDraft}
                      onChange={(e) => setNewPinDraft(e.target.value)}
                    />
                    <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                      <button
                        type="button"
                        className="modal-primary-btn accent"
                        disabled={newPinDraft.trim().length < 4}
                        onClick={() => {
                          updateSettings({ parentalPin: newPinDraft.trim() });
                          showToast({ variant: 'success', message: 'Jugendschutz-PIN gespeichert' });
                        }}
                      >
                        PIN speichern
                      </button>
                      {settings.parentalEnabled && parentalUnlocked && (
                        <button
                          type="button"
                          className="modal-primary-btn"
                          style={{ width: 'auto', padding: '0 14px', display: 'inline-flex', alignItems: 'center', gap: 6 }}
                          onClick={lockParental}
                        >
                          <Unlock size={14} />
                          <span>Sperren</span>
                        </button>
                      )}
                    </div>
                  </div>
                </>
              )}

              {/* ================= BACKUP ================= */}
              {page === 'backup' && (
                <>
                  <div className="settings-group">
                    <button className="settings-row" onClick={handleBackupDownload}>
                      <div className="settings-row-left">
                        <span className="settings-icon-circle">
                          <Download size={14} />
                        </span>
                        <span>Backup exportieren (.json)</span>
                      </div>
                    </button>
                    <input
                      ref={backupInputRef}
                      type="file"
                      accept=".json"
                      style={{ display: 'none' }}
                      onChange={handleBackupUpload}
                    />
                    <button
                      className="settings-row"
                      onClick={() => backupInputRef.current?.click()}
                    >
                      <div className="settings-row-left">
                        <span className="settings-icon-circle">
                          <Upload size={14} />
                        </span>
                        <span>Backup wiederherstellen</span>
                      </div>
                    </button>
                  </div>
                  <div className="settings-hint">
                    Sichert alle Playlists, Favoriten, Weiterschauen-Fortschritte, EPG-Quellen, Fernbedienungs-Belegungen und Player-Einstellungen.
                  </div>
                </>
              )}

              {/* ================= RECORDING / DVR ================= */}
              {page === 'dvr' && (
                <>
                  <div>
                    <div className="settings-group-label">DVR-Server URL</div>
                    <input
                      className="modal-input"
                      value={settings.dvrServerUrl}
                      onChange={(e) => updateSettings({ dvrServerUrl: e.target.value })}
                    />
                    <div className="settings-hint">
                      Standardmäßig wird der lokale Emsny-IpTv Node-Server (Port 4789) genutzt.
                    </div>
                  </div>

                  <div>
                    <div className="settings-group-label">Vorlaufzeit vor Aufnahme</div>
                    <div className="stepper-bar">
                      <button
                        className="stepper-btn"
                        onClick={() =>
                          updateSettings({
                            recordingLeadMin: Math.max(0, (settings.recordingLeadMin || 0) - 1),
                          })
                        }
                      >
                        <Minus size={15} />
                      </button>
                      <span className="stepper-val">{settings.recordingLeadMin || 0} Minuten</span>
                      <button
                        className="stepper-btn"
                        onClick={() =>
                          updateSettings({
                            recordingLeadMin: Math.min(30, (settings.recordingLeadMin || 0) + 1),
                          })
                        }
                      >
                        <Plus size={15} />
                      </button>
                    </div>
                  </div>

                  <div>
                    <div className="settings-group-label">Nachlaufzeit nach Aufnahme</div>
                    <div className="stepper-bar">
                      <button
                        className="stepper-btn"
                        onClick={() =>
                          updateSettings({
                            recordingTrailMin: Math.max(0, (settings.recordingTrailMin || 0) - 1),
                          })
                        }
                      >
                        <Minus size={15} />
                      </button>
                      <span className="stepper-val">{settings.recordingTrailMin || 0} Minuten</span>
                      <button
                        className="stepper-btn"
                        onClick={() =>
                          updateSettings({
                            recordingTrailMin: Math.min(60, (settings.recordingTrailMin || 0) + 1),
                          })
                        }
                      >
                        <Plus size={15} />
                      </button>
                    </div>
                  </div>

                  <div>
                    <div className="settings-group-label">Standard-Dauer für Sofortaufnahme</div>
                    <div className="stepper-bar">
                      <button
                        className="stepper-btn"
                        onClick={() =>
                          updateSettings({
                            recordingDefaultDurationMin: Math.max(
                              15,
                              (settings.recordingDefaultDurationMin || 60) - 15
                            ),
                          })
                        }
                      >
                        <Minus size={15} />
                      </button>
                      <span className="stepper-val">
                        {settings.recordingDefaultDurationMin || 60} Minuten
                      </span>
                      <button
                        className="stepper-btn"
                        onClick={() =>
                          updateSettings({
                            recordingDefaultDurationMin: Math.min(
                              240,
                              (settings.recordingDefaultDurationMin || 60) + 15
                            ),
                          })
                        }
                      >
                        <Plus size={15} />
                      </button>
                    </div>
                  </div>
                </>
              )}

              {/* ================= VPN / INTEGRATIONS / SUPPORT ================= */}
              {page === 'vpn' && (
                <>
                  <div className="settings-group-label">VPN-Anbieter / Profil</div>
                  <input
                    className="modal-input"
                    value={settings.vpnProvider}
                    onChange={(e) => updateSettings({ vpnProvider: e.target.value })}
                  />
                </>
              )}

              {page === 'trakt' && (
                <>
                  <div className="settings-group-label">Trakt Benutzername</div>
                  <input
                    className="modal-input"
                    placeholder="Trakt.tv Benutzername"
                    value={settings.traktUsername}
                    onChange={(e) => updateSettings({ traktUsername: e.target.value })}
                  />
                  <button
                    className="modal-primary-btn accent"
                    onClick={() => {
                      updateSettings({ traktConnected: !settings.traktConnected });
                      showToast({
                        variant: 'success',
                        message: settings.traktConnected ? 'Trakt getrennt' : 'Trakt verbunden',
                      });
                    }}
                  >
                    {settings.traktConnected ? 'Verbindung trennen' : 'Mit Trakt verbinden'}
                  </button>
                </>
              )}

              {page === 'opensubtitles' && (
                <>
                  <div className="settings-group-label">OpenSubtitles API-Schlüssel</div>
                  <input
                    className="modal-input"
                    placeholder="API-Key eingeben..."
                    value={settings.openSubtitlesApiKey}
                    onChange={(e) => updateSettings({ openSubtitlesApiKey: e.target.value })}
                  />
                </>
              )}

              {page === 'help' && (
                <div
                  className="settings-hint"
                  style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.65 }}
                >
                  <strong>Tastatur &amp; TV-Fernbedienung im Videoplayer:</strong>
                  <br />• OK / Enter / Leertaste: HUD öffnen, Kanalliste oder Play/Pause (anpassbar)
                  <br />• ↑ / ↓ oder CH+ / CH−: Vorheriger / Nächster Live-Kanal (anpassbar)
                  <br />• ← / →: Kanalliste (Live-TV) oder ±10 Sek. (Filme/Serien)
                  <br />• Zifferntasten 0–9: Direkte Kanalnummer-Eingabe (TV)
                  <br />• Guide / Menü / Zurück: Kanalliste, HUD umschalten, schließen
                  <br />• M: Stummschalten · F: Vollbild
                  <br />
                  <br />
                  <strong>Touch-Gesten (iPhone / Android):</strong>
                  <br />• 1× Tippen: Steuerelemente ein-/ausblenden
                  <br />• 2× Tippen links/rechts: ±10 Sek. (VOD) oder Kanal wechseln (Live)
                  <br />• Hoch-/Runterwischen (Live-TV): Schnelles Kanal-Zapping
                </div>
              )}

              {page === 'updates' && (
                <>
                  <div className="settings-group">
                    <div className="settings-row">
                      <span>Installierte Version</span>
                      <strong>v{APP_VERSION}</strong>
                    </div>
                    <div className="settings-row">
                      <span>Neuestes GitHub-Release</span>
                      <strong>
                        {checkingUpdate
                          ? 'Prüfe…'
                          : latestRelease
                          ? `v${latestRelease.version}`
                          : '—'}
                      </strong>
                    </div>
                  </div>

                  {updateError && (
                    <div className="settings-hint" style={{ color: '#f87171', fontSize: 12.5 }}>
                      {updateError}
                    </div>
                  )}

                  {latestRelease && latestRelease.version !== APP_VERSION && (
                    <div className="settings-group" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
                      <div style={{ fontWeight: 700, fontSize: 14 }}>
                        Neues Update verfügbar: v{latestRelease.version}
                      </div>
                      <div className="settings-row-sub">{latestRelease.title}</div>

                      {window.emsnyAndroid?.downloadAndInstallApk && latestRelease.apkUrl ? (
                        <button
                          type="button"
                          className="modal-primary-btn accent"
                          disabled={apkProgress?.status === 'downloading'}
                          onClick={() => {
                            if (latestRelease.apkUrl) {
                              window.emsnyAndroid?.downloadAndInstallApk?.(latestRelease.apkUrl);
                            }
                          }}
                        >
                          {apkProgress?.status === 'downloading'
                            ? `Lade Update (${apkProgress.percent}%)…`
                            : 'Update herunterladen & installieren'}
                        </button>
                      ) : (
                        <a
                          href={latestRelease.htmlUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="modal-primary-btn accent"
                          style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none' }}
                        >
                          Release auf GitHub öffnen
                        </a>
                      )}
                    </div>
                  )}

                  {latestRelease && latestRelease.version === APP_VERSION && (
                    <div className="settings-hint" style={{ color: '#34d399', fontSize: 12.5 }}>
                      Du nutzt bereits die aktuellste Version (v{APP_VERSION}). Alle zukünftigen Updates lassen sich direkt über die bestehende App installieren, ohne deine Playlists zu verlieren.
                    </div>
                  )}

                  {apkProgress && (
                    <div className="settings-group" style={{ padding: 12 }}>
                      <div style={{ fontSize: 12.5, fontWeight: 600, marginBottom: 6 }}>
                        {apkProgress.message}
                      </div>
                      <div style={{ height: 6, borderRadius: 99, background: 'rgba(255,255,255,0.12)', overflow: 'hidden' }}>
                        <div
                          style={{
                            width: `${apkProgress.percent}%`,
                            height: '100%',
                            background: 'var(--accent-blue)',
                            transition: 'width 0.2s ease',
                          }}
                        />
                      </div>
                    </div>
                  )}

                  <button
                    type="button"
                    className="modal-primary-btn"
                    disabled={checkingUpdate}
                    onClick={() => void checkForUpdates()}
                  >
                    {checkingUpdate ? 'Suche nach Updates…' : 'Erneut prüfen'}
                  </button>
                </>
              )}

              {page === 'changelog' && (
                <div
                  className="settings-hint"
                  style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.6 }}
                >
                  <strong>Version 1.5.6 — Vollständige Playlist-Sync &amp; Android TV Freeze-Fix</strong>
                  <br />• Playlist-Sync lädt jetzt ALLE Filme &amp; Serien (4.000/3.000-Limit entfernt) und fragt Xtream-APIs sequenziell mit Retry ab, damit keine Kanäle oder Medien mehr fehlen
                  <br />• Schutz vor Teil-Löschung: Bei einem kurzzeitigen Serverfehler bleiben vorhandene Sender/Filme/Serien erhalten
                  <br />• Android TV / Fire TV Freeze behoben: Kein `offsetParent`-Layout-Thrashing, kein `450`-Limit, GPU-freundlicher Fokus-Rahmen ohne `box-shadow`/`will-change`-Überlast &amp; flüssiges `105ms` D-Pad-Repeat
                  <br />
                  <br />
                  <strong>Version 1.5.5 — Android TV Fernbedienungs- &amp; Dashboard-Upgrade</strong>
                  <br />• Neues Apple-TV-Schnellzugriff-Dashboard auf Android TV / Fire TV (Live TV, TV-Führer, Filme, Serien, Favoriten &amp; Einstellungen per 1× OK erreichbar)
                  <br />• Natives D-Pad-Gefühl: Fokus startet direkt auf *Live TV* (kein ungewollter Tastatur-Pop-up in der Suche), exaktes Fokus-Gedächtnis nach Player/Einstellungen/Detail-Overlay, Zeilen-Lock in Karussells &amp; *Zurück* springt zuerst sauber in die Seitenleiste
                  <br />• Butterweiche 10-Foot-Fokus-Skalierung ohne abgeschnittene Ränder
                  <br />
                  <br />
                  <strong>Version 1.5.4 — Buffering- &amp; Stabilitäts-Update</strong>
                  <br />• Android TV / Fire TV (Media3 ExoPlayer): Deutlich stabilere Puffergrößen, entspannteres Live-Window (6s statt 1,4s), längere HTTP-Timeouts (10s/18s) &amp; automatischer Reconnect bei Netzwerk-/Live-Window-Fehlern
                  <br />• Web / Desktop / iOS: Stash-Buffer in mpegts.js aktiviert (256 KB), aggressives LL-HLS deaktiviert, größere Puffer &amp; mehr automatische Retries in hls.js
                  <br />
                  <br />
                  <strong>Version 1.5.3 — Apple TV Liquid Glass Design für alle Plattformen</strong>
                  <br />• Einheitliches Apple TV Liquid Glass Design &amp; Layout wieder auf allen Plattformen aktiv (Android TV / Fire TV, iOS, macOS, Windows, Linux &amp; Web)
                  <br />• Alle Performance-Fixes (O(1) EPG-Index, stabiler Hardware-Player ohne D-Pad-Fokusverlust, schnelle Fernbedienung) &amp; nahtlose In-Place-Updates bleiben erhalten
                  <br />
                  <br />
                  <strong>Version 1.5.1 — Nahtlose Updates ohne Deinstallation (Fire TV &amp; Android)</strong>
                  <br />• Festes Release-Signaturzertifikat (Keystore): Ab v1.5.1 lassen sich alle neuen Updates direkt über die bestehende App installieren — Playlists, Favoriten &amp; Einstellungen bleiben erhalten
                  <br />• Eingebauter 1-Klick-Updater in Einstellungen → Nach App-Update suchen (lädt &amp; startet die neue APK direkt auf Fire TV / Android TV)
                  <br />
                  <br />
                  <strong>Version 1.5.0 — Android TV 3-Spalten-Oberfläche &amp; Live-Vorschau</strong>
                  <br />• Neue klassische Android-TV-Oberfläche (Dark Slate / Cyan): ausklappbare Icon-Leiste links, Sendergruppen-Spalte, Sendungs-Info + Live-Hardware-Vorschau oben rechts und synchrone Kanal- &amp; EPG-Zeitleiste darunter
                  <br />• Rechts angedocktes Slide-Over-Einstellungsmenü direkt über laufendem Live-TV
                  <br />• Nahtloses 2-Klick-Zapping (1× OK = Vorschau, 2× OK = Vollbild) mit Media3 Hardware-Video-Bounds
                  <br />• Oberflächen-Modus in Einstellungen → Erscheinungsbild jederzeit umschaltbar (Auto / TV-3-Spalten / Apple TV)
                  <br />
                  <br />
                  <strong>Version 1.4.0 — Vollständige Pro-Einstellungen</strong>
                  <br />• Alle IPTV-Pro-Einstellungen integriert: Puffer-Presets (Keiner bis Sehr groß), Hardware/Software Video- &amp; Audio-Decoder, Audio-Passthrough, Tunnelierte Wiedergabe (Android TV), AFR, Bildformat &amp; Externer Player
                  <br />• Frei konfigurierbare TV-Fernbedienung (↑/↓, ←/→, OK, Zurück-Schutz, Ziffern-Verzögerung) &amp; Mobile Touch-Gesten
                  <br />• Erscheinungsbild Pro: 5 Akzentfarben, 4 Schriftgrößen, Uhrzeitformat (24h/12h), HUD-Timer, Telemetrie- &amp; Kanalnummer-Optionen
                  <br />• EPG-Zeitversatz (±180 Min.), Kanalsortierung (A–Z / Playlist), DVR Vor-/Nachlaufzeit &amp; Jugendschutz mit 4-stelligem PIN
                  <br />
                  <br />
                  <strong>Version 1.3.0 — Apple TV Design &amp; Ultra-Schnellstart</strong>
                  <br />• Apple TV Liquid-Glass Design, 250 ms Hardware-Schnellstart, 2-Stufen-HLS &amp; Zero-Stash MPEG-TS
                  <br />
                  <br />
                  <strong>Version 1.2.0 — Lokale Playlists &amp; Hardware-Player</strong>
                  <br />• Lokale Playlist-Speicherung (IndexedDB), automatische Synchronisation &amp; Android Media3 Hardware-Player
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
