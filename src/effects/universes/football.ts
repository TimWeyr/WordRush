import { glow, noiseField, randomSource, tracePath, type Ctx, type SkyPath } from '../paint';
import { STAR_BOX, STAR_RADIUS, type UniverseStyle } from './style';

const tau = Math.PI * 2;
type Vec = readonly [number, number, number];

/** A mown pitch below the horizon. It fades out before it reaches the words. */
function paintPitch(ctx: Ctx, w: number, h: number) {
  const layer = document.createElement('canvas');
  layer.width = Math.ceil(w);
  layer.height = Math.ceil(h);
  const c = layer.getContext('2d');
  if (!c) return;
  const horizon = h * 0.6;
  // On a phone the sides of the pitch run off the screen, so the circle stays flat.
  const span = Math.max(w, h * 1.1);
  // u runs across the pitch from -1 to 1, v from the far line (0) to the viewer (1).
  const at = (u: number, v: number): [number, number] => {
    const near = v * v * 0.8 + v * 0.2;
    return [w / 2 + u * span * (0.42 + near * 0.75), horizon + near * h * 0.46];
  };
  const shape = (points: [number, number][]) => {
    c.beginPath();
    points.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y));
  };
  const stripes = 12;
  for (let i = 0; i < stripes; i++) {
    const a = i / stripes * 2 - 1, b = (i + 1) / stripes * 2 - 1;
    shape([at(a, 0), at(b, 0), at(b, 1), at(a, 1)]);
    c.fillStyle = i % 2 ? '#1c8a5a' : '#125f45';
    c.fill();
  }
  c.strokeStyle = '#d9ffe9';
  c.lineWidth = 1.6;
  shape([at(-0.94, 1), at(-0.94, 0.06), at(0.94, 0.06), at(0.94, 1)]);
  c.stroke();
  shape([at(-0.94, 0.62), at(0.94, 0.62)]);
  c.stroke();
  shape([at(-0.42, 0.06), at(-0.42, 0.3), at(0.42, 0.3), at(0.42, 0.06)]);
  c.stroke();
  shape(Array.from({ length: 49 }, (_, i) =>
    at(Math.cos(i / 48 * tau) * 0.26, 0.62 + Math.sin(i / 48 * tau) * 0.2)));
  c.stroke();
  c.globalCompositeOperation = 'destination-in';
  const fade = c.createLinearGradient(0, horizon, 0, h);
  fade.addColorStop(0, 'rgba(0,0,0,0)');
  fade.addColorStop(0.45, 'rgba(0,0,0,.5)');
  fade.addColorStop(1, 'rgba(0,0,0,1)');
  c.fillStyle = fade;
  c.fillRect(0, 0, w, h);
  ctx.globalAlpha = 0.3;
  ctx.drawImage(layer, 0, 0, w, h);
  ctx.globalAlpha = 1;
}

/** A bank of lamps with one wide, soft cone aimed at the pitch. */
function paintFloodlight(ctx: Ctx, x: number, y: number, side: number, size: number, reach: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(side, 1);
  ctx.rotate(-0.42);
  // Many thin wedges add up to a cone without a visible edge.
  const wedges = 18;
  for (let i = 1; i <= wedges; i++) {
    const spread = 0.54 * i / wedges, alpha = 0.0125;
    const beam = ctx.createRadialGradient(0, 0, size * 0.3, 0, 0, reach);
    beam.addColorStop(0, `rgba(226,255,240,${alpha * 2.4})`);
    beam.addColorStop(0.35, `rgba(178,246,220,${alpha})`);
    beam.addColorStop(1, 'rgba(150,235,210,0)');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(-size * 0.5 * i / wedges, 0);
    ctx.arc(0, 0, reach, Math.PI / 2 + spread, Math.PI / 2 - spread, true);
    ctx.lineTo(size * 0.5 * i / wedges, 0);
    ctx.fill();
  }
  glow(ctx, 0, 0, size * 2.4, 'rgba(205,255,235,0.3)');
  const cols = 5, rows = 3, step = size / cols;
  ctx.fillStyle = '#10262bd9';
  ctx.fillRect(-size * 0.56, -step * 1.75, size * 1.12, step * 3.5);
  for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) {
    const lx = (col - (cols - 1) / 2) * step, ly = (row - (rows - 1) / 2) * step;
    glow(ctx, lx, ly, step * 0.95, 'rgba(224,255,243,0.75)');
    ctx.fillStyle = '#f7fffb';
    ctx.beginPath();
    ctx.arc(lx, ly, step * 0.24, 0, tau);
    ctx.fill();
  }
  ctx.restore();
}

// Players as stars. Positions are shares of the width and height, passes name two players.
const plays = [
  { players: [[0.05, 0.62], [0.13, 0.5], [0.03, 0.41], [0.17, 0.35], [0.09, 0.27]],
    passes: [[0, 1, 0.16], [1, 2, -0.18], [2, 3, 0.2], [3, 4, -0.14]] },
  { players: [[0.95, 0.66], [0.86, 0.57], [0.96, 0.47], [0.84, 0.4], [0.93, 0.31]],
    passes: [[0, 1, -0.16], [1, 2, 0.2], [2, 3, -0.18], [3, 4, 0.16]] },
];

function paintPlays(ctx: Ctx, w: number, h: number): SkyPath[] {
  const paths: SkyPath[] = [];
  const size = Math.max(4, Math.min(7, w * 0.012));
  for (const { players, passes } of plays) {
    for (const [from, to, curve] of passes) {
      const x = players[from][0] * w, y = players[from][1] * h;
      const dx = players[to][0] * w - x, dy = players[to][1] * h - y;
      const path = { x, y, dx, dy, bend: Math.hypot(dx, dy) * curve };
      paths.push(path);
      tracePath(ctx, path);
      ctx.setLineDash([5, 6]);
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = 'rgba(190,255,224,0.34)';
      ctx.stroke();
      ctx.setLineDash([]);
    }
    for (const [px, py] of players) {
      const x = px * w, y = py * h;
      glow(ctx, x, y, size * 3.2, 'rgba(120,255,200,0.3)');
      ctx.strokeStyle = 'rgba(200,255,230,0.6)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(x, y, size, 0, tau);
      ctx.stroke();
      ctx.fillStyle = '#eafff5';
      ctx.beginPath();
      ctx.arc(x, y, size * 0.32, 0, tau);
      ctx.fill();
    }
  }
  return paths;
}

function paintStadium(ctx: Ctx, w: number, h: number): SkyPath[] {
  paintPitch(ctx, w, h);
  const size = Math.max(32, Math.min(62, w * 0.06));
  const reach = Math.hypot(w, h) * 0.62;
  paintFloodlight(ctx, w * 0.035, h * 0.19, 1, size, reach);
  paintFloodlight(ctx, w * 0.965, h * 0.19, -1, size, reach);
  return paintPlays(ctx, w, h);
}

const normal = ([x, y, z]: Vec): Vec => {
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l];
};

/** Faces of a truncated icosahedron, the classic ball: 12 pentagons, then 20 hexagons. */
export function ballFaces(): { normal: Vec; pentagon: boolean; distance: number }[] {
  const phi = (1 + Math.sqrt(5)) / 2;
  const corners: Vec[] = [];
  for (const a of [-1, 1]) for (const b of [-phi, phi]) corners.push([0, a, b], [a, b, 0], [b, 0, a]);
  const near = (a: Vec, b: Vec) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 2.01;
  const faces = corners.map(v => ({ normal: normal(v), pentagon: true, distance: 2.3274 }));
  for (let i = 0; i < 12; i++) for (let j = i + 1; j < 12; j++) for (let k = j + 1; k < 12; k++) {
    const [a, b, c] = [corners[i], corners[j], corners[k]];
    if (near(a, b) && near(b, c) && near(a, c)) faces.push({
      normal: normal([a[0] + b[0] + c[0], a[1] + b[1] + c[1], a[2] + b[2] + c[2]]), pentagon: false, distance: 2.2673,
    });
  }
  return faces;
}

/** Only the visible quarter of the ball is computed. */
function ballTexture(side: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = side;
  const c = canvas.getContext('2d')!;
  const image = c.createImageData(side, side);
  const pixels = image.data;
  const noise = noiseField(1974);
  // Turn the ball so that one pentagon sits inside the quarter instead of on its edge.
  const [ca, sa, cb, sb] = [Math.cos(0.5), Math.sin(0.5), Math.cos(0.34), Math.sin(0.34)];
  const faces = ballFaces().map(face => {
    const [x, y, z] = face.normal;
    const x1 = x * ca + z * sa, z1 = z * ca - x * sa;
    return { n: [x1 / face.distance, (y * cb - z1 * sb) / face.distance, (z1 * cb + y * sb) / face.distance], pentagon: face.pentagon };
  }).filter(face => face.n[2] > -0.3);
  for (let j = 0, k = 0; j < side; j++) for (let i = 0; i < side; i++, k += 4) {
    const x = (i + 0.5) / side, y = (j + 0.5) / side - 1;
    const r2 = x * x + y * y;
    if (r2 > 1) continue;
    const z = Math.sqrt(1 - r2);
    let best = -1, second = -1, dark = false;
    for (const { n, pentagon } of faces) {
      const d = x * n[0] + y * n[1] + z * n[2];
      if (d > best) { second = best; best = d; dark = pentagon; } else if (d > second) second = d;
    }
    const seam = Math.max(0, 1 - (best - second) / 0.0085);
    const grain = noise(x * 34, y * 34) * 0.6 + noise(x * 90, y * 90) * 0.4;
    // Lit by the floodlights above, with a warm body that never goes fully dark.
    const facing = Math.max(0, 0.46 * x - 0.6 * y + 0.65 * z);
    const light = 0.3 + 0.72 * facing ** 1.3;
    const shine = facing ** 26 * 60;
    const rim = (1 - z) ** 3;
    const base = dark ? [16, 74, 60] : [255, 246, 222];
    const heat = dark ? [16, 58, 44] : [10, 8, 14];
    const line = dark ? [96, 255, 190] : [70, 132, 104];
    for (let q = 0; q < 3; q++) {
      const panel = (base[q] + heat[q] * (grain - 0.5) * 2) * light;
      pixels[k + q] = panel * (1 - seam) + line[q] * seam + rim * [50, 150, 110][q] + shine;
    }
    pixels[k + 3] = 255 * Math.min(1, (1 - r2) * side * 0.5);
  }
  c.putImageData(image, 0, 0);
  return canvas;
}

/** A glowing ball inside a stadium that circles it as a ring of stands and lights. */
function paintBall(ctx: Ctx, ratio: number) {
  glow(ctx, 0, 0, STAR_BOX - 2, '#37d79a70');
  glow(ctx, 0, 0, STAR_RADIUS * 1.5, '#fff3c0a0');
  const rand = randomSource(1954);
  const tilt = -0.34;
  const stands = (front: boolean) => {
    ctx.save();
    ctx.rotate(tilt);
    const start = front ? 0 : Math.PI;
    for (const [radius, width, color] of [[252, 15, '#123c3fe6'], [272, 15, '#17504bd9'], [292, 13, '#1f6a5bbf']] as const) {
      ctx.beginPath();
      ctx.ellipse(0, 0, radius, radius * 0.3, 0, start, start + Math.PI);
      ctx.lineWidth = width;
      ctx.strokeStyle = color;
      ctx.stroke();
      for (let i = 0; i < 170; i++) {
        const angle = start + rand() * Math.PI;
        const r = radius + (rand() - 0.5) * width * 0.8;
        ctx.fillStyle = ['#fff4cd', '#8dffd2', '#ffffff'][i % 3];
        ctx.globalAlpha = 0.25 + rand() * 0.65;
        ctx.fillRect(Math.cos(angle) * r, Math.sin(angle) * r * 0.3, 1.5, 1.2);
      }
      ctx.globalAlpha = 1;
    }
    ctx.beginPath();
    ctx.ellipse(0, 0, 301, 301 * 0.3, 0, start, start + Math.PI);
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = '#b9ffe2';
    ctx.stroke();
    ctx.restore();
  };
  stands(false);
  ctx.drawImage(ballTexture(Math.round(STAR_RADIUS * ratio)), 0, -STAR_RADIUS, STAR_RADIUS, STAR_RADIUS);
  ctx.save();
  ctx.shadowBlur = 20 * ratio;
  ctx.shadowColor = '#8dffd0';
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#eafff3d0';
  ctx.beginPath();
  ctx.arc(0, 0, STAR_RADIUS - 0.5, 0, tau);
  ctx.stroke();
  ctx.restore();
  stands(true);
}

// A floodlit night match: pitch, two light banks and passes drawn as constellations.
export const football: UniverseStyle = {
  mist: { left: [14, 112, 122], right: [40, 104, 78] },
  pulse: '#f4fff9',
  paintSky: paintStadium,
  paintStar: paintBall,
};
