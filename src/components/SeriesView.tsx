import React, { useMemo, useState } from 'react';
import { ArrowLeft, MoreHorizontal, Pencil, RefreshCw, Search, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ContinueWatchingCard, PlaylistBadgeIcon, PosterCard } from './MediaCards';

export const SeriesView: React.FC<{ playlistId: string }> = ({ playlistId }) => {
  const {
    series,
    continueWatching,
    getPlaylistName,
    getPlaylistColor,
    openSeriesDetail,
    setActiveModal,
    refreshPlaylist,
  } = useApp();

  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  const plName = getPlaylistName(playlistId);
  const plColor = getPlaylistColor(playlistId);

  const plSeries = useMemo(
    () => series.filter((s) => s.playlistId === playlistId),
    [series, playlistId]
  );

  const cwSeries = useMemo(
    () => continueWatching.filter((w) => w.itemType === 'series' && w.playlistId === playlistId),
    [continueWatching, playlistId]
  );

  const recentlyAdded = useMemo(
    () => [...plSeries].sort((a, b) => b.addedAt - a.addedAt),
    [plSeries]
  );

  const byCategory = useMemo(() => {
    const map = new Map<string, typeof plSeries>();
    plSeries.forEach((s) => {
      const arr = map.get(s.category) || [];
      arr.push(s);
      map.set(s.category, arr);
    });
    return Array.from(map.entries());
  }, [plSeries]);

  const trimmed = query.trim().toLowerCase();
  const filtered = useMemo(() => {
    if (selectedCategory === '__recent__') return recentlyAdded;
    let list = plSeries;
    if (selectedCategory) list = list.filter((s) => s.category === selectedCategory);
    if (trimmed) {
      list = list.filter(
        (s) => s.title.toLowerCase().includes(trimmed) || s.category.toLowerCase().includes(trimmed)
      );
    }
    return list;
  }, [plSeries, recentlyAdded, selectedCategory, trimmed]);

  return (
    <main className="main-content">
      <div className="page-header">
        <div className="page-title-row">
          {selectedCategory && (
            <button className="circle-btn" onClick={() => setSelectedCategory(null)}>
              <ArrowLeft size={16} />
            </button>
          )}
          <PlaylistBadgeIcon color={plColor} size={24} />
          <h1 className="page-title">
            {selectedCategory === '__recent__'
              ? 'Kürzlich hinzugefügt'
              : selectedCategory || plName}
          </h1>
        </div>

        <div className="header-actions">
          <button className="circle-btn" onClick={() => setMenuOpen((v) => !v)}>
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
                <RefreshCw size={14} />
                <span>Playlist aktualisieren</span>
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="search-bar-wrap">
        <Search size={15} className="search-bar-icon" />
        <input
          id="series-search-input"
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
          <div className="poster-grid">
            {filtered.map((s) => (
              <PosterCard key={s.id} item={s} onClick={() => openSeriesDetail(s)} />
            ))}
          </div>
          {filtered.length === 0 && (
            <div className="empty-state">
              <span>Keine Serien gefunden.</span>
            </div>
          )}
        </section>
      ) : (
        <>
          {cwSeries.length > 0 && (
            <section className="section-block">
              <div className="section-header">
                <h2 className="section-title">Weiterschauen</h2>
              </div>
              <div className="h-scroll-row">
                {cwSeries.map((item) => {
                  const ser = plSeries.find((s) => s.id === item.itemId);
                  return (
                    <ContinueWatchingCard
                      key={item.itemId}
                      item={item}
                      showPlaylistBadge={false}
                      onClick={() => ser && openSeriesDetail(ser)}
                    />
                  );
                })}
              </div>
            </section>
          )}

          <section className="section-block">
            <div className="section-header">
              <h2 className="section-title">Kürzlich hinzugefügt</h2>
              <button
                className="section-link"
                onClick={() => setSelectedCategory('__recent__')}
              >
                alles anzeigen
              </button>
            </div>
            <div className="h-scroll-row">
              {recentlyAdded.map((s) => (
                <PosterCard key={s.id} item={s} onClick={() => openSeriesDetail(s)} />
              ))}
            </div>
          </section>

          {byCategory.map(([cat, list]) => (
            <section className="section-block" key={cat}>
              <div className="section-header">
                <h2 className="section-title">{cat}</h2>
                <button className="section-link" onClick={() => setSelectedCategory(cat)}>
                  alles anzeigen
                </button>
              </div>
              <div className="h-scroll-row">
                {list.map((s) => (
                  <PosterCard key={s.id} item={s} onClick={() => openSeriesDetail(s)} />
                ))}
              </div>
            </section>
          ))}
        </>
      )}
    </main>
  );
};
