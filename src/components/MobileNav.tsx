import React, { useState } from 'react';
import {
  CalendarRange,
  Check,
  ChevronDown,
  CircleDot,
  Download,
  Film,
  Heart,
  Home,
  Pencil,
  Plus,
  Radio,
  Settings,
  Tv,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { PlaylistBadgeIcon } from './MediaCards';

export const MobileTopBar: React.FC = () => {
  const {
    route,
    setRoute,
    playlists,
    channels,
    movies,
    series,
    setActiveModal,
  } = useApp();

  const [plMenuOpen, setPlMenuOpen] = useState(false);

  const activePlaylistId =
    route.view === 'playlist-live' ||
    route.view === 'playlist-series' ||
    route.view === 'playlist-movies'
      ? route.playlistId
      : playlists[playlists.length - 1]?.id || playlists[0]?.id || '';

  const activePlaylist = playlists.find((p) => p.id === activePlaylistId) || playlists[0];

  const handleSelectPlaylist = (playlistId: string) => {
    setPlMenuOpen(false);
    if (route.view === 'playlist-series') {
      setRoute({ view: 'playlist-series', playlistId });
    } else if (route.view === 'playlist-movies') {
      setRoute({ view: 'playlist-movies', playlistId });
    } else {
      setRoute({ view: 'playlist-live', playlistId });
    }
  };

  return (
    <>
      <header className="mobile-top-bar" aria-label="Mobile Kopfleiste">
        <div className="mobile-top-left">
          <button
            className="brand-wordmark"
            style={{ fontSize: 15.5 }}
            onClick={() => setRoute({ view: 'start' })}
          >
            <span className="brand-badge-dot" />
            <span>Emsny-IpTv</span>
          </button>

          {activePlaylist && (
            <button
              id="mobile-playlist-picker-btn"
              type="button"
              className="mobile-pl-pill"
              onClick={() => setPlMenuOpen((o) => !o)}
              aria-expanded={plMenuOpen}
              aria-label="Playlist wechseln"
            >
              <PlaylistBadgeIcon color={activePlaylist.color} size={16} />
              <span className="mobile-pl-name">{activePlaylist.name}</span>
              <ChevronDown
                size={12}
                style={{
                  flexShrink: 0,
                  transform: plMenuOpen ? 'rotate(180deg)' : 'none',
                  transition: 'transform 0.15s ease',
                }}
              />
            </button>
          )}
        </div>

        <div className="mobile-top-actions">
          <button
            className="icon-btn"
            onClick={() => setRoute({ view: 'favorites', subTab: 'all' })}
            aria-label="Favoriten"
            title="Favoriten"
          >
            <Heart size={18} />
          </button>
          <button
            className="icon-btn"
            onClick={() => setActiveModal({ type: 'downloads' })}
            aria-label="Downloads"
            title="Downloads"
          >
            <Download size={18} />
          </button>
          <button
            className="icon-btn"
            onClick={() => setRoute({ view: 'recordings' })}
            aria-label="Aufnahmen"
            title="Aufnahmen"
          >
            <CircleDot size={18} />
          </button>
          <button
            className="icon-btn"
            onClick={() => setActiveModal({ type: 'settings' })}
            aria-label="Einstellungen"
            title="Einstellungen"
          >
            <Settings size={18} />
          </button>
        </div>
      </header>

      {/* Unclipped fixed Playlist Switcher Sheet for iPhone */}
      {plMenuOpen && (
        <div
          id="mobile-playlist-sheet-backdrop"
          className="modal-backdrop"
          style={{ alignItems: 'flex-start', paddingTop: 'calc(env(safe-area-inset-top, 0px) + 60px)' }}
          onClick={() => setPlMenuOpen(false)}
        >
          <div
            id="mobile-playlist-sheet"
            className="modal-sheet"
            style={{ maxHeight: '72dvh' }}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-label="Wiedergabeliste auswählen"
          >
            <div className="modal-header">
              <h2 className="modal-title">Wiedergabelisten</h2>
              <button
                className="modal-close-x"
                onClick={() => setPlMenuOpen(false)}
                aria-label="Schließen"
              >
                <X size={16} />
              </button>
            </div>

            <div className="modal-body">
              <div className="settings-group">
                {playlists.map((pl) => {
                  const isCurrent = pl.id === activePlaylistId;
                  const chCount = channels.filter((c) => c.playlistId === pl.id).length;
                  const movCount = movies.filter((m) => m.playlistId === pl.id).length;
                  const serCount = series.filter((s) => s.playlistId === pl.id).length;
                  return (
                    <div
                      key={pl.id}
                      className="settings-row"
                      style={{
                        background: isCurrent ? 'rgba(255, 59, 31, 0.14)' : undefined,
                        paddingRight: 8,
                      }}
                    >
                      <button
                        type="button"
                        className="settings-row-left"
                        style={{ textAlign: 'left', padding: '2px 0' }}
                        onClick={() => handleSelectPlaylist(pl.id)}
                      >
                        <PlaylistBadgeIcon color={pl.color} size={26} />
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div
                            style={{
                              fontWeight: 700,
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {pl.name}
                          </div>
                          <div className="settings-row-sub">
                            {chCount} Live • {movCount} Filme • {serCount} Serien
                          </div>
                        </div>
                      </button>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        {isCurrent && <Check size={16} color="var(--accent-red)" />}
                        <button
                          type="button"
                          className="icon-btn"
                          title="Playlist bearbeiten"
                          aria-label={`${pl.name} bearbeiten`}
                          onClick={() => {
                            setPlMenuOpen(false);
                            setActiveModal({
                              type: 'settings',
                              page: 'playlist-detail',
                              playlistId: pl.id,
                            });
                          }}
                        >
                          <Pencil size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <button
                type="button"
                className="modal-primary-btn accent"
                style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
                onClick={() => {
                  setPlMenuOpen(false);
                  setActiveModal({ type: 'add-playlist' });
                }}
              >
                <Plus size={15} />
                <span>Playlist hinzufügen</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export const MobileTabBar: React.FC = () => {
  const { route, setRoute, playlists } = useApp();

  const targetPlaylistId =
    route.view === 'playlist-live' ||
    route.view === 'playlist-series' ||
    route.view === 'playlist-movies'
      ? route.playlistId
      : playlists[playlists.length - 1]?.id || playlists[0]?.id || '';

  return (
    <nav className="mobile-tab-bar" aria-label="iPhone Navigation">
      <button
        id="mobile-tab-start"
        className={`mobile-tab-btn ${route.view === 'start' ? 'active' : ''}`}
        onClick={() => setRoute({ view: 'start' })}
      >
        <Home size={20} />
        <span>Start</span>
      </button>

      <button
        id="mobile-tab-live"
        className={`mobile-tab-btn ${route.view === 'playlist-live' ? 'active' : ''}`}
        onClick={() =>
          targetPlaylistId
            ? setRoute({ view: 'playlist-live', playlistId: targetPlaylistId })
            : setRoute({ view: 'start' })
        }
      >
        <Radio size={20} />
        <span>Live TV</span>
      </button>

      <button
        id="mobile-tab-series"
        className={`mobile-tab-btn ${route.view === 'playlist-series' ? 'active' : ''}`}
        onClick={() =>
          targetPlaylistId
            ? setRoute({ view: 'playlist-series', playlistId: targetPlaylistId })
            : setRoute({ view: 'start' })
        }
      >
        <Tv size={20} />
        <span>Serien</span>
      </button>

      <button
        id="mobile-tab-movies"
        className={`mobile-tab-btn ${route.view === 'playlist-movies' ? 'active' : ''}`}
        onClick={() =>
          targetPlaylistId
            ? setRoute({ view: 'playlist-movies', playlistId: targetPlaylistId })
            : setRoute({ view: 'start' })
        }
      >
        <Film size={20} />
        <span>Filme</span>
      </button>

      <button
        id="mobile-tab-epg"
        className={`mobile-tab-btn ${route.view === 'epg' ? 'active' : ''}`}
        onClick={() => setRoute({ view: 'epg' })}
      >
        <CalendarRange size={20} />
        <span>TV-Guide</span>
      </button>
    </nav>
  );
};
