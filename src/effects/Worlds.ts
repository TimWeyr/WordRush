import { surfaceSize, surfaceRatio } from '@/core/canvasSurface';
import { glow, noiseField, randomSource, seedFor, type Ctx } from './paint';
import { STAR_BOX, skyStyle } from './universes';

const tau = Math.PI * 2;
const textures = new Map<string, HTMLCanvasElement>();
const clamp = (x: number) => Math.min(1, Math.max(0, x));

// Project turbulent bands or island chains onto a sphere. The light is below left,
// at the sun. This is a small texture pass, never part of the animation loop.
function texture(id: string, tint: string, moon: boolean, sun: boolean, dense = false) {
  const key = [id, tint, moon, sun, dense].join('/');
  const cached = textures.get(key);
  if (cached) return cached;
  const seed = seedFor(id);
  const noise = noiseField(seed);
  const side = (sun ? 448 : moon ? 56 : 168) * (dense ? 2 : 1);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = side;
  const c = canvas.getContext('2d')!;
  const image = c.createImageData(side, side);
  const pixels = image.data;
  const base = /^#[0-9a-f]{6}$/i.test(tint) ? parseInt(tint.slice(1), 16) : 0x59adea;
  const rgb = [base >> 16, (base >> 8) & 255, base & 255];
  const tilt = ((seed % 89) - 44) / 80;
  const co = Math.cos(tilt), si = Math.sin(tilt);
  const bands = !sun && !moon && seed % 3 === 1;
  for (let j = 0, k = 0; j < side; j++) {
    for (let i = 0; i < side; i++, k += 4) {
      const x = (2 * i + 1) / side - 1, y = (2 * j + 1) / side - 1;
      const r2 = x * x + y * y;
      if (r2 > 1) continue;
      const z = Math.sqrt(1 - r2);
      const u = (x * co - y * si) * 3 + z;
      const v = (y * co + x * si) * 3 + z * 0.6;
      const a = u + noise(u, v) * 0.42;
      const b = v + 0.65 * noise(u + 7, v) + 0.12 * noise(u * 4, v * 3);
      let surface = 0;
      for (let f = 1, amp = 0.54; f < 78; f *= 2.11, amp *= 0.5) {
        surface += amp * noise(a * f * (bands ? 0.26 : 1), b * f * (bands ? 5 : 1));
      }
      const rim = (1 - z) ** 3;
      const light = clamp(-0.74 * x + 0.58 * y + 0.32 * z + 0.12);
      if (sun) {
        const flame = clamp((surface - 0.30) * 2.3 + rim * 0.34);
        pixels[k] = 241 + flame * 35;
        pixels[k + 1] = 76 + 178 * flame;
        pixels[k + 2] = 21 + 154 * flame ** 2;
      } else {
        const land = clamp((surface - 0.48) * 17);
        const cloud = clamp((surface - 0.57) * 7);
        const shade = 0.09 + light ** 0.78;
        for (let channel = 0; channel < 3; channel++) {
          const stone = moon ? 115 + rgb[channel] * 0.48 : 24 + rgb[channel] * 0.97;
          const relief = (0.25 + 0.57 * surface + 0.33 * land) * stone + cloud * 95;
          const air = (0.35 + light) * rim * (105 + 56 * channel);
          pixels[k + channel] = 3 + 6 * channel + relief * shade + air;
        }
      }
      pixels[k + 3] = 255 * clamp((1 - r2) * side * 0.25);
    }
  }
  c.putImageData(image, 0, 0);
  if (textures.size >= 96) textures.delete(textures.keys().next().value!);
  textures.set(key, canvas);
  return canvas;
}

export function paintWorld(ctx: Ctx, x: number, y: number, r: number, id: string, tint: string, moon = false) {
  if (r <= 0 || x < -r * 2 || y < -r * 2 || x > surfaceSize(ctx.canvas).width + 2 * r || y > surfaceSize(ctx.canvas).height + 2 * r) return;
  // The finer texture takes four times as long to build, so only bodies that would look soft get it.
  const dense = 2 * r * surfaceRatio(ctx.canvas) > (moon ? 56 : 168) * 1.2;
  const surface = texture(id, tint, moon, false, dense);
  ctx.save();
  ctx.translate(x, y);
  ctx.imageSmoothingEnabled = true;
  ctx.globalAlpha *= 0.47;
  glow(ctx, 0, 0, r * 1.65, tint || '#58bbfa');
  ctx.restore();
  ctx.save();
  ctx.translate(x, y);
  ctx.imageSmoothingEnabled = true;
  function rings(start: number) {
    ctx.save();
    ctx.rotate(-0.37);
    for (const [radius, opacity, width] of [[1.32, 0.55, 0.064], [1.45, 0.32, 0.13], [1.59, 0.62, 0.014]]) {
      ctx.beginPath();
      ctx.ellipse(0, 0, r * radius, r * radius * 0.22, 0, start, start + Math.PI);
      ctx.strokeStyle = 'rgba(204,222,255,' + opacity + ')';
      ctx.lineWidth = Math.max(0.65, width * r);
      ctx.stroke();
    }
    ctx.restore();
  }
  const ringed = !moon && seedFor(id) % 4 === 1;
  if (ringed) rings(Math.PI);
  ctx.drawImage(surface, -r, -r, 2 * r, 2 * r);
  ctx.beginPath();
  ctx.arc(0, 0, r - 0.45, Math.PI * 0.39, Math.PI * 1.14);
  ctx.shadowBlur = 6 * surfaceRatio(ctx.canvas);
  ctx.shadowColor = '#79caff';
  ctx.strokeStyle = '#d2f3ffac';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.shadowBlur = 0;
  if (ringed) rings(0);
  ctx.restore();
}

function paintSol(c: Ctx, ratio: number) {
  const random = randomSource(161);
  glow(c, 0, 0, 438, '#ff782d98');
  glow(c, 0, 0, 310, '#ff823dc0');
  for (let i = 0; i < 1450; i++) {
    const angle = -random() * Math.PI / 2;
    const length = 200 + random() ** 3 * 67;
    c.beginPath();
    c.moveTo(Math.cos(angle) * 195, Math.sin(angle) * 195);
    c.lineTo(Math.cos(angle + 0.012) * length, Math.sin(angle + 0.012) * length);
    c.strokeStyle = '#ffb14f12';
    c.stroke();
  }
  c.drawImage(texture('sol', '#ffc64a', false, true), -200, -200, 400, 400);
  c.shadowBlur = 21 * ratio;
  c.shadowColor = '#ffcd69';
  c.lineWidth = 3;
  c.strokeStyle = '#ffec9eee';
  c.beginPath();
  c.arc(0, 0, 199, 0, tau);
  c.stroke();
}

let star: { key: string; layer: HTMLCanvasElement } | undefined;
/** The body in the lower left corner that the planets orbit. Painted once per universe and density. */
export function paintSun(ctx: Ctx, universe = '') {
  const ratio = surfaceRatio(ctx.canvas);
  const key = universe + '/' + ratio;
  if (star?.key !== key) {
    const layer = document.createElement('canvas');
    layer.width = layer.height = Math.round(STAR_BOX * ratio);
    const c = layer.getContext('2d')!;
    c.scale(layer.width / STAR_BOX, layer.height / STAR_BOX);
    c.translate(0, STAR_BOX);
    (skyStyle(universe).paintStar ?? paintSol)(c, ratio);
    star = { key, layer };
  }
  ctx.drawImage(star.layer, 0, surfaceSize(ctx.canvas).height - STAR_BOX, STAR_BOX, STAR_BOX);
}
