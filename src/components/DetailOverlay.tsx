import React, { useMemo, useState } from 'react';
import {
  Download,
  Eye,
  EyeOff,
  Heart,
  Play,
  Star,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { cleanDisplayName } from '../services/parsers';

export const DetailOverlay: React.FC = () => {
  const {
    detailTarget,
    closeDetail,
    favorites,
    watchedIds,
    continueWatching,
    toggleFavorite,
    toggleWatched,
    playMovie,
    playEpisode,
    startDownload,
    getPlaylistName,
    settings,
    showToast,
  } = useApp();

  const [seriesTab, setSeriesTab] = useState<'episodes' | 'details'>('episodes');
  const [selectedSeasonNum, setSelectedSeasonNum] = useState<number | null>(null);

  const seriesData = detailTarget?.type === 'series' ? detailTarget.series : null;
  const movieData = detailTarget?.type === 'movie' ? detailTarget.movie : null;

  const resumeInfo = useMemo(() => {
    if (!detailTarget) return undefined;
    const id = detailTarget.type === 'movie' ? detailTarget.movie.id : detailTarget.series.id;
    return continueWatching.find((w) => w.itemId === id);
  }, [detailTarget, continueWatching]);

  if (!detailTarget) return null;

  if (movieData) {
    const isFav = favorites.has(movieData.id);
    const isWatched = watchedIds.has(movieData.id);
    const title = cleanDisplayName(movieData.title, settings.cleanNames);
    const hasProgress = Boolean(resumeInfo && resumeInfo.progress > 0.03);

    return (
      <div className="detail-overlay" role="dialog" aria-label={title}>
        <div className="detail-backdrop-wrap">
          <img
            className="detail-backdrop-img"
            src={movieData.backdrop || movieData.poster}
            alt=""
          />
          <div className="detail-backdrop-vignette" />
        </div>

        <button className="detail-close-btn" onClick={closeDetail} aria-label="Schließen">
          <X size={18} />
        </button>

        <div className="detail-body">
          <div className="detail-hero">
            <h1 className="detail-hero-title">{title}</h1>
            {movieData.genres && (
              <div className="detail-genres">{movieData.genres.join(' / ')}</div>
            )}
            <div className="detail-meta-strip">
              {movieData.rating !== undefined && (
                <span className="detail-star-pill">
                  <Star size={11} fill="currentColor" />
                  <span>{Math.round(movieData.rating)}</span>
                </span>
              )}
              <span>{movieData.year}</span>
              {movieData.duration && <span>{movieData.duration}</span>}
            </div>
            {movieData.description && <p className="detail-synopsis">{movieData.description}</p>}

            <button
              id="detail-play-movie-btn"
              className="detail-play-pill"
              onClick={() => {
                closeDetail();
                playMovie(movieData, hasProgress);
              }}
            >
              <Play size={15} fill="currentColor" />
              <span>{hasProgress ? 'Weiterschauen' : 'Abspielen'}</span>
            </button>

            <div className="detail-secondary-actions">
              <button
                className={`detail-circle-action ${isFav ? 'active' : ''}`}
                onClick={() => toggleFavorite(movieData.id)}
                title={isFav ? 'Aus Favoriten entfernen' : 'Zu Favoriten hinzufügen'}
              >
                <Heart size={16} fill={isFav ? 'currentColor' : 'none'} />
              </button>
              <button
                className={`detail-circle-action ${isWatched ? 'active' : ''}`}
                onClick={() => toggleWatched(movieData.id)}
                title={isWatched ? 'Als ungesehen markieren' : 'Als gesehen markieren'}
              >
                {isWatched ? <Eye size={16} /> : <EyeOff size={16} />}
              </button>
              <button
                className="detail-circle-action"
                onClick={() =>
                  startDownload({
                    title: movieData.title,
                    subtitle: `${movieData.year} • ${movieData.duration || 'HD'}`,
                    itemType: 'movie',
                    streamUrl: movieData.streamUrl,
                  })
                }
                title="Herunterladen"
              >
                <Download size={16} />
              </button>
              <button
                className="detail-sources-btn"
                onClick={() =>
                  showToast({
                    variant: 'info',
                    message: `Quelle: ${getPlaylistName(movieData.playlistId)}`,
                    subMessage: movieData.streamUrl,
                  })
                }
              >
                Andere Quellen
              </button>
            </div>
          </div>

          <div className="detail-divider" />

          <div className="detail-tabs">
            <button className="detail-tab-pill active">Einzelheiten</button>
          </div>

          {movieData.ratings && (
            <>
              <h3 className="detail-subhead">BEWERTUNGEN</h3>
              <div className="ratings-row">
                {movieData.ratings.tmdb && (
                  <div className="rating-item">
                    <span className="rating-source">TMDB</span>
                    <span className="rating-value">{movieData.ratings.tmdb}</span>
                  </div>
                )}
                {movieData.ratings.critics && (
                  <div className="rating-item">
                    <span className="rating-source">Kritiker</span>
                    <span className="rating-value">{movieData.ratings.critics}</span>
                  </div>
                )}
                {movieData.ratings.audience && (
                  <div className="rating-item">
                    <span className="rating-source">Publikum</span>
                    <span className="rating-value">{movieData.ratings.audience}</span>
                  </div>
                )}
                {movieData.ratings.trakt && (
                  <div className="rating-item">
                    <span className="rating-source">Trakt</span>
                    <span className="rating-value">{movieData.ratings.trakt}</span>
                  </div>
                )}
                {movieData.ratings.imdb && (
                  <div className="rating-item">
                    <span className="rating-source">IMDb</span>
                    <span className="rating-value">{movieData.ratings.imdb}</span>
                  </div>
                )}
                {movieData.ratings.metacritic && (
                  <div className="rating-item">
                    <span className="rating-source">Metacritic</span>
                    <span className="rating-value">{movieData.ratings.metacritic}</span>
                  </div>
                )}
              </div>
            </>
          )}

          {movieData.cast && movieData.cast.length > 0 && (
            <>
              <h3 className="detail-subhead">BESETZUNG</h3>
              <div className="cast-row">
                {movieData.cast.map((actor) => (
                  <div key={actor.name} className="cast-item">
                    <span className="cast-avatar" style={{ background: actor.avatarColor }}>
                      {actor.initials}
                    </span>
                    <div>
                      <div className="cast-name">{actor.name}</div>
                      <div className="cast-role">{actor.character}</div>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  if (seriesData) {
    const isFav = favorites.has(seriesData.id);
    const isWatched = watchedIds.has(seriesData.id);
    const title = cleanDisplayName(seriesData.title, settings.cleanNames);
    const activeSeasonNum =
      selectedSeasonNum ??
      resumeInfo?.seasonNumber ??
      seriesData.seasons[0]?.seasonNumber ??
      1;
    const activeSeason =
      seriesData.seasons.find((s) => s.seasonNumber === activeSeasonNum) ||
      seriesData.seasons[0];

    const resumeEp =
      seriesData.seasons
        .flatMap((s) => s.episodes)
        .find(
          (e) =>
            e.seasonNumber === resumeInfo?.seasonNumber &&
            e.episodeNumber === resumeInfo?.episodeNumber
        ) || activeSeason?.episodes[0];

    return (
      <div className="detail-overlay" role="dialog" aria-label={title}>
        <div className="detail-backdrop-wrap">
          <img
            className="detail-backdrop-img"
            src={seriesData.backdrop || seriesData.poster}
            alt=""
          />
          <div className="detail-backdrop-vignette" />
        </div>

        <button className="detail-close-btn" onClick={closeDetail} aria-label="Schließen">
          <X size={18} />
        </button>

        <div className="detail-body">
          <div className="detail-hero">
            <h1 className="detail-hero-title">{title}</h1>
            {seriesData.genres && (
              <div className="detail-genres">{seriesData.genres.join(' / ')}</div>
            )}
            <div className="detail-meta-strip">
              {seriesData.rating !== undefined && (
                <span className="detail-star-pill">
                  <Star size={11} fill="currentColor" />
                  <span>{Math.round(seriesData.rating)}</span>
                </span>
              )}
              <span>{seriesData.year}</span>
              {seriesData.duration && <span>{seriesData.duration}</span>}
            </div>
            {seriesData.description && <p className="detail-synopsis">{seriesData.description}</p>}

            {resumeEp && (
              <button
                id="detail-play-series-btn"
                className="detail-play-pill"
                onClick={() => {
                  closeDetail();
                  playEpisode(seriesData, resumeEp);
                }}
              >
                <Play size={15} fill="currentColor" />
                <span>
                  Spielen Sie Staffel {resumeEp.seasonNumber}: Folge {resumeEp.episodeNumber}
                </span>
              </button>
            )}

            <div className="detail-secondary-actions">
              <button
                className={`detail-circle-action ${isFav ? 'active' : ''}`}
                onClick={() => toggleFavorite(seriesData.id)}
              >
                <Heart size={16} fill={isFav ? 'currentColor' : 'none'} />
              </button>
              <button
                className={`detail-circle-action ${isWatched ? 'active' : ''}`}
                onClick={() => toggleWatched(seriesData.id)}
              >
                {isWatched ? <Eye size={16} /> : <EyeOff size={16} />}
              </button>
              <button
                className="detail-sources-btn"
                onClick={() =>
                  showToast({
                    variant: 'info',
                    message: `Quelle: ${getPlaylistName(seriesData.playlistId)}`,
                    subMessage: `${seriesData.seasons.length} Staffeln verfügbar`,
                  })
                }
              >
                Andere Quellen
              </button>
            </div>
          </div>

          <div className="detail-divider" />

          <div className="detail-tabs">
            <button
              className={`detail-tab-pill ${seriesTab === 'episodes' ? 'active' : ''}`}
              onClick={() => setSeriesTab('episodes')}
            >
              Folgen
            </button>
            <button
              className={`detail-tab-pill ${seriesTab === 'details' ? 'active' : ''}`}
              onClick={() => setSeriesTab('details')}
            >
              Einzelheiten
            </button>
          </div>

          {seriesTab === 'episodes' ? (
            <div className="episodes-layout">
              <div className="seasons-col">
                {seriesData.seasons.map((season) => (
                  <button
                    key={season.seasonNumber}
                    className={`season-btn ${
                      activeSeason?.seasonNumber === season.seasonNumber ? 'active' : ''
                    }`}
                    onClick={() => setSelectedSeasonNum(season.seasonNumber)}
                  >
                    {season.label}
                  </button>
                ))}
              </div>

              <div className="episodes-col">
                {activeSeason && activeSeason.episodes.length > 0 ? (
                  activeSeason.episodes.map((ep) => (
                    <button
                      key={ep.id}
                      className="episode-row"
                      onClick={() => {
                        closeDetail();
                        playEpisode(seriesData, ep);
                      }}
                    >
                      <div className="episode-thumb">
                        <img src={ep.thumbnail} alt={ep.title} loading="lazy" />
                      </div>
                      <div className="episode-meta">
                        <span className="episode-code">{ep.code}</span>
                        <span className="episode-title">{ep.title}</span>
                        {ep.airDate && <span className="episode-date">{ep.airDate}</span>}
                      </div>
                    </button>
                  ))
                ) : (
                  <div className="empty-state">
                    <span>Episoden werden geladen oder sind noch nicht verfügbar.</span>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div>
              {seriesData.ratings && (
                <>
                  <h3 className="detail-subhead">BEWERTUNGEN</h3>
                  <div className="ratings-row">
                    {Object.entries(seriesData.ratings).map(([k, val]) =>
                      val ? (
                        <div key={k} className="rating-item">
                          <span className="rating-source" style={{ textTransform: 'uppercase' }}>
                            {k}
                          </span>
                          <span className="rating-value">{val}</span>
                        </div>
                      ) : null
                    )}
                  </div>
                </>
              )}
              {seriesData.cast && seriesData.cast.length > 0 && (
                <>
                  <h3 className="detail-subhead">BESETZUNG</h3>
                  <div className="cast-row">
                    {seriesData.cast.map((actor) => (
                      <div key={actor.name} className="cast-item">
                        <span className="cast-avatar" style={{ background: actor.avatarColor }}>
                          {actor.initials}
                        </span>
                        <div>
                          <div className="cast-name">{actor.name}</div>
                          <div className="cast-role">{actor.character}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  return null;
};
