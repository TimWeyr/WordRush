// Main Game Component with Canvas, HUD, and Touch Controls

import React, { useRef, useEffect, useState } from 'react';
import { useAuth } from '@/infra/auth/AuthContext';
import { LearningStateManager } from '@/logic/LearningStateManager';
import { clientToCanvas, watchCanvasCssSize } from '@/core/canvasSurface';
import { GameSession, type HudSnapshot, type TouchPoint } from '@/logic/GameSession';
import { localProgressProvider } from '@/infra/providers/LocalProgressProvider';
import { jsonLoader } from '@/infra/utils/JSONLoader';
import { sortItems } from '@/utils/ItemSorter';
import { ContextPauseOverlay } from './ContextPauseOverlay';
import type { Universe, Theme, Item } from '@/types/content.types';
import type { GameMode } from '@/types/game.types';
import './Game.css';

interface GameProps {
  universe: Universe;
  theme: Theme;
  chapterId: string;
  chapterIds?: string[];
  mode: GameMode;
  startItemId?: string;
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
  currentItemIndex: 0,
  itemCount: 0,
  roundScore: 0,
  roundMaxScore: 0,
  roundTransition: false,
  contextText: '',
  contextVisible: false,
  contextEvent: null,
  warningText: '',
  warningBlinks: 0,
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
  mode,
  startItemId,
  levelFilter,
  onExit,
  onNextChapter,
  currentChapterIndex = 0,
  totalChapters = 1,
  loadAllItems = false,
}) => {
  const { user } = useAuth();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sessionRef = useRef<GameSession | null>(null);
  const universeRef = useRef(universe);
  const themeRef = useRef(theme);
  const userIdRef = useRef(user?.id);
  useEffect(() => {
    universeRef.current = universe;
    themeRef.current = theme;
    userIdRef.current = user?.id;
  }, [universe, theme, user?.id]);

  const [learningManager] = useState(() => new LearningStateManager(localProgressProvider));
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [themeNamesCache, setThemeNamesCache] = useState<Map<string, string>>(new Map());
  const [chapterTitlesCache, setChapterTitlesCache] = useState<Map<string, string>>(new Map());
  const [isTouchDevice, setIsTouchDevice] = useState(false);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);

  useEffect(() => {
    const lastSelection = { universeId: universe.id, themeId: theme.id, chapterId, mode };
    localStorage.setItem('wordrush_lastSelection', JSON.stringify(lastSelection));
  }, [universe.id, theme.id, chapterId, mode]);

  useEffect(() => {
    setIsTouchDevice('ontouchstart' in window || navigator.maxTouchPoints > 0);
  }, []);

  useEffect(() => {
    loadChapter();
  }, [chapterId]);

  const loadChapter = async () => {
    setLoading(true);
    await learningManager.load();

    let loadedItems: Item[];

    if (loadAllItems && chapterIds && chapterIds.length > 0) {
      const hasThemePrefix = chapterIds.some(id => id.includes(':'));
      if (hasThemePrefix) {
        const itemPromises = chapterIds.map(async (fullId) => {
          const [themeId, chapterKey] = fullId.split(':');
          try {
            const themeObj = await jsonLoader.loadTheme(universe.id, themeId);
            if (themeObj) {
              setThemeNamesCache(prev => new Map(prev).set(themeId, themeObj.name));
              const chapterConfig = themeObj.chapters[chapterKey];
              if (chapterConfig?.title) {
                setChapterTitlesCache(prev => new Map(prev).set(chapterKey, chapterConfig.title!));
              }
            }
            return await jsonLoader.loadChapter(universe.id, themeId, chapterKey);
          } catch (error) {
            console.warn(`Failed to load chapter ${fullId}:`, error);
            return [];
          }
        });
        const itemArrays = await Promise.all(itemPromises);
        loadedItems = itemArrays.flat();
      } else {
        loadedItems = await jsonLoader.loadAllThemeItems(universe.id, theme.id, chapterIds);
      }
    } else {
      loadedItems = await jsonLoader.loadChapter(universe.id, theme.id, chapterId);
    }

    if (levelFilter !== undefined) {
      loadedItems = loadedItems.filter(item => item.level === levelFilter);
    }

    if (!user) {
      loadedItems = loadedItems.filter(item => item.freeTier === true);
    }

    const settings = await localProgressProvider.getUISettings();
    const itemOrder = settings.itemOrder || 'default';
    const learningState = await localProgressProvider.getLearningState();
    loadedItems = sortItems(loadedItems, itemOrder, learningState);

    setItems(loadedItems);
    setLoading(false);
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (loading || !canvas || items.length === 0) return;
    const session = new GameSession({
      universe: universeRef.current,
      theme: themeRef.current,
      chapterId,
      mode,
      items,
      startItemId,
      userId: userIdRef.current,
      learningManager,
      currentChapterIndex,
      totalChapters,
    });
    sessionRef.current = session;
    const unsubscribe = session.subscribe(setHud);
    void session.start(canvas);
    return () => {
      unsubscribe();
      session.stop();
      if (sessionRef.current === session) sessionRef.current = null;
    };
  }, [loading, items, chapterId, mode, startItemId, learningManager, currentChapterIndex, totalChapters]);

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
    sessionRef.current?.touchStart(touchPoints(event.touches, canvas));
  };

  const handleTouchMove = (event: React.TouchEvent<HTMLCanvasElement>) => {
    event.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    sessionRef.current?.touchMove(touchPoints(event.touches, canvas));
  };

  const handleTouchEnd = (event: React.TouchEvent<HTMLCanvasElement>) => {
    event.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    sessionRef.current?.touchEnd(touchPoints(event.touches, canvas));
  };

  const rememberSelection = () => {
    localStorage.setItem('wordrush_lastSelection', JSON.stringify({
      universeId: universe.id,
      themeId: theme.id,
      chapterId,
      mode,
    }));
  };

  if (loading) {
    return <div className="loading">Loading chapter...</div>;
  }

  const healthRatio = hud.maxHealth > 0 ? hud.health / hud.maxHealth : 0;

  return (
    <div className="game-container">
      <div className="hud">
        <div className="hud-left">
          <div className={`health-circle ${hud.healthBlink ? 'health-blink' : ''}`}>
            <svg width="60" height="60" viewBox="0 0 60 60">
              <circle
                cx="30"
                cy="30"
                r="24"
                fill="rgba(0, 0, 0, 0.5)"
                stroke="rgba(255, 255, 255, 0.2)"
                strokeWidth="2"
              />
              <circle
                cx="30"
                cy="30"
                r="24"
                fill="none"
                stroke={
                  hud.health <= 0 ? '#000000' :
                  healthRatio <= 0.25 ? '#ff3333' :
                  healthRatio <= 0.5 ? '#ff9933' :
                  '#00ff88'
                }
                strokeWidth="4"
                strokeDasharray={`${2 * Math.PI * 24}`}
                strokeDashoffset={`${2 * Math.PI * 24 * (1 - healthRatio)}`}
                strokeLinecap="round"
                transform="rotate(-90 30 30)"
                style={{
                  filter: hud.health > 0 ? 'drop-shadow(0 0 8px currentColor)' : 'none',
                  transition: 'stroke 0.3s, stroke-dashoffset 0.3s'
                }}
              />
              <text
                x="30"
                y="35"
                textAnchor="middle"
                fill="#ffffff"
                fontSize="16"
                fontWeight="bold"
                style={{ textShadow: '0 0 4px #000' }}
              >
                {hud.health}
              </text>
            </svg>
          </div>
        </div>

        <div className="hud-center">
          <div className="level-info">
            <span className="desktop-only">
              {(() => {
                const currentItem = items[hud.currentItemIndex];
                if (!currentItem) return `${theme.name}`;
                const itemTheme = currentItem.theme || theme.id;
                const itemChapter = currentItem.chapter || chapterId;
                if (loadAllItems && itemTheme !== theme.id) {
                  const themeName = themeNamesCache.get(itemTheme) || itemTheme;
                  const chapterTitle = chapterTitlesCache.get(itemChapter) || itemChapter;
                  return `${themeName} - ${chapterTitle}`;
                }
                return `${theme.name} - ${theme.chapters[itemChapter]?.title || itemChapter}`;
              })()}
            </span>
          </div>
          <div className="item-progress">
            Runde {hud.currentItemIndex + 1}/{hud.itemCount}
          </div>
        </div>

        <div className="hud-right">
          <div className={`score ${hud.scoreAnimation === 'gain' ? 'score-gain' : hud.scoreAnimation === 'loss' ? 'score-loss' : ''}`}>
            <span className="desktop-only">Score: </span><span className="glow-text">{hud.score}</span>
          </div>
          <div className="mode-badge desktop-only">
            {mode === 'lernmodus' ? '🎓 Lern' : '🎯 Shooter'}
          </div>
        </div>
      </div>

      <canvas
        ref={canvasRef}
        className="game-canvas"
        onMouseMove={handleMouseMove}
        onMouseDown={() => sessionRef.current?.shoot()}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        style={{ touchAction: 'none' }}
      />

      {hud.contextVisible && (
        <div className="context-display">
          {hud.contextText}
        </div>
      )}

      {hud.roundTransition && (
        <div className="round-transition">
          <div>Round Complete!</div>
          <div className="score-display">
            {hud.roundScore >= 0 ? '+' : ''}{hud.roundScore} / {hud.roundMaxScore}
          </div>
        </div>
      )}

      {hud.warningBlinks > 0 && !hud.pausedByContext && (
        <div className={`warning-overlay ${hud.warningBlinks % 2 === 0 ? 'visible' : 'hidden'}`}>
          <div className="warning-content">
             {hud.warningText}
          </div>
        </div>
      )}

      {hud.gameOver && (
        <div className="game-over-overlay">
          <div className="game-over-content">
            <h1>💀 Game Over!</h1>
            <div className="final-score">Final Score: {hud.finalScore}</div>
            <button className="restart-button" onClick={() => {
              rememberSelection();
              onExit();
            }}>
              ← Back to Menu
            </button>
          </div>
        </div>
      )}

      {hud.chapterComplete && (
        <div className="game-over-overlay chapter-complete">
          <div className="game-over-content mobile-optimized">
            <h1>🎉 {loadAllItems ? 'Theme Complete!' : 'Chapter Complete!'}</h1>
            {!loadAllItems && totalChapters > 1 && (
              <div className="chapter-progress">
                Chapter {currentChapterIndex + 1} / {totalChapters}
              </div>
            )}
            <div className="final-score">Final Score: {hud.finalScore}</div>
            <div className="chapter-complete-buttons">
              {onNextChapter && !loadAllItems && (
                <button className="restart-button next-chapter-button" onClick={() => {
                  sessionRef.current?.prepareNextChapter();
                  onNextChapter();
                }}>
                  Next Chapter →
                </button>
              )}
              <button className="restart-button" onClick={() => {
                rememberSelection();
                onExit();
              }}>
                ← Back to Menu
              </button>
            </div>
          </div>
        </div>
      )}

      {hud.pausedByContext && !hud.gameOver && !hud.chapterComplete && hud.contextEvent && (
        <ContextPauseOverlay
          data={hud.contextEvent}
          onDismiss={() => sessionRef.current?.dismissContext()}
        />
      )}

      {hud.paused && !hud.pausedByContext && !hud.gameOver && !hud.chapterComplete && (
        <div className="game-over-overlay pause-overlay">
          <div className="game-over-content mobile-optimized">
            <h1>⏸️ Paused</h1>
            <div className="pause-info">
              <div className="pause-stat">
                <span className="pause-label">Score:</span>
                <span className="pause-value">{hud.score}</span>
              </div>
              <div className="pause-stat">
                <span className="pause-label">Runde:</span>
                <span className="pause-value">{hud.currentItemIndex + 1}/{hud.itemCount}</span>
              </div>
              <div className="pause-stat">
                <span className="pause-label">Health:</span>
                <span className="pause-value">{hud.health}/{hud.maxHealth}</span>
              </div>
            </div>
            <div className="pause-buttons">
              <button className="restart-button" onClick={() => sessionRef.current?.setPaused(false)}>
                ▶ Resume
              </button>
              <button className="restart-button secondary" onClick={() => {
                rememberSelection();
                onExit();
              }}>
                ← Exit
              </button>
            </div>
          </div>
        </div>
      )}

      {!hud.pausedByContext && (
        <button
          type="button"
          className="pause-button"
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            sessionRef.current?.togglePause();
          }}
          title={hud.paused ? 'Resume' : 'Pause'}
          aria-label={hud.paused ? 'Resume' : 'Pause'}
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

      {isTouchDevice && (
        <button
          className="fire-button"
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
          🔥
        </button>
      )}
    </div>
  );
};
