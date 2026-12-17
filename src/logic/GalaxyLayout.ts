// Galaxy Layout System
// Calculates positions for planets (themes) and moons (chapters) using grid-based layout

import type { Theme, ChapterConfig, Item } from '@/types/content.types';

export interface PlanetLayout {
  id: string;
  x: number;
  y: number;
  radius: number;
  theme: Theme;
}

export interface MoonLayout {
  id: string;
  chapterId: string;
  angle: number;
  radius: number; // Visual radius (adaptive based on moon size)
  x: number;
  y: number;
  chapter: ChapterConfig;
}

export interface ItemLayout {
  id: string;
  itemId: string;
  level: number;
  angle: number;
  x: number;
  y: number;
}

export interface LevelRingLayout {
  level: number;
  radius: number;
  moonId: string;
  chapterId: string;
}

const PLANET_RADIUS = 80; // Increased from 50 (planet should be more dominant)
const MOON_ORBIT_RADIUS = 80;
const MOON_RADIUS = 20; // Layout constant for ring calculations (reduced from 25)
const MOON_BASE_VISUAL_RADIUS = 18; // Base visual radius for small moons
const MOON_MAX_VISUAL_RADIUS = 30; // Max visual radius for large moons
const BASE_ITEM_DISTANCE = 2; // Distance from moon center to first ring
const MIN_LEVEL_SPACING = 8; // Minimum spacing (for MANY levels - prevents overlap)
const MAX_LEVEL_SPACING = 30; // Maximum spacing (for very few levels - looks good)

// New constants for horizontal S-curve and moon spacing
const S_CURVE_AMPLITUDE_FACTOR = 0.3; // Amplitude of S-curve relative to screen height
const PLANET_SPACING_VARIATION = 0.05; // Variation in planet spacing (±5%)

// A sector contains the complete system, including the outermost ring and a safety margin.
const INNER_CLEARANCE = 165;
const RING_PADDING = 22;
const MIN_FOOTPRINT = 78;

// Ring spacing constants
const MIN_RING_GAP = 15; // Minimum gap between adjacent rings on same moon

/**
 * Calculates grid-based positions for planets (themes)
 * Ensures minimum distance between planets
 */
export function calculatePlanetPositions(
  themes: Theme[],
  screenWidth: number,
  screenHeight: number
): PlanetLayout[] {
  const layouts: PlanetLayout[] = [];
  
  if (themes.length === 0) return layouts;
  
  // Calculate grid dimensions
  const cols = Math.ceil(Math.sqrt(themes.length));
  const rows = Math.ceil(themes.length / cols);
  
  // Calculate cell size with padding
  const cellWidth = screenWidth / cols;
  const cellHeight = screenHeight / rows;
  
  // Center offset
  const offsetX = cellWidth / 2;
  const offsetY = cellHeight / 2;
  
  themes.forEach((theme, index) => {
    const col = index % cols;
    const row = Math.floor(index / cols);
    
    const x = col * cellWidth + offsetX;
    const y = row * cellHeight + offsetY;
    
    layouts.push({
      id: theme.id,
      x,
      y,
      radius: PLANET_RADIUS,
      theme
    });
  });
  
  return layouts;
}

/**
 * Calculates planet positions on a vertical S-curve (maeander)
 * Planets are distributed vertically, x-position follows horizontal S-curve
 * Horizontally centered with slight variation in spacing
 */
export function calculatePlanetPositionsHorizontalMaeander(
  themes: Theme[],
  screenWidth: number,
  screenHeight: number
): PlanetLayout[] {
  const layouts: PlanetLayout[] = [];
  
  if (themes.length === 0) return layouts;
  
  // Calculate S-curve parameters for horizontal S-curve
  const centerX = screenWidth / 2;
  const amplitude = screenWidth * S_CURVE_AMPLITUDE_FACTOR;
  
  // Calculate base vertical spacing
  const padding = PLANET_RADIUS * 2; // Padding from screen edges
  const availableHeight = screenHeight - (padding * 2);
  const baseSpacing = themes.length > 1 ? availableHeight / (themes.length - 1) : screenHeight / 2;
  
  themes.forEach((theme, index) => {
    // Calculate y position with slight variation
    const variation = (Math.random() - 0.5) * PLANET_SPACING_VARIATION * baseSpacing;
    const y = padding + index * baseSpacing + variation;
    
    // Calculate x position following horizontal S-curve
    // Normalize y position to 0-1 range for S-curve calculation
    const normalizedY = (y - padding) / availableHeight;
    // Create S-curve: start at left, go right in S-shape
    const sCurveValue = Math.sin(normalizedY * Math.PI * 2);
    const x = centerX + amplitude * sCurveValue;
    
    // Ensure planets don't go outside screen bounds
    const clampedX = Math.max(PLANET_RADIUS, Math.min(screenWidth - PLANET_RADIUS, x));
    const clampedY = Math.max(PLANET_RADIUS, Math.min(screenHeight - PLANET_RADIUS, y));
    
    layouts.push({
      id: theme.id,
      x: clampedX,
      y: clampedY,
      radius: PLANET_RADIUS,
      theme
    });
  });
  
  return layouts;
}

/**
 * Calculates positions for moons (chapters) around a planet
 * Simple version: Evenly distributes moons in a circle at fixed distance
 * (Does not adapt to moon size)
 */
export function calculateMoonPositions(
  chapters: Record<string, ChapterConfig>,
  planetX: number,
  planetY: number
): MoonLayout[] {
  const layouts: MoonLayout[] = [];
  
  const chapterIds = Object.keys(chapters);
  if (chapterIds.length === 0) return layouts;
  
  const angleStepBetweenMoons = (Math.PI * 2) / chapterIds.length;
  
  chapterIds.forEach((chapterId, index) => {
    const angleAroundPlanet = index * angleStepBetweenMoons;
    const distanceFromPlanetCenter = MOON_ORBIT_RADIUS;
    
    const x = planetX + Math.cos(angleAroundPlanet) * distanceFromPlanetCenter;
    const y = planetY + Math.sin(angleAroundPlanet) * distanceFromPlanetCenter;
    
    layouts.push({
      id: `${chapterId}`,
      chapterId,
      angle: angleAroundPlanet,
      radius: MOON_BASE_VISUAL_RADIUS, // Use base radius for simple layout
      x,
      y,
      chapter: chapters[chapterId]
    });
  });
  
  return layouts;
}

/** Stable clockwise order, with the first chapter at twelve o'clock. Each
 * padded disk fits between two rays, so even the last and first cannot overlap. */
export function calculateMoonPositionsAdaptive(
  chapters: Record<string, ChapterConfig>,
  planetX: number,
  planetY: number,
  chapterItemsMap: Map<string, Item[]>
): MoonLayout[] {
  const order = new Intl.Collator('de', { numeric: true, sensitivity: 'base' });
  const ids = Object.keys(chapters).sort((a, b) =>
    order.compare(chapters[a].title || a, chapters[b].title || b) || (a < b ? -1 : a > b ? 1 : 0));
  if (!ids.length) return [];

  const extents = ids.map(id => calculateMoonRingExtent(chapterItemsMap.get(id) || []));
  const min = Math.min(...extents), max = Math.max(...extents);
  const sizes = extents.map(r => Math.max(MIN_FOOTPRINT, r + RING_PADDING));
  const sector = (radius: number, inner: number) => 2 * Math.asin(radius / (inner + radius));
  const total = (inner: number) => sizes.reduce((sum, radius) => sum + sector(radius, inner), 0);
  const turn = 2 * Math.PI;
  let inner = INNER_CLEARANCE;
  if (total(inner) > turn) {
    // Increase the common inner radius instead of compressing occupied sectors.
    let low = inner;
    while (total(inner) > turn) inner *= 2;
    for (let i = 0; i < 28; i++) {
      const mid = (inner + low) / 2;
      if (total(mid) > turn) low = mid;
      else inner = mid;
    }
  }
  const spare = Math.max(0, turn - total(inner)) / ids.length;
  const spans = sizes.map(radius => sector(radius, inner) + spare);
  let edge = -Math.PI / 2 - spans[0] / 2;
  return ids.map((chapterId, i) => {
    const angle = edge + spans[i] / 2;
    edge += spans[i];
    const distance = inner + sizes[i];
    return {
      id: chapterId, chapterId, angle, chapter: chapters[chapterId],
      x: planetX + Math.cos(angle) * distance,
      y: planetY + Math.sin(angle) * distance,
      radius: calculateMoonVisualRadius(extents[i], min, max),
    };
  });
}

/**
 * Calculates the ring extent (radius from moon center to outermost ring)
 * This is used to determine moon-planet distance and prevent moon-moon overlap
 * 
 * Returns: Distance from moon center to the outermost ring
 */
export function calculateMoonRingExtent(items: Item[]): number {
  const rings = calculateLevelRings(items, '', '');
  return rings[rings.length - 1]?.radius ?? MOON_RADIUS + BASE_ITEM_DISTANCE;
}

/**
 * @deprecated Use calculateMoonRingExtent instead
 * Kept for backward compatibility
 */
export function calculateRequiredMoonRadius(items: Item[]): number {
  return calculateMoonRingExtent(items);
}

/**
 * Calculate adaptive visual radius for a moon based on its ring extent
 * Small moons (few levels) get smaller radius, large moons (many levels) get larger radius
 * 
 * @param ringExtent - Distance from moon center to outermost ring
 * @param minRingExtent - Smallest ring extent among all moons in this theme
 * @param maxRingExtent - Largest ring extent among all moons in this theme
 * @returns Visual radius for rendering the moon
 */
function calculateMoonVisualRadius(
  ringExtent: number,
  minRingExtent: number,
  maxRingExtent: number
): number {
  if (maxRingExtent === minRingExtent) {
    // All moons same size - use base radius
    return MOON_BASE_VISUAL_RADIUS;
  }
  
  // Scale from MOON_BASE_VISUAL_RADIUS (small moons) to MOON_MAX_VISUAL_RADIUS (large moons)
  const sizeRatio = (ringExtent - minRingExtent) / (maxRingExtent - minRingExtent);
  const visualRadius = MOON_BASE_VISUAL_RADIUS + (MOON_MAX_VISUAL_RADIUS - MOON_BASE_VISUAL_RADIUS) * sizeRatio;
  
  return visualRadius;
}

/**
 * Calculates dynamic level spacing based on maximum level
 * Ensures rings don't overlap even with many levels
 * 
 * Strategy:
 * - Few levels (1-3): Use MAX_LEVEL_SPACING (30px - rings far apart, looks spacious)
 * - Many levels (10+): Use MIN_LEVEL_SPACING (8px - rings closer, prevents huge moon extent)
 * - Extreme levels (50+): Approaches MIN_LEVEL_SPACING asymptotically
 * - In between: Smooth logarithmic transition
 */
function calculateLevelSpacing(maxLevel: number): number {
  if (maxLevel <= 1) return MAX_LEVEL_SPACING;
  
  // Logarithmic scaling: more levels = tighter spacing
  // log2(2) = 1, log2(10) ≈ 3.32, log2(20) ≈ 4.32, log2(50) ≈ 5.64, log2(100) ≈ 6.64
  const logFactor = Math.log2(maxLevel);
  
  // Interpolate between MAX and MIN based on log factor
  // At maxLevel=2: logFactor=1 → close to MAX (t ≈ 0.17)
  // At maxLevel=16: logFactor=4 → midway (t ≈ 0.67)
  // At maxLevel=64: logFactor=6 → close to MIN (t = 1.0)
  const t = Math.min(1, logFactor / 6); // Normalize to 0-1 range (max at level 64)
  const spacing = MAX_LEVEL_SPACING - t * (MAX_LEVEL_SPACING - MIN_LEVEL_SPACING);
  const finalSpacing = Math.max(MIN_LEVEL_SPACING, spacing);
  
  
  return finalSpacing;
}

/**
 * Calculates level rings for a moon
 * Returns ring layouts for each level that has items
 * Uses dynamic spacing based on maximum level to prevent overlap
 * Ensures MIN_RING_GAP between rings
 */
export function calculateLevelRings(
  items: Item[],
  moonId: string,
  chapterId: string
): LevelRingLayout[] {
  const rings: LevelRingLayout[] = [];
  
  if (items.length === 0) return rings;
  
  // Get unique levels from items, sorted
  const levels = new Set(items.map(item => item.level));
  const levelsArray = Array.from(levels).sort((a, b) => a - b);
  const maxLevel = Math.max(...levelsArray);
  
  // Calculate dynamic spacing based on maximum level
  const levelSpacing = calculateLevelSpacing(maxLevel);
  
  // Create ring for each level with guaranteed minimum gap
  // Use a two-pass approach: first calculate base radii, then adjust to ensure gaps
  const baseRadii: number[] = [];
  levelsArray.forEach((level) => {
    // Level starts at 1, not 0! If level is 0, treat as level 1
    const effectiveLevel = Math.max(1, level);
    const baseRadius = MOON_RADIUS + BASE_ITEM_DISTANCE + (levelSpacing * effectiveLevel);
    baseRadii.push(baseRadius);
  });
  
  // Second pass: adjust radii to ensure MIN_RING_GAP between adjacent rings
  const adjustedRadii: number[] = [];
  for (let i = 0; i < baseRadii.length; i++) {
    let radius = baseRadii[i];
    
    // Ensure minimum gap from previous ring
    if (i > 0) {
      const prevRadius = adjustedRadii[i - 1];
      const minRadius = prevRadius + MIN_RING_GAP;
      radius = Math.max(radius, minRadius);
    }
    
    adjustedRadii.push(radius);
  }
  
  // Create rings with adjusted radii
  levelsArray.forEach((level, index) => {
    rings.push({
      level,
      radius: adjustedRadii[index],
      moonId,
      chapterId
    });
  });
  
  // Sort by level (should already be sorted, but just in case)
  rings.sort((a, b) => a.level - b.level);
  
  return rings;
}

/**
 * Calculates positions for items around a moon
 * Groups items by level and distributes them on level-specific orbits
 */
export function calculateItemPositions(
  items: Item[],
  moonX: number,
  moonY: number
): ItemLayout[] {
  const layouts: ItemLayout[] = [];
  
  if (items.length === 0) return layouts;
  
  // Group items by level
  const itemsByLevel = new Map<number, Item[]>();
  for (const item of items) {
    if (!itemsByLevel.has(item.level)) {
      itemsByLevel.set(item.level, []);
    }
    itemsByLevel.get(item.level)!.push(item);
  }
  
  // Match the exact ring radii, including minimum gaps enforced for dense levels.
  for (const {level, radius: ringRadiusFromMoonCenter} of calculateLevelRings(items, '', '')) {
    const levelItems = itemsByLevel.get(level)!;
    
    // Distribute items evenly around the ring
    const angleStepBetweenItems = (Math.PI * 2) / levelItems.length;
    
    levelItems.forEach((item, index) => {
      const angleAroundMoon = index * angleStepBetweenItems;
      const x = moonX + Math.cos(angleAroundMoon) * ringRadiusFromMoonCenter;
      const y = moonY + Math.sin(angleAroundMoon) * ringRadiusFromMoonCenter;
      
      layouts.push({
        id: item.id,
        itemId: item.id,
        level: item.level,
        angle: angleAroundMoon,
        x,
        y
      });
    });
  }
  
  return layouts;
}

// ============================================================================
// ORBIT-BASED PLANET LAYOUT (New Universe View)
// ============================================================================

/** Planet radius in universe view */
const UNIVERSE_PLANET_RADIUS = 40;

/**
 * Calculate planet positions on a circular orbit
 * Planets are distributed evenly around the full 360° orbit
 * 
 * @param themes - Array of themes (planets)
 * @param rotationAngle - Current rotation angle in radians
 * @param centerX - Center X of the orbit (sun position, typically 0 for bottom-left)
 * @param centerY - Center Y of the orbit (sun position, typically screen height for bottom-left)
 * @param orbitRadius - Radius of the orbit (dynamically calculated based on screen size)
 * @returns Array of planet layouts with positions
 */
export function calculatePlanetPositionsOnOrbit(
  themes: Theme[],
  rotationAngle: number,
  centerX: number,
  centerY: number,
  orbitRadius: number
): PlanetLayout[] {
  const layouts: PlanetLayout[] = [];
  
  if (themes.length === 0) return layouts;
  
  // Distribute planets evenly around the full 360° orbit
  const angleStep = (Math.PI * 2) / themes.length;
  
  themes.forEach((theme, index) => {
    // Calculate angle for this planet (base angle + rotation)
    const baseAngle = index * angleStep;
    const angle = baseAngle + rotationAngle;
    
    // Calculate position on orbit
    const x = centerX + Math.cos(angle) * orbitRadius;
    const y = centerY + Math.sin(angle) * orbitRadius;
    
    layouts.push({
      id: theme.id,
      x,
      y,
      radius: UNIVERSE_PLANET_RADIUS,
      theme
    });
  });
  
  return layouts;
}

/**
 * Find the planet closest to the center of the screen
 * This is used to determine which planet is "focused"
 * 
 * @param planetLayouts - Array of planet layouts
 * @param screenCenterX - Screen center X coordinate
 * @param screenCenterY - Screen center Y coordinate
 * @returns ID of the focused planet, or null if no planets
 */
export function findFocusedPlanet(
  planetLayouts: PlanetLayout[],
  screenCenterX: number,
  screenCenterY: number
): string | null {
  if (planetLayouts.length === 0) return null;
  
  let closestPlanet: PlanetLayout | null = null;
  let closestDistance = Infinity;
  
  for (const planet of planetLayouts) {
    const distance = Math.hypot(planet.x - screenCenterX, planet.y - screenCenterY);
    if (distance < closestDistance) {
      closestDistance = distance;
      closestPlanet = planet;
    }
  }
  
  return closestPlanet ? closestPlanet.id : null;
}

/**
 * Calculate the rotation angle needed to center a specific planet
 * 
 * @param themes - Array of themes (planets)
 * @param targetPlanetId - ID of the planet to center
 * @param screenWidth - Screen width (optional, for precise centering)
 * @param screenHeight - Screen height (optional, for precise centering)
 * @returns Rotation angle in radians, or 0 if planet not found
 */
export function calculateRotationAngleForPlanet(
  themes: Theme[],
  targetPlanetId: string,
  screenWidth?: number,
  screenHeight?: number
): number {
  const planetIndex = themes.findIndex(t => t.id === targetPlanetId);
  if (planetIndex === -1) return 0;
  
  // Planets are distributed evenly around full 360° orbit
  const angleStep = (Math.PI * 2) / themes.length;
  const planetBaseAngle = planetIndex * angleStep;
  
  // Calculate the target angle (where we want the planet to be)
  // If screen dimensions provided, calculate angle from sun (bottom-left) to screen center
  let targetAngle = 0; // Default: 0° (pointing right)
  
  if (screenWidth && screenHeight) {
    // Sun is at (0, screenHeight) - bottom-left
    // Screen center is at (screenWidth/2, screenHeight/2)
    const sunX = 0;
    const sunY = screenHeight;
    const centerX = screenWidth / 2;
    const centerY = screenHeight / 2;
    
    // Calculate angle from sun to screen center
    targetAngle = Math.atan2(centerY - sunY, centerX - sunX);
  }
  
  // Calculate rotation needed: we want planetBaseAngle to end up at targetAngle
  // rotation + planetBaseAngle = targetAngle
  // rotation = targetAngle - planetBaseAngle
  return targetAngle - planetBaseAngle;
}