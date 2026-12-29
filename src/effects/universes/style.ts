import type { Ctx, SkyPath } from '../paint';

type Rgb = readonly [number, number, number];
/** Dust colors at the left and right edge. */
export interface MistColors { left: Rgb; right: Rgb }

/**
 * The look of one universe. Everything is painted once into a cached layer,
 * only the lights on the returned paths move.
 */
export interface UniverseStyle {
  mist: MistColors;
  /** Color of the lights that run along the paths. */
  pulse: string;
  /** Motif over dust and stars, in CSS pixels. Keep the middle calm, the words fly there. */
  paintSky?(ctx: Ctx, w: number, h: number, rand: () => number): SkyPath[];
  /**
   * The central body. Its center is the origin in the lower left corner, up is negative y,
   * and it has a radius of STAR_RADIUS. Glow and rings end at STAR_BOX.
   */
  paintStar?(ctx: Ctx, ratio: number): void;
}

export const STAR_RADIUS = 200;
export const STAR_BOX = 440;
