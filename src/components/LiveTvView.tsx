import React, { useMemo, useState } from 'react';
import { ArrowLeft, Columns2, MoreHorizontal, Pencil, RefreshCw, Search, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { CompactEpgPreview, ContinueWatchingCard, PlaylistBadgeIcon } from './MediaCards';
import { DEMO_CATEGORIES, DEMO_PLAYLIST_ID } from '../services/demoData';

export const LiveTvView: React.FC<{ playlistId: string; initialCategory?: string }> = ({
  playlistId,
  initialCategory,
}) => {
  const {
    channels,
    continueWatching,
    settings,
    parentalUnlocked,
    isAdultCategory,
    getPlaylistName,
    getPlaylistColor,
    playChannel,
    setRoute,
    setActiveModal,
    refreshPlaylist,
    openMultiView,
    isSyncing,
  } = useApp();

  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string | null>(initialCategory || null);
  const [menuOpen, setMenuOpen] = useState(false);

  const plName = getPlaylistName(playlistId);
  const plColor = getPlaylistColor(playlistId);

  const plChannels = useMemo(() => {
    let base = channels.filter((c) => c.playlistId === playlistId);
    if (settings.parentalEnabled && settings.parentalLockAdultCategories && !parentalUnlocked) {
      base = base.filter((c) => !isAdultCategory(c.category));
    }
    if (settings.channelSorting === 'name-asc') {
      return [...base].sort((a, b) => a.name.localeCompare(b.name, 'de'));
    }
    if (settings.channelSorting === 'name-desc') {
      return [...base].sort((a, b) => b.name.localeCompare(a.name, 'de'));
    }
    return base;
  }, [
    channels,
    playlistId,
    settings.parentalEnabled,
    settings.parentalLockAdultCategories,
    settings.channelSorting,
    parentalUnlocked,
    isAdultCategory,
  ]);

  const recentLive = useMemo(() => {
    const fromCw = continueWatching.filter(
      (w) => w.itemType === 'live' && w.playlistId === playlistId
    );
    if (fromCw.length > 0) return fromCw;
    return plChannels.slice(0, 6).map((ch) => ({
      itemId: ch.id,
      itemType: 'live' as const,
      playlistId: ch.playlistId,
      title: ch.name,
      subtitle: ch.category,
      logo: ch.logo,
      logoBg: ch.logoBg,
      logoText: ch.logoText,
      logoAccent: ch.logoAccent,
      progress: 0,
      updatedAt: Date.now(),
    }));
  }, [continueWatching, plChannels, playlistId]);

  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    plChannels.forEach((ch) => {
      counts.set(ch.category, (counts.get(ch.category) || 0) + 1);
    });
    if (playlistId === DEMO_PLAYLIST_ID) {
      DEMO_CATEGORIES.forEach((cat) => {
        if (!counts.has(cat)) counts.set(cat, 0);
      });
    }
    return Array.from(counts.entries()).map(([name, count]) => ({ name, count }));
  }, [plChannels, playlistId]);

  const trimmed = query.trim().toLowerCase();

  const filteredChannels = useMemo(() => {
    let list = plChannels;
    if (selectedCategory) {
      list = list.filter((c) => c.category === selectedCategory);
    }
    if (trimmed) {
      list = list.filter(
        (c) =>
          c.name.toLowerCase().includes(trimmed) || c.category.toLowerCase().includes(trimmed)
      );
    }
    return list;
  }, [plChannels, selectedCategory, trimmed]);

  return (
    <main className="main-content">
      <div className="page-header">
        <div className="page-title-row">
          {selectedCategory && (
            <button
              className="circle-btn"
              onClick={() => setSelectedCategory(null)}
              aria-label="Zurück zu Kategorien"
            >
              <ArrowLeft size={16} />
            </button>
          )}
          <PlaylistBadgeIcon color={plColor} size={24} />
          <h1 className="page-title">{selectedCategory || plName}</h1>
        </div>

        <div className="header-actions">
          <button
            className="circle-btn"
            onClick={() => setMenuOpen((o) => !o)}
            aria-label="Playlist-Optionen"
          >
            <MoreHorizontal size={18} />
          </button>
          {menuOpen && (
            <div className="player-popover" style={{ top: 40, right: 0 }}>
              <button
                className="dropdown-item"
                onClick={() => {
                  setMenuOpen(false);
                  setActiveModal({ type: 'settings', page: 'playlist-detail', playlistId });
                }}
              >
                <Pencil size={14} />
                <span>Playlist bearbeiten</span>
              </button>
              <button
                className="dropdown-item"
                onClick={() => {
                  setMenuOpen(false);
                  void refreshPlaylist(playlistId);
                }}
              >
                <RefreshCw size={14} className={isSyncing ? 'spin' : ''} />
                <span>Playlist aktualisieren</span>
              </button>
              <button
                className="dropdown-item"
                onClick={() => {
                  setMenuOpen(false);
                  openMultiView(plChannels[0]);
                }}
              >
                <Columns2 size={14} />
                <span>Multi-View öffnen</span>
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="search-bar-wrap">
        <Search size={15} className="search-bar-icon" />
        <input
          id="livetv-search-input"
          className="search-input"
          type="text"
          placeholder="Suche"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {query && (
          <button className="search-clear-btn" onClick={() => setQuery('')}>
            <X size={12} />
          </button>
        )}
      </div>

      {selectedCategory || trimmed ? (
        <section className="section-block">
          <div className="section-header">
            <h2 className="section-title">
              {selectedCategory ? `${selectedCategory} (${filteredChannels.length})` : `Suchergebnisse (${filteredChannels.length})`}
            </h2>
            {selectedCategory && (
              <button
                className="section-link"
                onClick={() => setRoute({ view: 'epg', category: selectedCategory })}
              >
                Im TV-Programmführer öffnen
              </button>
            )}
          </div>
          {filteredChannels.length > 0 ? (
            <CompactEpgPreview channels={filteredChannels} maxRows={80} />
          ) : (
            <div className="empty-state">
              <span>Keine Sender in dieser Kategorie vorhanden.</span>
            </div>
          )}
        </section>
      ) : plChannels.length === 0 ? (
        <div className="empty-state" style={{ paddingTop: 64 }}>
          <RefreshCw size={30} />
          <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)' }}>
            {isSyncing
              ? `Playlist „${plName}“ wird vom Server geladen...`
              : `Noch keine Sender für „${plName}“ geladen`}
          </div>
          <div style={{ fontSize: 12.5, maxWidth: 440, lineHeight: 1.5 }}>
            {isSyncing
              ? 'Große IPTV-Listen können einige Sekunden dauern.'
              : 'Prüfe Server-URL, Benutzername/Passwort oder synchronisiere die Wiedergabeliste erneut.'}
          </div>
          {!isSyncing && (
            <div style={{ display: 'flex', gap: 10, marginTop: 8 }}>
              <button
                className="pill-action-btn"
                style={{ background: 'var(--accent-red)', color: '#fff' }}
                onClick={() => void refreshPlaylist(playlistId)}
              >
                <RefreshCw size={14} />
                <span>Jetzt synchronisieren</span>
              </button>
              <button
                className="pill-action-btn"
                onClick={() =>
                  setActiveModal({ type: 'settings', page: 'playlist-detail', playlistId })
                }
              >
                <Pencil size={14} />
                <span>Playlist bearbeiten</span>
              </button>
            </div>
          )}
        </div>
      ) : (
        <>
          <section className="section-block">
            <div className="section-header">
              <h2 className="section-title">Weiterschauen</h2>
            </div>
            <div className="h-scroll-row">
              {recentLive.map((item) => {
                const ch = plChannels.find((c) => c.id === item.itemId);
                return (
                  <ContinueWatchingCard
                    key={item.itemId}
                    item={item}
                    showPlaylistBadge={false}
                    onClick={() => ch && playChannel(ch)}
                  />
                );
              })}
            </div>
          </section>

          <section className="section-block">
            <div className="section-header">
              <h2 className="section-title">TV-Führer</h2>
              <button
                className="section-link"
                onClick={() => setRoute({ view: 'epg' })}
              >
                alles anzeigen
              </button>
            </div>
            <CompactEpgPreview channels={plChannels} maxRows={4} />
          </section>

          <section className="section-block">
            <div className="section-header">
              <h2 className="section-title">Kategorien</h2>
            </div>
            <div className="categories-grid">
              {categories.map((cat) => (
                <button
                  key={cat.name}
                  className="category-tile"
                  onClick={() => {
                    if (cat.count > 0) {
                      setSelectedCategory(cat.name);
                    } else {
                      setRoute({ view: 'epg', category: cat.name });
                    }
                  }}
                >
                  <span className="category-tile-name">{cat.name}</span>
                  {cat.count > 0 && (
                    <span className="category-tile-count">{cat.count} Sender</span>
                  )}
                </button>
              ))}
            </div>
          </section>
        </>
      )}
    </main>
  );
};
