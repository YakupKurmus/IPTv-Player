import React, { useMemo, useState } from 'react';
import { ArrowLeft, MoreHorizontal, Pencil, RefreshCw, Search, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ContinueWatchingCard, PlaylistBadgeIcon, PosterCard } from './MediaCards';

export const MoviesView: React.FC<{ playlistId: string }> = ({ playlistId }) => {
  const {
    movies,
    favorites,
    continueWatching,
    getPlaylistName,
    getPlaylistColor,
    openMovieDetail,
    setActiveModal,
    refreshPlaylist,
  } = useApp();

  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  const plName = getPlaylistName(playlistId);
  const plColor = getPlaylistColor(playlistId);

  const plMovies = useMemo(
    () => movies.filter((m) => m.playlistId === playlistId),
    [movies, playlistId]
  );

  const cwMovies = useMemo(
    () => continueWatching.filter((w) => w.itemType === 'movie' && w.playlistId === playlistId),
    [continueWatching, playlistId]
  );

  const favMovies = useMemo(
    () => plMovies.filter((m) => favorites.has(m.id)),
    [plMovies, favorites]
  );

  const recentlyAdded = useMemo(
    () => [...plMovies].sort((a, b) => b.addedAt - a.addedAt),
    [plMovies]
  );

  const byCategory = useMemo(() => {
    const map = new Map<string, typeof plMovies>();
    plMovies.forEach((m) => {
      const arr = map.get(m.category) || [];
      arr.push(m);
      map.set(m.category, arr);
    });
    return Array.from(map.entries());
  }, [plMovies]);

  const trimmed = query.trim().toLowerCase();
  const filtered = useMemo(() => {
    if (selectedCategory === '__recent__') return recentlyAdded;
    let list = plMovies;
    if (selectedCategory) list = list.filter((m) => m.category === selectedCategory);
    if (trimmed) {
      list = list.filter(
        (m) => m.title.toLowerCase().includes(trimmed) || m.category.toLowerCase().includes(trimmed)
      );
    }
    return list;
  }, [plMovies, recentlyAdded, selectedCategory, trimmed]);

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
          id="movies-search-input"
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
            {filtered.map((m) => (
              <PosterCard key={m.id} item={m} onClick={() => openMovieDetail(m)} />
            ))}
          </div>
          {filtered.length === 0 && (
            <div className="empty-state">
              <span>Keine Filme gefunden.</span>
            </div>
          )}
        </section>
      ) : (
        <>
          {cwMovies.length > 0 && (
            <section className="section-block">
              <div className="section-header">
                <h2 className="section-title">Weiterschauen</h2>
              </div>
              <div className="h-scroll-row">
                {cwMovies.map((item) => {
                  const mov = plMovies.find((m) => m.id === item.itemId);
                  return (
                    <ContinueWatchingCard
                      key={item.itemId}
                      item={item}
                      showPlaylistBadge={false}
                      onClick={() => mov && openMovieDetail(mov)}
                    />
                  );
                })}
              </div>
            </section>
          )}

          {favMovies.length > 0 && (
            <section className="section-block">
              <div className="section-header">
                <h2 className="section-title">Favoriten</h2>
              </div>
              <div className="h-scroll-row">
                {favMovies.map((m) => (
                  <PosterCard
                    key={m.id}
                    item={m}
                    showRatingBadge={false}
                    onClick={() => openMovieDetail(m)}
                  />
                ))}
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
              {recentlyAdded.map((m) => (
                <PosterCard key={m.id} item={m} onClick={() => openMovieDetail(m)} />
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
                {list.map((m) => (
                  <PosterCard key={m.id} item={m} onClick={() => openMovieDetail(m)} />
                ))}
              </div>
            </section>
          ))}
        </>
      )}
    </main>
  );
};
