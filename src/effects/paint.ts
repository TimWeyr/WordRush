// Shared drawing helpers. No dependency on a sky or a universe, so styles can use them freely.
export type Ctx = CanvasRenderingContext2D;

export function seedFor(id: string): number {
  let n = 2166136261;
  for (const c of id) n = Math.imul(n ^ c.charCodeAt(0), 16777619);
  return n >>> 0;
}

export function randomSource(seed: number) {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function glow(ctx: Ctx, x: number, y: number, r: number, color: string) {
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, r);
  gradient.addColorStop(0, color);
  gradient.addColorStop(1, 'transparent');
  ctx.fillStyle = gradient;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

// Smoothed, tileable value noise for the dust and the orb surfaces.
export function noiseField(seed: number) {
  const rand = randomSource(seed);
  const grid = Float32Array.from({ length: 256 * 256 }, () => rand());
  return (x: number, y: number) => {
    const i = Math.floor(x), j = Math.floor(y);
    let u = x - i, v = y - j;
    u *= u * (3 - 2 * u);
    v *= v * (3 - 2 * v);
    const a = i & 255, b = (i + 1) & 255;
    const c = (j & 255) << 8, d = ((j + 1) & 255) << 8;
    return (grid[c + a] * (1 - u) + grid[c + b] * u) * (1 - v)
      + (grid[d + a] * (1 - u) + grid[d + b] * u) * v;
  };
}

/** A curve in the sky that a small light travels along. */
export interface SkyPath { x: number; y: number; dx: number; dy: number; bend: number }

export function tracePath(ctx: Ctx, { x, y, dx, dy, bend }: SkyPath) {
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(x + dx / 2 + bend, y + dy / 2 - bend, x + dx, y + dy);
}
