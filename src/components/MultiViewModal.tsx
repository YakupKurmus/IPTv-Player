import React, { useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import { Plus, Volume2, VolumeX, X } from 'lucide-react';
import type { LiveChannel } from '../types/iptv';
import { useApp } from '../context/AppContext';
import { buildProxyStreamUrl } from '../services/iptvApi';

const MultiViewTile: React.FC<{
  channel: LiveChannel;
  isAudioActive: boolean;
  onSelectAudio: () => void;
  onChangeChannel: (ch: LiveChannel) => void;
  onRemove?: () => void;
}> = ({ channel, isAudioActive, onSelectAudio, onChangeChannel, onRemove }) => {
  const { channels, settings } = useApp();
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const rawUrl = channel.streamUrl;
    const isPublic =
      rawUrl.includes('mux.dev') ||
      rawUrl.includes('akamaihd.net') ||
      rawUrl.includes('apple.com') ||
      rawUrl.includes('unified-streaming.com');
    const url = isPublic ? rawUrl : buildProxyStreamUrl(rawUrl, settings.userAgent);

    let hls: Hls | null = null;
    if (rawUrl.toLowerCase().includes('.m3u8') && Hls.isSupported()) {
      hls = new Hls({ maxBufferLength: 10 });
      hls.loadSource(url);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        video.play().catch(() => {});
      });
    } else {
      video.src = url;
      video.play().catch(() => {});
    }

    return () => {
      if (hls) hls.destroy();
    };
  }, [channel.streamUrl, settings.userAgent]);

  return (
    <div
      className={`multiview-tile ${isAudioActive ? 'audio-active' : ''}`}
      onClick={onSelectAudio}
    >
      <video ref={videoRef} muted={!isAudioActive} playsInline />
      <div className="multiview-tile-bar" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <button
            className="icon-btn"
            style={{ width: 26, height: 26, color: isAudioActive ? 'var(--accent-red)' : '#fff' }}
            onClick={onSelectAudio}
            title="Audio auf diesen Stream umschalten"
          >
            {isAudioActive ? <Volume2 size={15} /> : <VolumeX size={15} />}
          </button>
          <select
            value={channel.id}
            onChange={(e) => {
              const found = channels.find((c) => c.id === e.target.value);
              if (found) onChangeChannel(found);
            }}
            style={{
              background: 'rgba(255,255,255,0.1)',
              border: 'none',
              borderRadius: 6,
              padding: '4px 8px',
              fontSize: 12,
              fontWeight: 600,
              color: '#fff',
              maxWidth: 220,
            }}
          >
            {channels.map((ch) => (
              <option key={ch.id} value={ch.id} style={{ background: '#1c1c1f', color: '#fff' }}>
                {ch.name}
              </option>
            ))}
          </select>
        </div>

        {onRemove && (
          <button
            className="icon-btn"
            style={{ width: 26, height: 26, color: '#fff' }}
            onClick={onRemove}
            title="Stream schließen"
          >
            <X size={14} />
          </button>
        )}
      </div>
    </div>
  );
};

export const MultiViewModal: React.FC = () => {
  const {
    multiViewOpen,
    closeMultiView,
    multiViewChannels,
    channels,
    setMultiViewChannelAt,
    addMultiViewSlot,
    removeMultiViewSlot,
  } = useApp();

  const [audioSlot, setAudioSlot] = useState(0);

  if (!multiViewOpen) return null;

  const canAdd = multiViewChannels.length < 4 && channels.length > 0;

  return (
    <div className="multiview-overlay" role="dialog" aria-label="Multi-View">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <strong style={{ fontSize: 15 }}>Multi-View ({multiViewChannels.length}/4 Streams)</strong>
          <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.6)' }}>
            Klicke auf eine Kachel, um deren Ton zu aktivieren
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {canAdd && (
            <button
              className="pill-action-btn"
              onClick={() => {
                const nextCh =
                  channels.find((c) => !multiViewChannels.some((m) => m.id === c.id)) ||
                  channels[0];
                if (nextCh) addMultiViewSlot(nextCh);
              }}
            >
              <Plus size={14} />
              <span>Stream hinzufügen</span>
            </button>
          )}
          <button className="circle-btn" onClick={closeMultiView} aria-label="Multi-View schließen">
            <X size={17} />
          </button>
        </div>
      </div>

      <div className={`multiview-grid ${multiViewChannels.length > 1 ? 'cols-2' : 'cols-1'}`}>
        {multiViewChannels.map((ch, idx) => (
          <MultiViewTile
            key={`${ch.id}-${idx}`}
            channel={ch}
            isAudioActive={audioSlot === idx}
            onSelectAudio={() => setAudioSlot(idx)}
            onChangeChannel={(nextCh) => setMultiViewChannelAt(idx, nextCh)}
            onRemove={multiViewChannels.length > 1 ? () => removeMultiViewSlot(idx) : undefined}
          />
        ))}
      </div>
    </div>
  );
};
