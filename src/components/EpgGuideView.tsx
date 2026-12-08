import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  LayoutGrid,
  List,
  MoreHorizontal,
  Palette,
  RefreshCw,
  Search,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ChannelLogoTile } from './MediaCards';
import { cleanDisplayName } from '../services/parsers';

const PIXELS_PER_HOUR = 260;
const TIMELINE_HOURS = 5;

function formatHHMM(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export const EpgGuideView: React.FC<{ initialCategory?: string }> = ({ initialCategory }) => {
  const {
    channels,
    favorites,
    continueWatching,
    settings,
    updateSettings,
    getChannelPrograms,
    getCurrentProgram,
    playChannel,
    setRoute,
    refreshAllEpg,
  } = useApp();

  const categories = useMemo(() => {
    const set = new Set<string>();
    channels.forEach((c) => set.add(c.category));
    return Array.from(set);
  }, [channels]);

  const [selectedFilter, setSelectedFilter] = useState<string>(
    initialCategory || categories[0] || '__all__'
  );
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [query, setQuery] = useState('');

  const now = Date.now();
  const timelineStart = useMemo(() => {
    const d = new Date(now);
    d.setMinutes(d.getMinutes() >= 30 ? 0 : 0, 0, 0);
    return d.getTime() - 30 * 60 * 1000;
  }, [now]);

  const timelineEnd = timelineStart + TIMELINE_HOURS * 3600 * 1000;
  const totalWidthPx = TIMELINE_HOURS * PIXELS_PER_HOUR;
  const nowOffsetPx = Math.max(
    0,
    Math.min(totalWidthPx, ((now - timelineStart) / (3600 * 1000)) * PIXELS_PER_HOUR)
  );

  const halfHourMarks = useMemo(() => {
    const marks: number[] = [];
    for (let i = 0; i <= TIMELINE_HOURS * 2; i++) {
      marks.push(timelineStart + i * 30 * 60 * 1000);
    }
    return marks;
  }, [timelineStart]);

  const displayedChannels = useMemo(() => {
    let base = channels;
    if (selectedFilter === '__recent__') {
      const recentIds = new Set(
        continueWatching.filter((w) => w.itemType === 'live').map((w) => w.itemId)
      );
      base = channels.filter((c) => recentIds.has(c.id));
    } else if (selectedFilter === '__favorites__') {
      base = channels.filter((c) => favorites.has(c.id));
    } else if (selectedFilter !== '__all__') {
      base = channels.filter((c) => c.category === selectedFilter);
    }

    const q = query.trim().toLowerCase();
    if (!q) return base;
    return base.filter((ch) => {
      if (ch.name.toLowerCase().includes(q)) return true;
      return getChannelPrograms(ch).some((p) => p.title.toLowerCase().includes(q));
    });
  }, [channels, selectedFilter, continueWatching, favorites, query, getChannelPrograms]);

  const currentFilterLabel =
    selectedFilter === '__recent__'
      ? 'Kürzlich gesehen'
      : selectedFilter === '__favorites__'
      ? 'Favoriten'
      : selectedFilter === '__all__'
      ? 'Alle Sender'
      : selectedFilter;

  return (
    <main className="main-content" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      <div className="epg-full-wrap">
        <div className="epg-toolbar">
          <button
            className="circle-btn"
            onClick={() => setRoute({ view: 'start' })}
            aria-label="Zurück"
          >
            <ArrowLeft size={16} />
          </button>

          <button
            id="epg-category-dropdown-btn"
            className="epg-cat-trigger"
            onClick={() => {
              setDropdownOpen((o) => !o);
              setMoreMenuOpen(false);
            }}
          >
            <span>{currentFilterLabel}</span>
            <ChevronDown size={14} />
          </button>

          {dropdownOpen && (
            <div className="epg-cat-dropdown" role="menu">
              <button
                className="dropdown-item"
                onClick={() => {
                  setSelectedFilter('__recent__');
                  setDropdownOpen(false);
                }}
              >
                <span style={{ width: 16 }}>
                  {selectedFilter === '__recent__' && <Check size={14} />}
                </span>
                <span>Kürzlich gesehen</span>
              </button>
              <button
                className="dropdown-item"
                onClick={() => {
                  setSelectedFilter('__favorites__');
                  setDropdownOpen(false);
                }}
              >
                <span style={{ width: 16 }}>
                  {selectedFilter === '__favorites__' && <Check size={14} />}
                </span>
                <span>Favoriten</span>
              </button>
              <button
                className="dropdown-item"
                onClick={() => {
                  setSelectedFilter('__all__');
                  setDropdownOpen(false);
                }}
              >
                <span style={{ width: 16 }}>
                  {selectedFilter === '__all__' && <Check size={14} />}
                </span>
                <span>Alle Sender</span>
              </button>

              <div className="nav-divider" />
              <div className="dropdown-section-label">Kategorien</div>

              {categories.map((cat) => (
                <button
                  key={cat}
                  className="dropdown-item"
                  onClick={() => {
                    setSelectedFilter(cat);
                    setDropdownOpen(false);
                  }}
                >
                  <span style={{ width: 16 }}>
                    {selectedFilter === cat && <Check size={14} />}
                  </span>
                  <span>{cat}</span>
                </button>
              ))}
            </div>
          )}

          <div className="header-actions">
            <button
              className="circle-btn"
              onClick={() => {
                setMoreMenuOpen((o) => !o);
                setDropdownOpen(false);
              }}
              aria-label="EPG-Optionen"
            >
              <MoreHorizontal size={17} />
            </button>

            {moreMenuOpen && (
              <div className="player-popover" style={{ top: 40, right: 225 }}>
                <button
                  className="dropdown-item"
                  onClick={() => {
                    updateSettings({
                      epgStyle: settings.epgStyle === 'colorful' ? 'grayscale' : 'colorful',
                    });
                    setMoreMenuOpen(false);
                  }}
                >
                  <Palette size={14} />
                  <span>
                    Stil: {settings.epgStyle === 'colorful' ? 'Graustufen' : 'Farbenfroh'}
                  </span>
                </button>
                <button
                  className="dropdown-item"
                  onClick={() => {
                    updateSettings({
                      epgLayout: settings.epgLayout === 'list' ? 'grid' : 'list',
                    });
                    setMoreMenuOpen(false);
                  }}
                >
                  {settings.epgLayout === 'list' ? <LayoutGrid size={14} /> : <List size={14} />}
                  <span>Layout: {settings.epgLayout === 'list' ? 'Gitter' : 'Liste'}</span>
                </button>
                <button
                  className="dropdown-item"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    void refreshAllEpg();
                  }}
                >
                  <RefreshCw size={14} />
                  <span>EPG aktualisieren</span>
                </button>
              </div>
            )}

            <div style={{ position: 'relative' }}>
              <Search
                size={14}
                style={{
                  position: 'absolute',
                  left: 11,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--text-muted)',
                  pointerEvents: 'none',
                }}
              />
              <input
                id="epg-search-input"
                className="epg-search-pill"
                type="text"
                placeholder="Suche nach Programm..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
          </div>
        </div>

        {settings.epgLayout === 'grid' ? (
          <div className="epg-timeline-scroll">
            <div className="epg-grid-cards">
              {displayedChannels.map((ch) => {
                const prog = getCurrentProgram(ch);
                return (
                  <button key={ch.id} className="epg-grid-card" onClick={() => playChannel(ch)}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <ChannelLogoTile channel={ch} />
                      <div style={{ minWidth: 0 }}>
                        <div className="card-meta-title">
                          {cleanDisplayName(ch.name, settings.cleanNames)}
                        </div>
                        <div className="card-meta-sub">{ch.category}</div>
                      </div>
                    </div>
                    <div style={{ fontSize: 12.5, fontWeight: 600 }}>
                      {prog ? prog.title : 'Daten nicht verfügbar'}
                    </div>
                    {prog && (
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                        {formatHHMM(prog.start)} – {formatHHMM(prog.end)}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="epg-timeline-scroll">
            <div className="epg-timeline-canvas" style={{ width: totalWidthPx + 88 }}>
              <div className="epg-time-axis">
                <div className="epg-time-axis-left">
                  <span>Heute</span>
                  <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    {String(new Date().getDate()).padStart(2, '0')}
                  </span>
                </div>
                <div style={{ position: 'relative', flex: 1, height: '100%' }}>
                  {halfHourMarks.map((ts, idx) => (
                    <span
                      key={ts}
                      className="epg-time-slot-label"
                      style={{
                        position: 'absolute',
                        left: idx * (PIXELS_PER_HOUR / 2),
                        top: 6,
                      }}
                    >
                      {formatHHMM(ts)}
                    </span>
                  ))}
                </div>
              </div>

              {/* Elapsed time dark translucent curtain matching UHF */}
              <div className="epg-past-curtain" style={{ width: nowOffsetPx }} />

              {displayedChannels.map((ch) => {
                const progs = getChannelPrograms(ch).filter(
                  (p) => p.end > timelineStart && p.start < timelineEnd
                );
                const displayName = cleanDisplayName(ch.name, settings.cleanNames);

                return (
                  <div className="epg-timeline-row" key={ch.id}>
                    <ChannelLogoTile channel={ch} onClick={() => playChannel(ch)} />
                    <div className="epg-timeline-track" style={{ width: totalWidthPx }}>
                      {progs.length > 0 ? (
                        progs.map((p, idx) => {
                          const clampedStart = Math.max(p.start, timelineStart);
                          const clampedEnd = Math.min(p.end, timelineEnd);
                          const left = ((clampedStart - timelineStart) / (3600 * 1000)) * PIXELS_PER_HOUR;
                          const width = Math.max(
                            80,
                            ((clampedEnd - clampedStart) / (3600 * 1000)) * PIXELS_PER_HOUR - 6
                          );
                          const colorClass =
                            settings.epgStyle === 'colorful'
                              ? `epg-color-${p.colorVariant || 'neutral'}`
                              : 'epg-color-neutral';

                          return (
                            <button
                              key={p.id}
                              className={`epg-timeline-block ${colorClass}`}
                              style={{ left, width }}
                              onClick={() => playChannel(ch)}
                              title={`${displayName}: ${p.title} (${formatHHMM(p.start)} - ${formatHHMM(p.end)})`}
                            >
                              <span className="epg-block-meta">
                                {idx === 0 && (
                                  <>
                                    <span style={{ fontWeight: 600 }}>{displayName}</span>
                                    {ch.quality && (
                                      <span className="quality-mini-badge">{ch.quality}</span>
                                    )}
                                  </>
                                )}
                                <span>{formatHHMM(p.start)}</span>
                              </span>
                              <span className="epg-block-title">{p.title}</span>
                            </button>
                          );
                        })
                      ) : (
                        [0, 1, 2].map((slot) => {
                          const slotStart = timelineStart + slot * 2 * 3600 * 1000;
                          const left = slot * 2 * PIXELS_PER_HOUR;
                          const width = 2 * PIXELS_PER_HOUR - 6;
                          return (
                            <button
                              key={slot}
                              className="epg-timeline-block epg-color-neutral"
                              style={{ left, width }}
                              onClick={() => playChannel(ch)}
                            >
                              <span className="epg-block-meta">
                                {slot === 0 && (
                                  <>
                                    <span style={{ fontWeight: 600 }}>{displayName}</span>
                                    {ch.quality && (
                                      <span className="quality-mini-badge">{ch.quality}</span>
                                    )}
                                  </>
                                )}
                                <span>{formatHHMM(slotStart)}</span>
                              </span>
                              <span className="epg-block-title">Daten nicht verfügbar</span>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                );
              })}

              {displayedChannels.length === 0 && (
                <div className="empty-state">
                  <span>Keine Sender für diese Auswahl gefunden.</span>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </main>
  );
};
