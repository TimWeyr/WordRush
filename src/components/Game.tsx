// Main Game Component with Canvas, HUD, and Touch Controls

import React, { useRef, useEffect, useState } from 'react';
import { gameLoginUrl, type MissionKind } from '@/navigation/playLocation';
import { useAuth } from '@/infra/auth/AuthContext';
import { LearningStateManager } from '@/logic/LearningStateManager';
import { clientToCanvas, watchCanvasCssSize } from '@/core/canvasSurface';
import { GameSession, type HudSnapshot, type TouchPoint } from '@/logic/GameSession';
import { localProgressProvider } from '@/infra/providers/LocalProgressProvider';
import { jsonLoader } from '@/infra/utils/JSONLoader';
import { saveFlightRecord } from '@/infra/providers/flightRecords';
import type { FlightRecord } from '@/logic/flightOutcome';
import { finishDaily } from '@/infra/providers/dailyMissions';
import { getMerits } from '@/infra/providers/hangar';
import { syncRewards } from '@/infra/providers/rewardSync';
import { newParts } from '@/logic/hangar';
import { seriesText } from '@/logic/dailyMission';
import { saveBossWin } from '@/infra/providers/bossWins';
import { reverseItem, speechLanguage, type Mission } from '@/logic/missions';
import { repeatRounds } from '@/logic/trainingMission';
import { canDuel } from '@/logic/duel';
import { DuelSession } from '@/logic/DuelSession';
import { sortItems } from '@/utils/ItemSorter';
import { DuelButtons } from './DuelButtons';
import { FlightOptions } from './FlightOptions';
import { FeedbackOptions } from './FeedbackOptions';
import { ContextPauseOverlay } from './ContextPauseOverlay';
import type { Universe, Theme, Item } from '@/types/content.types';
import type { GameMode } from '@/types/game.types';
import { FlightHud } from './FlightHud';
import { useRailTransfer } from './useRailTransfer';
import { FlightReview } from './FlightReview';
import './Game.css';

interface GameProps {
  universe: Universe;
  theme: Theme;
  chapterId: string;
  chapterIds?: string[];
  mode: GameMode;
  startItemId?: string;
  single?: boolean;
  /** Round ids of a training mission, in flight order. */
  training?: string[];
  kind?: MissionKind;
  levelFilter?: number;
  onExit: () => void;
  onNextChapter?: () => void;
  currentChapterIndex?: number;
  totalChapters?: number;
  loadAllItems?: boolean;
}

const INITIAL_HUD: HudSnapshot = {
  score: 0,
  scoreAnimation: 'none',
  health: 10,
  maxHealth: 10,
  healthBlink: false,
  streak: 0,
  shielded: false,
  currentItemIndex: 0,
  itemCount: 0,
  roundScore: 0,
  roundMaxScore: 0,
  roundTransition: false,
  contextText: '',
  contextVisible: false,
  contextEvent: null,
  gameOver: false,
  chapterComplete: false,
  finalScore: 0,
  paused: false,
  pausedByContext: false,
};

function touchPoints(touches: React.TouchList, canvas: HTMLCanvasElement): TouchPoint[] {
  return Array.from(touches).map(touch => {
    const point = clientToCanvas(canvas, touch.clientX, touch.clientY);
    return { id: touch.identifier, x: point.x, y: point.y };
  });
}

export const Game: React.FC<GameProps> = ({
  universe,
  theme,
  chapterId,
  chapterIds,
  mode: chosenMode,
  startItemId,
  single,
  training,
  kind,
  levelFilter,
  onExit,
  onNextChapter,
  currentChapterIndex = 0,
  totalChapters = 1,
  loadAllItems = false,
}) => {
  const mode = kind === 'boss' && chosenMode === 'duell' ? 'shooter' : chosenMode;
  const duel = mode === 'duell';
  const { user, loading: checkingAccount } = useAuth();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sessionRef = useRef<GameSession | DuelSession | null>(null);
  const universeRef = useRef(universe);
  const themeRef = useRef(theme);
  const userId = user?.id;
  useEffect(() => {
    universeRef.current = universe;
    themeRef.current = theme;
  }, [universe, theme]);

  const [learningManager] = useState(() => new LearningStateManager(localProgressProvider));
  const [rounds, setRounds] = useState<Item[]>([]);
  const [loadingChapter, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const loading = loadingChapter || !!checkingAccount;
  // The account and the chapter can arrive in either order. Never discard signed-in rounds.
  const available = React.useMemo(() => userId ? rounds : rounds.filter(item => item.freeTier === true),
    [rounds, userId]);
  const [repeat, setRepeat] = useState<Item[]>();
  const items = repeat ?? available;
  const [flight, setFlight] = useState(0);
  const [mission, setMission] = useState<Mission>('standard');
  const speech = mission === 'listen' ? speechLanguage(universe.id) : undefined;
  const bossFight = kind === 'boss' && !repeat;
  const dailyFlight = kind === 'daily' && !repeat;
  const [reward, setReward] = useState<string>();
  const [record, setRecord] = useState<FlightRecord>();
  const trainingKey = training?.join('\n');
  const [themeNamesCache, setThemeNamesCache] = useState<Map<string, string>>(new Map());
  const [chapterTitlesCache, setChapterTitlesCache] = useState<Map<string, string>>(new Map());
  const [isTouchDevice, setIsTouchDevice] = useState(false);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const finished = hud.gameOver || hud.chapterComplete;
  const gameRef = useRailTransfer(!loading && !!hud.track?.legs.length, finished);

  useEffect(() => {
    const lastSelection = { universeId: universe.id, themeId: theme.id, chapterId, mode };
    localStorage.setItem('wordrush_lastSelection', JSON.stringify(lastSelection));
  }, [universe.id, theme.id, chapterId, mode]);

  useEffect(() => {
    setIsTouchDevice('ontouchstart' in window || navigator.maxTouchPoints > 0);
  }, []);

  useEffect(() => {
    loadChapter();
  }, [chapterId, single, startItemId, levelFilter, trainingKey, duel]);

  const loadItems = async (): Promise<Item[]> => {
    if (!loadAllItems || !chapterIds?.length) return jsonLoader.loadChapter(universe.id, theme.id, chapterId);
    if (!chapterIds.some(id => id.includes(':'))) {
      return jsonLoader.loadAllThemeItems(universe.id, theme.id, chapterIds);
    }
    const refs = chapterIds.map(fullId => {
      const [themeId, chapterKey] = fullId.split(':');
      return { themeId, chapterId: chapterKey };
    });
    const names = new Map<string, string>();
    const titles = new Map<string, string>();
    for (const ref of refs) {
      const themeObj = await jsonLoader.loadTheme(universe.id, ref.themeId);
      if (!themeObj) continue;
      names.set(ref.themeId, themeObj.name);
      const title = themeObj.chapters[ref.chapterId]?.title;
      if (title) titles.set(ref.chapterId, title);
    }
    setThemeNamesCache(names);
    setChapterTitlesCache(titles);
    return jsonLoader.loadChapters(universe.id, refs);
  };

  const loadChapter = async () => {
    setLoading(true);
    setRepeat(undefined);
    await learningManager.load();

    let loadedItems: Item[];
    setLoadFailed(false);
    try {
      loadedItems = await loadItems();
    } catch (error) {
      console.error('Failed to load rounds:', error);
      setRounds([]);
      setLoadFailed(true);
      setLoading(false);
      return;
    }

    if (single && startItemId) {
      loadedItems = loadedItems.filter(item => item.id === startItemId);
    }
    loadedItems = loadedItems.filter(item => item.published !== false && (item.correct.length || item.distractors.length));
    if (levelFilter !== undefined) {
      loadedItems = loadedItems.filter(item => item.level === levelFilter);
    }

    if (duel) loadedItems = loadedItems.filter(canDuel);

    const settings = await localProgressProvider.getUISettings();
    const itemOrder = settings.itemOrder || 'default';
    const learningState = await localProgressProvider.getLearningState();
    if (training) {
      const byId = new Map(loadedItems.map(item => [item.id, item]));
      loadedItems = training.flatMap(id => byId.get(id) ?? []);
    } else {
      loadedItems = sortItems(loadedItems, itemOrder, learningState);
    }

    const wanted = speechLanguage(universe.id) ? settings.mission ?? 'standard' : 'standard';
    const chosen = duel && wanted === 'listen' ? 'standard' : wanted;
    const reversed = chosen === 'reverse' ? loadedItems.flatMap(item => reverseItem(item) ?? []).filter(item => !duel || canDuel(item)) : [];
    if (reversed.length) loadedItems = reversed;
    setMission(chosen === 'reverse' && !reversed.length ? 'standard' : chosen);

    setRounds(loadedItems);
    setLoading(false);
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (loading || !canvas || items.length === 0) return;
    const session = new (duel ? DuelSession : GameSession)({
      universe: universeRef.current,
      theme: themeRef.current,
      chapterId,
      mode,
      items,
      startItemId: repeat ? undefined : startItemId,
      userId,
      learningManager,
      currentChapterIndex,
      totalChapters,
      wholePlanet: loadAllItems,
      training: !!repeat || !!trainingKey,
      boss: bossFight,
      speech,
    });
    sessionRef.current = session;
    const unsubscribe = session.subscribe(setHud);
    void session.start(canvas);
    return () => {
      unsubscribe();
      session.stop();
      if (sessionRef.current === session) sessionRef.current = null;
    };
  }, [loading, items, chapterId, mode, duel, startItemId, learningManager, currentChapterIndex, totalChapters, userId, loadAllItems, repeat, trainingKey, flight, bossFight, speech]);

  // A daily mission counts on arrival, whatever the score. One with many mistakes was the most useful one.
  const won = bossFight ? !!hud.bossDefeated : dailyFlight && hud.chapterComplete;
  useEffect(() => {
    if (!won) {
      setReward(undefined);
      return;
    }
    const before = getMerits(userId);
    if (bossFight) saveBossWin(userId, universe.id, theme.id);
    const series = bossFight ? [] : [seriesText(finishDaily(userId))];
    const parts = newParts(before, getMerits(userId));
    void syncRewards(userId);
    setReward([...series, ...(parts.length ? ['Neu im Hangar: ' + parts.join(' und ')] : [])].join(' · ') || undefined);
  }, [won, bossFight, userId, universe.id, theme.id]);

  // Only complete, comparable flights count. A repeat or an old link into the middle does not.
  const comparable = !repeat && !trainingKey && (!startItemId || !!single);
  useEffect(() => {
    if (!hud.chapterComplete || !comparable) {
      setRecord(undefined);
      return;
    }
    const setup = hud.gameplay;
    setRecord(saveFlightRecord([userId, universe.id, theme.id, loadAllItems ? chapterIds?.join() : chapterId,
      single ? startItemId : undefined, levelFilter, mode, setup?.preset, setup?.maxCorrect, setup?.maxDistractors,
      ...(mission === 'standard' ? [] : [mission]),
      ...(setup?.blinkHint && mode === 'shooter' && !speech ? ['blink'] : []),
      ...(duel ? ['words' + (setup?.duelWords ?? 2), ...(setup?.duelTarget === 'wrong' ? [] : ['right'])] : []),
    ], hud.finalScore));
  // The final score arrives together with the end of the flight.
  }, [hud.chapterComplete, comparable]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const setVH = () => {
      document.documentElement.style.setProperty('--vh', `${window.innerHeight * 0.01}px`);
    };
    setVH();
    window.addEventListener('resize', setVH);
    window.addEventListener('orientationchange', setVH);
    return () => {
      window.removeEventListener('resize', setVH);
      window.removeEventListener('orientationchange', setVH);
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || loading) return;
    return watchCanvasCssSize(canvas, (width, height) => {
      sessionRef.current?.syncSurface(width, height);
    });
  }, [loading, items]);

  const handleMouseMove = (event: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const point = clientToCanvas(canvas, event.clientX, event.clientY);
    sessionRef.current?.setMouse(point.x, point.y);
  };

  const handleTouchStart = (event: React.TouchEvent<HTMLCanvasElement>) => {
    event.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    sessionRef.current?.touchStart(touchPoints(event.targetTouches, canvas));
  };

  const handleTouchMove = (event: React.TouchEvent<HTMLCanvasElement>) => {
    event.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    sessionRef.current?.touchMove(touchPoints(event.targetTouches, canvas));
  };

  const handleTouchEnd = (event: React.TouchEvent<HTMLCanvasElement>) => {
    event.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    sessionRef.current?.touchEnd(touchPoints(event.targetTouches, canvas));
  };

  const rememberSelection = () => {
    const rail = document.querySelector('.flight-results .route-rail')?.getBoundingClientRect();
    if (rail && sessionRef.current) {
      sessionRef.current.returnOrigin = {
        left: rail.left / window.innerWidth, width: rail.width / window.innerWidth,
        y: (rail.top + rail.height / 2) / window.innerHeight,
      };
    }
    localStorage.setItem('wordrush_lastSelection', JSON.stringify({
      universeId: universe.id,
      themeId: theme.id,
      chapterId,
      mode,
    }));
  };

  if (loading) {
    return <div className="loading">Kapitel wird geladen …</div>;
  }

  if (!items.length) {
    return <div className="game-container">
      <div className="game-over-overlay"><div className="game-over-content">
        <h1>{loadFailed ? 'Die Runden konnten nicht geladen werden' : rounds.length ? 'Anmeldung erforderlich' : 'Keine spielbare Runde verfügbar'}</h1>
        <div className="pause-info">
          {rounds.length > 0 ? 'Diese Auswahl enthält keine frei spielbaren Runden.'
            : duel && !loadFailed && 'Das Quiz braucht Runden mit richtigen und falschen Begriffen.'}
        </div>
        <div className="pause-buttons">
          {loadFailed && <button className="restart-button"
            onClick={() => { void loadChapter(); }}>Erneut versuchen</button>}
          {rounds.length > 0 && <button className="restart-button"
            onClick={() => window.location.assign(gameLoginUrl())}>Jetzt anmelden</button>}
          <button className="restart-button" onClick={onExit}>Zur Übersicht</button>
        </div>
      </div></div>
    </div>;
  }

  const current = items[hud.currentItemIndex];
  const topic = current?.theme || theme.id;
  const chapter = current?.chapter || chapterId;
  const location = loadAllItems && topic !== theme.id
    ? [themeNamesCache.get(topic) || topic, chapterTitlesCache.get(chapter) || chapter].join(' · ')
    : [theme.name, theme.chapters[chapter]?.title || chapter].join(' · ');

  const mistakes = finished ? repeatRounds(items, hud.review ?? []) : [];
  const repeatButton = mistakes.length > 0 &&
    <button className="restart-button" onClick={() => setRepeat(mistakes)}>
      Fehler trainieren · {mistakes.length} {mistakes.length === 1 ? 'Runde' : 'Runden'}
    </button>;
  const againButton = <button className="restart-button" onClick={() => {
    setRepeat(undefined);
    setFlight(count => count + 1);
  }}>Erneut spielen</button>;

  return (
    <div ref={gameRef} className={hud.contextEvent && !hud.paused && !hud.pausedByContext && !finished
      ? 'game-container has-notice' : 'game-container'}>
      {!finished && <FlightHud hud={hud} location={location} mode={mode} />}

      <canvas
        ref={canvasRef}
        className="game-canvas"
        onMouseMove={handleMouseMove}
        onMouseDown={() => sessionRef.current?.shoot()}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        style={{ touchAction: 'none' }}
      />

      {!finished && hud.contextVisible && !hud.contextEvent && !hud.paused && (
        <div className="context-display" role="status">{hud.contextText}</div>
      )}

      {hud.gameOver && (
        <div className="game-over-overlay results-overlay">
          <div className="game-over-content flight-results">
            <h1>Flug beendet</h1>
            <FlightReview actions={hud.review ?? []} score={hud.finalScore} track={hud.track} finished={false} />
            <div className="chapter-complete-buttons">
              {repeatButton}
              {againButton}
              <button className="restart-button" onClick={() => {
                rememberSelection();
                onExit();
              }}>
                Zur Übersicht
              </button>
            </div>
          </div>
        </div>
      )}

      {!hud.gameOver && hud.chapterComplete && (
        <div className="game-over-overlay results-overlay chapter-complete">
          <div className="game-over-content flight-results">
            <h1>{bossFight ? 'Endgegner' : dailyFlight ? 'Tagesmission geschafft' : repeat || training ? 'Training abgeschlossen' : loadAllItems ? 'Thema abgeschlossen' : items.length === 1 ? 'Runde abgeschlossen' : levelFilter !== undefined ? 'Level abgeschlossen' : 'Kapitel abgeschlossen'}</h1>
            {!loadAllItems && totalChapters > 1 && (
              <div className="chapter-progress">
                Kapitel {currentChapterIndex + 1} / {totalChapters}
              </div>
            )}
            <FlightReview actions={hud.review ?? []} score={hud.finalScore} track={hud.track} record={record} reward={reward}
              headline={bossFight ? (hud.bossDefeated ? 'Endgegner besiegt!' : 'Der Endgegner ist entkommen.') : undefined} />
            <div className="chapter-complete-buttons">
              {onNextChapter && !loadAllItems && (
                <button className="restart-button next-chapter-button" onClick={() => {
                  sessionRef.current?.prepareNextChapter();
                  onNextChapter();
                }}>
                  Nächstes Kapitel →
                </button>
              )}
              {repeatButton}
              {againButton}
              <button className="restart-button" onClick={() => {
                rememberSelection();
                onExit();
              }}>
                Zur Übersicht
              </button>
            </div>
          </div>
        </div>
      )}

      {!hud.paused && !hud.gameOver && !hud.chapterComplete && hud.contextEvent && (
        <ContextPauseOverlay
          data={hud.contextEvent}
          settings={hud.gameplay}
          onChange={next => sessionRef.current?.setFeedback(next)}
          onExpand={hud.pausedByContext ? undefined : () => sessionRef.current?.expandContext()}
          onDismiss={() => sessionRef.current?.dismissContext()}
        />
      )}

      {hud.paused && !hud.pausedByContext && !hud.gameOver && !hud.chapterComplete && (
        <div className="game-over-overlay pause-overlay">
          <div className="game-over-content mobile-optimized">
            <h1>Pause</h1>
            <div className="pause-info">
              <div className="pause-stat">
                <span className="pause-label">Punkte</span>
                <span className="pause-value">{hud.score}</span>
              </div>
              <div className="pause-stat">
                <span className="pause-label">Runde</span>
                <span className="pause-value">{hud.currentItemIndex + 1}/{hud.itemCount}</span>
              </div>
              <div className="pause-stat">
                <span className="pause-label">Energie</span>
                <span className="pause-value">{hud.health}/{hud.maxHealth}</span>
              </div>
            </div>
            {hud.gameplay && <FlightOptions settings={hud.gameplay} mode={mode}
              onChange={next => sessionRef.current?.setFlightOptions(next)} />}
            {hud.gameplay && <FeedbackOptions settings={hud.gameplay}
              onChange={next => sessionRef.current?.setFeedback(next)} />}
            <div className="pause-buttons">
              <button className="restart-button" onClick={() => sessionRef.current?.setPaused(false)}>
                Weiterspielen
              </button>
              <button className="restart-button secondary" onClick={() => {
                rememberSelection();
                onExit();
              }}>
                Zur Übersicht
              </button>
            </div>
          </div>
        </div>
      )}

      {hud.listening && !finished && !hud.paused && !hud.pausedByContext && (
        <button type="button" className="listen-button" aria-label="Noch einmal hören" title="Noch einmal hören"
          onClick={() => sessionRef.current?.replayWord()}>
          <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M4 9.5v5h3.5l4.5 4v-13l-4.5 4z" fill="currentColor" strokeLinejoin="round"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/>
          </svg>
        </button>
      )}

      {!finished && !hud.pausedByContext && (
        <button
          type="button"
          className="pause-button"
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            sessionRef.current?.togglePause();
          }}
          title={hud.paused ? 'Weiterspielen' : 'Pause'}
          aria-label={hud.paused ? 'Weiterspielen' : 'Pause'}
        >
          <svg viewBox="0 0 48 48" width="32" height="32" aria-hidden="true">
            {hud.paused ? (
              <polygon points="16,10 38,24 16,38" fill="#ffffff" />
            ) : (
              <>
                <rect x="14" y="10" width="7" height="28" rx="2" fill="#ffffff" />
                <rect x="27" y="10" width="7" height="28" rx="2" fill="#ffffff" />
              </>
            )}
          </svg>
        </button>
      )}

      {!finished && duel && isTouchDevice && hud.gameplay?.duelWords !== 4 && <DuelButtons onAim={side => {
        if (sessionRef.current instanceof DuelSession) sessionRef.current.choose(side);
      }} />}

      {!finished && isTouchDevice && !duel && (
        <button
          className="fire-button" aria-label="Feuern"
          onTouchCancel={() => sessionRef.current?.setFireHeld(false)}
          onTouchStart={(event) => {
            event.preventDefault();
            sessionRef.current?.setFireHeld(true);
          }}
          onTouchEnd={(event) => {
            event.preventDefault();
            sessionRef.current?.setFireHeld(false);
          }}
          onMouseDown={(event) => {
            event.preventDefault();
            sessionRef.current?.setFireHeld(true);
          }}
          onMouseUp={(event) => {
            event.preventDefault();
            sessionRef.current?.setFireHeld(false);
          }}
          onMouseLeave={() => sessionRef.current?.setFireHeld(false)}
        >
          <svg viewBox="0 0 40 40" width="32" height="32" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <circle cx="20" cy="20" r="13"/><circle cx="20" cy="20" r="4" fill="currentColor"/>
            <path d="M20 2v10m0 16v10M2 20h10m16 0h10"/>
          </svg>
        </button>
      )}
    </div>
  );
};
