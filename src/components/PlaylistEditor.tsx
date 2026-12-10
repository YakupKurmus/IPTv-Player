import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  Eye,
  EyeOff,
  FileUp,
  Link,
  RefreshCw,
  Save,
  Trash2,
  Type,
} from 'lucide-react';
import type { Playlist, PlaylistType, RefreshInterval } from '../types/iptv';
import { useApp } from '../context/AppContext';
import { formatSyncTimestamp } from '../services/playlistCache';
import { PlaylistBadgeIcon } from './MediaCards';

const PLAYLIST_COLORS = [
  '#14b8a6',
  '#ff3b1f',
  '#3b82f6',
  '#eab308',
  '#ec4899',
  '#22c55e',
  '#f97316',
  '#64748b',
];

const SYNC_OPTIONS: Array<{ value: '' | RefreshInterval; label: string }> = [
  { value: '', label: 'Standard (Einstellungen)' },
  { value: '1h', label: 'Alle 1 Std.' },
  { value: '6h', label: 'Alle 6 Std.' },
  { value: '12h', label: 'Alle 12 Std.' },
  { value: '24h', label: 'Täglich (24 Std.)' },
  { value: 'manual', label: 'Nur manuell' },
];

interface PlaylistEditorProps {
  mode: 'add' | 'edit';
  playlist?: Playlist;
  onDone: () => void;
  onDeleted?: () => void;
}

export const PlaylistEditor: React.FC<PlaylistEditorProps> = ({
  mode,
  playlist,
  onDone,
  onDeleted,
}) => {
  const {
    channels,
    movies,
    series,
    settings,
    updateSettings,
    addPlaylist,
    updatePlaylist,
    refreshPlaylist,
    deletePlaylist,
  } = useApp();

  const [plType, setPlType] = useState<PlaylistType>(playlist?.type || 'm3u8');
  const [m3uInputMode, setM3uInputMode] = useState<'url' | 'file' | 'paste'>('url');
  const [name, setName] = useState(playlist?.name || '');
  const [color, setColor] = useState(playlist?.color || PLAYLIST_COLORS[0]);
  const [url, setUrl] = useState(playlist?.url || '');
  const [serverUrl, setServerUrl] = useState(playlist?.serverUrl || '');
  const [username, setUsername] = useState(playlist?.username || '');
  const [password, setPassword] = useState(playlist?.password || '');
  const [epgUrl, setEpgUrl] = useState(playlist?.epgUrl || '');
  const [apiToken, setApiToken] = useState(playlist?.apiToken || '');
  const [autoSyncInterval, setAutoSyncInterval] = useState<'' | RefreshInterval>(
    playlist?.autoSyncInterval || ''
  );
  const [rawM3uText, setRawM3uText] = useState('');
  const [fileName, setFileName] = useState('');
  const [showSecret, setShowSecret] = useState(false);

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const isEdit = mode === 'edit' && Boolean(playlist);
  const isGitHubPages =
    typeof window !== 'undefined' && window.location.hostname.endsWith('github.io');

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || '');
      setRawM3uText(content);
      setFileName(file.name);
      if (!name.trim()) {
        setName(file.name.replace(/\.(m3u8?|txt)$/i, ''));
      }
      setErrorMsg(null);
    };
    reader.readAsText(file);
  };

  const canSubmit = () => {
    if (isEdit) return Boolean(name.trim());
    if (plType === 'm3u8') {
      if (m3uInputMode === 'url') return Boolean(url.trim());
      return Boolean(rawM3uText.trim());
    }
    if (plType === 'xtream') {
      return Boolean(serverUrl.trim() && username.trim() && password.trim());
    }
    return Boolean(serverUrl.trim());
  };

  const buildPayload = (skipSync = false) => ({
    name: name.trim() || (plType === 'xtream' ? 'Mein Xtream' : 'Meine Playlist'),
    type: plType,
    color,
    url: plType === 'm3u8' && m3uInputMode === 'url' ? url.trim() : playlist?.url,
    rawM3uText: plType === 'm3u8' && m3uInputMode !== 'url' && rawM3uText.trim() ? rawM3uText : undefined,
    serverUrl: plType !== 'm3u8' ? serverUrl.trim() : undefined,
    username: plType === 'xtream' ? username.trim() : undefined,
    password: plType === 'xtream' ? password : undefined,
    epgUrl: epgUrl.trim() || undefined,
    apiToken: plType !== 'm3u8' && plType !== 'xtream' ? apiToken.trim() : undefined,
    autoSyncInterval: autoSyncInterval || undefined,
    skipSync,
  });

  const handleSubmit = async (resync: boolean, skipSyncOnAdd = false) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      if (isEdit && playlist) {
        await updatePlaylist(playlist.id, buildPayload(false), resync);
      } else {
        await addPlaylist(buildPayload(skipSyncOnAdd));
      }
      onDone();
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Verbindung zum Server fehlgeschlagen.';
      const corsHint =
        isGitHubPages && (raw.includes('Failed to fetch') || raw.includes('NetworkError'))
          ? ' (Hinweis: Auf GitHub Pages blockieren manche Anbieter direkte Browser-Abfragen per CORS. Lade stattdessen eine lokale .m3u8-Datei hoch oder nutze die Emsny-IpTv Desktop-App.)'
          : '';
      setErrorMsg(raw + corsHint);
    } finally {
      setBusy(false);
    }
  };

  const chCount = playlist ? channels.filter((c) => c.playlistId === playlist.id).length : 0;
  const movCount = playlist ? movies.filter((m) => m.playlistId === playlist.id).length : 0;
  const serCount = playlist ? series.filter((s) => s.playlistId === playlist.id).length : 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Live stats summary in Edit mode */}
      {isEdit && playlist && (
        <div className="settings-group">
          <div className="settings-row">
            <div className="settings-row-left">
              <PlaylistBadgeIcon color={color} size={26} />
              <div>
                <div>{name.trim() || playlist.name}</div>
                <div className="settings-row-sub">
                  {chCount} Sender • {movCount} Filme • {serCount} Serien
                </div>
                <div className="settings-row-sub">
                  Lokal gespeichert • Sync: {formatSyncTimestamp(playlist.lastUpdated)}
                </div>
              </div>
            </div>
            <span
              style={{
                fontSize: 10.5,
                fontWeight: 700,
                textTransform: 'uppercase',
                padding: '3px 7px',
                borderRadius: 6,
                background: 'var(--bg-pill)',
                color: 'var(--text-secondary)',
              }}
            >
              {plType}
            </span>
          </div>
          <div className="settings-row" style={{ minHeight: 36, fontSize: 12 }}>
            <span style={{ color: 'var(--text-secondary)', fontWeight: 500 }}>
              Zuletzt aktualisiert
            </span>
            <span style={{ color: 'var(--text-muted)', fontWeight: 500 }}>
              {new Date(playlist.lastUpdated).toLocaleString('de-DE', {
                day: '2-digit',
                month: '2-digit',
                hour: '2-digit',
                minute: '2-digit',
              })}
            </span>
          </div>
        </div>
      )}

      {/* Playlist Name & Color */}
      <div>
        <div className="settings-group-label">Name &amp; Farbe</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <PlaylistBadgeIcon color={color} size={32} />
          <input
            id="playlist-name-input"
            className="modal-input"
            placeholder="z. B. Wohnzimmer TV, Emsny..."
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 10, paddingLeft: 2 }}>
          {PLAYLIST_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setColor(c)}
              style={{
                width: 24,
                height: 24,
                borderRadius: '50%',
                background: c,
                border: color === c ? '2px solid var(--text-primary)' : '2px solid transparent',
                transform: color === c ? 'scale(1.12)' : 'scale(1)',
                transition: 'transform 0.14s ease',
              }}
              aria-label={`Farbe ${c}`}
            />
          ))}
        </div>
      </div>

      {/* Playlist Type Selector */}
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
              type="button"
              id={`playlist-type-${opt.id}`}
              className="settings-row"
              onClick={() => {
                setPlType(opt.id);
                setErrorMsg(null);
              }}
            >
              <span>{opt.label}</span>
              <span className={`radio-dot ${plType === opt.id ? 'checked' : ''}`} />
            </button>
          ))}
        </div>
      </div>

      {/* Type-specific credentials / source fields */}
      {plType === 'm3u8' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div className="settings-group-label">M3U / M3U8 Quelle</div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className={`rec-tab-btn ${m3uInputMode === 'url' ? 'active' : ''}`}
              style={{ flex: 1, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5 }}
              onClick={() => setM3uInputMode('url')}
            >
              <Link size={12} />
              <span>URL</span>
            </button>
            <button
              type="button"
              className={`rec-tab-btn ${m3uInputMode === 'file' ? 'active' : ''}`}
              style={{ flex: 1, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5 }}
              onClick={() => setM3uInputMode('file')}
            >
              <FileUp size={12} />
              <span>Datei</span>
            </button>
            <button
              type="button"
              className={`rec-tab-btn ${m3uInputMode === 'paste' ? 'active' : ''}`}
              style={{ flex: 1, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5 }}
              onClick={() => setM3uInputMode('paste')}
            >
              <Type size={12} />
              <span>Text</span>
            </button>
          </div>

          {m3uInputMode === 'url' && (
            <input
              id="playlist-m3u-url-input"
              className="modal-input"
              placeholder="https://anbieter.de/playlist.m3u8"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
            />
          )}

          {m3uInputMode === 'file' && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept=".m3u,.m3u8,.txt"
                style={{ display: 'none' }}
                onChange={handleFileChange}
              />
              <button
                type="button"
                className="modal-primary-btn"
                onClick={() => fileInputRef.current?.click()}
              >
                {fileName ? `Geladen: ${fileName}` : '.m3u / .m3u8 Datei vom Gerät wählen'}
              </button>
            </>
          )}

          {m3uInputMode === 'paste' && (
            <textarea
              className="modal-input"
              rows={4}
              style={{ height: 'auto', padding: '10px 12px', resize: 'vertical', fontFamily: 'monospace', fontSize: 11.5 }}
              placeholder={'#EXTM3U\n#EXTINF:-1 group-title="DE| TV",Das Erste HD\nhttps://example.com/stream.m3u8'}
              value={rawM3uText}
              onChange={(e) => setRawM3uText(e.target.value)}
            />
          )}

          <input
            className="modal-input"
            placeholder="Optionale EPG-URL (XMLTV .xml / .xml.gz)"
            value={epgUrl}
            onChange={(e) => setEpgUrl(e.target.value)}
          />
        </div>
      )}

      {plType === 'xtream' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div className="settings-group-label">Xtream Codes Zugangsdaten</div>
          <input
            id="playlist-xtream-server-input"
            className="modal-input"
            placeholder="Server-URL (z. B. http://server.com:8080)"
            value={serverUrl}
            onChange={(e) => setServerUrl(e.target.value)}
          />
          <input
            id="playlist-xtream-user-input"
            className="modal-input"
            placeholder="Benutzername"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
          />
          <div style={{ position: 'relative' }}>
            <input
              id="playlist-xtream-pass-input"
              className="modal-input"
              style={{ paddingRight: 40 }}
              type={showSecret ? 'text' : 'password'}
              placeholder="Passwort"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <button
              type="button"
              onClick={() => setShowSecret((s) => !s)}
              style={{
                position: 'absolute',
                right: 8,
                top: '50%',
                transform: 'translateY(-50%)',
                width: 28,
                height: 28,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--text-muted)',
              }}
              aria-label={showSecret ? 'Passwort verbergen' : 'Passwort anzeigen'}
            >
              {showSecret ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>
          <input
            className="modal-input"
            placeholder="Optionale eigene EPG-URL (leer = automatisch xmltv.php)"
            value={epgUrl}
            onChange={(e) => setEpgUrl(e.target.value)}
          />
        </div>
      )}

      {(plType === 'plex' || plType === 'jellyfin' || plType === 'emby') && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div className="settings-group-label">{plType.toUpperCase()} Server-Verbindung</div>
          <input
            className="modal-input"
            placeholder="Server-URL (z. B. http://192.168.1.10:8096)"
            value={serverUrl}
            onChange={(e) => setServerUrl(e.target.value)}
          />
          <div style={{ position: 'relative' }}>
            <input
              className="modal-input"
              style={{ paddingRight: 40 }}
              type={showSecret ? 'text' : 'password'}
              placeholder="API-Schlüssel / Token"
              value={apiToken}
              onChange={(e) => setApiToken(e.target.value)}
            />
            <button
              type="button"
              onClick={() => setShowSecret((s) => !s)}
              style={{
                position: 'absolute',
                right: 8,
                top: '50%',
                transform: 'translateY(-50%)',
                width: 28,
                height: 28,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--text-muted)',
              }}
            >
              {showSecret ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>
        </div>
      )}

      {isGitHubPages && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div className="settings-group-label">Web-Proxy Server (für http:// auf iPhone Safari)</div>
          <input
            className="modal-input"
            placeholder="https://emsny-proxy.deinname.workers.dev"
            value={settings.customProxyUrl}
            onChange={(e) => updateSettings({ customProxyUrl: e.target.value })}
          />
          <div className="settings-hint" style={{ marginTop: 0 }}>
            Trage hier deine kostenlose Cloudflare-Worker- oder Render-Proxy-URL ein, um http://-Server direkt in Safari zu laden.
          </div>
        </div>
      )}

      {/* Periodic Auto-Sync & Local Storage Info */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div className="settings-group-label">Regelmäßige Synchronisation</div>
        <select
          className="modal-input"
          value={autoSyncInterval}
          onChange={(e) => setAutoSyncInterval(e.target.value as '' | RefreshInterval)}
        >
          {SYNC_OPTIONS.map((opt) => (
            <option key={opt.value || 'default'} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
        <div className="settings-hint" style={{ marginTop: 0 }}>
          Alle Sender, Filme &amp; Serien werden lokal auf dem Gerät gespeichert (sofortiger Start ohne Wartezeit) und automatisch im gewählten Intervall im Hintergrund aktualisiert.
        </div>
      </div>

      {/* Inline error box */}
      {errorMsg && (
        <div
          style={{
            background: 'rgba(255, 59, 31, 0.14)',
            border: '1px solid rgba(255, 59, 31, 0.35)',
            borderRadius: 11,
            padding: '10px 12px',
            fontSize: 12,
            lineHeight: 1.45,
            color: 'var(--text-primary)',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
            <AlertTriangle size={15} color="var(--accent-red)" style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{errorMsg}</span>
          </div>
          {!isEdit && (
            <button
              type="button"
              className="modal-primary-btn"
              style={{ height: 34, fontSize: 12 }}
              onClick={() => void handleSubmit(false, true)}
            >
              Trotzdem ohne sofortige Synchronisation speichern
            </button>
          )}
        </div>
      )}

      {/* Action Buttons */}
      {isEdit && playlist ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <button
            id="edit-playlist-save-sync-btn"
            type="button"
            className="modal-primary-btn accent"
            disabled={busy || !canSubmit()}
            onClick={() => void handleSubmit(true)}
            style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 7 }}
          >
            <RefreshCw size={14} />
            <span>{busy ? 'Wird synchronisiert...' : 'Speichern & Synchronisieren'}</span>
          </button>

          <button
            id="edit-playlist-save-only-btn"
            type="button"
            className="modal-primary-btn"
            disabled={busy || !canSubmit()}
            onClick={() => void handleSubmit(false)}
            style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 7 }}
          >
            <Save size={14} />
            <span>Nur Änderungen speichern</span>
          </button>

          <div className="settings-group" style={{ marginTop: 4 }}>
            <button
              type="button"
              className="settings-row"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setErrorMsg(null);
                try {
                  await refreshPlaylist(playlist.id);
                  onDone();
                } catch (err) {
                  setErrorMsg(err instanceof Error ? err.message : 'Sync fehlgeschlagen');
                } finally {
                  setBusy(false);
                }
              }}
            >
              <div className="settings-row-left">
                <span className="settings-icon-circle">
                  <RefreshCw size={14} />
                </span>
                <span>Jetzt neu synchronisieren</span>
              </div>
            </button>

            <button
              type="button"
              id="edit-playlist-delete-btn"
              className="settings-row"
              style={{ color: 'var(--accent-red)' }}
              onClick={() => {
                if (!confirmDelete) {
                  setConfirmDelete(true);
                  return;
                }
                deletePlaylist(playlist.id);
                onDeleted?.();
              }}
            >
              <div className="settings-row-left">
                <span className="settings-icon-circle" style={{ color: 'var(--accent-red)' }}>
                  <Trash2 size={14} />
                </span>
                <span>
                  {confirmDelete
                    ? 'Klicke erneut zum endgültigen Löschen'
                    : 'Wiedergabeliste löschen'}
                </span>
              </div>
            </button>
          </div>
        </div>
      ) : (
        <button
          id="add-playlist-save-btn"
          type="button"
          className="modal-primary-btn accent"
          disabled={busy || !canSubmit()}
          onClick={() => void handleSubmit(true)}
        >
          {busy ? 'Wird geladen...' : 'Speichern'}
        </button>
      )}
    </div>
  );
};
