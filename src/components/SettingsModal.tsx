import React, { useRef, useState } from 'react';
import {
  ArrowLeft,
  AudioWaveform,
  BookOpen,
  Bug,
  ChevronRight,
  CircleDot,
  Cloud,
  Cpu,
  Database,
  Download,
  FileText,
  Folder,
  Globe,
  HelpCircle,
  Home,
  LayoutPanelLeft,
  Link,
  Minus,
  Play,
  Plus,
  RefreshCw,
  Settings,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Subtitles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { PlaylistType } from '../types/iptv';
import { PlaylistBadgeIcon } from './MediaCards';

type SettingsPage =
  | 'root'
  | 'add-playlist'
  | 'playlist-detail'
  | 'general'
  | 'logs'
  | 'ui'
  | 'home-sections'
  | 'player'
  | 'epg'
  | 'epg-add'
  | 'backup'
  | 'dvr'
  | 'vpn'
  | 'trakt'
  | 'opensubtitles'
  | 'help'
  | 'changelog';

const PLAYLIST_COLORS = ['#14b8a6', '#ff3b1f', '#3b82f6', '#eab308', '#ec4899', '#22c55e'];
const REFRESH_STEPS: Array<{ value: 'manual' | '6h' | '12h' | '24h'; label: string }> = [
  { value: 'manual', label: 'Manuell' },
  { value: '6h', label: 'Alle 6 Std.' },
  { value: '12h', label: 'Alle 12 Std.' },
  { value: '24h', label: 'Täglich' },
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
    channels,
    movies,
    series,
    epgSources,
    settings,
    updateSettings,
    addPlaylist,
    refreshPlaylist,
    deletePlaylist,
    addManualEpgSource,
    refreshAllEpg,
    clearEpgCache,
    clearTempCache,
    exportBackup,
    importBackup,
    showToast,
    debugLogs,
  } = useApp();

  const initialPage: SettingsPage =
    activeModal?.type === 'add-playlist'
      ? 'add-playlist'
      : ((activeModal?.type === 'settings' && activeModal.page) as SettingsPage) || 'root';

  const [stack, setStack] = useState<SettingsPage[]>([initialPage]);
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);

  // Add Playlist form state
  const [plType, setPlType] = useState<PlaylistType>('m3u8');
  const [plStep, setPlStep] = useState<'type' | 'details'>('type');
  const [plName, setPlName] = useState('');
  const [plUrl, setPlUrl] = useState('');
  const [plServerUrl, setPlServerUrl] = useState('');
  const [plUsername, setPlUsername] = useState('');
  const [plPassword, setPlPassword] = useState('');
  const [plEpgUrl, setPlEpgUrl] = useState('');
  const [plApiToken, setPlApiToken] = useState('');
  const [plColor, setPlColor] = useState(PLAYLIST_COLORS[0]);
  const [rawM3uText, setRawM3uText] = useState<string | undefined>(undefined);
  const [plFileName, setPlFileName] = useState<string>('');
  const [savingPl, setSavingPl] = useState(false);

  // Manual EPG form
  const [epgName, setEpgName] = useState('');
  const [epgUrlInput, setEpgUrlInput] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const backupInputRef = useRef<HTMLInputElement | null>(null);

  if (!activeModal || (activeModal.type !== 'settings' && activeModal.type !== 'add-playlist')) {
    return null;
  }

  const page = stack[stack.length - 1];
  const pushPage = (next: SettingsPage) => setStack((s) => [...s, next]);
  const popPage = () => {
    if (page === 'add-playlist' && plStep === 'details') {
      setPlStep('type');
      return;
    }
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
      playlists.find((p) => p.id === selectedPlaylistId)?.name || 'Wiedergabeliste',
    general: 'Allgemeine Einstellungen',
    logs: 'Protokolle',
    ui: 'Benutzeroberflächen-Einstellungen',
    'home-sections': 'Startseitenbereiche',
    player: 'Player-Einstellungen',
    epg: 'EPG verwalten',
    'epg-add': 'EPG Quelle hinzufügen',
    backup: 'Backup & Wiederherstellung',
    dvr: 'DVR-Server',
    vpn: 'VPN-Einstellungen',
    trakt: 'Trakt',
    opensubtitles: 'OpenSubtitles.com',
    help: 'Hilfe',
    changelog: 'Änderungsprotokoll',
  };

  const handleSavePlaylist = async () => {
    if (plStep === 'type') {
      setPlStep('details');
      return;
    }
    setSavingPl(true);
    try {
      await addPlaylist({
        name: plName || (plType === 'xtream' ? 'Mein Xtream' : 'Meine Playlist'),
        type: plType,
        color: plColor,
        url: plUrl,
        rawM3uText,
        serverUrl: plServerUrl,
        username: plUsername,
        password: plPassword,
        epgUrl: plEpgUrl,
        apiToken: plApiToken,
      });
      closeAll();
    } catch {
      // Toast already displayed by AppContext
    } finally {
      setSavingPl(false);
    }
  };

  const handleLocalM3uFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || '');
      setRawM3uText(content);
      setPlFileName(file.name);
      if (!plName) setPlName(file.name.replace(/\.(m3u8?|txt)$/i, ''));
    };
    reader.readAsText(file);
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

  return (
    <div className="modal-backdrop" onClick={closeAll}>
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()} role="dialog">
        <div className="modal-header">
          {(stack.length > 1 || (page === 'add-playlist' && plStep === 'details')) && (
            <button className="modal-back-btn" onClick={popPage} aria-label="Zurück">
              <ArrowLeft size={15} />
            </button>
          )}
          <h2 className="modal-title">{pageTitleMap[page]}</h2>
          <button className="modal-close-x" onClick={closeAll} aria-label="Schließen">
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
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
                        style={{ background: 'rgba(255,59,31,0.2)', color: 'var(--accent-red)' }}
                      >
                        <Sparkles size={14} />
                      </span>
                      <div>
                        <div>Emsny-IpTv Vollversion</div>
                        <div className="settings-row-sub">Alle Funktionen aktiv (Desktop &amp; Web)</div>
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
                  <button
                    className="settings-row"
                    onClick={() => {
                      setPlStep('type');
                      pushPage('add-playlist');
                    }}
                  >
                    <div className="settings-row-left">
                      <span className="settings-icon-circle">
                        <Plus size={14} />
                      </span>
                      <span>Wiedergabeliste hinzufügen</span>
                    </div>
                    <ChevronRight size={15} color="var(--text-muted)" />
                  </button>
                </div>
              </div>

              <div>
                <div className="settings-group-label">Erweitert</div>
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
                        <SlidersHorizontal size={14} />
                      </span>
                      <span>Benutzeroberfläche</span>
                    </div>
                    <ChevronRight size={15} color="var(--text-muted)" />
                  </button>
                  <button className="settings-row" onClick={() => pushPage('player')}>
                    <div className="settings-row-left">
                      <span className="settings-icon-circle">
                        <Play size={14} />
                      </span>
                      <span>Videoplayer</span>
                    </div>
                    <ChevronRight size={15} color="var(--text-muted)" />
                  </button>
                  <button className="settings-row" onClick={() => pushPage('backup')}>
                    <div className="settings-row-left">
                      <span className="settings-icon-circle">
                        <Cloud size={14} />
                      </span>
                      <span>Backup</span>
                    </div>
                    <ChevronRight size={15} color="var(--text-muted)" />
                  </button>
                  <button className="settings-row" onClick={() => pushPage('epg')}>
                    <div className="settings-row-left">
                      <span className="settings-icon-circle">
                        <BookOpen size={14} />
                      </span>
                      <span>EPG</span>
                    </div>
                    <ChevronRight size={15} color="var(--text-muted)" />
                  </button>
                  <button className="settings-row" onClick={() => pushPage('dvr')}>
                    <div className="settings-row-left">
                      <span className="settings-icon-circle">
                        <CircleDot size={14} />
                      </span>
                      <span>DVR-Server</span>
                    </div>
                    <ChevronRight size={15} color="var(--text-muted)" />
                  </button>
                </div>
              </div>

              <div>
                <div className="settings-group-label">Netzwerk</div>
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
                </div>
              </div>

              <div>
                <div className="settings-group-label">Integrationen</div>
                <div className="settings-group">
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
                <div className="settings-group-label">Support</div>
                <div className="settings-group">
                  <button className="settings-row" onClick={() => pushPage('help')}>
                    <div className="settings-row-left">
                      <span className="settings-icon-circle">
                        <HelpCircle size={14} />
                      </span>
                      <span>Hilfe</span>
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
                Emsny-IpTv 1.0.0 (Electron &amp; Web)
              </div>
            </>
          )}

          {/* ================= ADD PLAYLIST ================= */}
          {page === 'add-playlist' && (
            <>
              {plStep === 'type' ? (
                <>
                  <div>
                    <div className="settings-group-label">Art der Playlist auswählen</div>
                    <div className="settings-group">
                      {(
                        [
                          { id: 'm3u8', label: 'M3U8' },
                          { id: 'xtream', label: 'Xtream' },
                          { id: 'plex', label: 'Plex' },
                          { id: 'jellyfin', label: 'Jellyfin' },
                          { id: 'emby', label: 'Emby' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          className="settings-row"
                          onClick={() => setPlType(opt.id)}
                        >
                          <span>{opt.label}</span>
                          <span className={`radio-dot ${plType === opt.id ? 'checked' : ''}`} />
                        </button>
                      ))}
                    </div>
                  </div>
                  <div style={{ marginTop: 12 }}>
                    <button
                      id="add-playlist-continue-btn"
                      className="modal-primary-btn accent"
                      onClick={() => setPlStep('details')}
                    >
                      Weiter
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <div className="settings-group-label">Name &amp; Farbe</div>
                    <input
                      className="modal-input"
                      placeholder="Playlist-Name (z. B. Wohnzimmer TV)"
                      value={plName}
                      onChange={(e) => setPlName(e.target.value)}
                    />
                    <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                      {PLAYLIST_COLORS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setPlColor(c)}
                          style={{
                            width: 26,
                            height: 26,
                            borderRadius: '50%',
                            background: c,
                            border: plColor === c ? '2px solid #fff' : '2px solid transparent',
                          }}
                          aria-label={`Farbe ${c}`}
                        />
                      ))}
                    </div>
                  </div>

                  {plType === 'm3u8' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <div className="settings-group-label">M3U / M3U8 Quelle</div>
                      <input
                        className="modal-input"
                        placeholder="https://anbieter.de/playlist.m3u8"
                        value={plUrl}
                        onChange={(e) => setPlUrl(e.target.value)}
                      />
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept=".m3u,.m3u8,.txt"
                        style={{ display: 'none' }}
                        onChange={handleLocalM3uFile}
                      />
                      <button
                        type="button"
                        className="modal-primary-btn"
                        onClick={() => fileInputRef.current?.click()}
                      >
                        {plFileName ? `Datei geladen: ${plFileName}` : 'Oder lokale .m3u / .m3u8 Datei wählen'}
                      </button>
                      <input
                        className="modal-input"
                        placeholder="Optionale EPG-URL (XMLTV .xml / .xml.gz)"
                        value={plEpgUrl}
                        onChange={(e) => setPlEpgUrl(e.target.value)}
                      />
                    </div>
                  )}

                  {plType === 'xtream' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <div className="settings-group-label">Xtream Codes Zugangsdaten</div>
                      <input
                        className="modal-input"
                        placeholder="Server-URL (z. B. http://server.com:8080)"
                        value={plServerUrl}
                        onChange={(e) => setPlServerUrl(e.target.value)}
                      />
                      <input
                        className="modal-input"
                        placeholder="Benutzername"
                        value={plUsername}
                        onChange={(e) => setPlUsername(e.target.value)}
                      />
                      <input
                        className="modal-input"
                        type="password"
                        placeholder="Passwort"
                        value={plPassword}
                        onChange={(e) => setPlPassword(e.target.value)}
                      />
                    </div>
                  )}

                  {(plType === 'plex' || plType === 'jellyfin' || plType === 'emby') && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <div className="settings-group-label">
                        {plType.toUpperCase()} Server-Verbindung
                      </div>
                      <input
                        className="modal-input"
                        placeholder="Server-URL (z. B. http://192.168.1.10:8096)"
                        value={plServerUrl}
                        onChange={(e) => setPlServerUrl(e.target.value)}
                      />
                      <input
                        className="modal-input"
                        placeholder="API-Schlüssel / Token"
                        value={plApiToken}
                        onChange={(e) => setPlApiToken(e.target.value)}
                      />
                    </div>
                  )}

                  <button
                    id="add-playlist-save-btn"
                    className="modal-primary-btn accent"
                    disabled={
                      savingPl ||
                      (plType === 'm3u8' && !plUrl.trim() && !rawM3uText) ||
                      (plType === 'xtream' &&
                        (!plServerUrl.trim() || !plUsername.trim() || !plPassword.trim()))
                    }
                    onClick={() => void handleSavePlaylist()}
                  >
                    {savingPl ? 'Wird geladen...' : 'Speichern'}
                  </button>
                </>
              )}
            </>
          )}

          {/* ================= PLAYLIST DETAIL ================= */}
          {page === 'playlist-detail' && selectedPlaylist && (
            <>
              <div className="settings-group">
                <div className="settings-row">
                  <span>Typ</span>
                  <span style={{ color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
                    {selectedPlaylist.type}
                  </span>
                </div>
                <div className="settings-row">
                  <span>Sender / Filme / Serien</span>
                  <span style={{ color: 'var(--text-secondary)' }}>
                    {channels.filter((c) => c.playlistId === selectedPlaylist.id).length} /{' '}
                    {movies.filter((m) => m.playlistId === selectedPlaylist.id).length} /{' '}
                    {series.filter((s) => s.playlistId === selectedPlaylist.id).length}
                  </span>
                </div>
              </div>

              <div className="settings-group">
                <button
                  className="settings-row"
                  onClick={() => {
                    void refreshPlaylist(selectedPlaylist.id);
                    closeAll();
                  }}
                >
                  <div className="settings-row-left">
                    <span className="settings-icon-circle">
                      <RefreshCw size={14} />
                    </span>
                    <span>Jetzt synchronisieren</span>
                  </div>
                </button>
                <button
                  className="settings-row"
                  style={{ color: 'var(--accent-red)' }}
                  onClick={() => {
                    deletePlaylist(selectedPlaylist.id);
                    popPage();
                  }}
                >
                  <div className="settings-row-left">
                    <span className="settings-icon-circle" style={{ color: 'var(--accent-red)' }}>
                      <Trash2 size={14} />
                    </span>
                    <span>Wiedergabeliste löschen</span>
                  </div>
                </button>
              </div>
            </>
          )}

          {/* ================= GENERAL SETTINGS ================= */}
          {page === 'general' && (
            <>
              <div>
                <div className="settings-group-label">Playlists aktualisieren</div>
                <div className="stepper-bar">
                  <button
                    className="stepper-btn"
                    onClick={() => {
                      const next = REFRESH_STEPS[Math.max(0, refreshIdx - 1)];
                      updateSettings({ refreshInterval: next.value });
                    }}
                  >
                    <Minus size={15} />
                  </button>
                  <span className="stepper-val">{REFRESH_STEPS[refreshIdx].label}</span>
                  <button
                    className="stepper-btn"
                    onClick={() => {
                      const next = REFRESH_STEPS[Math.min(REFRESH_STEPS.length - 1, refreshIdx + 1)];
                      updateSettings({ refreshInterval: next.value });
                    }}
                  >
                    <Plus size={15} />
                  </button>
                </div>
              </div>

              <div>
                <div className="settings-group-label">Speicher Aufräumen</div>
                <div className="settings-group">
                  <button className="settings-row" onClick={clearTempCache}>
                    <div className="settings-row-left">
                      <span className="settings-icon-circle">
                        <Folder size={14} />
                      </span>
                      <span>Temporäre Dateien</span>
                    </div>
                    <ChevronRight size={15} color="var(--text-muted)" />
                  </button>
                  <button className="settings-row" onClick={clearEpgCache}>
                    <div className="settings-row-left">
                      <span className="settings-icon-circle">
                        <BookOpen size={14} />
                      </span>
                      <span>EPG-Daten</span>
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
                      <span>TMDB-Daten</span>
                    </div>
                    <ChevronRight size={15} color="var(--text-muted)" />
                  </button>
                </div>
              </div>

              <div>
                <div className="settings-group-label">User Agent</div>
                <input
                  className="modal-input"
                  placeholder="z. B. VLC/3.0.18 LibVLC/3.0.18"
                  value={settings.userAgent}
                  onChange={(e) => updateSettings({ userAgent: e.target.value })}
                />
                <div className="settings-hint">
                  Wird bei M3U-, Xtream- und Stream-Anfragen über den Proxy-Server mitgesendet.
                </div>
              </div>

              <div>
                <div className="settings-group-label">Xtream URLs</div>
                <div className="settings-group">
                  <div className="settings-row">
                    <div className="settings-row-left">
                      <span className="settings-icon-circle">
                        <Link size={14} />
                      </span>
                      <span>Verwenden Sie Remote-Einstellungen</span>
                    </div>
                    <Toggle
                      on={settings.xtreamRemoteSettings}
                      onToggle={() =>
                        updateSettings({ xtreamRemoteSettings: !settings.xtreamRemoteSettings })
                      }
                    />
                  </div>
                </div>
                <div className="settings-hint">
                  Konfiguriert EPG- und Inhalts-URLs gemäß der Remote-Konfiguration des Servers.
                </div>
              </div>

              <div>
                <div className="settings-group-label">Bevorzugtes Live-Stream-Format</div>
                <div className="settings-group">
                  <button
                    className="settings-row"
                    onClick={() => updateSettings({ preferredLiveFormat: 'ts' })}
                  >
                    <span>TS (.ts)</span>
                    <span
                      className={`radio-dot ${settings.preferredLiveFormat === 'ts' ? 'checked' : ''}`}
                    />
                  </button>
                  <button
                    className="settings-row"
                    onClick={() => updateSettings({ preferredLiveFormat: 'm3u8' })}
                  >
                    <span>M3U8 (.m3u8)</span>
                    <span
                      className={`radio-dot ${settings.preferredLiveFormat === 'm3u8' ? 'checked' : ''}`}
                    />
                  </button>
                </div>
              </div>

              <div>
                <div className="settings-group-label">Protokolle</div>
                <div className="settings-group">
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
                      <span>Protokolle</span>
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
                maxHeight: 360,
                overflowY: 'auto',
              }}
            >
              {debugLogs.map((l, idx) => (
                <div key={idx}>{l}</div>
              ))}
            </div>
          )}

          {/* ================= UI SETTINGS ================= */}
          {page === 'ui' && (
            <>
              <div>
                <div className="settings-group-label">Erweiterte Anpassungen</div>
                <div className="settings-group">
                  <button className="settings-row" onClick={() => pushPage('home-sections')}>
                    <div className="settings-row-left">
                      <span className="settings-icon-circle">
                        <Home size={14} />
                      </span>
                      <span>Startseitenbereiche</span>
                    </div>
                    <ChevronRight size={15} color="var(--text-muted)" />
                  </button>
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
                  <div className="settings-row">
                    <div className="settings-row-left">
                      <span className="settings-icon-circle">
                        <Sparkles size={14} />
                      </span>
                      <span>Namen bereinigen</span>
                    </div>
                    <Toggle
                      on={settings.cleanNames}
                      onToggle={() => updateSettings({ cleanNames: !settings.cleanNames })}
                    />
                  </div>
                </div>
              </div>

              <div>
                <div className="settings-group-label">Seitenleiste</div>
                <div className="settings-group">
                  <div className="settings-row">
                    <div className="settings-row-left">
                      <span className="settings-icon-circle">
                        <LayoutPanelLeft size={14} />
                      </span>
                      <span>Favoriten anzeigen</span>
                    </div>
                    <Toggle
                      on={settings.showFavoritesInSidebar}
                      onToggle={() =>
                        updateSettings({ showFavoritesInSidebar: !settings.showFavoritesInSidebar })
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
                </div>
              </div>

              <div>
                <div className="settings-group-label">Thema</div>
                <div className="settings-group">
                  {(
                    [
                      { id: 'system', label: 'System' },
                      { id: 'light', label: 'Hell' },
                      { id: 'dark', label: 'Dunkel' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      className="settings-row"
                      onClick={() => updateSettings({ theme: opt.id })}
                    >
                      <span>{opt.label}</span>
                      <span className={`radio-dot ${settings.theme === opt.id ? 'checked' : ''}`} />
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="settings-group-label">EPG-Stil</div>
                <div className="settings-group">
                  <button
                    className="settings-row"
                    onClick={() => updateSettings({ epgStyle: 'colorful' })}
                  >
                    <span>Farbenfroh</span>
                    <span
                      className={`radio-dot ${settings.epgStyle === 'colorful' ? 'checked' : ''}`}
                    />
                  </button>
                  <button
                    className="settings-row"
                    onClick={() => updateSettings({ epgStyle: 'grayscale' })}
                  >
                    <span>Graustufen</span>
                    <span
                      className={`radio-dot ${settings.epgStyle === 'grayscale' ? 'checked' : ''}`}
                    />
                  </button>
                </div>
              </div>

              <div>
                <div className="settings-group-label">EPG-Layout</div>
                <div className="settings-group">
                  <button
                    className="settings-row"
                    onClick={() => updateSettings({ epgLayout: 'list' })}
                  >
                    <span>Liste</span>
                    <span
                      className={`radio-dot ${settings.epgLayout === 'list' ? 'checked' : ''}`}
                    />
                  </button>
                  <button
                    className="settings-row"
                    onClick={() => updateSettings({ epgLayout: 'grid' })}
                  >
                    <span>Gitter</span>
                    <span
                      className={`radio-dot ${settings.epgLayout === 'grid' ? 'checked' : ''}`}
                    />
                  </button>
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
                  { key: 'epgPreview', label: 'TV-Führer' },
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

          {/* ================= PLAYER SETTINGS ================= */}
          {page === 'player' && (
            <>
              <div>
                <div className="settings-group-label">Allgemeine Einstellungen</div>
                <div className="settings-group">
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
                    <span>Button für automatische Anzeige der nächsten Episode</span>
                    <Toggle
                      on={settings.showNextEpisodeButton}
                      onToggle={() =>
                        updateSettings({ showNextEpisodeButton: !settings.showNextEpisodeButton })
                      }
                    />
                  </div>
                  <div className="settings-row">
                    <span>Erste verfügbare Datei automatisch auswählen</span>
                    <Toggle
                      on={settings.autoSelectFirstFile}
                      onToggle={() =>
                        updateSettings({ autoSelectFirstFile: !settings.autoSelectFirstFile })
                      }
                    />
                  </div>
                  <div className="settings-row">
                    <span>Ausweich-Videoplayer</span>
                    <Toggle
                      on={settings.fallbackPlayer}
                      onToggle={() => updateSettings({ fallbackPlayer: !settings.fallbackPlayer })}
                    />
                  </div>
                </div>
              </div>

              <div>
                <div className="settings-group-label">Hauptvideoplayer</div>
                <div className="settings-group">
                  <button
                    className="settings-row"
                    onClick={() => updateSettings({ playerEngine: 'hlsjs' })}
                  >
                    <span>HLS.js / MPEG-TS (Empfohlen)</span>
                    <span
                      className={`radio-dot ${settings.playerEngine === 'hlsjs' ? 'checked' : ''}`}
                    />
                  </button>
                  <button
                    className="settings-row"
                    onClick={() => updateSettings({ playerEngine: 'native' })}
                  >
                    <span>HTML5 (Nativ)</span>
                    <span
                      className={`radio-dot ${settings.playerEngine === 'native' ? 'checked' : ''}`}
                    />
                  </button>
                </div>
              </div>

              <div>
                <div className="settings-group-label">Pufferdauer</div>
                <div className="stepper-bar">
                  <button
                    className="stepper-btn"
                    onClick={() =>
                      updateSettings({
                        bufferDurationSec: Math.max(1, settings.bufferDurationSec - 1),
                      })
                    }
                  >
                    <Minus size={15} />
                  </button>
                  <span className="stepper-val">{settings.bufferDurationSec} Sekunden</span>
                  <button
                    className="stepper-btn"
                    onClick={() =>
                      updateSettings({
                        bufferDurationSec: Math.min(20, settings.bufferDurationSec + 1),
                      })
                    }
                  >
                    <Plus size={15} />
                  </button>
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
                  <span className="stepper-val">{settings.channelSwitchDelayMs} Millisekunden</span>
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
                <div className="settings-group-label">Wiedergabe-Engine</div>
                <div className="settings-group">
                  <div className="settings-row">
                    <div className="settings-row-left">
                      <span className="settings-icon-circle">
                        <Cpu size={14} />
                      </span>
                      <span>Adaptive Bildfrequenz</span>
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
                        <Cpu size={14} />
                      </span>
                      <span>Hardware-Decodieren</span>
                    </div>
                    <Toggle
                      on={settings.hardwareDecoding}
                      onToggle={() =>
                        updateSettings({ hardwareDecoding: !settings.hardwareDecoding })
                      }
                    />
                  </div>
                  <div className="settings-row">
                    <div className="settings-row-left">
                      <span className="settings-icon-circle">
                        <AudioWaveform size={14} />
                      </span>
                      <span>Atmos-Unterstützung für VOD-Inhalte (experimentell)</span>
                    </div>
                    <Toggle
                      on={settings.atmosVod}
                      onToggle={() => updateSettings({ atmosVod: !settings.atmosVod })}
                    />
                  </div>
                  <div className="settings-row">
                    <div className="settings-row-left">
                      <span className="settings-icon-circle">
                        <AudioWaveform size={14} />
                      </span>
                      <span>Atmos-Unterstützung für Live-TV (experimentell)</span>
                    </div>
                    <Toggle
                      on={settings.atmosLive}
                      onToggle={() => updateSettings({ atmosLive: !settings.atmosLive })}
                    />
                  </div>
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

          {/* ================= EPG VERWALTEN ================= */}
          {page === 'epg' && (
            <>
              <div>
                <div className="settings-group-label">Einstellungen</div>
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
                      onToggle={() => updateSettings({ epgAutoRefresh: !settings.epgAutoRefresh })}
                    />
                  </div>
                  <button className="settings-row" onClick={() => void refreshAllEpg()}>
                    <div className="settings-row-left">
                      <span className="settings-icon-circle">
                        <RefreshCw size={14} />
                      </span>
                      <span>Quellen aktualisieren</span>
                    </div>
                    <ChevronRight size={15} color="var(--text-muted)" />
                  </button>
                  <button className="settings-row" onClick={clearEpgCache}>
                    <div className="settings-row-left">
                      <span className="settings-icon-circle">
                        <X size={14} />
                      </span>
                      <span>Cache leeren</span>
                    </div>
                    <ChevronRight size={15} color="var(--text-muted)" />
                  </button>
                  <button className="settings-row" onClick={() => pushPage('epg-add')}>
                    <div className="settings-row-left">
                      <span className="settings-icon-circle">
                        <Plus size={14} />
                      </span>
                      <span>EPG Quelle hinzufügen</span>
                    </div>
                    <ChevronRight size={15} color="var(--text-muted)" />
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
                              <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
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
                Sichert alle Playlists, Favoriten, Weiterschauen-Fortschritte, EPG-Quellen und Einstellungen.
              </div>
            </>
          )}

          {/* ================= DVR / VPN / INTEGRATIONS / SUPPORT ================= */}
          {page === 'dvr' && (
            <>
              <div className="settings-group-label">DVR-Server URL</div>
              <input
                className="modal-input"
                value={settings.dvrServerUrl}
                onChange={(e) => updateSettings({ dvrServerUrl: e.target.value })}
              />
              <div className="settings-hint">
                Standardmäßig wird der lokale Emsny-IpTv Node-Server (Port 4789) genutzt.
              </div>
            </>
          )}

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
            <div className="settings-hint" style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
              <strong>Tastenkürzel im Videoplayer:</strong>
              <br />• Leertaste: Play / Pause
              <br />• Pfeil links / rechts: ±10 Sekunden (VOD)
              <br />• M: Stummschalten
              <br />• F: Vollbild
              <br />• Esc: Player schließen
            </div>
          )}

          {page === 'changelog' && (
            <div className="settings-hint" style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
              <strong>Version 1.0.0 — Emsny-IpTv</strong>
              <br />• Vollständige Desktop- (Electron) &amp; Web-App
              <br />• Live-TV mit Kategorien &amp; TV-Programmführer (EPG)
              <br />• Filme &amp; Serien (VOD) mit Detailansicht, Staffeln &amp; Episoden
              <br />• M3U8, Xtream Codes, XMLTV EPG &amp; Multi-View (bis zu 4 Streams)
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
