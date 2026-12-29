import { glow, noiseField, randomSource, seedFor, type Ctx, type SkyPath } from './paint';
import { skyStyle, type MistColors } from './universes';
import { surfaceRatio, surfaceSize } from '@/core/canvasSurface';
// Static layers are painted once per surface and size. All animation uses the existing clock.
export { glow, noiseField, randomSource, seedFor } from './paint';

export function reducedMotion(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

interface Sky { key: string; layer: HTMLCanvasElement; paths: SkyPath[]; }
const skies = new WeakMap<HTMLCanvasElement, Sky>();

function mist(ctx: Ctx, w: number, h: number, seed: number, { left, right }: MistColors) {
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
      pixels[k] = 4 + strength * (left[0] + x * (right[0] - left[0]));
      pixels[k + 1] = 8 + strength * (left[1] + x * (right[1] - left[1]));
      pixels[k + 2] = 24 + strength * (left[2] + x * (right[2] - left[2]));
      pixels[k + 3] = 255;
    }
  }
  dc.putImageData(img, 0, 0);
  ctx.drawImage(dust, 0, 0, w, h);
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
  const style = skyStyle(universe);
  mist(ctx, w, h, seed, style.mist);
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
  const paths = style.paintSky?.(ctx, w, h, rand) ?? [];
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
  const { pulse } = skyStyle(universe);
  if (seconds > 0) sky.paths.forEach(({ x, y, dx, dy, bend }, i) => {
    const t = (seconds * 0.16 + i * 0.379) % 1 * 4;
    if (t >= 1) return;
    const offset = 2 * t * (1 - t) * bend;
    ctx.globalAlpha = Math.sin(t * Math.PI) * 0.82;
    glow(ctx, x + dx * t + offset, y + dy * t - offset, 4, pulse);
  });
  ctx.restore();
}
