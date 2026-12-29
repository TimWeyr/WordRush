/**
 * Galaxy Universe View Component
 * 
 * Renders a rotational horizontal scroll view of planets orbiting a sun:
 * - Sun fixed at bottom-left (25% visible)
 * - Planets on circular orbit
 * - Horizontal scroll rotates the orbit
 * - Inertia and snapping to nearest planet
 * - Focused planet highlighted with glow
 * - Click planet to enter Planet View
 */

import React, { useRef, useEffect, useState, useCallback } from 'react';
import { ViewSwitch } from './progress/ViewSwitch';
import { type Origins, type Launch } from './progress/OrbitStats';
import { useOrbitProgress } from '@/infra/providers/useOrbitProgress';
import { GameLoop } from '@/core/GameLoop';
import { Renderer } from '@/core/Renderer';
import { clientToCanvas, watchCanvasCssSize, syncCanvasCssSize, surfaceSize } from '@/core/canvasSurface';
import { calculatePlanetPositionsOnOrbit, type PlanetLayout } from '@/logic/GalaxyLayout';
import { OrbitMotion } from '@/logic/OrbitMotion';
import { reducedMotion } from '@/effects/DeepSpace';
import { renderUniverseBackground, renderSun, renderPlanetOrbit, renderUniversePlanet, renderPlanetNameLabel, type RenderContext } from './GalaxyRenderer';
import { jsonLoader } from '@/infra/utils/JSONLoader';
import { Settings } from './Settings';
import { GameStartScreen } from './GameStartScreen';
import type { Universe, Theme, Item } from '@/types/content.types';
import type { GameMode } from '@/types/game.types';
import './GalaxyChrome.css';
import './GalaxyUniverseView.css';

const OrbitStats = React.lazy(() => import('./progress/OrbitStats').then(m => ({ default: m.OrbitStats })));

// ============================================================================
// CONSTANTS
// ============================================================================

/** Orbit radius factor (relative to screen diagonal) */
const ORBIT_RADIUS_FACTOR = 0.55; // 55% of screen diagonal

/** Planet hitbox radius multiplier */
const PLANET_HITBOX_MULTIPLIER = 1.5;

/** Sun hitbox radius (25% visible, full size 400px → radius 200px) */
const SUN_HITBOX_RADIUS = 200;

// ============================================================================
// TYPES
// ============================================================================

interface GalaxyUniverseViewProps {
  onStart: Launch;
  onPlanetSelect: (universe: Universe, theme: Theme) => void;
  onUniverseStart?: (universe: Universe, themes: Theme[], mode: GameMode) => void;
  onUniverseChange?: (universeId: string) => void;
  initialFocusedPlanetId?: string | null;
  initialUniverseId?: string | null;
}

// ============================================================================
// COMPONENT
// ============================================================================

export const GalaxyUniverseView: React.FC<GalaxyUniverseViewProps> = ({ 
  onPlanetSelect,
  onStart,
  onUniverseStart,
  onUniverseChange,
  initialFocusedPlanetId,
  initialUniverseId,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gameLoopRef = useRef<GameLoop | null>(null);
  
  // ============================================================================
  // CORE STATE
  // ============================================================================
  
  const [renderer, setRenderer] = useState<Renderer | null>(null);
  const [universes, setUniverses] = useState<Array<{ id: string; name: string; icon: string; available: boolean }>>([]);
  const [selectedUniverse, setSelectedUniverse] = useState<Universe | null>(null);
  const [themes, setThemes] = useState<Theme[]>([]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  
  // ============================================================================
  // UNIVERSE CHAOTIC MODE CONFIRMATION
  // ============================================================================
  
  const [showUniverseConfirmation, setShowUniverseConfirmation] = useState(false);
  const [universeStats, setUniverseStats] = useState<{ themes: number; chapters: number; items: number; freeTierItems: number } | null>(null);
  const [hoveredSun, setHoveredSun] = useState(false);
  const [settingsClosedTrigger, setSettingsClosedTrigger] = useState(0);
  const [galaxyError, setGalaxyError] = useState<string | null>(null);
  
  // ============================================================================
  // ROTATION STATE
  // ============================================================================
  
  // The animation loop owns the position. React only needs the selected data.
  const orbit = useRef(new OrbitMotion());
  const [guestItems, setGuestItems] = useState<Item[]>([]);
  const { progress, player } = useOrbitProgress(selectedUniverse?.id, undefined, false, guestItems);
  const [origins, setOrigins] = useState<Origins>();
  function openStats() {
    setShowUniverseConfirmation(false);
    setOrigins(new Map(planetLayoutsRef.current.map(p => [p.id, p])));
  }
  const focusedPlanetIdRef = useRef<string | null>(null);
  const drag = useRef<{
    pointer: number; x: number; y: number; origin: number; lastTime: number;
    axis?: 'x' | 'y'; speed: number;
  } | null>(null);
  const requestId = useRef(0);

  // Layout cache
  const planetLayoutsRef = useRef<PlanetLayout[]>([]);
  
  // ============================================================================
  // DATA LOADING
  // ============================================================================
  
  useEffect(() => {
    loadData();
  }, []);

  // Restore a planet by ID. An angle saved on a wide screen points elsewhere on a phone.
  useEffect(() => {
    const index = themes.findIndex(t => t.id === initialFocusedPlanetId);
    orbit.current.reset(Math.max(0, index));
    focusedPlanetIdRef.current = themes[Math.max(0, index)]?.id ?? null;
    drag.current = null;
    planetLayoutsRef.current = [];
  }, [themes, initialFocusedPlanetId]);
  
  const loadData = async () => {
    setGalaxyError(null);
    console.log('📋 Loading universe list...');
    let loadedUniverses: Array<{ id: string; name: string; icon: string; available: boolean }>;
    try {
      loadedUniverses = await jsonLoader.loadUniversesList();
    } catch (error) {
      console.error('Failed to load universes:', error);
      setGalaxyError(error instanceof Error ? error.message : 'Die Galaxie konnte nicht geladen werden.');
      return;
    }
    setUniverses(loadedUniverses);
    
    // A universe in the link wins. Otherwise restore the last visit, then the first world.
    const lastSelectionStr = localStorage.getItem('wordrush_lastSelection');
    let rememberedUniverseId: string | null = null;

    if (lastSelectionStr) {
      try {
        const lastSelection = JSON.parse(lastSelectionStr);
        rememberedUniverseId = lastSelection.universeId;
      } catch (error) {
        console.warn('Failed to restore last selection:', error);
      }
    }

    const linkedUniverse = initialUniverseId && loadedUniverses.find(u => u.id === initialUniverseId)
      ? initialUniverseId
      : null;
    const fallbackUniverse = rememberedUniverseId && loadedUniverses.find(u => u.id === rememberedUniverseId)
      ? rememberedUniverseId
      : loadedUniverses[0]?.id;

    if (linkedUniverse) {
      await selectUniverse(linkedUniverse);
    } else if (fallbackUniverse) {
      await selectUniverse(fallbackUniverse);
    }
  };
  
  const selectUniverse = async (universeId: string) => {
    const request = ++requestId.current;
    const loaded = await jsonLoader.loadGalaxyView(universeId);
    if (request !== requestId.current) return;
    if (!loaded.ok) {
      setGalaxyError(loaded.error);
      setThemes([]);
      return;
    }
    if (!loaded.data.universe) {
      setGalaxyError('Diese Welt wurde nicht gefunden.');
      setThemes([]);
      return;
    }

    const fullUniverse = loaded.data.universe;
    const loadedThemes = [...loaded.data.themes].sort((a, b) =>
      a.name.localeCompare(b.name, 'de', {numeric:true}) || a.id.localeCompare(b.id, 'de'));
    setGalaxyError(null);
    setSelectedUniverse(fullUniverse);
    setThemes(loadedThemes);
    onUniverseChange?.(fullUniverse.id);

    // Save selection
    const selection = {
      universeId: fullUniverse.id,
      themeId: '',
      chapterId: '',
      mode: 'lernmodus'
    };
    localStorage.setItem('wordrush_lastSelection', JSON.stringify(selection));
    
    // 🚀 BACKGROUND PRELOAD: Cache all theme items for instant Planet View
    // This runs async without blocking UI
    setGuestItems([]);
    void preloadThemeItems(universeId, loadedThemes).then(items => {
      if (request === requestId.current) setGuestItems(items);
    });
  };
  
  /**
   * Preload all items for all themes in background
   * This caches the data so Planet View is instant
   */
  const preloadThemeItems = async (universeId: string, themes: Theme[]) => {
    console.log(`🔄 [Preload] Starting background preload for ${themes.length} themes...`);
    console.time('⏱️ Background preload');
    
    const preloadPromises = themes.map(async (theme) => {
      try {
        const items: Item[] = [];
        for (const chapterId of Object.keys(theme.chapters)) {
          const chapterItems = await jsonLoader.loadChapter(universeId, theme.id, chapterId);
          items.push(...chapterItems);
        }
        console.log(`✅ [Preload] Cached ${items.length} items for theme ${theme.id}`);
        return { themeId: theme.id, items };
      } catch (error) {
        console.warn(`⚠️ [Preload] Failed to cache theme ${theme.id}:`, error);
        return { themeId: theme.id, items: [] };
      }
    });
    
    // Wait for all preloads (but don't block UI)
    const result = await Promise.all(preloadPromises);
    console.timeEnd('⏱️ Background preload');
    return result.flatMap(r => r.items);
  };
  

  
  // ============================================================================
  // SUN CLICK HANDLER (Universe Chaotic Mode)
  // ============================================================================
  
  const handleSunClick = async () => {
    if (!selectedUniverse || themes.length === 0) return;
    
    // Calculate stats: count all chapters and items
    console.log('🌟 Sun clicked! Calculating universe stats...');
    
    let totalChapters = 0;
    let totalItems = 0;
    let totalFreeTierItems = 0;
    
    for (const theme of themes) {
      const chapterIds = Object.keys(theme.chapters);
      totalChapters += chapterIds.length;
      
      // Load items for each chapter to count them
      for (const chapterId of chapterIds) {
        try {
          const items = (await jsonLoader.loadChapter(selectedUniverse.id, theme.id, chapterId))
            .filter(item => item.published !== false && (item.correct.length || item.distractors.length));
          totalItems += items.length;
          totalFreeTierItems += items.filter(item => item.freeTier).length;
        } catch (error) {
          console.warn(`Failed to load chapter ${chapterId}:`, error);
        }
      }
    }
    
    console.log(`📊 Universe stats: ${themes.length} themes, ${totalChapters} chapters, ${totalItems} items (${totalFreeTierItems} freeTier)`);
    
    // Show confirmation dialog
    setUniverseStats({
      themes: themes.length,
      chapters: totalChapters,
      items: totalItems,
      freeTierItems: totalFreeTierItems
    });
    setShowUniverseConfirmation(true);
  };
  
  const handleUniverseConfirm = async (gameMode: 'lernmodus' | 'shooter') => {
    if (!selectedUniverse || !onUniverseStart) {
      console.warn('⚠️ Cannot start universe mode: missing universe or callback');
      return;
    }
    
    // Use the gameMode passed from GameStartScreen (already up-to-date)
    const mode: GameMode = gameMode;
    
    console.log('🚀 Starting Universe Chaotic Mode with mode:', mode);
    setShowUniverseConfirmation(false);
    
    // Call the callback with all themes
    onUniverseStart(selectedUniverse, themes, mode);
  };
  
  const handleUniverseCancel = () => {
    setShowUniverseConfirmation(false);
    setUniverseStats(null);
  };
  
  // ============================================================================
  // CANVAS INITIALIZATION
  // ============================================================================
  
  useEffect(() => {
    if (!canvasRef.current) return;
    
    const canvas = canvasRef.current;
    const { width, height } = syncCanvasCssSize(canvas);
    
    const newRenderer = new Renderer(canvas);
    setRenderer(newRenderer);
    
    console.log(`🎨 Universe View Canvas initialized: ${width}x${height}`);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !renderer) return;
    return watchCanvasCssSize(canvas, (width, height) => {
      renderer.resize(width, height);
    });
  }, [renderer]);
  
  // ============================================================================
  // LAYOUT CALCULATION
  // ============================================================================
  
  const calculateLayouts = useCallback(() => {
    if (!renderer || themes.length === 0) return;
    
    const canvas = surfaceSize(renderer.getContext().canvas);
    
    // Sun/orbit center at bottom-left corner (EXACT corner)
    const centerX = 0;
    const centerY = canvas.height;
    
    // Calculate dynamic orbit radius based on screen size
    // Use diagonal to ensure orbit fits on all screen sizes
    const screenDiagonal = Math.sqrt(canvas.width * canvas.width + canvas.height * canvas.height);
    const orbitRadius = screenDiagonal * ORBIT_RADIUS_FACTOR;
    
    // The center ray depends on the aspect ratio. Position zero always points at it.
    const position = orbit.current.position;
    const direction = Math.atan2(-canvas.height, canvas.width);
    planetLayoutsRef.current = calculatePlanetPositionsOnOrbit(
      themes, direction - position * Math.PI * 2 / themes.length, centerX, centerY, orbitRadius
    );
    focusedPlanetIdRef.current = themes[orbit.current.focus(themes.length)].id;
  }, [renderer, themes]);
  
  // NOTE: calculateLayouts is now called ONLY inside the GameLoop render() function.
  // This ensures no React state updates happen in GameLoop paths, preventing feedback loops.
  // The duplicate useEffect that called calculateLayouts() has been removed.
  
  // ============================================================================
  // RENDERING
  // ============================================================================
  
  const render = useCallback(() => {
    if (!renderer || !selectedUniverse) return;
    
    // Read the current orbit position once per frame.
    // This ensures layouts are always in sync with the game state.
    calculateLayouts();
    
    renderer.clear();
    
    const ctx = renderer.getContext();
    const canvas = surfaceSize(ctx.canvas);
    
    // Create render context
    const renderContext: RenderContext = {
      renderer,
      camera: null as any, // Not used in universe view
      hoveredElement: null,
      selectedElement: null,
      themeProgress: new Map(),
      allItems: [],
      learningState: {},
      universe: selectedUniverse,
      planetLayouts: planetLayoutsRef.current,
      moonLayouts: new Map()
    };
    
    // Layer 1: Background gradient
    renderUniverseBackground(selectedUniverse, renderContext);
    
    // Layer 2: Sun (fixed at bottom-left, no rotation needed as orbit center is at sun)
    renderSun(renderContext);
    
    // Layer 3: Planet orbit (centered at bottom-left)
    // Calculate orbit radius (same as in calculateLayouts)
    const screenDiagonal = Math.sqrt(canvas.width * canvas.width + canvas.height * canvas.height);
    const orbitRadius = screenDiagonal * ORBIT_RADIUS_FACTOR;
    renderPlanetOrbit(orbitRadius, 0, canvas.height, renderContext);
    
    // Layer 4: Planets
    // IMPORTANT: Use focusedPlanetIdRef.current (not React state) to avoid feedback loops
    for (const planet of planetLayoutsRef.current) {
      const isFocused = planet.id === focusedPlanetIdRef.current;
      renderUniversePlanet(planet, isFocused, renderContext, progress?.planets.get(planet.id));
    }
    
    // Layer 5: Planet name label (if focused)
    if (focusedPlanetIdRef.current) {
      const focusedPlanet = planetLayoutsRef.current.find(p => p.id === focusedPlanetIdRef.current);
      if (focusedPlanet) {
        renderPlanetNameLabel(focusedPlanet.theme.name, selectedUniverse, renderContext);
      }
    }
  }, [renderer, selectedUniverse, calculateLayouts, progress]);

  const update = useCallback((dt: number) => {
    orbit.current.update(dt);
  }, []);
  
  // ============================================================================
  // GAME LOOP
  // ============================================================================
  
  useEffect(() => {
    if (!renderer || origins) return;
    
    const loop = new GameLoop(update, render);
    gameLoopRef.current = loop;
    loop.start();
    
    return () => {
      loop.stop();
      if (gameLoopRef.current === loop) {
        gameLoopRef.current = null;
      }
    };
  }, [renderer, update, render, origins]);
  
  function chooseFocused() {
    const focused = themes.find(theme => theme.id === focusedPlanetIdRef.current);
    if (selectedUniverse && focused) onPlanetSelect(selectedUniverse, focused);
  }

  function selectAt(x: number, y: number, canvas: HTMLCanvasElement) {
    if (!selectedUniverse) return;
    const point = clientToCanvas(canvas, x, y);
    const distance = (planet: PlanetLayout) => Math.hypot(point.x - planet.x, point.y - planet.y);
    const nearest = planetLayoutsRef.current.reduce<PlanetLayout | undefined>((best, p) =>
      !best || distance(p) < distance(best) ? p : best, undefined);
    if (nearest && distance(nearest) < nearest.radius * PLANET_HITBOX_MULTIPLIER) {
      onPlanetSelect(selectedUniverse, nearest.theme);
    } else if (Math.hypot(point.x, point.y - surfaceSize(canvas).height) < SUN_HITBOX_RADIUS) {
      void handleSunClick();
    }
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!e.isPrimary || e.button !== 0 || !themes.length) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setHoveredSun(false);
    const origin = orbit.current.position;
    orbit.current.drag(origin);
    drag.current = { pointer:e.pointerId, x:e.clientX, y:e.clientY, origin, lastTime:e.timeStamp, speed:0 };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = drag.current;
    if (!d) {
      if (e.pointerType === 'mouse') {
        const point = clientToCanvas(e.currentTarget, e.clientX, e.clientY);
        setHoveredSun(Math.hypot(point.x, point.y - e.currentTarget.height) < SUN_HITBOX_RADIUS);
      }
      return;
    }
    if (d.pointer !== e.pointerId || themes.length < 2) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.axis) {
      if (Math.hypot(dx, dy) < 6) return;
      d.axis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
    }
    const pixels = Math.max(100, Math.min(195, e.currentTarget.clientWidth * 0.36));
    const next = d.origin - (d.axis === 'x' ? dx : dy) / pixels;
    const dt = Math.max(8, e.timeStamp - d.lastTime);
    const speed = (next - orbit.current.position) * 1000 / dt;
    d.speed = dt > 100 ? speed : d.speed * 0.45 + speed * 0.55;
    d.lastTime = e.timeStamp;
    orbit.current.drag(next);
  };

  const finishPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId) return;
    drag.current = null;
    const released = e.type === 'pointerup';
    const recent = released && e.timeStamp - d.lastTime < 85;
    orbit.current.release(recent && d.axis ? d.speed : 0, reducedMotion());
    if (released && !d.axis && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) {
      selectAt(e.clientX, e.clientY, e.currentTarget);
    }
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || themes.length < 2) return;
    const handleWheel = (e: WheelEvent) => {
      if (e.ctrlKey || drag.current) return;
      e.preventDefault();
      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      const units = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? surfaceSize(canvas).height : 1;
      orbit.current.wheel(Math.max(-1, Math.min(1, delta * units / 150)), reducedMotion());
    };
    canvas.addEventListener('wheel', handleWheel, { passive:false });
    return () => canvas.removeEventListener('wheel', handleWheel);
  }, [themes.length]);

  // ============================================================================
  // RENDER UI
  // ============================================================================
  
  return (
    <div className="galaxy-universe-view">
      <button className="settings-icon-button" onClick={() => setSettingsOpen(true)} title="Einstellungen" aria-label="Einstellungen">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
          <path d="M3 6h4m4 0h10M3 12h10m4 0h4M3 18h5m4 0h9"/>
          <circle cx="9" cy="6" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="10" cy="18" r="2"/>
        </svg>
      </button>
      <Settings onProgress={selectedUniverse && !origins ? openStats : undefined} isOpen={settingsOpen} onClose={() => {
        setSettingsOpen(false);
        // Trigger reload in GameStartScreen
        setSettingsClosedTrigger(prev => prev + 1);
      }} />
      
      {selectedUniverse && <ViewSwitch toggle={openStats}/>}
      {origins && selectedUniverse && <React.Suspense fallback={<div role="status" className="orbit-loading">Statistik öffnet …</div>}>
        <OrbitStats key={selectedUniverse.id + (player ?? '')}
        world={selectedUniverse} origins={origins} settingsVersion={settingsClosedTrigger}
        onClose={() => setOrigins(undefined)} settings={() => setSettingsOpen(true)}
        onStart={onStart}/>
      </React.Suspense>}
      {galaxyError && (
        <div className="galaxy-load-error" role="alert">
          <span>Die Galaxie konnte nicht geladen werden.</span>
          <button type="button" onClick={() => { void loadData(); }}>Erneut versuchen</button>
        </div>
      )}

      <div className="galaxy-universe-controls">
        <select
          value={selectedUniverse?.id || ''}
          onChange={(e) => selectUniverse(e.target.value)}
          className="universe-select"
          aria-label="Universum auswählen"
        >
          {universes.map(u => (
            <option key={u.id} value={u.id}>
              {u.name}
            </option>
          ))}
        </select>
      </div>
      
      <canvas
        ref={canvasRef}
        className="galaxy-universe-canvas"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishPointer}
        onPointerCancel={finishPointer}
        onLostPointerCapture={finishPointer}
        onPointerLeave={() => setHoveredSun(false)}
      />
      
      {themes.length > 0 && (
        <div className="orbit-guide" role="group" aria-label="Planeten">
          {themes.length > 1 && <div className="orbit-turn">
            <button type="button" aria-label="Vorheriger Planet" onClick={() => orbit.current.step(-1, reducedMotion())}>←</button>
            <span>Bahn drehen</span>
            <button type="button" aria-label="Nächster Planet" onClick={() => orbit.current.step(1, reducedMotion())}>→</button>
          </div>}
          <button type="button" className="orbit-select" onClick={chooseFocused}>Planet auswählen</button>
        </div>
      )}
      {/* Sun Hover Tooltip */}
      {hoveredSun && selectedUniverse && (
        <div className="sun-tooltip">
          <div className="sun-tooltip-content">
            <div className="sun-tooltip-title">{selectedUniverse.name}</div>
            <div className="sun-tooltip-subtitle">Zufallsflug</div>
            <div className="sun-tooltip-hint">Alle Themen spielen</div>
          </div>
        </div>
      )}
      
      {/* Universe Chaotic Mode Confirmation Dialog */}
      {showUniverseConfirmation && universeStats && selectedUniverse && (
        <GameStartScreen
          key={settingsClosedTrigger} // Force reload when settings close
          name={selectedUniverse.name}
          itemCount={universeStats.items}
          freeTierItemCount={universeStats.freeTierItems}
          colorPrimary={selectedUniverse.colorPrimary}
          colorAccent={selectedUniverse.colorAccent}
          onConfirm={handleUniverseConfirm}
          onCancel={handleUniverseCancel}
          onOpenSettings={() => setSettingsOpen(true)}
          icon="🌟"
          additionalStats={[
            { value: universeStats.themes, label: 'Themes' },
            { value: universeStats.chapters, label: 'Chapters' }
          ]}
        />
      )}
    </div>
  );
};

