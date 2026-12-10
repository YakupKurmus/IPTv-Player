import React, { useState } from 'react';
import {
  CalendarRange,
  Check,
  ChevronDown,
  Film,
  Heart,
  Home,
  Pencil,
  Plus,
  Radio,
  Search,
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

  const handleMobileSearch = () => {
    setRoute({ view: 'start' });
    window.setTimeout(() => {
      const input = document.getElementById('start-search-input') as HTMLInputElement | null;
      input?.focus();
    }, 80);
  };

  return (
    <>
      <header className="mobile-top-bar" aria-label="Mobile Kopfleiste">
        <div className="mobile-top-left">
          <button
            className="brand-wordmark"
            style={{ fontSize: 16 }}
            onClick={() => setRoute({ view: 'start' })}
          >
            <span className="brand-tv-pill">tv</span>
            <span>Emsny</span>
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
              <PlaylistBadgeIcon color={activePlaylist.color} size={18} />
              <span className="mobile-pl-name">{activePlaylist.name}</span>
              <ChevronDown
                size={13}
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
            className="mobile-icon-touch"
            onClick={handleMobileSearch}
            aria-label="Suchen"
            title="Suchen"
          >
            <Search size={19} />
          </button>
          <button
            className="mobile-icon-touch"
            onClick={() => setRoute({ view: 'favorites', subTab: 'all' })}
            aria-label="Favoriten"
            title="Favoriten"
          >
            <Heart size={19} />
          </button>
          <button
            className="mobile-icon-touch"
            onClick={() => setActiveModal({ type: 'settings' })}
            aria-label="Einstellungen"
            title="Einstellungen"
          >
            <Settings size={19} />
          </button>
        </div>
      </header>

      {/* Unclipped Bottom/Top Sheet Playlist Switcher for Touch */}
      {plMenuOpen && (
        <div
          id="mobile-playlist-sheet-backdrop"
          className="modal-backdrop"
          onClick={() => setPlMenuOpen(false)}
        >
          <div
            id="mobile-playlist-sheet"
            className="modal-sheet"
            style={{ maxHeight: '76dvh' }}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-label="Wiedergabeliste auswählen"
          >
            <div className="modal-sheet-grabber" />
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
                        background: isCurrent ? 'rgba(10, 132, 255, 0.16)' : undefined,
                        paddingRight: 10,
                        minHeight: 56,
                      }}
                    >
                      <button
                        type="button"
                        className="settings-row-left"
                        style={{ textAlign: 'left', padding: '6px 0' }}
                        onClick={() => handleSelectPlaylist(pl.id)}
                      >
                        <PlaylistBadgeIcon color={pl.color} size={30} />
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div
                            style={{
                              fontWeight: 700,
                              fontSize: 15,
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

                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        {isCurrent && <Check size={18} color="var(--accent-blue)" />}
                        <button
                          type="button"
                          className="mobile-icon-touch"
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
                          <Pencil size={15} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <button
                type="button"
                className="modal-primary-btn accent"
                style={{
                  minHeight: 46,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                }}
                onClick={() => {
                  setPlMenuOpen(false);
                  setActiveModal({ type: 'add-playlist' });
                }}
              >
                <Plus size={16} />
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
    <nav className="mobile-tab-bar" aria-label="Mobile Navigation">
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
        <span>Guide</span>
      </button>
    </nav>
  );
};
