import React, { useMemo, useState } from 'react';
import { Columns2, Search, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { CompactEpgPreview, ContinueWatchingCard, PosterCard } from './MediaCards';

export const StartView: React.FC = () => {
  const {
    channels,
    movies,
    series,
    favorites,
    continueWatching,
    settings,
    setRoute,
    playChannel,
    openMovieDetail,
    openSeriesDetail,
    openMultiView,
  } = useApp();

  const [query, setQuery] = useState('');
  const trimmed = query.trim().toLowerCase();

  const favoriteMovies = useMemo(() => {
    const favs = movies.filter((m) => favorites.has(m.id));
    return favs.length > 0 ? favs : movies.slice(0, 6);
  }, [movies, favorites]);

  const searchResults = useMemo(() => {
    if (!trimmed) return null;
    return {
      channels: channels.filter(
        (c) =>
          c.name.toLowerCase().includes(trimmed) || c.category.toLowerCase().includes(trimmed)
      ),
      movies: movies.filter(
        (m) =>
          m.title.toLowerCase().includes(trimmed) || m.category.toLowerCase().includes(trimmed)
      ),
      series: series.filter(
        (s) =>
          s.title.toLowerCase().includes(trimmed) || s.category.toLowerCase().includes(trimmed)
      ),
    };
  }, [trimmed, channels, movies, series]);

  const handleContinueClick = (itemId: string, itemType: 'live' | 'movie' | 'series') => {
    if (itemType === 'live') {
      const ch = channels.find((c) => c.id === itemId);
      if (ch) playChannel(ch);
    } else if (itemType === 'movie') {
      const mov = movies.find((m) => m.id === itemId);
      if (mov) openMovieDetail(mov);
    } else {
      const ser = series.find((s) => s.id === itemId);
      if (ser) openSeriesDetail(ser);
    }
  };

  const defaultPlaylistId = channels[0]?.playlistId || movies[0]?.playlistId || '';

  return (
    <main className="main-content">
      <div className="page-header">
        <h1 className="page-title">Startseite</h1>
        <div className="header-actions">
          <button
            id="start-multiview-btn"
            className="pill-action-btn"
            onClick={() => openMultiView(channels[0])}
            title="Multi-View starten"
          >
            <Columns2 size={14} />
            <span>Multi-View</span>
          </button>
        </div>
      </div>

      <div className="search-bar-wrap">
        <Search size={15} className="search-bar-icon" />
        <input
          id="start-search-input"
          className="search-input"
          type="text"
          placeholder="Suche"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {query && (
          <button className="search-clear-btn" onClick={() => setQuery('')} aria-label="Suche leeren">
            <X size={12} />
          </button>
        )}
      </div>

      {searchResults ? (
        <div>
          {searchResults.channels.length > 0 && (
            <section className="section-block">
              <div className="section-header">
                <h2 className="section-title">Live TV ({searchResults.channels.length})</h2>
              </div>
              <CompactEpgPreview channels={searchResults.channels} maxRows={10} />
            </section>
          )}
          {searchResults.movies.length > 0 && (
            <section className="section-block">
              <div className="section-header">
                <h2 className="section-title">Filme ({searchResults.movies.length})</h2>
              </div>
              <div className="poster-grid">
                {searchResults.movies.map((m) => (
                  <PosterCard key={m.id} item={m} showPlaylistBadge onClick={() => openMovieDetail(m)} />
                ))}
              </div>
            </section>
          )}
          {searchResults.series.length > 0 && (
            <section className="section-block">
              <div className="section-header">
                <h2 className="section-title">Serien ({searchResults.series.length})</h2>
              </div>
              <div className="poster-grid">
                {searchResults.series.map((s) => (
                  <PosterCard key={s.id} item={s} showPlaylistBadge onClick={() => openSeriesDetail(s)} />
                ))}
              </div>
            </section>
          )}
          {searchResults.channels.length === 0 &&
            searchResults.movies.length === 0 &&
            searchResults.series.length === 0 && (
              <div className="empty-state">
                <Search size={28} />
                <span>Keine Ergebnisse für „{query}“ gefunden.</span>
              </div>
            )}
        </div>
      ) : (
        <>
          {settings.homeSections.continueWatching && continueWatching.length > 0 && (
            <section className="section-block">
              <div className="section-header">
                <h2 className="section-title">Weiterschauen</h2>
              </div>
              <div className="h-scroll-row">
                {continueWatching.map((item) => (
                  <ContinueWatchingCard
                    key={`${item.itemType}-${item.itemId}`}
                    item={item}
                    showPlaylistBadge
                    onClick={() => handleContinueClick(item.itemId, item.itemType)}
                  />
                ))}
              </div>
            </section>
          )}

          {settings.homeSections.epgPreview && channels.length > 0 && (
            <section className="section-block">
              <div className="section-header">
                <h2 className="section-title">TV-Führer</h2>
                <button
                  id="start-epg-all-btn"
                  className="section-link"
                  onClick={() => setRoute({ view: 'epg' })}
                >
                  alles anzeigen
                </button>
              </div>
              <CompactEpgPreview channels={channels} maxRows={5} />
            </section>
          )}

          {settings.homeSections.favoriteMovies && favoriteMovies.length > 0 && (
            <section className="section-block">
              <div className="section-header">
                <h2 className="section-title">Lieblingsfilme</h2>
                <button
                  className="section-link"
                  onClick={() =>
                    defaultPlaylistId
                      ? setRoute({ view: 'playlist-movies', playlistId: defaultPlaylistId })
                      : setRoute({ view: 'favorites', subTab: 'movies' })
                  }
                >
                  alles anzeigen
                </button>
              </div>
              <div className="h-scroll-row">
                {favoriteMovies.map((movie) => (
                  <PosterCard
                    key={movie.id}
                    item={movie}
                    showPlaylistBadge
                    onClick={() => openMovieDetail(movie)}
                  />
                ))}
              </div>
            </section>
          )}

          {settings.homeSections.popularSeries && series.length > 0 && (
            <section className="section-block">
              <div className="section-header">
                <h2 className="section-title">Beliebte Serien</h2>
                <button
                  className="section-link"
                  onClick={() =>
                    defaultPlaylistId
                      ? setRoute({ view: 'playlist-series', playlistId: defaultPlaylistId })
                      : setRoute({ view: 'favorites', subTab: 'series' })
                  }
                >
                  alles anzeigen
                </button>
              </div>
              <div className="h-scroll-row">
                {series.map((s) => (
                  <PosterCard
                    key={s.id}
                    item={s}
                    showPlaylistBadge
                    onClick={() => openSeriesDetail(s)}
                  />
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </main>
  );
};
