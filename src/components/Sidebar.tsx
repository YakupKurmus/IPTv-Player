import React, { useState } from 'react';
import {
  CalendarRange,
  ChevronDown,
  ChevronRight,
  CircleDot,
  Download,
  Film,
  Heart,
  Home,
  ListVideo,
  PanelLeft,
  Plus,
  Radio,
  Search,
  Settings,
  Tv,
  User,
} from 'lucide-react';
import { useApp } from '../context/AppContext';

export const Sidebar: React.FC = () => {
  const {
    route,
    setRoute,
    sidebarCollapsed,
    setSidebarCollapsed,
    playlists,
    settings,
    setActiveModal,
  } = useApp();

  const [expandedPlaylists, setExpandedPlaylists] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    playlists.forEach((p) => {
      initial[p.id] = false;
    });
    return initial;
  });

  const activePlaylistId =
    route.view === 'playlist-live' ||
    route.view === 'playlist-series' ||
    route.view === 'playlist-movies'
      ? route.playlistId
      : playlists[playlists.length - 1]?.id || playlists[0]?.id || '';

  const togglePlaylistExpand = (id: string) => {
    setExpandedPlaylists((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  const handleQuickSearch = () => {
    setRoute({ view: 'start' });
    window.setTimeout(() => {
      const input = document.getElementById('start-search-input') as HTMLInputElement | null;
      if (input) {
        input.focus();
        input.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 60);
  };

  return (
    <aside className={`sidebar ${sidebarCollapsed ? 'collapsed' : ''}`} aria-label="Hauptnavigation">
      <div className="sidebar-header">
        {!sidebarCollapsed && (
          <button
            id="brand-home-btn"
            className="brand-wordmark"
            onClick={() => setRoute({ view: 'start' })}
            title="Startseite"
          >
            <span className="brand-tv-pill">tv</span>
            <span>Emsny</span>
          </button>
        )}
        <button
          id="sidebar-toggle-btn"
          className="icon-btn"
          onClick={() => setSidebarCollapsed((c) => !c)}
          title={sidebarCollapsed ? 'Seitenleiste erweitern' : 'Seitenleiste einklappen'}
          aria-label="Seitenleiste umschalten"
        >
          <PanelLeft size={17} />
        </button>
      </div>

      <nav className="sidebar-nav">
        {/* Top Apple TV Quick Group */}
        <button
          id="nav-search"
          className="nav-item"
          onClick={handleQuickSearch}
          title="Suchen"
        >
          <Search size={17} className="nav-icon" />
          {!sidebarCollapsed && <span className="nav-label">Suchen</span>}
        </button>

        <button
          id="nav-start"
          className={`nav-item ${route.view === 'start' ? 'active' : ''}`}
          onClick={() => setRoute({ view: 'start' })}
          title="Startseite"
        >
          <Home size={17} className="nav-icon" />
          {!sidebarCollapsed && <span className="nav-label">Startseite</span>}
        </button>

        <button
          id="nav-epg"
          className={`nav-item ${route.view === 'epg' ? 'active' : ''}`}
          onClick={() => setRoute({ view: 'epg' })}
          title="TV-Programmführer"
        >
          <CalendarRange size={17} className="nav-icon" />
          {!sidebarCollapsed && <span className="nav-label">TV-Guide</span>}
        </button>

        {/* Mediathek Section (Apple TV style) */}
        {!sidebarCollapsed && <div className="nav-section-title">Mediathek</div>}
        {sidebarCollapsed && <div className="nav-divider" />}

        <button
          id="nav-library-live"
          className={`nav-item ${route.view === 'playlist-live' ? 'active' : ''}`}
          onClick={() =>
            activePlaylistId
              ? setRoute({ view: 'playlist-live', playlistId: activePlaylistId })
              : setRoute({ view: 'start' })
          }
          title="Live TV"
        >
          <Radio size={17} className="nav-icon" />
          {!sidebarCollapsed && <span className="nav-label">Live TV</span>}
        </button>

        <button
          id="nav-library-movies"
          className={`nav-item ${route.view === 'playlist-movies' ? 'active' : ''}`}
          onClick={() =>
            activePlaylistId
              ? setRoute({ view: 'playlist-movies', playlistId: activePlaylistId })
              : setRoute({ view: 'start' })
          }
          title="Filme"
        >
          <Film size={17} className="nav-icon" />
          {!sidebarCollapsed && <span className="nav-label">Filme</span>}
        </button>

        <button
          id="nav-library-series"
          className={`nav-item ${route.view === 'playlist-series' ? 'active' : ''}`}
          onClick={() =>
            activePlaylistId
              ? setRoute({ view: 'playlist-series', playlistId: activePlaylistId })
              : setRoute({ view: 'start' })
          }
          title="Serien"
        >
          <Tv size={17} className="nav-icon" />
          {!sidebarCollapsed && <span className="nav-label">Serien</span>}
        </button>

        {settings.showFavoritesInSidebar && (
          <button
            id="nav-favorites"
            className={`nav-item ${route.view === 'favorites' ? 'active' : ''}`}
            onClick={() => setRoute({ view: 'favorites', subTab: 'all' })}
            title="Favoriten"
          >
            <Heart size={17} className="nav-icon" />
            {!sidebarCollapsed && <span className="nav-label">Favoriten</span>}
          </button>
        )}

        <button
          id="nav-recordings"
          className={`nav-item ${route.view === 'recordings' ? 'active' : ''}`}
          onClick={() => setRoute({ view: 'recordings' })}
          title="Aufnahmen"
        >
          <CircleDot size={17} className="nav-icon" />
          {!sidebarCollapsed && <span className="nav-label">Aufnahmen</span>}
        </button>

        <button
          id="nav-downloads"
          className="nav-item"
          onClick={() => setActiveModal({ type: 'downloads' })}
          title="Downloads"
        >
          <Download size={17} className="nav-icon" />
          {!sidebarCollapsed && <span className="nav-label">Downloads</span>}
        </button>

        {/* Playlists Section (Apple TV style) */}
        {!sidebarCollapsed && <div className="nav-section-title">Playlists</div>}
        {sidebarCollapsed && <div className="nav-divider" />}

        {playlists.map((pl) => {
          const open = Boolean(expandedPlaylists[pl.id]);
          const isPlaylistActive =
            (route.view === 'playlist-live' ||
              route.view === 'playlist-series' ||
              route.view === 'playlist-movies') &&
            route.playlistId === pl.id;

          return (
            <div key={pl.id}>
              <button
                id={`nav-playlist-${pl.id}`}
                className={`nav-item ${isPlaylistActive && !open ? 'active' : ''}`}
                onClick={() => {
                  if (sidebarCollapsed) {
                    setRoute({ view: 'playlist-live', playlistId: pl.id });
                  } else {
                    setRoute({ view: 'playlist-live', playlistId: pl.id });
                    togglePlaylistExpand(pl.id);
                  }
                }}
                title={pl.name}
              >
                <span className="playlist-dot-icon" style={{ color: isPlaylistActive ? 'var(--accent-blue)' : pl.color }}>
                  <ListVideo size={16} />
                </span>
                {!sidebarCollapsed && (
                  <>
                    <span className="nav-label">{pl.name}</span>
                    <span className="nav-chevron">
                      {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                    </span>
                  </>
                )}
              </button>

              {!sidebarCollapsed && open && (
                <div className="nav-sub-group">
                  <button
                    id={`nav-live-${pl.id}`}
                    className={`nav-item sub-item ${
                      route.view === 'playlist-live' && route.playlistId === pl.id ? 'active' : ''
                    }`}
                    onClick={() => setRoute({ view: 'playlist-live', playlistId: pl.id })}
                  >
                    <Radio size={14} className="nav-icon" />
                    <span className="nav-label">Live TV</span>
                  </button>
                  <button
                    id={`nav-series-${pl.id}`}
                    className={`nav-item sub-item ${
                      route.view === 'playlist-series' && route.playlistId === pl.id ? 'active' : ''
                    }`}
                    onClick={() => setRoute({ view: 'playlist-series', playlistId: pl.id })}
                  >
                    <Tv size={14} className="nav-icon" />
                    <span className="nav-label">Serien</span>
                  </button>
                  <button
                    id={`nav-movies-${pl.id}`}
                    className={`nav-item sub-item ${
                      route.view === 'playlist-movies' && route.playlistId === pl.id ? 'active' : ''
                    }`}
                    onClick={() => setRoute({ view: 'playlist-movies', playlistId: pl.id })}
                  >
                    <Film size={14} className="nav-icon" />
                    <span className="nav-label">Filme</span>
                  </button>
                </div>
              )}
            </div>
          );
        })}

        <button
          id="nav-add-playlist"
          className="nav-item nav-add-btn"
          onClick={() => setActiveModal({ type: 'add-playlist' })}
          title="Playlist hinzufügen"
        >
          <Plus size={16} className="nav-icon" />
          {!sidebarCollapsed && <span className="nav-label">Playlist hinzufügen</span>}
        </button>
      </nav>

      {/* Pinned Apple TV Bottom Profile & Settings Footer */}
      <div className="sidebar-footer">
        <button
          id="nav-settings"
          className="sidebar-profile-btn"
          onClick={() => setActiveModal({ type: 'settings' })}
          title="Einstellungen"
        >
          <span className="sidebar-profile-avatar">
            <User size={15} />
          </span>
          {!sidebarCollapsed && (
            <>
              <div className="sidebar-profile-meta">
                <span className="sidebar-profile-name">Emsny-IpTv</span>
                <span className="sidebar-profile-sub">Einstellungen</span>
              </div>
              <Settings size={15} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
            </>
          )}
        </button>
      </div>
    </aside>
  );
};
