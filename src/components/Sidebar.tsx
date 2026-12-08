import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  CircleDot,
  Download,
  Film,
  Heart,
  Home,
  PanelLeft,
  Plus,
  Radio,
  Settings,
  Sun,
  Tv,
  CalendarRange,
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
      initial[p.id] = settings.expandSectionsByDefault;
    });
    return initial;
  });

  const [favoritesExpanded, setFavoritesExpanded] = useState(false);

  const togglePlaylistExpand = (id: string) => {
    setExpandedPlaylists((prev) => ({
      ...prev,
      [id]: prev[id] === undefined ? !settings.expandSectionsByDefault : !prev[id],
    }));
  };

  const isExpanded = (id: string) =>
    expandedPlaylists[id] === undefined ? settings.expandSectionsByDefault : expandedPlaylists[id];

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
            <span className="brand-badge-dot" />
            <span>Emsny-IpTv</span>
          </button>
        )}
        <button
          id="sidebar-toggle-btn"
          className="icon-btn"
          onClick={() => setSidebarCollapsed((c) => !c)}
          title={sidebarCollapsed ? 'Seitenleiste erweitern' : 'Seitenleiste einklappen'}
          aria-label="Seitenleiste umschalten"
        >
          <PanelLeft size={18} />
        </button>
      </div>

      <nav className="sidebar-nav">
        <button
          id="nav-start"
          className={`nav-item ${route.view === 'start' ? 'active' : ''}`}
          onClick={() => setRoute({ view: 'start' })}
          title="Start"
        >
          <Home size={17} />
          {!sidebarCollapsed && <span className="nav-label">Start</span>}
        </button>

        <div className="nav-divider" />

        {settings.showFavoritesInSidebar && (
          <div>
            <button
              id="nav-favorites"
              className={`nav-item ${route.view === 'favorites' ? 'active' : ''}`}
              onClick={() => {
                setRoute({ view: 'favorites', subTab: 'all' });
                if (!sidebarCollapsed) setFavoritesExpanded((v) => !v);
              }}
              title="Favoriten"
            >
              <Heart size={17} />
              {!sidebarCollapsed && (
                <>
                  <span className="nav-label">Favoriten</span>
                  <span className="nav-chevron">
                    {favoritesExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                  </span>
                </>
              )}
            </button>

            {!sidebarCollapsed && favoritesExpanded && (
              <div>
                <button
                  className={`nav-item sub-item ${
                    route.view === 'favorites' && route.subTab === 'live' ? 'active' : ''
                  }`}
                  onClick={() => setRoute({ view: 'favorites', subTab: 'live' })}
                >
                  <Radio size={14} />
                  <span className="nav-label">Live TV</span>
                </button>
                <button
                  className={`nav-item sub-item ${
                    route.view === 'favorites' && route.subTab === 'series' ? 'active' : ''
                  }`}
                  onClick={() => setRoute({ view: 'favorites', subTab: 'series' })}
                >
                  <Tv size={14} />
                  <span className="nav-label">Serien</span>
                </button>
                <button
                  className={`nav-item sub-item ${
                    route.view === 'favorites' && route.subTab === 'movies' ? 'active' : ''
                  }`}
                  onClick={() => setRoute({ view: 'favorites', subTab: 'movies' })}
                >
                  <Film size={14} />
                  <span className="nav-label">Filme</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Playlists with expandable Live TV / Serien / Filme */}
        {playlists.map((pl) => {
          const open = isExpanded(pl.id);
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
                    togglePlaylistExpand(pl.id);
                  }
                }}
                title={pl.name}
              >
                <span className="playlist-avatar" style={{ background: pl.color }}>
                  <Sun size={12} />
                </span>
                {!sidebarCollapsed && (
                  <>
                    <span className="nav-label" style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                      {pl.name}
                    </span>
                    <span className="nav-chevron">
                      {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                    </span>
                  </>
                )}
              </button>

              {!sidebarCollapsed && open && (
                <div>
                  <button
                    id={`nav-live-${pl.id}`}
                    className={`nav-item sub-item ${
                      route.view === 'playlist-live' && route.playlistId === pl.id ? 'active' : ''
                    }`}
                    onClick={() => setRoute({ view: 'playlist-live', playlistId: pl.id })}
                  >
                    <Radio size={15} />
                    <span className="nav-label">Live TV</span>
                  </button>
                  <button
                    id={`nav-series-${pl.id}`}
                    className={`nav-item sub-item ${
                      route.view === 'playlist-series' && route.playlistId === pl.id ? 'active' : ''
                    }`}
                    onClick={() => setRoute({ view: 'playlist-series', playlistId: pl.id })}
                  >
                    <Tv size={15} />
                    <span className="nav-label">Serien</span>
                  </button>
                  <button
                    id={`nav-movies-${pl.id}`}
                    className={`nav-item sub-item ${
                      route.view === 'playlist-movies' && route.playlistId === pl.id ? 'active' : ''
                    }`}
                    onClick={() => setRoute({ view: 'playlist-movies', playlistId: pl.id })}
                  >
                    <Film size={15} />
                    <span className="nav-label">Filme</span>
                  </button>
                </div>
              )}
            </div>
          );
        })}

        <div className="nav-divider" />

        <button
          id="nav-epg"
          className={`nav-item ${route.view === 'epg' ? 'active' : ''}`}
          onClick={() => setRoute({ view: 'epg' })}
          title="TV-Programmführer"
        >
          <CalendarRange size={17} />
          {!sidebarCollapsed && <span className="nav-label">TV-Programmführer</span>}
        </button>

        <button
          id="nav-downloads"
          className="nav-item"
          onClick={() => setActiveModal({ type: 'downloads' })}
          title="Downloads"
        >
          <Download size={17} />
          {!sidebarCollapsed && <span className="nav-label">Downloads</span>}
        </button>

        <button
          id="nav-recordings"
          className={`nav-item ${route.view === 'recordings' ? 'active' : ''}`}
          onClick={() => setRoute({ view: 'recordings' })}
          title="Aufnahmen"
        >
          <CircleDot size={17} />
          {!sidebarCollapsed && <span className="nav-label">Aufnahmen</span>}
        </button>

        <button
          id="nav-settings"
          className="nav-item"
          onClick={() => setActiveModal({ type: 'settings' })}
          title="Einstellungen"
        >
          <Settings size={17} />
          {!sidebarCollapsed && <span className="nav-label">Einstellungen</span>}
        </button>

        <div className="nav-divider" />

        <button
          id="nav-add-playlist"
          className="nav-item nav-add-btn"
          onClick={() => setActiveModal({ type: 'add-playlist' })}
          title="Playlist hinzufügen"
        >
          <span className="nav-add-icon">
            <Plus size={13} />
          </span>
          {!sidebarCollapsed && <span className="nav-label">Playlist hinzufügen</span>}
        </button>
      </nav>
    </aside>
  );
};
