// Main App Component

import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate, Outlet, useNavigate, useSearchParams } from 'react-router-dom';
import { AuthProvider, useAuth } from './infra/auth/AuthContext';
import { useRewardSync } from './infra/providers/rewardSync';
import { ToastProvider } from './components/Toast/ToastContainer';
import { GalaxyUniverseView } from './components/GalaxyUniverseView';
import { GalaxyPlanetView } from './components/GalaxyPlanetView';
import { Game } from './components/Game';
import { googleCallback } from './infra/auth/loginPath';
import { GoogleReturn, LoginScreen } from './components/Auth/LoginScreen';
import { ResetPasswordScreen } from './components/Auth/ResetPasswordScreen';
import { ProtectedRoute } from './components/Auth/ProtectedRoute';
import { jsonLoader } from '@/infra/utils/JSONLoader';
import { localProgressProvider } from '@/infra/providers/LocalProgressProvider';
import { DEFAULT_GAMEPLAY_SETTINGS, GAMEPLAY_PRESETS } from '@/config/gameplayPresets';
import {
  buildPlaySearch,
  historyMode,
  parsePlayLocation,
  screenOf,
  type MissionKind,
  type PlayLocation,
} from '@/navigation/playLocation';
import type { Universe, Theme, Item } from './types/content.types';
import type { GameMode } from './types/game.types';

// Initialize SessionManager on app startup
import '@/infra/utils/SessionManager';

const EditorLayout = lazy(() => import('./components/Editor/EditorLayout').then(module => ({
  default: module.EditorLayout,
})));

interface LoadedTheme {
  universe: Universe;
  theme: Theme;
}

function AppContent() {
  const { user } = useAuth();
  useRewardSync(user?.id);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const location = useMemo(
    () => parsePlayLocation(searchParams.toString()),
    [searchParams],
  );
  const [content, setContent] = useState<LoadedTheme | null>(null);
  const [contentError, setContentError] = useState<string | null>(null);
  const [lastFocusedPlanetId, setLastFocusedPlanetId] = useState<string | null>(null);

  const commitLocation = useCallback((build: (current: PlayLocation) => PlayLocation) => {
    const current = parsePlayLocation(window.location.search);
    const next = build(current);
    const nextSearch = buildPlaySearch(next);
    if (nextSearch === buildPlaySearch(current)) return;
    navigate(
      { pathname: '/', search: nextSearch ? `?${nextSearch}` : '' },
      { replace: historyMode(current, next) === 'replace' },
    );
  }, [navigate]);

  useEffect(() => {
    if (location.themeId) setLastFocusedPlanetId(location.themeId);
  }, [location.themeId]);

  useEffect(() => {
    if (location.mode) return;
    let cancelled = false;
    void localProgressProvider.getUISettings().then((settings) => {
      if (cancelled) return;
      const mode: GameMode = settings.gameMode === 'lernmodus' ? 'lernmodus' : 'shooter';
      commitLocation(current => current.mode ? current : { ...current, mode });
    }).catch((error: unknown) => {
      console.warn('Failed to load game mode from settings:', error);
    });
    return () => {
      cancelled = true;
    };
  }, [location.mode, commitLocation]);

  useEffect(() => {
    const preset = location.preset;
    if (!preset) return;
    let cancelled = false;
    void (async () => {
      try {
        const currentSettings = await localProgressProvider.getUISettings();
        if (cancelled || currentSettings.gameplaySettings?.preset === preset) return;
        await localProgressProvider.saveUISettings({
          ...currentSettings,
          gameplaySettings: {
            ...(currentSettings.gameplaySettings ?? DEFAULT_GAMEPLAY_SETTINGS),
            ...GAMEPLAY_PRESETS[preset],
            preset,
          },
        });
      } catch (error) {
        console.warn('Failed to apply preset:', error);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [location.preset]);

  useEffect(() => {
    if (!location.universeId || !location.themeId) {
      setContentError(null);
      return;
    }
    const universeId = location.universeId;
    const themeId = location.themeId;
    let cancelled = false;
    setContentError(null);
    void (async () => {
      try {
        const universe = await jsonLoader.loadUniverse(universeId);
        const theme = universe ? await jsonLoader.loadTheme(universeId, themeId) : null;
        if (cancelled) return;
        if (!universe || !theme) {
          setContent(null);
          setContentError('Dieser Link führt zu keiner Welt.');
          return;
        }
        setContent({ universe, theme });
      } catch (error) {
        if (cancelled) return;
        console.error('Failed to open link:', error);
        setContent(null);
        setContentError('Dieser Link konnte nicht geladen werden.');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [location.universeId, location.themeId]);

  useEffect(() => {
    const play = location.play;
    if (!play || play.index < play.chapterIds.length) return;
    commitLocation(current => {
      if (!current.play || current.play.index < current.play.chapterIds.length) return current;
      return {
        ...current,
        play: { ...current.play, index: current.play.chapterIds.length - 1 },
      };
    });
  }, [location, commitLocation]);

  const handleUniverseChange = (universeId: string) => {
    commitLocation(current => {
      if (screenOf(current) !== 'universe' || current.universeId === universeId) return current;
      return { ...current, universeId, themeId: undefined, play: undefined };
    });
  };

  const handlePlanetSelect = (universe: Universe, theme: Theme) => {
    setLastFocusedPlanetId(theme.id);
    commitLocation(current => ({
      universeFilter: current.universeFilter,
      universeId: universe.id,
      themeId: theme.id,
      mode: current.mode,
      preset: current.preset,
    }));
  };

  const handleBackToUniverse = () => {
    commitLocation(current => ({
      universeFilter: current.universeFilter,
      universeId: current.universeId,
      mode: current.mode,
      preset: current.preset,
    }));
  };

  const handleStart = (
    universe: Universe,
    theme: Theme,
    chapterIds: string | string[],
    mode: GameMode,
    itemId?: string,
    levelFilter?: number,
    loadAllItems?: boolean,
  ) => {
    setLastFocusedPlanetId(theme.id);
    const chapters = (Array.isArray(chapterIds) ? chapterIds : [chapterIds]).filter(id => id.length > 0);
    if (chapters.length === 0) return;
    commitLocation(current => ({
      universeFilter: current.universeFilter,
      universeId: universe.id,
      themeId: theme.id,
      mode,
      preset: current.preset,
      play: {
        chapterIds: chapters,
        index: 0,
        loadAll: loadAllItems === true,
        ...(itemId ? { itemId, single: true } : {}),
        ...(levelFilter !== undefined ? { level: levelFilter } : {}),
      },
    }));
  };

  const handleTraining = (universe: Universe, items: Item[], mode: GameMode, kind?: MissionKind) => {
    if (items.length === 0) return;
    commitLocation(current => ({
      universeFilter: current.universeFilter,
      universeId: universe.id,
      themeId: current.themeId ?? items[0].theme,
      mode,
      preset: current.preset,
      play: {
        chapterIds: [...new Set(items.map(item => `${item.theme}:${item.chapter}`))],
        index: 0,
        loadAll: true,
        rounds: items.map(item => item.id),
        ...(kind ? { kind } : {}),
      },
    }));
  };

  const handleExitGame = () => {
    commitLocation(current => ({
      universeFilter: current.universeFilter,
      universeId: current.universeId,
      // A mission across several planets was started from the universe.
      themeId: current.play?.kind === 'daily'
        || (current.play?.rounds && new Set(current.play.chapterIds.map(id => id.split(':')[0])).size > 1)
        ? undefined : current.themeId,
      mode: current.mode,
      preset: current.preset,
    }));
  };

  const handleNextChapter = () => {
    commitLocation(current => {
      const play = current.play;
      if (!play || play.loadAll) return current;
      const index = play.index + 1;
      if (index >= play.chapterIds.length) return current;
      return {
        ...current,
        play: { ...play, index, itemId: undefined, single: undefined },
      };
    });
  };

  const handleUniverseStart = (universe: Universe, themes: Theme[], mode: GameMode) => {
    const allChapterIds: string[] = [];
    for (const theme of themes) {
      for (const chapterId of Object.keys(theme.chapters)) {
        allChapterIds.push(`${theme.id}:${chapterId}`);
      }
    }
    if (themes.length === 0 || allChapterIds.length === 0) return;
    commitLocation(current => ({
      universeFilter: current.universeFilter,
      universeId: universe.id,
      themeId: themes[0].id,
      mode,
      preset: current.preset,
      play: { chapterIds: allChapterIds, index: 0, loadAll: true },
    }));
  };

  const screen = screenOf(location);
  const contentMatches = content !== null
    && content.universe.id === location.universeId
    && content.theme.id === location.themeId;

  if (screen === 'universe') {
    return (
      <GalaxyUniverseView
        onPlanetSelect={handlePlanetSelect}
        onStart={handleStart}
        onUniverseStart={handleUniverseStart}
        onTraining={handleTraining}
        onUniverseChange={handleUniverseChange}
        initialFocusedPlanetId={lastFocusedPlanetId}
        initialUniverseId={location.universeId ?? null}
      />
    );
  }

  if (contentError || !contentMatches || !content) {
    return (
      <LinkStatus
        message={contentError ?? 'Laden…'}
        onBack={contentError ? handleBackToUniverse : undefined}
      />
    );
  }

  if (screen === 'planet') {
    return (
      <GalaxyPlanetView
        universe={content.universe}
        theme={content.theme}
        mode={location.mode ?? 'shooter'}
        onBack={handleBackToUniverse}
        onStart={handleStart}
        onTraining={handleTraining}
      />
    );
  }

  const play = location.play;
  if (!play) {
    return <LinkStatus message="Dieser Link öffnet keine Runde." onBack={handleBackToUniverse} />;
  }

  const chapterIndex = Math.min(play.index, play.chapterIds.length - 1);
  const chapterId = play.chapterIds[chapterIndex];
  const isLastChapter = play.loadAll || chapterIndex >= play.chapterIds.length - 1;

  return (
    <Game
      universe={content.universe}
      theme={content.theme}
      chapterId={chapterId}
      chapterIds={play.chapterIds}
      mode={location.mode ?? 'shooter'}
      startItemId={play.itemId}
      single={play.single}
      training={play.rounds}
      kind={play.kind}
      levelFilter={play.level}
      onExit={handleExitGame}
      onNextChapter={isLastChapter ? undefined : handleNextChapter}
      currentChapterIndex={chapterIndex}
      totalChapters={play.chapterIds.length}
      loadAllItems={play.loadAll}
    />
  );
}

function LinkStatus({ message, onBack }: { message: string; onBack?: () => void }) {
  return (
    <div style={{
      minHeight: '100vh',
      display: 'grid',
      placeItems: 'center',
      gap: '16px',
      background: '#070814',
      color: '#f4efe2',
      fontFamily: 'system-ui, sans-serif',
    }}>
      <p>{message}</p>
      {onBack && (
        <button type="button" onClick={onBack}>
          Zur Galaxie
        </button>
      )}
    </div>
  );
}

function EditorShell() {
  return (
    <ProtectedRoute requiresVerification={true}>
      <Suspense fallback={<div className="editor-layout" style={{ display: 'grid', placeItems: 'center' }}>Editor lädt…</div>}>
        <Outlet />
      </Suspense>
    </ProtectedRoute>
  );
}

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <Routes>
            {/* Main game route - Public (freeTier content available) */}
            <Route path="/" element={<AppContent />} />
            
            {/* Login route */}
            <Route path="/login" element={<LoginScreen />} />
            <Route path={googleCallback} element={<GoogleReturn />} />
            
            {/* Reset Password route */}
            <Route path="/reset-password" element={<ResetPasswordScreen />} />
            
            {/* Editor routes - Protected (requires verification) */}
            <Route path="/editor" element={<EditorShell />}>
              <Route index element={<EditorLayout />} />
              <Route path=":universe" element={<EditorLayout />} />
              <Route path=":universe/:theme" element={<EditorLayout />} />
              <Route path=":universe/:theme/:chapter" element={<EditorLayout />} />
              <Route path=":universe/:theme/:chapter/:itemId" element={<EditorLayout />} />
            </Route>
            
            {/* Fallback */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
