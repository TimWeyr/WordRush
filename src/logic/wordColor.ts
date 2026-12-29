import { seedFor } from '@/effects/paint';
import type { Item, Theme, VisualConfig } from '@/types/content.types';
import { adjustColorForContrast } from '@/utils/ColorContrast';

/**
 * Most stored word colors are leftovers of a generator and mean nothing. Only rounds with
 * this tag vouch for the colors of their solutions. Leave a color empty to use the moon's.
 */
export const OWN_COLOR_TAG = 'eigenfarbe';

const SKY = '#070d20';
const FALLBACK = '#88b2f3';

/** "#abc" and "#AABBCC" become "#aabbcc", anything else is no color. */
export function normalHex(value?: string | null): string | undefined {
  const hex = value?.trim().toLowerCase();
  if (!hex) return undefined;
  if (/^#[0-9a-f]{3}$/.test(hex)) return '#' + [...hex.slice(1)].map(c => c + c).join('');
  return /^#[0-9a-f]{6}$/.test(hex) ? hex : undefined;
}

/** Turns the hue. Greys get some saturation first, otherwise turning them changes nothing. */
function turnHue(hex: string, degrees: number): string {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  const light = (max + min) / 2;
  const hue = !d ? 210 : 60 * (max === r ? (g - b) / d : max === g ? 2 + (b - r) / d : 4 + (r - g) / d);
  const s = Math.max(0.45, d ? d / (1 - Math.abs(2 * light - 1)) : 0);
  const l = Math.min(0.75, Math.max(0.3, light));
  const channel = (n: number) => {
    const k = (n + (hue + degrees + 360) / 30) % 12;
    const value = l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(value * 255).toString(16).padStart(2, '0');
  };
  return '#' + channel(0) + channel(8) + channel(4);
}

const cache = new WeakMap<Theme['chapters'], Map<string, string>>();

/** Every moon keeps its color. Moons that share one with a sibling are spread around the color wheel. */
export function moonColors(chapters: Theme['chapters']): Map<string, string> {
  const known = cache.get(chapters);
  if (known) return known;
  const used = new Map<string, number>();
  const colors = new Map<string, string>();
  for (const id of Object.keys(chapters).sort()) {
    const base = normalHex(chapters[id].backgroundGradient?.[0]) ?? FALLBACK;
    const twins = used.get(base) ?? 0;
    used.set(base, twins + 1);
    colors.set(id, twins ? turnHue(base, twins * 137.5) : base);
  }
  cache.set(chapters, colors);
  return colors;
}

/** A word's own color or its moon's, light enough for the dark sky. Only for use after the hit. */
export function wordColor(item: Item, visual: VisualConfig, moon?: string): string {
  const own = item.meta.tags?.includes(OWN_COLOR_TAG) ? normalHex(visual.color) : undefined;
  return adjustColorForContrast(own ?? normalHex(moon) ?? FALLBACK, SKY, 5);
}

/** Word and color of a collected solution. */
export type Star = [word: string, color: string];

export interface SkyMoon {
  id: string;
  name: string;
  /** In the order they were collected. New ones only join at the end, so the picture stays familiar. */
  stars: Star[];
  fresh: string[];
}

export interface StarPoint { x: number; y: number; to?: number }

/** Positions in the unit circle. Each star is tied to its nearest predecessor. */
export function placeStars(stars: readonly Star[]): StarPoint[] {
  const points: StarPoint[] = [];
  const size = Math.sqrt(Math.max(stars.length, 5));
  stars.forEach(([word], i) => {
    const seed = seedFor(word);
    const angle = i * 2.39996 + (seed % 97) / 97 * 0.9;
    const r = Math.sqrt(i + 0.4 + (seed % 53) / 53 * 0.5) / size;
    const x = Math.cos(angle) * r, y = Math.sin(angle) * r;
    let to: number | undefined, near = Infinity;
    points.forEach((p, k) => {
      const distance = Math.hypot(p.x - x, p.y - y);
      if (distance < near) { near = distance; to = k; }
    });
    points.push({ x, y, to });
  });
  return points;
}
