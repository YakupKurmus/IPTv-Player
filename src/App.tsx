import React, { useEffect, useState } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { Sidebar } from './components/Sidebar';
import { MobileTabBar, MobileTopBar } from './components/MobileNav';
import { StartView } from './components/StartView';
import { LiveTvView } from './components/LiveTvView';
import { SeriesView } from './components/SeriesView';
import { MoviesView } from './components/MoviesView';
import { FavoritesView } from './components/FavoritesView';
import { EpgGuideView } from './components/EpgGuideView';
import { RecordingsView } from './components/RecordingsView';
import { TvWorkspace } from './components/TvWorkspace';
import { DetailOverlay } from './components/DetailOverlay';
import { VideoPlayer } from './components/VideoPlayer';
import { MultiViewModal } from './components/MultiViewModal';
import { SettingsModal } from './components/SettingsModal';
import { DownloadsModal } from './components/DownloadsModal';
import { ToastBar } from './components/ToastBar';
import { detectAndroidTv, useTvRemote } from './hooks/useTvRemote';

const AppWorkspace: React.FC = () => {
  const { route, activeModal, detailTarget, settings } = useApp();
  const [detectedTv, setDetectedTv] = useState(() => detectAndroidTv());

  useTvRemote();

  useEffect(() => {
    const check = () => {
      if (detectAndroidTv() || document.body.classList.contains('tv-mode')) {
        setDetectedTv(true);
      }
    };
    check();
    const t = window.setTimeout(check, 550);
    return () => window.clearTimeout(t);
  }, []);

  const useTvShell =
    settings.tvUiMode === 'tv'
      ? true
      : settings.tvUiMode === 'apple'
      ? false
      : detectedTv;

  useEffect(() => {
    document.body.classList.toggle('tv-ui-shell', useTvShell);
    if (useTvShell) {
      document.body.classList.add('tv-mode');
    } else if (!detectedTv) {
      document.body.classList.remove('tv-mode');
    }
  }, [useTvShell, detectedTv]);

  const renderMainView = () => {
    switch (route.view) {
      case 'start':
        return <StartView />;
      case 'favorites':
        return <FavoritesView subTab={route.subTab} />;
      case 'playlist-live':
        return (
          <LiveTvView
            key={`live-${route.playlistId}-${route.category || ''}`}
            playlistId={route.playlistId}
            initialCategory={route.category}
          />
        );
      case 'playlist-series':
        return <SeriesView key={`series-${route.playlistId}`} playlistId={route.playlistId} />;
      case 'playlist-movies':
        return <MoviesView key={`movies-${route.playlistId}`} playlistId={route.playlistId} />;
      case 'epg':
        return <EpgGuideView key={`epg-${route.category || ''}`} initialCategory={route.category} />;
      case 'recordings':
        return <RecordingsView />;
      default:
        return <StartView />;
    }
  };

  const modalKey =
    activeModal && (activeModal.type === 'settings' || activeModal.type === 'add-playlist')
      ? `${activeModal.type}-${
          activeModal.type === 'settings'
            ? `${activeModal.page || 'root'}-${activeModal.playlistId || ''}`
            : 'add'
        }`
      : null;

  const detailKey = detailTarget
    ? `${detailTarget.type}-${detailTarget.type === 'movie' ? detailTarget.movie.id : detailTarget.series.id}`
    : null;

  return (
    <div className="app-shell">
      {useTvShell ? (
        <TvWorkspace />
      ) : (
        <>
          <Sidebar />
          <MobileTopBar />
          {renderMainView()}
          <MobileTabBar />
        </>
      )}
      {detailKey && <DetailOverlay key={detailKey} />}
      <VideoPlayer />
      <MultiViewModal />
      {modalKey && <SettingsModal key={modalKey} />}
      <DownloadsModal />
      <ToastBar />
    </div>
  );
};

export function App() {
  return (
    <AppProvider>
      <AppWorkspace />
    </AppProvider>
  );
}

export default App;
