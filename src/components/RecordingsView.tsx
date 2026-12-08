import React, { useState } from 'react';
import { CircleDot, Play, Plus, Settings, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';

export const RecordingsView: React.FC = () => {
  const {
    recordings,
    channels,
    playChannel,
    scheduleRecording,
    deleteRecording,
    setActiveModal,
  } = useApp();

  const [tab, setTab] = useState<'completed' | 'scheduled' | 'failed'>('completed');
  const [composerOpen, setComposerOpen] = useState(false);
  const [channelId, setChannelId] = useState(channels[0]?.id || '');
  const [programTitle, setProgramTitle] = useState('');
  const [durationMin, setDurationMin] = useState(60);

  const filtered = recordings.filter((r) => r.status === tab);

  const handleSchedule = (e: React.FormEvent) => {
    e.preventDefault();
    const ch = channels.find((c) => c.id === channelId) || channels[0];
    if (!ch) return;
    const start = Date.now() + 15 * 60 * 1000;
    const end = start + durationMin * 60 * 1000;
    scheduleRecording(ch, programTitle.trim() || `${ch.name} Aufnahme`, start, end);
    setProgramTitle('');
    setComposerOpen(false);
    setTab('scheduled');
  };

  return (
    <main className="main-content">
      <div className="page-header">
        <div style={{ width: 80 }} />
        <h1 className="page-title" style={{ textAlign: 'center' }}>
          Aufnahmen
        </h1>
        <div className="header-actions">
          <button
            className="pill-action-btn"
            onClick={() => setComposerOpen((v) => !v)}
            title="Neue Aufnahme planen"
          >
            <Plus size={14} />
            <span>Planen</span>
          </button>
          <button
            className="circle-btn"
            onClick={() => setActiveModal({ type: 'settings', page: 'dvr' })}
            title="DVR-Server konfigurieren"
          >
            <Settings size={16} />
          </button>
        </div>
      </div>

      <div className="recordings-tabs">
        <button
          className={`rec-tab-btn ${tab === 'completed' ? 'active' : ''}`}
          onClick={() => setTab('completed')}
        >
          Abgeschlossen
        </button>
        <button
          className={`rec-tab-btn ${tab === 'scheduled' ? 'active' : ''}`}
          onClick={() => setTab('scheduled')}
        >
          Geplant
        </button>
        <button
          className={`rec-tab-btn ${tab === 'failed' ? 'active' : ''}`}
          onClick={() => setTab('failed')}
        >
          Fehlgeschlagen
        </button>
      </div>

      {composerOpen && (
        <form
          onSubmit={handleSchedule}
          style={{
            background: 'var(--bg-card)',
            border: '1px solid var(--border-subtle)',
            borderRadius: 14,
            padding: 16,
            marginBottom: 18,
            display: 'grid',
            gridTemplateColumns: '1fr 1fr 130px auto',
            gap: 10,
            alignItems: 'center',
          }}
        >
          <select
            className="modal-input"
            value={channelId}
            onChange={(e) => setChannelId(e.target.value)}
          >
            {channels.map((ch) => (
              <option key={ch.id} value={ch.id}>
                {ch.name}
              </option>
            ))}
          </select>
          <input
            className="modal-input"
            type="text"
            placeholder="Sendungstitel (z. B. Abendprogramm)"
            value={programTitle}
            onChange={(e) => setProgramTitle(e.target.value)}
          />
          <select
            className="modal-input"
            value={durationMin}
            onChange={(e) => setDurationMin(Number(e.target.value))}
          >
            <option value={30}>30 Min.</option>
            <option value={60}>60 Min.</option>
            <option value={90}>90 Min.</option>
            <option value={120}>120 Min.</option>
          </select>
          <button type="submit" className="modal-primary-btn accent" style={{ padding: '0 18px', width: 'auto' }}>
            Speichern
          </button>
        </form>
      )}

      {filtered.length > 0 ? (
        filtered.map((rec) => {
          const ch = channels.find((c) => c.id === rec.channelId);
          return (
            <div key={rec.id} className="recording-row">
              <div className="recording-icon-box">
                <CircleDot size={20} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 700 }}>{rec.programTitle}</div>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                  {rec.channelName} • {rec.durationLabel}
                  {rec.fileSize ? ` • ${rec.fileSize}` : ''}
                  {' • '}
                  {new Date(rec.startTime).toLocaleString('de-DE', {
                    day: '2-digit',
                    month: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </div>
              </div>
              {rec.status === 'completed' && ch && (
                <button
                  className="circle-btn"
                  onClick={() => playChannel(ch)}
                  title="Aufnahme abspielen"
                >
                  <Play size={15} fill="currentColor" />
                </button>
              )}
              <button
                className="circle-btn"
                onClick={() => deleteRecording(rec.id)}
                title="Aufnahme löschen"
              >
                <Trash2 size={15} />
              </button>
            </div>
          );
        })
      ) : (
        <div className="empty-state">
          <CircleDot size={30} />
          <span>Keine Einträge unter „{tab === 'completed' ? 'Abgeschlossen' : tab === 'scheduled' ? 'Geplant' : 'Fehlgeschlagen'}“.</span>
        </div>
      )}
    </main>
  );
};
