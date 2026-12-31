/**
 * Galaxy Planet View Component
 * 
 * Renders a single planet with its moons:
 * - Planet centered on screen
 * - Moons orbit around planet
 * - Pan and zoom controls
 * - Click moon/level/item to start game
 * - Back button returns to Universe View
 */

import React, { useRef, useEffect, useState, useCallback } from 'react';
import { ViewSwitch } from './progress/ViewSwitch';
import { type Origins } from './progress/OrbitStats';
import { useOrbitProgress } from '@/infra/providers/useOrbitProgress';
import { progressText, takeFlight } from '@/logic/orbitProgress';
import { paintReturn, planReturn, type Arrival } from './progress/paintReturn';
import { GameLoop } from '@/core/GameLoop';
import { paintWorld } from '@/effects/Worlds';
import { moonColors } from '@/logic/wordColor';
import { paintSpace, reducedMotion } from '@/effects/DeepSpace';
import { Renderer } from '@/core/Renderer';
import { clientToCanvas, watchCanvasCssSize, syncCanvasCssSize, surfaceSize } from '@/core/canvasSurface';
import { GalaxyCamera } from '@/logic/GalaxyCamera';
import { calculateMoonPositionsAdaptive, calculateItemPositions, calculateLevelRings, type PlanetLayout, type MoonLayout, type ItemLayout, type LevelRingLayout } from '@/logic/GalaxyLayout';
import { renderMoon, renderMoonLabel, renderItemParticle, renderLevelRing, renderConnectionLines, renderProgressArc, type RenderContext } from './GalaxyRenderer';
import { MoonParticleEffect } from '@/effects/MoonParticleEffect';
import { jsonLoader } from '@/infra/utils/JSONLoader';
import { localProgressProvider } from '@/infra/providers/LocalProgressProvider';
import { Settings } from './Settings';
import { GameStartScreen } from './GameStartScreen';
import { BossButton } from './BossButton';
import { TrainingButton, type StartTraining } from './TrainingButton';
import type { Universe, Theme, Item } from '@/types/content.types';
import type { GameMode } from '@/types/game.types';
import './GalaxyChrome.css';
import './GalaxyPlanetView.css';

const OrbitStats = React.lazy(() => import('./progress/OrbitStats').then(m => ({ default: m.OrbitStats })));

// ============================================================================
// CONSTANTS
// ============================================================================

const ITEM_VISIBILITY_ZOOM_THRESHOLD = 1.8;
const MOON_DIRECT_START_ZOOM_THRESHOLD = 1.8;
const ITEM_HITBOX_RADIUS = 10;
const LEVEL_RING_HITBOX_WIDTH = 5;
// At overview scale shrink bodies with their orbits. Keep close-ups at the designed size.
function bodyScale(zoom: number) { return Math.min(1, zoom / 0.65); }
function moonSize(moon: MoonLayout, zoom: number) {
  return Math.min(51, moon.radius * bodyScale(zoom) * Math.max(1, zoom * .87));
}

// ============================================================================
// TYPES
// ============================================================================

interface GalaxyPlanetViewProps {
  universe: Universe;
  theme: Theme;
  mode: GameMode;
  onBack: () => void;
  onTraining?: StartTraining;
  onStart: (
    universe: Universe,
    theme: Theme,
    chapterIds: string | string[],
    mode: GameMode,
    itemId?: string,
    levelFilter?: number,
    loadAllItems?: boolean
  ) => void;
}

interface HoveredElement {
  type: 'moon' | 'item' | 'levelRing';
  id: string;
  level?: number;
  moonId?: string;
  x: number;
  y: number;
}

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

interface HoverReadout {
  title: string;
  score?: string;
  note?: string;
}

function saveCameraStateHelper(
  universeId: string,
  camera: GalaxyCamera
): void {
  localProgressProvider.saveGalaxyCameraState(
    universeId,
    camera.x,
    camera.y,
    camera.zoom
  );
}

// ============================================================================
// COMPONENT
// ============================================================================

export const GalaxyPlanetView: React.FC<GalaxyPlanetViewProps> = ({
  universe,
  theme,
  mode,
  onBack,
  onTraining,
  onStart
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gameLoopRef = useRef<GameLoop | null>(null);
  
  // ============================================================================
  // CORE STATE
  // ============================================================================
  
  const [renderer, setRenderer] = useState<Renderer | null>(null);
  const [camera, setCamera] = useState<GalaxyCamera | null>(null);
  const [allItems, setAllItems] = useState<Item[]>([]);
  const [loadFailed, setLoadFailed] = useState(false);
  const {progress,player} = useOrbitProgress(universe.id,theme.id,false,allItems);
  const [origins,setOrigins] = useState<Origins>();
  const [notice,setNotice] = useState<{title: string; correct: number; played: number}>();
  const arrival = useRef<Arrival | null>(null);
  const [focusedMoon,setFocusedMoon] = useState<string>();
  const lastFocus = useRef<string | undefined>(undefined);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsClosedTrigger, setSettingsClosedTrigger] = useState(0);
  
  // ============================================================================
  // LAUNCH SCREEN STATE
  // ============================================================================
  
  const [showLaunchScreen, setShowLaunchScreen] = useState(false);
  const [launchScreenData, setLaunchScreenData] = useState<{
    name: string;
    itemCount: number;
    freeTierItemCount?: number;
    colorPrimary: string;
    colorAccent: string;
    icon: string;
    chapterIds: string | string[];
    itemId?: string;
    levelFilter?: number;
    loadAllItems?: boolean;
  } | null>(null);
  
  // ============================================================================
  // LAYOUT STATE (Refs for performance)
  // ============================================================================
  
  const planetLayoutRef = useRef<PlanetLayout | null>(null);
  const moonLayoutsRef = useRef<MoonLayout[]>([]);
  const itemLayoutsRef = useRef<Map<string, ItemLayout[]>>(new Map());
  const levelRingsRef = useRef<Map<string, LevelRingLayout[]>>(new Map());
  const moonParticleEffectsRef = useRef<Map<string, MoonParticleEffect>>(new Map());
  
  // ============================================================================
  // INTERACTION STATE
  // ============================================================================
  
  const [hoveredElement, setHoveredElement] = useState<HoveredElement | null>(null);
  const [hoverReadout, setHoverReadout] = useState<HoverReadout | null>(null);
  
  function openStats(fromSettings: boolean) {
    setShowLaunchScreen(false);
    const points: Origins = new Map();
    if (camera) {
      for (const moon of moonLayoutsRef.current) {
        points.set(moon.chapterId, {...camera.worldToScreen(moon),radius:moonSize(moon,camera.zoom)});
      }
      const planet = planetLayoutRef.current;
      if (planet) points.set(planet.id,{...camera.worldToScreen(planet),radius:planet.radius*bodyScale(camera.zoom)});
    }
    setStatsRoot(fromSettings);
    setOrigins(points);
  }
  const [statsRoot,setStatsRoot] = useState(false);
  const fitOverview = useRef<(() => void) | null>(null);
  const movedMouse = useRef(false);
  const mouseOrigin = useRef({ x: 0, y: 0 });
  const isDragging = useRef(false);
  const dragStart = useRef<{ x: number; y: number } | null>(null);
  const lastTouchDistance = useRef<number | null>(null);
  const suppressHoverUntil = useRef(0);
  const hoverKey = useRef('');
  const hasMovedDuringTouch = useRef(false);
  
  // ============================================================================
  // DATA LOADING
  // ============================================================================
  
  useEffect(() => {
    loadData();
  }, [universe.id, theme.id]);
  
  // ============================================================================
  // LAUNCH SCREEN HANDLERS
  // ============================================================================
  
  const showLaunchScreenForSelection = async (
    name: string,
    chapterIds: string | string[],
    itemId?: string,
    levelFilter?: number,
    loadAllItems?: boolean,
    icon: string = '🚀'
  ) => {
    // Calculate item count and freeTier count
    let itemCount = 0;
    let freeTierCount = 0;
    const chapterIdArray = Array.isArray(chapterIds) ? chapterIds : [chapterIds];
    
    for (const chapterId of chapterIdArray) {
      const chapterItems = allItems.filter(item => item.chapter === chapterId);
      
      if (itemId) {
        // Single item
        const singleItem = chapterItems.find(i => i.id === itemId);
        itemCount = 1;
        freeTierCount = singleItem?.freeTier ? 1 : 0;
      } else if (levelFilter !== undefined) {
        // Level filter
        const levelItems = chapterItems.filter(item => item.level === levelFilter);
        itemCount += levelItems.length;
        freeTierCount += levelItems.filter(item => item.freeTier).length;
      } else {
        // All items in chapter(s)
        itemCount += chapterItems.length;
        freeTierCount += chapterItems.filter(item => item.freeTier).length;
      }
    }
    
    // Set launch screen data
    setLaunchScreenData({
      name,
      itemCount,
      freeTierItemCount: freeTierCount,
      colorPrimary: theme.colorPrimary,
      colorAccent: theme.colorAccent,
      icon,
      chapterIds,
      itemId,
      levelFilter,
      loadAllItems
    });
    setShowLaunchScreen(true);
  };
  
  const handleLaunchConfirm = (gameMode: 'lernmodus' | 'shooter') => {
    if (!launchScreenData || !camera) return;
    
    saveCameraStateHelper(universe.id, camera);
    
    // Use the gameMode passed from GameStartScreen (already up-to-date)
    console.log('🚀 [PlanetView] Starting with game mode:', gameMode);
    
    onStart(
      universe,
      theme,
      launchScreenData.chapterIds,
      gameMode, // Use the passed gameMode instead of the stale 'mode' variable
      launchScreenData.itemId,
      launchScreenData.levelFilter,
      launchScreenData.loadAllItems
    );
    
    setShowLaunchScreen(false);
    setLaunchScreenData(null);
  };
  
  const handleLaunchCancel = () => {
    setShowLaunchScreen(false);
    setLaunchScreenData(null);
  };
  
  const loadData = async () => {
    console.log(`🌍 [PlanetView] Loading data for theme: ${theme.id}...`);
    console.time('⏱️ [PlanetView] Total load time');
    
    // Save selection for PDF export (theme selected, but no chapter)
    const selection = {
      universeId: universe.id,
      themeId: theme.id,
      chapterId: '', // Empty string = no chapter selected (export entire theme)
      mode: mode
    };
    localStorage.setItem('wordrush_lastSelection', JSON.stringify(selection));
    
    // Load the missing chapters of this planet together
    console.time('⏱️ [PlanetView] Item loading');
    const chapterIds = Object.keys(theme.chapters);
    setLoadFailed(false);
    let loaded: Item[];
    try {
      loaded = await jsonLoader.loadAllThemeItems(universe.id, theme.id, chapterIds);
    } catch (error) {
      console.error('Failed to load planet:', error);
      setLoadFailed(true);
      return;
    }
    const themeItems = loaded.filter(item => item.published !== false && (item.correct.length || item.distractors.length));
    console.timeEnd('⏱️ [PlanetView] Item loading');
    
    console.log(`✅ [PlanetView] Loaded ${themeItems.length} items for ${chapterIds.length} chapters`);
    console.timeEnd('⏱️ [PlanetView] Total load time');
    setAllItems(themeItems);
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
    
    const newCamera = new GalaxyCamera(width, height);
    setCamera(newCamera);
    
    console.log(`🎨 Planet View Canvas initialized: ${width}x${height}`);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !renderer || !camera) return;
    return watchCanvasCssSize(canvas, (width, height) => {
      renderer.resize(width, height);
      // Layout coordinates stay in world space. Keep the point under the camera fixed.
      camera.setScreenSize(width, height);
      fitOverview.current?.();
    });
  }, [renderer, camera]);
  
  // ============================================================================
  // LAYOUT CALCULATION
  // ============================================================================
  
  const byChapter = React.useMemo(() => {
    const groups = new Map<string,Item[]>();
    for (const item of allItems) {
      const group = groups.get(item.chapter) ?? [];
      group.push(item);
      groups.set(item.chapter,group);
    }
    return groups;
  },[allItems]);
  const lookup = React.useMemo(() => {
    const result = new Map<string,Map<string,Item>>();
    for (const [chapter, items] of byChapter) result.set(chapter,new Map(items.map(item => [item.id,item])));
    return result;
  },[byChapter]);
  const roundNotes = React.useMemo(() => {
    const describe = (rows: Item[]) => {
      const total = rows.length + (rows.length === 1 ? ' Runde' : ' Runden');
      return player ? total : total + ' · ' + rows.filter(row => row.freeTier).length + ' als Gast spielbar';
    };
    const chapters = new Map<string, string>();
    for (const [id, rows] of byChapter) chapters.set(id, describe(rows));
    return { planet: describe(allItems), chapters };
  }, [allItems, byChapter, player]);
  const calculateLayouts = useCallback(() => {
    if (!renderer || !camera) return;
    
    const canvas = surfaceSize(renderer.getContext().canvas);
    const centerX = canvas.width / 2;
    const centerY = canvas.height / 2;
    
    // Planet at center (increased radius from 50 to 80 to be more dominant)
    planetLayoutRef.current = {
      id: theme.id,
      x: centerX,
      y: centerY,
      radius: 80,
      theme
    };
    
    // Calculate moon positions
    moonLayoutsRef.current = calculateMoonPositionsAdaptive(
      theme.chapters,
      centerX,
      centerY,
      byChapter
    );
    
    // Calculate item positions and level rings for each moon
    itemLayoutsRef.current.clear();
    levelRingsRef.current.clear();
    moonParticleEffectsRef.current.clear();
    
    for (const moon of moonLayoutsRef.current) {
      const chapterItems = byChapter.get(moon.chapterId) ?? [];
      
      const items = calculateItemPositions(chapterItems, moon.x, moon.y);
      itemLayoutsRef.current.set(moon.id, items);
      
      const rings = calculateLevelRings(chapterItems, moon.id, moon.chapterId);
      levelRingsRef.current.set(moon.id, rings);
      
    }

    // Fit the real outer rings below the controls. Keep the same world positions on resize.
    let left = centerX - 140, right = centerX + 140, top = centerY - 140, bottom = centerY + 140;
    for (const moon of moonLayoutsRef.current) {
      const rings = levelRingsRef.current.get(moon.id) || [];
      const extent = Math.max(70, rings[rings.length - 1]?.radius || 0);
      left = Math.min(left, moon.x - extent);
      right = Math.max(right, moon.x + extent);
      top = Math.min(top, moon.y - extent);
      bottom = Math.max(bottom, moon.y + extent);
    }
    fitOverview.current = () => {
      const fit = Math.min((canvas.width - 30) / (right - left), (canvas.height - 110) / (bottom - top));
      camera.minZoom = Math.min(0.5, Math.max(0.28, fit));
      const zoom = Math.max(camera.minZoom, Math.min(0.82, fit));
      camera.setPositionImmediate((left + right) / 2, (top + bottom) / 2 - 30 / zoom, zoom);
    };
    fitOverview.current();
  }, [renderer, camera, theme, byChapter]);
  
  useEffect(() => {
    if (allItems.length > 0) {
      calculateLayouts();
    }
  }, [calculateLayouts, allItems.length]);

  // A refresh should update the glow without resetting the camera or zoom.
  useEffect(() => {
    const effects = moonParticleEffectsRef.current;
    effects.clear();
    if (!progress || reducedMotion()) return;
    for (const moon of moonLayoutsRef.current) {
      const counts = progress.moons.get(theme.id+'/'+moon.chapterId);
      if (!counts || !counts.total || counts.secure !== counts.total) continue;
      const effect = new MoonParticleEffect(moon.x, moon.y, [theme.colorPrimary, theme.colorAccent]);
      effect.activate();
      effects.set(moon.id, effect);
    }
  },[calculateLayouts, progress, theme]);
  
  // ============================================================================
  // RENDERING
  // ============================================================================
  
  useEffect(() => {
    if (!camera || !renderer || !allItems.length) return;
    const event = takeFlight(player, universe.id, theme.id);
    if (!event?.rounds.length) return;
    const moons = moonLayoutsRef.current;
    const items = itemLayoutsRef.current;
    const { rounds } = event;
    const chapters = new Set(rounds.map(r => r.chapter));
    const title = rounds.length === 1 ? rounds[0].title :
      rounds.length + ' Runden' + (chapters.size > 1 ? ' · ' + chapters.size + ' Monde' : '');
    setNotice({ title, correct: rounds.reduce((n,r) => n + r.correct, 0),
      played: rounds.reduce((n,r) => n + r.played, 0) });

    // A planet launch keeps the overview. A moon launch fits all the visited rings.
    const moon = moons.find(m => m.chapterId === rounds[0].chapter);
    if (!event.wholePlanet && chapters.size === 1 && moon) {
      const visited = new Set(rounds.map(r => r.id));
      const targets = items.get(moon.id)?.filter(i => visited.has(i.itemId)) ?? [];
      const canvas = surfaceSize(renderer.getContext().canvas);
      const radius = Math.max(65, ...targets.map(t => Math.hypot(t.x - moon.x, t.y - moon.y)));
      const zoom = Math.min(3.2, (canvas.width - 44) / (2 * radius), (canvas.height - 155) / (2 * radius));
      fitOverview.current = null;
      camera.setPositionImmediate(moon.x, moon.y + 23 / Math.max(.25,zoom), zoom);
    }
    if (!reducedMotion()) {
      arrival.current = { start: performance.now(), sparks: planReturn(event, moons, items),
        y: Math.min(.95, Math.max(.05, event.origin?.y ?? .1)) };
    }
  },[camera,renderer,allItems,player,theme.id,universe.id]);
  useEffect(() => {
    if (!notice) return;
    const timeout=setTimeout(() => setNotice(undefined),4800);
    return () => clearTimeout(timeout);
  },[notice]);

  const render = useCallback(() => {
    if (!renderer || !camera) return;
    
    renderer.clear();
    
    paintSpace(renderer.getContext(), universe.id, theme.colorPrimary);
    
    const planet = planetLayoutRef.current;
    if (!planet) return;
    
    // Create render context
    const renderContext: RenderContext = {
      renderer,
      camera,
      hoveredElement: hoveredElement ? {
        type: hoveredElement.type,
        id: hoveredElement.id,
        level: hoveredElement.level,
        moonId: hoveredElement.moonId
      } : null,
      selectedElement: null,
      themeProgress: new Map(),
      allItems,
      learningState: {},
      universe,
      planetLayouts: [planet],
      moonLayouts: new Map([[planet.id, moonLayoutsRef.current]])
    };
    
    // Layer 1: Connection lines (behind everything)
    renderConnectionLines(planet, moonLayoutsRef.current, renderContext);
    
    // Layer 2: Moons and level rings (behind planet)
    for (const moon of moonLayoutsRef.current) {
      // Render level rings first (furthest back)
      const rings = levelRingsRef.current.get(moon.id) || [];
      for (const ring of rings) {
        renderLevelRing(ring, moon, renderContext, progress?.rings.get(theme.id+'/'+moon.chapterId+'/'+ring.level));
      }
      
      // Then render moon (on top of rings)
      renderMoon({ ...moon, radius: moonSize(moon,camera.zoom) }, renderContext,
        progress?.moons.get(theme.id+'/'+moon.chapterId), moonColors(theme.chapters).get(moon.chapterId));

      // Update and render moon particle effect
      const effect = moonParticleEffectsRef.current.get(moon.id);
      if (effect) {
        const moonScreenPos = camera.worldToScreen({ x: moon.x, y: moon.y });
        effect.setPosition(moonScreenPos.x, moonScreenPos.y);
        effect.render(renderer);
      }
    }
    
    // Layer 3: Planet (centered, on top of everything except items/tooltip)
    const ctx = renderer.getContext();
    const screenPos = camera.worldToScreen({ x: planet.x, y: planet.y });
    ctx.save();
    const planetRadius = planet.radius * bodyScale(camera.zoom);
    paintWorld(ctx, screenPos.x, screenPos.y, planetRadius, theme.id, theme.colorPrimary);
    renderProgressArc(ctx, screenPos.x, screenPos.y, planetRadius, progress?.planets.get(theme.id));
    ctx.restore();
    
    const labelBounds: DOMRect[] = [];
    for (const moon of moonLayoutsRef.current) {
      renderMoonLabel({ ...moon, radius: moonSize(moon,camera.zoom) }, renderContext, labelBounds);
    }
    
    // Layer 5: Items (only when deeply zoomed)
    if (camera.zoom > ITEM_VISIBILITY_ZOOM_THRESHOLD) {
      for (const moon of moonLayoutsRef.current) {
        const items = itemLayoutsRef.current.get(moon.id) || [];
        for (const itemLayout of items) {
          const item = lookup.get(moon.chapterId)?.get(itemLayout.itemId);
          if (item) {
            renderItemParticle(itemLayout, renderContext,
              progress?.rounds.get(item.roundUuid ?? [theme.id,item.chapter,item.id].join('/')));
          }
        }
      }
    }
    
    if (arrival.current && !paintReturn(ctx,camera,arrival.current)) arrival.current=null;
  }, [renderer, camera, theme, universe, allItems, hoveredElement, progress, lookup]);
  
  // ============================================================================
  // UPDATE LOOP
  // ============================================================================
  
  const update = useCallback((deltaTime: number) => {
    if (!camera) return;
    
    camera.update(deltaTime);
    let focus: string | undefined;
    if (camera.zoom > ITEM_VISIBILITY_ZOOM_THRESHOLD) {
      let nearest = Infinity;
      for (const moon of moonLayoutsRef.current) {
        const distance = Math.hypot(moon.x-camera.x,moon.y-camera.y);
        if (distance < nearest && distance < 180) {
          nearest = distance;
          focus = moon.chapterId;
        }
      }
    }
    if (lastFocus.current !== focus) {
      lastFocus.current = focus;
      setFocusedMoon(focus);
    }
    
    // Update moon particle effects
    for (const effect of moonParticleEffectsRef.current.values()) {
      effect.update(deltaTime);
    }
  }, [camera]);
  
  // ============================================================================
  // GAME LOOP
  // ============================================================================
  
  useEffect(() => {
    if (!renderer || !camera || origins) return;
    
    const loop = new GameLoop(update, render);
    gameLoopRef.current = loop;
    loop.start();
    
    return () => {
      loop.stop();
      if (gameLoopRef.current === loop) {
        gameLoopRef.current = null;
      }
    };
  }, [renderer, camera, update, render, origins]);
  
  // ============================================================================
  // HOVER DETECTION
  // ============================================================================
  
  const publishHover = useCallback((element: HoveredElement, readout: HoverReadout) => {
    const key = `${element.type}:${element.id}:${readout.title}:${readout.score ?? ''}:${readout.note ?? ''}`;
    if (hoverKey.current === key) return;
    hoverKey.current = key;
    setHoveredElement(element);
    setHoverReadout(readout);
  }, []);

  const clearHover = useCallback(() => {
    if (hoverKey.current === '') return;
    hoverKey.current = '';
    setHoveredElement(null);
    setHoverReadout(null);
  }, []);

  const checkHover = useCallback((worldX: number, worldY: number, screenX: number, screenY: number) => {
    if (!camera) return;
    
    // Check planet first
    const planet = planetLayoutRef.current;
    if (planet) {
      const distance = Math.hypot(worldX - planet.x, worldY - planet.y);
      if (distance < planet.radius * bodyScale(camera.zoom) / camera.zoom) {
        publishHover(
          { type: 'moon', id: planet.id, x: screenX, y: screenY },
          { title: 'Alles gemischt', note: roundNotes.planet }
        );
        return;
      }
    }
    
    // Check items (only if deeply zoomed)
    if (camera.zoom > ITEM_VISIBILITY_ZOOM_THRESHOLD) {
      for (const moon of moonLayoutsRef.current) {
        const items = itemLayoutsRef.current.get(moon.id) || [];
        for (const itemLayout of items) {
          const distance = Math.hypot(worldX - itemLayout.x, worldY - itemLayout.y);
          
          if (distance < ITEM_HITBOX_RADIUS) {
            const item = lookup.get(moon.chapterId)?.get(itemLayout.itemId);
            if (item) {
              const counts = progress?.rounds.get(item.roundUuid ?? [theme.id,item.chapter,item.id].join('/'));
              publishHover(
                { type: 'item', id: item.id, x: screenX, y: screenY },
                {
                  title: item.base?.word || item.id,
                  score: counts ? progressText(counts) : undefined,
                  note: moon.chapter?.title || moon.chapterId
                }
              );
              return;
            }
          }
        }
      }
    }
    
    // Only the exposed part of a ring selects the whole level.
    for (const moon of moonLayoutsRef.current) {
      const rings = levelRingsRef.current.get(moon.id) || [];
      for (const ring of rings) {
        const distance = Math.hypot(worldX - moon.x, worldY - moon.y);
        const distanceFromRing = Math.abs(distance - ring.radius);
        
        if (distanceFromRing < LEVEL_RING_HITBOX_WIDTH && distance * camera.zoom > Math.max(20, moonSize(moon,camera.zoom))) {
          const counts = progress?.rings.get(theme.id+'/'+moon.chapterId+'/'+ring.level);
          publishHover(
            {
              type: 'levelRing',
              id: `${moon.id}_level_${ring.level}`,
              level: ring.level,
              moonId: moon.id,
              x: screenX,
              y: screenY
            },
            {
              title: `Level ${ring.level}`,
              score: counts ? progressText(counts) : undefined,
              note: moon.chapter?.title || moon.chapterId
            }
          );
          return;
        }
      }
    }
    
    // Check moons
    for (const moon of moonLayoutsRef.current) {
      const distance = Math.hypot(worldX - moon.x, worldY - moon.y);
      
      if (distance < Math.max(20, moonSize(moon,camera.zoom)) / camera.zoom) {
        const counts = progress?.moons.get(theme.id+'/'+moon.chapterId);
        publishHover(
          { type: 'moon', id: moon.id, x: screenX, y: screenY },
          { title: moon.chapter?.title || moon.chapterId, score: counts ? progressText(counts) : undefined,
            note: roundNotes.chapters.get(moon.chapterId) }
        );
        return;
      }
    }
    
    clearHover();
  }, [camera, roundNotes, theme, publishHover, clearHover, progress, lookup]);
  
  // ============================================================================
  // CLICK HANDLING
  // ============================================================================
  
  const handleElementClick = useCallback((worldX: number, worldY: number) => {
    if (!camera) return;
    
    // Check planet first
    const planet = planetLayoutRef.current;
    if (planet) {
      const distance = Math.hypot(worldX - planet.x, worldY - planet.y);
      if (distance < planet.radius * bodyScale(camera.zoom) / camera.zoom) {
        // Click on planet = start CHAOTIC MODE (all chapters mixed)
        const chapterIds = Object.keys(theme.chapters);
        if (chapterIds.length > 0) {
          showLaunchScreenForSelection(
            `${theme.name} - Chaotic Mode`,
            chapterIds,
            undefined,
            undefined,
            true,
            '🌍'
          );
        }
        return;
      }
    }
    
    // Check items (only if deeply zoomed)
    if (camera.zoom > ITEM_VISIBILITY_ZOOM_THRESHOLD) {
      for (const moon of moonLayoutsRef.current) {
        const items = itemLayoutsRef.current.get(moon.id) || [];
        for (const itemLayout of items) {
          const distance = Math.hypot(worldX - itemLayout.x, worldY - itemLayout.y);
          
          if (distance < ITEM_HITBOX_RADIUS) {
            const item = lookup.get(moon.chapterId)?.get(itemLayout.itemId);
            if (item && item.chapter) {
              showLaunchScreenForSelection(
                item.base.word || item.id,
                item.chapter,
                item.id,
                undefined,
                undefined,
                '🎯'
              );
              return;
            }
          }
        }
      }
    }
    
    // Only the exposed part of a ring selects the whole level.
    for (const moon of moonLayoutsRef.current) {
      const rings = levelRingsRef.current.get(moon.id) || [];
      for (const ring of rings) {
        const distance = Math.hypot(worldX - moon.x, worldY - moon.y);
        const distanceFromRing = Math.abs(distance - ring.radius);
        
        if (distanceFromRing < LEVEL_RING_HITBOX_WIDTH && distance * camera.zoom > Math.max(20, moonSize(moon,camera.zoom))) {
          const chapterTitle = moon.chapter?.title || moon.chapterId;
          showLaunchScreenForSelection(
            `${chapterTitle} - Level ${ring.level}`,
            moon.chapterId,
            undefined,
            ring.level,
            undefined,
            '⭐'
          );
          return;
        }
      }
    }
    
    // Check moons
    for (const moon of moonLayoutsRef.current) {
      const distance = Math.hypot(worldX - moon.x, worldY - moon.y);
      
      if (distance < Math.max(20, moonSize(moon,camera.zoom)) / camera.zoom) {
        if (camera.zoom >= MOON_DIRECT_START_ZOOM_THRESHOLD) {
          const chapterTitle = moon.chapter?.title || moon.chapterId;
          showLaunchScreenForSelection(
            chapterTitle,
            moon.chapterId,
            undefined,
            undefined,
            undefined,
            '🌙'
          );
        } else {
          // Zoom deeper to show items
          fitOverview.current = null;
          camera.zoomToElement(moon.x, moon.y, 2.0);
        }
        return;
      }
    }
  }, [camera, allItems, lookup, universe, theme, mode, onStart, onBack]);
  
  // ============================================================================
  // MOUSE INPUT
  // ============================================================================
  
  const pointer = (clientX: number, clientY: number): { x: number; y: number } | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    return clientToCanvas(canvas, clientX, clientY);
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!camera || !renderer) return;

    const point = pointer(e.clientX, e.clientY);
    if (!point) return;
    const screenX = point.x;
    const screenY = point.y;
    
    if (isDragging.current && dragStart.current) {
      const deltaX = screenX - dragStart.current.x;
      const deltaY = screenY - dragStart.current.y;
      if (Math.hypot(screenX - mouseOrigin.current.x, screenY - mouseOrigin.current.y) > 5) movedMouse.current = true;
      if (!movedMouse.current) return;
      fitOverview.current = null;
      camera.pan(-deltaX, -deltaY);
      dragStart.current = { x: screenX, y: screenY };
      return;
    }
    
    if (Date.now() < suppressHoverUntil.current) return;
    const worldPos = camera.screenToWorld({ x: screenX, y: screenY });
    checkHover(worldPos.x, worldPos.y, screenX, screenY);
  };
  
  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    isDragging.current = true;
    const point = pointer(e.clientX, e.clientY);
    movedMouse.current = false;
    if (point) mouseOrigin.current = dragStart.current = point;
  };
  
  const handleMouseUp = () => {
    isDragging.current = false;
    dragStart.current = null;
  };
  
  const handleMouseLeave = () => {
    isDragging.current = false;
    dragStart.current = null;
    clearHover();
  };
  
  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (movedMouse.current || isDragging.current) {
      isDragging.current = false;
      return;
    }
    
    if (!camera) return;
    
    const point = pointer(e.clientX, e.clientY);
    if (!point) return;
    const screenX = point.x;
    const screenY = point.y;
    const worldPos = camera.screenToWorld({ x: screenX, y: screenY });
    
    handleElementClick(worldPos.x, worldPos.y);
  };
  
  // ============================================================================
  // WHEEL INPUT
  // ============================================================================
  
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !camera) return;
    
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      
      const zoomFactor = e.deltaY > 0 ? 0.9 : 1.1;
      const point = clientToCanvas(canvas, e.clientX, e.clientY);
      fitOverview.current = null;
      camera.zoomBy(zoomFactor, point.x, point.y);
    };
    
    canvas.addEventListener('wheel', handleWheel, { passive: false });
    
    return () => {
      canvas.removeEventListener('wheel', handleWheel);
    };
  }, [camera]);
  
  // ============================================================================
  // TOUCH INPUT
  // ============================================================================
  
  const handleTouchStart = (e: React.TouchEvent<HTMLCanvasElement>) => {
    suppressHoverUntil.current = Date.now() + 800;
    clearHover();
    if (e.touches.length === 1) {
      isDragging.current = true;
      hasMovedDuringTouch.current = false;
      const touch = e.touches[0];
      const point = pointer(touch.clientX, touch.clientY);
      if (point) dragStart.current = point;
    } else if (e.touches.length === 2) {
      
      isDragging.current = false;
      dragStart.current = null;
      
      const touch1 = e.touches[0];
      const touch2 = e.touches[1];
      const distance = Math.hypot(touch2.clientX - touch1.clientX, touch2.clientY - touch1.clientY);
      lastTouchDistance.current = distance;
    }
  };
  
  const handleTouchMove = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (!camera) return;
    
    e.preventDefault();
    
    if (e.touches.length === 1 && isDragging.current && dragStart.current) {
      const touch = e.touches[0];
      const point = pointer(touch.clientX, touch.clientY);
      if (point) {
        const screenX = point.x;
        const screenY = point.y;
        const deltaX = screenX - dragStart.current.x;
        const deltaY = screenY - dragStart.current.y;
        
        // Detect movement (cancel hover timer if user is dragging)
        const movementDistance = Math.hypot(deltaX, deltaY);
        if (!hasMovedDuringTouch.current && movementDistance <= 5) return;
        if (!hasMovedDuringTouch.current) hasMovedDuringTouch.current = true;
        
        fitOverview.current = null;
        camera.pan(-deltaX, -deltaY);
        dragStart.current = { x: screenX, y: screenY };
      }
    } else if (e.touches.length === 2 && lastTouchDistance.current !== null) {
      const touch1 = e.touches[0];
      const touch2 = e.touches[1];
      const distance = Math.hypot(touch2.clientX - touch1.clientX, touch2.clientY - touch1.clientY);
      
      const rawScale = distance / lastTouchDistance.current;
      const scaleDiff = Math.abs(rawScale - 1.0);
      
      if (scaleDiff > 0.01) {
        const smoothScale = 1.0 + (rawScale - 1.0) * 0.5;
        const first = pointer(touch1.clientX, touch1.clientY);
        const second = pointer(touch2.clientX, touch2.clientY);
        if (first && second) {
          fitOverview.current = null;
          camera.zoomBy(smoothScale, (first.x + second.x) / 2, (first.y + second.y) / 2);
        }
        lastTouchDistance.current = distance;
      }
    }
  };
  
  const handleTouchEnd = (e: React.TouchEvent<HTMLCanvasElement>) => {
    suppressHoverUntil.current = Date.now() + 800;
    if (e.touches.length === 0) {
      const wasTap = isDragging.current && dragStart.current !== null && !hasMovedDuringTouch.current;
      
      if (wasTap) {
        const touch = e.changedTouches[0];
        const point = pointer(touch.clientX, touch.clientY);
        if (point && camera) {
          const worldPos = camera.screenToWorld(point);
          handleElementClick(worldPos.x, worldPos.y);
        }
      }
      
      isDragging.current = false;
      dragStart.current = null;
      lastTouchDistance.current = null;
      hasMovedDuringTouch.current = false;
    } else if (e.touches.length === 1) {
      const touch = e.touches[0];
      const point = pointer(touch.clientX, touch.clientY);
      if (point) {
        isDragging.current = true;
        hasMovedDuringTouch.current = true; // Releasing a pinch is never a tap.
        dragStart.current = point;
      }
      lastTouchDistance.current = null;
    }
  };
  
  // ============================================================================
  // RENDER UI
  // ============================================================================
  
  const recommendation = React.useMemo(() => {
    if (!focusedMoon || !progress) return;
    let best: {item: Item; count: number} | undefined;
    for (const item of byChapter.get(focusedMoon) ?? []) {
      const c = progress.rounds.get(item.roundUuid ?? [theme.id,item.chapter,item.id].join('/'));
      if (c && c.practice > (best?.count ?? 0)) best = {item, count:c.practice};
    }
    return best;
  },[focusedMoon,progress,byChapter,theme.id]);
  return (
    <div className="galaxy-planet-view">
      <button className="settings-icon-button" onClick={() => setSettingsOpen(true)} title="Einstellungen" aria-label="Einstellungen">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
          <path d="M3 6h4m4 0h10M3 12h10m4 0h4M3 18h5m4 0h9"/>
          <circle cx="9" cy="6" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="10" cy="18" r="2"/>
        </svg>
      </button>
      <Settings onProgress={!origins ? () => openStats(true) : undefined} isOpen={settingsOpen} onClose={() => {
        setSettingsOpen(false);
        // Trigger reload in GameStartScreen
        setSettingsClosedTrigger(prev => prev + 1);
      }} />
      
      <ViewSwitch toggle={() => openStats(false)}/>
      <TrainingButton universe={universe} theme={theme} progress={progress} hidden={!!origins || showLaunchScreen}
        settingsVersion={settingsClosedTrigger} onSettings={() => setSettingsOpen(true)} onStart={onTraining}/>
      <BossButton universe={universe} theme={theme} items={allItems} counts={progress?.planets.get(theme.id)}
        hidden={!!origins || showLaunchScreen} settingsVersion={settingsClosedTrigger}
        onSettings={() => setSettingsOpen(true)} onStart={onTraining}/>
      {origins && <React.Suspense fallback={<div role="status" className="orbit-loading">Statistik öffnet …</div>}>
        <OrbitStats key={universe.id + (player ?? '')} world={universe}
        initial={statsRoot ? undefined : theme} origins={origins} onStart={onStart}
        onClose={() => setOrigins(undefined)} settings={() => setSettingsOpen(true)} settingsVersion={settingsClosedTrigger}/>
      </React.Suspense>}
      {focusedMoon && progress && !hoverReadout && !showLaunchScreen && <div className="orbit-legend">
        <span>○ Neu</span><span>◐ Gespielt</span><span>● Sicher</span><span>◇ Üben</span>
      </div>}
      {recommendation && !notice && !hoverReadout && !showLaunchScreen &&
        <button className="orbit-arrival orbit-review" onClick={() => {
          const {item} = recommendation;
          void showLaunchScreenForSelection(item.base.word || item.id,item.chapter,item.id);
        }}>
          <strong>{recommendation.item.base.word || recommendation.item.id}</strong>
          <span>{recommendation.count} {recommendation.count === 1 ? 'Begriff' : 'Begriffe'} üben</span>
        </button>}
      {notice && !hoverReadout && !showLaunchScreen && <div role="status" className="orbit-arrival">
        <strong>{notice.title}</strong><span>{notice.correct} von {notice.played} richtig</span>
      </div>}
      {loadFailed && <div className="galaxy-load-error" role="alert">
        <span>Die Runden konnten nicht geladen werden.</span>
        <button type="button" onClick={() => { void loadData(); }}>Erneut versuchen</button>
      </div>}
      <div className="galaxy-planet-controls">
        <button onClick={onBack} className="back-button" title="Zurück zur Übersicht">
          ← Zurück
        </button>
        <span className="planet-title">{theme.name}</span>
      </div>
      
      <canvas
        ref={canvasRef}
        className="galaxy-planet-canvas"
        onMouseMove={handleMouseMove}
        onMouseDown={handleMouseDown}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseLeave}
        onClick={handleClick}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      />

      {hoverReadout && !showLaunchScreen && (
        <div className="galaxy-hover-status" role="status">
          <div className="galaxy-hover-status-title">{hoverReadout.title}</div>
          {hoverReadout.score && <div className="galaxy-hover-status-score">{hoverReadout.score}</div>}
          {hoverReadout.note && <div className="galaxy-hover-status-note">{hoverReadout.note}</div>}
        </div>
      )}
      
      {showLaunchScreen && launchScreenData && (
        <GameStartScreen
          key={settingsClosedTrigger} // Force reload when settings close
          name={launchScreenData.name}
          universeId={universe.id}
          itemCount={launchScreenData.itemCount}
          freeTierItemCount={launchScreenData.freeTierItemCount}
          colorPrimary={launchScreenData.colorPrimary}
          colorAccent={launchScreenData.colorAccent}
          onConfirm={handleLaunchConfirm}
          onCancel={handleLaunchCancel}
          onOpenSettings={() => setSettingsOpen(true)}
          icon={launchScreenData.icon}
        />
      )}
    </div>
  );
};

