// Galaxy Renderer
// Renders all galaxy elements (planets, moons, items, effects)

import { surfaceSize, surfaceRatio } from '@/core/canvasSurface';
import type { Renderer } from '@/core/Renderer';
import type { GalaxyCamera } from '@/logic/GalaxyCamera';
import type { PlanetLayout, MoonLayout, ItemLayout, LevelRingLayout } from '@/logic/GalaxyLayout';
import type { Item, Universe } from '@/types/content.types';
import type { LearningState } from '@/types/progress.types';
import type { Counts } from '@/logic/orbitProgress';
import { getPlanetGlowIntensity } from '@/utils/ScoreVisualization';
import { paintSpace, glow } from '@/effects/DeepSpace';
import { paintWorld, paintSun } from '@/effects/Worlds';

export interface RenderContext {
  renderer: Renderer;
  camera: GalaxyCamera;
  hoveredElement: { type: 'planet' | 'moon' | 'item' | 'levelRing'; id: string; level?: number; moonId?: string } | null;
  selectedElement: { type: 'planet' | 'moon' | 'item'; id: string } | null;
  themeProgress: Map<string, number>;
  allItems: Item[];
  learningState: LearningState;
  universe: Universe | null;
  planetLayouts: PlanetLayout[];
  moonLayouts: Map<string, MoonLayout[]>;
}

/**
 * Render a planet with glow effect based on theme progress
 */
export function renderPlanet(
  planet: PlanetLayout,
  context: RenderContext
): void {
  const { renderer, camera, hoveredElement, selectedElement, themeProgress } = context;
  const ctx = renderer.getContext();
  
  const screenPos = camera.worldToScreen({ x: planet.x, y: planet.y });
  const isHovered = hoveredElement?.type === 'planet' && hoveredElement.id === planet.id;
  const isSelected = selectedElement?.type === 'planet' && selectedElement.id === planet.id;
  
  // Get theme progress
  const progress = themeProgress.get(planet.id) || 0;
  const glowIntensity = getPlanetGlowIntensity(progress);
  
  // Scale based on hover/selection
  const scale = isHovered || isSelected ? 1.1 : 1.0;
  const radius = planet.radius * scale;
  
  ctx.save();
  
  // Render glow effect with pulsing animation
  if (glowIntensity > 0) {
    const pulseFactor = 1 + Math.sin(Date.now() / 1000) * 0.2;
    const glowRadius = radius * (1 + glowIntensity * 2) * pulseFactor;
    const glowAlpha = glowIntensity * 0.6;
    
    // Parse colorPrimary hex to RGB
    const hex = planet.theme.colorPrimary.replace('#', '');
    const r = parseInt(hex.substring(0, 2), 16);
    const g = parseInt(hex.substring(2, 4), 16);
    const b = parseInt(hex.substring(4, 6), 16);
    
    const gradient = ctx.createRadialGradient(
      screenPos.x, screenPos.y, 0,
      screenPos.x, screenPos.y, glowRadius
    );
    gradient.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${glowAlpha})`);
    gradient.addColorStop(1, 'transparent');
    
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(screenPos.x, screenPos.y, glowRadius, 0, Math.PI * 2);
    ctx.fill();
  }
  
  paintWorld(ctx, screenPos.x, screenPos.y, radius, planet.id, planet.theme.colorPrimary);
  
  // Render selection ring
  if (isSelected) {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.arc(screenPos.x, screenPos.y, radius + 5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  

  // Render planet name on touch devices (always visible, to the left of planet)
  const isTouchDevice = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  if (isTouchDevice) {
    const planetName = planet.theme.name;
    
    // Use universe colorPrimary for text color
    const textColor = context.universe?.colorPrimary || planet.theme.colorPrimary;
    
    // Responsive font size based on screen width
    const screenWidth = surfaceSize(ctx.canvas).width;
    const fontSize = screenWidth < 768 ? 14 : 16;
    
    ctx.fillStyle = textColor;
    ctx.font = `600 ${fontSize}px Arial, sans-serif`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    
    // Add text shadow for better readability
    ctx.shadowColor = 'rgba(0, 0, 0, 0.8)';
    ctx.shadowBlur = 4 * surfaceRatio(ctx.canvas);
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 0;
    
    // Position text to the left of planet (ending just before planet edge)
    const textX = screenPos.x - radius - 10;
    const textY = screenPos.y;
    
    ctx.fillText(planetName, textX, textY);
    
    // Reset shadow
    ctx.shadowBlur = 0;
  }
  
  ctx.restore();
}

/**
 * Render a moon with progress ring and angle-based gradient
 */
export function renderMoon(
  moon: MoonLayout,
  context: RenderContext,
  progress?: Counts
): void {
  const { renderer, camera, hoveredElement, selectedElement } = context;
  const ctx = renderer.getContext();
  
  const screenPos = camera.worldToScreen({ x: moon.x, y: moon.y });
  const isHovered = hoveredElement?.type === 'moon' && hoveredElement.id === moon.id;
  const isSelected = selectedElement?.type === 'moon' && selectedElement.id === moon.id;
  
  const scale = isHovered || isSelected ? 1.1 : 1.0;
  const radius = moon.radius * scale;
  
  ctx.save();
  
  paintWorld(ctx, screenPos.x, screenPos.y, radius, moon.chapterId,
    moon.chapter?.backgroundGradient?.[0] || '#88b2f3', true);
  
  // Render selection ring
  if (isSelected) {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.arc(screenPos.x, screenPos.y, radius + 3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  renderProgressArc(ctx, screenPos.x, screenPos.y, radius, progress);
  
  ctx.restore();
}

/**
 * Render moon label (chapter name) below the moon
 * Used on touch devices or at low zoom levels for better UX
 */
export function renderMoonLabel(
  moon: MoonLayout,
  context: RenderContext,
  occupied: DOMRect[] = []
): void {
  const { renderer, camera } = context;
  const ctx = renderer.getContext();
  
  const screenPos = camera.worldToScreen({ x: moon.x, y: moon.y });
  
  const {width: w, height: h} = surfaceSize(ctx.canvas);
  if (screenPos.x < 0 || screenPos.x > w || screenPos.y < 0 || screenPos.y > h) return;
  ctx.save();
  const title = moon.chapter?.title || moon.chapterId;
  const overview = camera.zoom < 0.62;
  const short = title.match(/^F\d{1,3}(?:\.\d+)?\b/i)?.[0];
  const name = overview && w < 640 && short ? short : title;
  const fontSize = overview ? 12 : w < 768 ? 13 : 15;
  ctx.font = '600 ' + fontSize + 'px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  const limit = Math.max(1, Math.min(w - 16, overview ? 106 : 168));
  const lines = wrapText(ctx, name, limit);
  const width = Math.min(limit, Math.max(0, ...lines.map(line => ctx.measureText(line).width)));
  const x = Math.max(width / 2 + 8, Math.min(w - width / 2 - 8, screenPos.x));
  const height = lines.length * (fontSize + 2);
  const below = screenPos.y + moon.radius + 11;
  const above = screenPos.y - moon.radius - 11 - height;
  const center = context.planetLayouts[0];
  const candidates = moon.y < center.y ? [above, below] : [below, above];
  const y = candidates.find(row => {
    const box = new DOMRect(x - width / 2 - 4, row - 2, width + 8, height + 4);
    if (box.top < 62 || box.bottom > h || occupied.some(other =>
      box.left < other.right && other.left < box.right && box.top < other.bottom && other.top < box.bottom)) return false;
    const overlaps = (body: MoonLayout | PlanetLayout) => {
      const p = camera.worldToScreen(body);
      const dx = Math.max(box.left - p.x, 0, p.x - box.right);
      const dy = Math.max(box.top - p.y, 0, p.y - box.bottom);
      return Math.hypot(dx, dy) < body.radius * Math.min(1, camera.zoom / 0.65) + 6;
    };
    if (overlaps(center) || context.moonLayouts.get(center.id)?.some(m => m.id !== moon.id && overlaps(m))) return false;
    occupied.push(box);
    return true;
  });
  if (y !== undefined) {
    ctx.strokeStyle = '#070e24ed';
    ctx.lineWidth = 4;
    ctx.lineJoin = 'round';
    ctx.fillStyle = '#dfedff';
    lines.forEach((line, i) => {
      const row = y + i * (fontSize + 2);
      ctx.strokeText(line, x, row, limit);
      ctx.fillText(line, x, row, limit);
    });
  }
  ctx.restore();
}

const mint = '#99ffea';
const amber = '#ffb84c';

export function renderItemParticle(
  layout: ItemLayout, context: RenderContext, counts?: Counts
): void {
  const { renderer, camera, hoveredElement } = context;
  const ctx = renderer.getContext();
  const {x,y} = camera.worldToScreen(layout);
  if (x < -16 || y < -16 || x > surfaceSize(ctx.canvas).width+16 || y > surfaceSize(ctx.canvas).height+16) return;
  const practice = !!counts?.practice;
  const secure = counts && counts.total>0 && counts.secure===counts.total;
  const hover = hoveredElement?.type === 'item' && hoveredElement.id === layout.itemId;
  const r = hover ? 7 : practice ? 6 : 4.7;
  ctx.save();
  ctx.translate(x,y);
  ctx.strokeStyle = practice ? '#fff0bd' : secure ? mint : '#b5ccef';
  ctx.fillStyle = practice ? amber : secure ? mint : '#081432';
  ctx.lineWidth = hover ? 2.4 : 1.5;
  if (practice || secure || hover) {
    ctx.shadowColor = practice ? amber : mint;
    ctx.shadowBlur = 12 * surfaceRatio(ctx.canvas);
  }
  if (!counts) ctx.globalAlpha = .5;
  ctx.beginPath();
  if (practice) {
    ctx.rotate(Math.PI/4);
    ctx.rect(-r,-r,r*2,r*2);
  } else ctx.arc(0,0,r,0,2*Math.PI);
  ctx.fill();
  ctx.stroke();
  if (counts?.seen && !practice && !secure) {
    ctx.shadowBlur=0;
    ctx.fillStyle='#8dc1ff';
    ctx.beginPath();
    ctx.arc(0,0,r,-Math.PI/2,Math.PI/2);
    ctx.fill();
    if (counts.secure) {
      ctx.strokeStyle=mint;
      ctx.lineWidth=2.5;
      ctx.beginPath();
      ctx.arc(0,0,r+2,-Math.PI/2,Math.PI*2*counts.secure/counts.total-Math.PI/2);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function arc(ctx: CanvasRenderingContext2D, x:number, y:number, radius:number,
  from:number, amount:number, color:string, blur=0) {
  if (amount<=0) return;
  ctx.shadowBlur = blur * surfaceRatio(ctx.canvas);
  ctx.shadowColor=color;
  ctx.strokeStyle=color;
  const a = from*Math.PI*2-Math.PI/2;
  ctx.beginPath();
  ctx.arc(x,y,radius,a,a+amount*Math.PI*2);
  ctx.stroke();
}

function segments(ctx: CanvasRenderingContext2D,x:number,y:number,r:number,c?: Counts) {
  if (!c?.total) return;
  arc(ctx,x,y,r,0,c.seen/c.total,'#91bbf6ae');
  arc(ctx,x,y,r,0,c.secure/c.total,mint,6);
  arc(ctx,x,y,r,(c.seen-c.practice)/c.total,c.practice/c.total,amber,7);
}

export function renderProgressArc(ctx: CanvasRenderingContext2D,x:number,y:number,radius:number,progress?: Counts): void {
  const r=radius+Math.max(6,radius*.14);
  ctx.save();
  ctx.lineCap='round';
  ctx.lineWidth=Math.min(4,Math.max(2,radius*.065));
  arc(ctx,x,y,r,0,1,'#a0cbff3d');
  segments(ctx,x,y,r,progress);
  ctx.restore();
}

export function renderLevelRing(
  ring: LevelRingLayout, moon: MoonLayout, context: RenderContext, counts?: Counts
): void {
  const { renderer, camera, hoveredElement } = context;
  const ctx = renderer.getContext();
  const {x,y} = camera.worldToScreen(moon);
  const r = ring.radius * camera.zoom;
  if (x+r<0 || y+r<0 || x-r>surfaceSize(ctx.canvas).width || y-r>surfaceSize(ctx.canvas).height) return;
  const hover = hoveredElement?.type === 'levelRing' && hoveredElement.moonId === ring.moonId
    && hoveredElement.level === ring.level;
  ctx.save();
  ctx.lineWidth = hover ? 2 : camera.zoom>1.8 ? 1.35 : 1;
  arc(ctx,x,y,r,0,1,hover ? '#dff7ff' : camera.zoom>1.8 ? '#aec9f690' : '#a9c5ff57', hover ? 8 : 0);
  ctx.lineWidth += .55;
  segments(ctx,x,y,r,counts);
  ctx.restore();
}

/**
 * Render connection lines between planet and moons
 */
export function renderConnectionLines(
  planet: PlanetLayout,
  moons: MoonLayout[],
  context: RenderContext
): void {
  const { renderer, camera } = context;
  const ctx = renderer.getContext();
  
  const planetScreen = camera.worldToScreen({ x: planet.x, y: planet.y });
  
  ctx.save();
  ctx.strokeStyle = 'rgba(160, 204, 255, 0.19)';
  ctx.lineWidth = 1;
  
  for (const moon of moons) {
    const moonScreen = camera.worldToScreen({ x: moon.x, y: moon.y });
    
    ctx.beginPath();
    ctx.moveTo(planetScreen.x, planetScreen.y);
    ctx.lineTo(moonScreen.x, moonScreen.y);
    ctx.stroke();
  }
  
  ctx.restore();
}

/**
 * Helper function to wrap text to fit within a maximum width
 */
function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  if (!text || text.trim().length === 0) {
    return [];
  }
  
  const words = text.split(' ');
  const lines: string[] = [];
  
  if (words.length === 0) {
    return [];
  }
  
  let currentLine = words[0];

  for (let i = 1; i < words.length; i++) {
    const word = words[i];
    const testLine = currentLine + ' ' + word;
    const width = ctx.measureText(testLine).width;
    if (width < maxWidth) {
      currentLine = testLine;
    } else {
      lines.push(currentLine);
      currentLine = word;
    }
  }
  lines.push(currentLine);
  return lines;
}

// ============================================================================
// UNIVERSE VIEW RENDERING (Sun, Orbit, Focused Planets)
// ============================================================================

export function renderSun(context: RenderContext): void {
  paintSun(context.renderer.getContext(), context.universe?.id);
}

export function renderUniverseBackground(universe: Universe, context: RenderContext): void {
  paintSpace(context.renderer.getContext(), universe.id, universe.colorPrimary);
}

export function renderPlanetOrbit(
  orbitRadius: number,
  centerX: number,
  centerY: number,
  context: RenderContext
): void {
  const { renderer } = context;
  const ctx = renderer.getContext();
  
  ctx.save();
  ctx.strokeStyle = 'rgba(169, 214, 255, 0.39)';
  ctx.lineWidth = 1;
  ctx.setLineDash([2, 6]);
  ctx.beginPath();
  // Draw full circle (0 to 2π)
  ctx.arc(centerX, centerY, orbitRadius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
}

/**
 * Render planet in universe view with focus highlighting
 * @param planet - Planet layout
 * @param isFocused - Whether this planet is currently focused
 * @param context - Render context
 */
export function renderUniversePlanet(
  planet: PlanetLayout,
  isFocused: boolean,
  context: RenderContext,
  progress?: Counts
): void {
  const { renderer } = context;
  const ctx = renderer.getContext();
  
  ctx.save();
  
  const { x, y, radius } = planet;
  if (isFocused) {
    glow(ctx, x, y, radius * 2.85, '#718aff63');
    ctx.strokeStyle = '#a4eaff';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2;
      ctx.beginPath();
      ctx.arc(x, y, radius + 14, a - 0.18, a + 0.18);
      ctx.stroke();
    }
  } else ctx.globalAlpha = 0.86;
  paintWorld(ctx, x, y, radius, planet.id, planet.theme.colorPrimary);
  renderProgressArc(ctx, x, y, radius, progress);
  
  ctx.restore();
}

/**
 * Keep the focused title away from the orbit in landscape.
 * @param planetName - Name of the focused planet
 * @param universe - Current universe (for color)
 * @param context - Render context
 */
export function renderPlanetNameLabel(
  planetName: string,
  universe: Universe,
  context: RenderContext
): void {
  const { renderer } = context;
  const ctx = renderer.getContext();
  const canvas = surfaceSize(ctx.canvas);
  
  ctx.save();
  
  const wide = canvas.width >= canvas.height * 0.92;
  const compact = canvas.height < 500;
  const maxWidth = Math.max(1, wide ? canvas.width * 0.37 : canvas.width - 44);
  const x = canvas.width * (wide ? 0.78 : 0.5);
  const y = compact ? 81 : Math.min(canvas.height * (wide ? 0.22 : 0.235), 180);
  const size = compact ? 16 : wide ? Math.min(32, Math.max(18, canvas.width * 0.028)) : 23;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = '#050921';
  ctx.shadowBlur = 10 * surfaceRatio(ctx.canvas);
  if (!compact) {
    ctx.fillStyle = '#a3c9f8';
    ctx.font = '600 11px system-ui, sans-serif';
    ctx.fillText(universe.name.toUpperCase() + '   /   THEMA', x, y - size - 6, maxWidth);
  }
  ctx.fillStyle = '#f2f8ff';
  ctx.font = '650 ' + size + 'px system-ui, sans-serif';
  wrapText(ctx, planetName, maxWidth).forEach((line, i) => {
    ctx.fillText(line, x, y + i * size * 1.16, maxWidth);
  });
  ctx.restore();
}