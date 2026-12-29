import { surfaceRatio, surfaceSize } from '@/core/canvasSurface';
// Static layers are painted once per surface and size. All animation uses the existing clock.
const tau = Math.PI * 2;
type Ctx = CanvasRenderingContext2D;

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

export function reducedMotion(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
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

interface Nerve { x: number; y: number; dx: number; dy: number; bend: number; }
interface Sky { key: string; layer: HTMLCanvasElement; paths: Nerve[]; }
const skies = new WeakMap<HTMLCanvasElement, Sky>();

function mist(ctx: Ctx, w: number, h: number, seed: number, neural: boolean) {
  const dust = document.createElement('canvas');
  const scale = Math.min(1, 540 / Math.max(w, h));
  dust.width = Math.ceil(w * scale);
  dust.height = Math.ceil(h * scale);
  const dc = dust.getContext('2d');
  if (!dc) return;
  const noise = noiseField(seed);
  const img = dc.createImageData(dust.width, dust.height);
  const pixels = img.data;
  for (let j = 0, k = 0; j < dust.height; j++) {
    for (let i = 0; i < dust.width; i++, k += 4) {
      const x = i / dust.width, y = j / dust.height;
      const a = x * 4 + noise(3 * x, 2 * y) * 1.6;
      const b = y * 4 + noise(2 * y, x * 3 + 23);
      let value = 0;
      for (let f = 1, amp = 1; f <= 64; f *= 2.13, amp *= 0.61) {
        value += (noise(a * f, b * f) - 0.45) * amp;
      }
      const lane = y - 0.76 + 0.59 * x + 0.3 * (noise(a, b) - 0.5);
      const veil = Math.exp(-lane * lane * 14) * (0.32 + 2.5 * (x - 0.5) ** 2);
      const strength = Math.max(0, 0.48 + value) * (0.10 + veil);
      const violet = neural ? 0.55 + x * 0.45 : x;
      pixels[k] = 4 + strength * (22 + violet * 76);
      pixels[k + 1] = 8 + strength * (102 - violet * 58);
      pixels[k + 2] = 24 + strength * 159;
      pixels[k + 3] = 255;
    }
  }
  dc.putImageData(img, 0, 0);
  ctx.drawImage(dust, 0, 0, w, h);
}

function dendrites(ctx: Ctx, w: number, h: number, rand: () => number): Nerve[] {
  const paths: Nerve[] = [];
  const scale = Math.min(w * 0.21, h * 0.19, 170);
  for (const side of [-1, 1]) {
    const x = w * (side < 0 ? 0.045 : 0.95);
    const y = h * (side < 0 ? 0.64 : 0.29);
    const tint = side < 0 ? '111,182,255' : '170,130,255';
    function branch(sx: number, sy: number, angle: number, length: number, depth: number) {
      const dx = Math.cos(angle) * length, dy = Math.sin(angle) * length;
      const bend = (rand() - 0.5) * length * 0.68;
      if (depth === 3) paths.push({ x: sx, y: sy, dx, dy, bend });
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.quadraticCurveTo(sx + dx / 2 + bend, sy + dy / 2 - bend, sx + dx, sy + dy);
      ctx.strokeStyle = 'rgba(' + tint + ',' + (0.06 + depth * 0.055) + ')';
      ctx.lineWidth = depth * 0.55 + 0.35;
      ctx.stroke();
      if (depth === 0) return;
      glow(ctx, sx + dx, sy + dy, 3 * depth, 'rgba(' + tint + ',0.22)');
      for (const dir of [-1, 1]) branch(sx + dx, sy + dy, angle + dir * (0.18 + rand() * 0.55),
        length * (0.37 + rand() * 0.39), depth - 1);
    }
    for (let n = 0; n < 10; n++) branch(x, y, n * tau / 10 + rand() * 0.25, scale * (0.6 + rand() * 0.65), 3);
    glow(ctx, x, y, scale * 0.85, 'rgba(' + tint + ',0.22)');
    glow(ctx, x, y, 19, 'rgba(' + tint + ',0.46)');
    glow(ctx, x, y, 6, '#bbecff');
  }
  return paths;
}

function buildSky(key: string, w: number, h: number, universe: string, accent: string, ratio: number): Sky {
  const layer = document.createElement('canvas');
  const scale = Math.min(ratio, 2560 / Math.max(w, h));
  layer.width = Math.ceil(w * scale);
  layer.height = Math.ceil(h * scale);
  const ctx = layer.getContext('2d')!;
  ctx.scale(scale, scale);
  const seed = seedFor(universe);
  const rand = randomSource(seed);
  const neural = universe === 'psychiatrie';
  mist(ctx, w, h, seed, neural);
  ctx.globalAlpha = 0.15;
  glow(ctx, w * 0.98, 0, Math.min(w, h) * 0.94, accent);
  ctx.globalAlpha = 1;
  for (let i = 0; i < Math.min(3200, w * h / 660); i++) {
    const x = rand() * w, y = rand() * h, power = rand() ** 5;
    const s = 0.38 + power * 1.36;
    ctx.fillStyle = 'rgba(204,228,255,' + (0.14 + power * 0.7) + ')';
    ctx.fillRect(x, y, s, s);
    if (power > 0.94) {
      glow(ctx, x, y, 9, '#7fb5ff69');
      ctx.fillStyle = '#dbf0ff90';
      ctx.fillRect(x - 3, y, 7, 0.55);
      ctx.fillRect(x, y - 4, 0.55, 9);
    }
  }
  const paths = neural ? dendrites(ctx, w, h, rand) : [];
  return { key, layer, paths };
}

export function paintSpace(ctx: Ctx, universe: string, accent = '#6262ea', seconds = 0, pan = 0) {
  const { width: w, height: h } = surfaceSize(ctx.canvas);
  if (!w || !h) return;
  const ratio = surfaceRatio(ctx.canvas);
  const key = [universe, accent, w, h, ratio].join('/');
  let sky = skies.get(ctx.canvas);
  if (sky?.key !== key) {
    sky = buildSky(key, w, h, universe, accent, ratio);
    skies.set(ctx.canvas, sky);
  }
  ctx.save();
  if (seconds > 0) {
    // Overscan just enough to avoid exposing a seam while steering.
    ctx.translate(-3 - pan * 3, 0);
    ctx.scale(1 + 6 / w, 1);
  }
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(sky.layer, 0, 0, w, h);
  if (seconds > 0) sky.paths.forEach(({ x, y, dx, dy, bend }, i) => {
    const t = (seconds * 0.16 + i * 0.379) % 1 * 4;
    if (t >= 1) return;
    const offset = 2 * t * (1 - t) * bend;
    ctx.globalAlpha = Math.sin(t * Math.PI) * 0.82;
    glow(ctx, x + dx * t + offset, y + dy * t - offset, 4, '#aedefe');
  });
  ctx.restore();
}
