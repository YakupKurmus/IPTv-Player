import React, { useState } from 'react';
import {
  CalendarRange,
  ChevronDown,
  CircleDot,
  Download,
  Film,
  Heart,
  Home,
  Plus,
  Radio,
  Settings,
  Tv,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { PlaylistBadgeIcon } from './MediaCards';

export const MobileTopBar: React.FC = () => {
  const {
    route,
    setRoute,
    playlists,
    setActiveModal,
  } = useApp();

  const [plMenuOpen, setPlMenuOpen] = useState(false);

  const activePlaylistId =
    route.view === 'playlist-live' ||
    route.view === 'playlist-series' ||
    route.view === 'playlist-movies'
      ? route.playlistId
      : playlists[0]?.id || '';

  const activePlaylist = playlists.find((p) => p.id === activePlaylistId) || playlists[0];

  return (
    <header className="mobile-top-bar" aria-label="Mobile Kopfleiste">
      <div className="mobile-top-left">
        <button
          className="brand-wordmark"
          style={{ fontSize: 16 }}
          onClick={() => setRoute({ view: 'start' })}
        >
          <span className="brand-badge-dot" />
          <span>Emsny-IpTv</span>
        </button>

        {activePlaylist && (
          <div style={{ position: 'relative' }}>
            <button
              id="mobile-playlist-picker-btn"
              className="mobile-pl-pill"
              onClick={() => setPlMenuOpen((o) => !o)}
            >
              <PlaylistBadgeIcon color={activePlaylist.color} size={16} />
              <span className="mobile-pl-name">{activePlaylist.name}</span>
              <ChevronDown size={12} />
            </button>

            {plMenuOpen && (
              <div
                className="player-popover"
                style={{ top: 36, left: 0, right: 'auto', minWidth: 210, zIndex: 140 }}
              >
                {playlists.map((pl) => (
                  <button
                    key={pl.id}
                    className="dropdown-item"
                    onClick={() => {
                      setPlMenuOpen(false);
                      setRoute({ view: 'playlist-live', playlistId: pl.id });
                    }}
                  >
                    <PlaylistBadgeIcon color={pl.color} size={18} />
                    <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {pl.name}
                    </span>
                  </button>
                ))}
                <div className="nav-divider" />
                <button
                  className="dropdown-item"
                  onClick={() => {
                    setPlMenuOpen(false);
                    setActiveModal({ type: 'add-playlist' });
                  }}
                >
                  <Plus size={14} />
                  <span>Playlist hinzufügen</span>
                </button>
              </div>
            )}
          </div>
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
  );
};

export const MobileTabBar: React.FC = () => {
  const { route, setRoute, playlists } = useApp();

  const targetPlaylistId =
    route.view === 'playlist-live' ||
    route.view === 'playlist-series' ||
    route.view === 'playlist-movies'
      ? route.playlistId
      : playlists[0]?.id || '';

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
