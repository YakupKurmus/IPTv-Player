import React from 'react';
import { Heart } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { CompactEpgPreview, PosterCard } from './MediaCards';

export const FavoritesView: React.FC<{ subTab?: 'all' | 'live' | 'movies' | 'series' }> = ({
  subTab = 'all',
}) => {
  const { channels, movies, series, favorites, setRoute, openMovieDetail, openSeriesDetail } =
    useApp();

  const favChannels = channels.filter((c) => favorites.has(c.id));
  const favMovies = movies.filter((m) => favorites.has(m.id));
  const favSeries = series.filter((s) => favorites.has(s.id));

  const showLive = subTab === 'all' || subTab === 'live';
  const showMovies = subTab === 'all' || subTab === 'movies';
  const showSeries = subTab === 'all' || subTab === 'series';

  const hasAny =
    (showLive && favChannels.length > 0) ||
    (showMovies && favMovies.length > 0) ||
    (showSeries && favSeries.length > 0);

  return (
    <main className="main-content">
      <div className="page-header">
        <h1 className="page-title">Favoriten</h1>
      </div>

      <div className="recordings-tabs">
        {(['all', 'live', 'movies', 'series'] as const).map((tab) => {
          const labels = { all: 'Alle', live: 'Live TV', movies: 'Filme', series: 'Serien' };
          return (
            <button
              key={tab}
              className={`rec-tab-btn ${subTab === tab ? 'active' : ''}`}
              onClick={() => setRoute({ view: 'favorites', subTab: tab })}
            >
              {labels[tab]}
            </button>
          );
        })}
      </div>

      {!hasAny && (
        <div className="empty-state">
          <Heart size={32} />
          <span>Noch keine Favoriten in diesem Bereich gespeichert.</span>
        </div>
      )}

      {showLive && favChannels.length > 0 && (
        <section className="section-block">
          <div className="section-header">
            <h2 className="section-title">Lieblingssender ({favChannels.length})</h2>
          </div>
          <CompactEpgPreview channels={favChannels} maxRows={20} />
        </section>
      )}

      {showMovies && favMovies.length > 0 && (
        <section className="section-block">
          <div className="section-header">
            <h2 className="section-title">Lieblingsfilme ({favMovies.length})</h2>
          </div>
          <div className="poster-grid">
            {favMovies.map((m) => (
              <PosterCard key={m.id} item={m} showPlaylistBadge onClick={() => openMovieDetail(m)} />
            ))}
          </div>
        </section>
      )}

      {showSeries && favSeries.length > 0 && (
        <section className="section-block">
          <div className="section-header">
            <h2 className="section-title">Lieblingsserien ({favSeries.length})</h2>
          </div>
          <div className="poster-grid">
            {favSeries.map((s) => (
              <PosterCard key={s.id} item={s} showPlaylistBadge onClick={() => openSeriesDetail(s)} />
            ))}
          </div>
        </section>
      )}
    </main>
  );
};
