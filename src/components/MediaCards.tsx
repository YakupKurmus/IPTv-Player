import React from 'react';
import { Heart, Play, Sun } from 'lucide-react';
import type { LiveChannel, MovieItem, SeriesItem, WatchProgress } from '../types/iptv';
import { useApp } from '../context/AppContext';
import { cleanDisplayName } from '../services/parsers';

export const PlaylistBadgeIcon: React.FC<{ color: string; size?: number }> = ({
  color,
  size = 20,
}) => (
  <span
    className="playlist-avatar-sm"
    style={{ background: color, width: size, height: size }}
    aria-hidden="true"
  >
    <Sun size={Math.round(size * 0.56)} />
  </span>
);

export const ChannelLogoTile: React.FC<{
  channel: LiveChannel;
  onClick?: () => void;
}> = ({ channel, onClick }) => (
  <button
    className="epg-channel-pill"
    style={{
      background: channel.logoBg || '#25252b',
      color: channel.logoAccent || '#ffffff',
    }}
    onClick={onClick}
    title={channel.name}
  >
    {channel.logo ? (
      <img src={channel.logo} alt={channel.name} loading="lazy" />
    ) : (
      <span className="epg-channel-pill-text">{channel.logoText || channel.name.slice(0, 6)}</span>
    )}
  </button>
);

export const ContinueWatchingCard: React.FC<{
  item: WatchProgress;
  showPlaylistBadge?: boolean;
  onClick: () => void;
}> = ({ item, showPlaylistBadge = true, onClick }) => {
  const { favorites, getPlaylistColor, settings } = useApp();
  const isFav = favorites.has(item.itemId);
  const plColor = getPlaylistColor(item.playlistId);

  return (
    <button className="cw-card" onClick={onClick}>
      <div
        className="cw-thumb"
        style={
          !item.thumbnail
            ? {
                background: item.logoBg || '#242429',
                color: item.logoAccent || '#ffffff',
              }
            : undefined
        }
      >
        {item.thumbnail ? (
          <img className="cw-cover" src={item.thumbnail} alt={item.title} loading="lazy" />
        ) : item.logo ? (
          <img className="cw-logo-img" src={item.logo} alt={item.title} loading="lazy" />
        ) : (
          <span className="cw-logo-wordmark">{item.logoText || item.title}</span>
        )}

        <div className="cw-play-hover">
          <span className="cw-play-circle">
            <Play size={18} fill="currentColor" />
          </span>
        </div>

        <div className="cw-top-badges">
          {showPlaylistBadge && <PlaylistBadgeIcon color={plColor} size={20} />}
          {isFav && (
            <span className="cw-fav-badge">
              <Heart size={11} fill="currentColor" />
            </span>
          )}
        </div>

        {item.progress > 0.01 && (
          <div className="cw-progress-track">
            <div
              className="cw-progress-fill"
              style={{ width: `${Math.min(100, Math.round(item.progress * 100))}%` }}
            />
          </div>
        )}
      </div>

      <span className="card-meta-title">
        {cleanDisplayName(item.title, settings.cleanNames)}
      </span>
      <span className="card-meta-sub">{item.subtitle}</span>
    </button>
  );
};

export const PosterCard: React.FC<{
  item: MovieItem | SeriesItem;
  showPlaylistBadge?: boolean;
  showRatingBadge?: boolean;
  onClick: () => void;
}> = ({ item, showPlaylistBadge = false, showRatingBadge = true, onClick }) => {
  const { getPlaylistColor, settings } = useApp();
  const [imgFailed, setImgFailed] = React.useState(false);
  const plColor = getPlaylistColor(item.playlistId);
  const displayTitle = cleanDisplayName(item.title, settings.cleanNames);

  return (
    <button className="poster-card" onClick={onClick}>
      <div className="poster-frame">
        {item.poster && !imgFailed ? (
          <img
            src={item.poster}
            alt={displayTitle}
            loading="lazy"
            onError={() => setImgFailed(true)}
          />
        ) : (
          <div
            style={{
              width: '100%',
              height: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 12,
              textAlign: 'center',
              fontSize: 12,
              fontWeight: 700,
              color: '#cbd5e1',
              background: 'linear-gradient(155deg, #223047 0%, #141b27 100%)',
            }}
          >
            {displayTitle}
          </div>
        )}
        {showPlaylistBadge && (
          <span className="poster-pl-badge">
            <PlaylistBadgeIcon color={plColor} size={20} />
          </span>
        )}
        {!showPlaylistBadge && showRatingBadge && item.rating !== undefined && (
          <span className="poster-rating-pill">{item.rating.toFixed(1)}</span>
        )}
      </div>
      <span className="poster-title">{displayTitle}</span>
    </button>
  );
};

function formatClock(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export const CompactEpgPreview: React.FC<{
  channels: LiveChannel[];
  maxRows?: number;
}> = ({ channels, maxRows = 5 }) => {
  const { getChannelPrograms, playChannel, settings } = useApp();
  const list = channels.slice(0, maxRows);
  const now = Date.now();

  return (
    <div className="epg-preview-list">
      {list.map((ch) => {
        const progs = getChannelPrograms(ch).filter((p) => p.end > now - 30 * 60000).slice(0, 3);
        const displayName = cleanDisplayName(ch.name, settings.cleanNames);

        return (
          <div className="epg-row" key={ch.id}>
            <ChannelLogoTile channel={ch} onClick={() => playChannel(ch)} />
            <div className="epg-blocks-strip">
              {progs.length > 0 ? (
                progs.map((p, idx) => {
                  const colorClass =
                    settings.epgStyle === 'colorful'
                      ? `epg-color-${p.colorVariant || 'neutral'}`
                      : 'epg-color-neutral';
                  return (
                    <button
                      key={p.id}
                      className={`epg-block ${colorClass}`}
                      style={{ flex: idx === 0 ? 1.45 : 1 }}
                      onClick={() => playChannel(ch)}
                    >
                      <span className="epg-block-meta">
                        {idx === 0 && (
                          <>
                            <span style={{ fontWeight: 600 }}>{displayName}</span>
                            {ch.quality && <span className="quality-mini-badge">{ch.quality}</span>}
                          </>
                        )}
                        <span>{formatClock(p.start)}</span>
                      </span>
                      <span className="epg-block-title">{p.title}</span>
                    </button>
                  );
                })
              ) : (
                <>
                  <button
                    className="epg-block epg-color-neutral"
                    style={{ flex: 1.35 }}
                    onClick={() => playChannel(ch)}
                  >
                    <span className="epg-block-meta">
                      <span style={{ fontWeight: 600 }}>{displayName}</span>
                      {ch.quality && <span className="quality-mini-badge">{ch.quality}</span>}
                      <span>{formatClock(now)}</span>
                    </span>
                    <span className="epg-block-title">Daten nicht verfügbar</span>
                  </button>
                  <button className="epg-block epg-color-neutral" onClick={() => playChannel(ch)}>
                    <span className="epg-block-meta">{formatClock(now + 2 * 3600 * 1000)}</span>
                    <span className="epg-block-title">Daten nicht verfügbar</span>
                  </button>
                  <button className="epg-block epg-color-neutral" onClick={() => playChannel(ch)}>
                    <span className="epg-block-meta">{formatClock(now + 4 * 3600 * 1000)}</span>
                    <span className="epg-block-title">Daten nicht verfügbar</span>
                  </button>
                </>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};
