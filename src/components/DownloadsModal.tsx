import React from 'react';
import { ArrowDownCircle, CheckCircle2, Play, Trash2, X } from 'lucide-react';
import { useApp } from '../context/AppContext';

export const DownloadsModal: React.FC = () => {
  const { activeModal, setActiveModal, downloads, removeDownload, movies, playMovie } = useApp();

  if (activeModal?.type !== 'downloads') return null;

  return (
    <div className="modal-backdrop" onClick={() => setActiveModal(null)}>
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Downloads">
        <div className="modal-header">
          <h2 className="modal-title">Downloads</h2>
          <button
            className="modal-close-x"
            onClick={() => setActiveModal(null)}
            aria-label="Schließen"
          >
            <X size={16} />
          </button>
        </div>

        <div className="modal-body" style={{ minHeight: 340 }}>
          <div>
            <div className="settings-group-label">Meine Downloads</div>
            {downloads.length > 0 ? (
              <div className="settings-group">
                {downloads.map((dl) => (
                  <div key={dl.id} className="settings-row">
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div
                        style={{
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {dl.title}
                      </div>
                      <div className="settings-row-sub">
                        {dl.status === 'downloading'
                          ? `Wird geladen (${dl.progress}%) • ${dl.sizeLabel}`
                          : `${dl.subtitle}`}
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                      {dl.status === 'completed' ? (
                        <button
                          className="icon-btn"
                          style={{ color: 'var(--accent-red)' }}
                          title="Abspielen"
                          onClick={() => {
                            const mov = movies.find((m) => m.title === dl.title) || {
                              id: dl.id,
                              playlistId: 'local',
                              title: dl.title,
                              year: '2026',
                              category: 'Downloads',
                              poster: './artwork/arctic-shelter.jpg',
                              streamUrl: dl.streamUrl,
                              addedAt: dl.createdAt,
                            };
                            setActiveModal(null);
                            playMovie(mov, false);
                          }}
                        >
                          <Play size={15} fill="currentColor" />
                        </button>
                      ) : (
                        <ArrowDownCircle size={18} color="var(--accent-red)" />
                      )}
                      {dl.status === 'completed' && (
                        <CheckCircle2 size={16} color="var(--accent-teal)" />
                      )}
                      <button
                        className="icon-btn"
                        title="Entfernen"
                        onClick={() => removeDownload(dl.id)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="empty-state" style={{ padding: '40px 12px' }}>
                <ArrowDownCircle size={28} />
                <span>Noch keine Downloads vorhanden.</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
