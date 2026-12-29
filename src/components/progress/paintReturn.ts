import { surfaceSize } from '@/core/canvasSurface';
import { glow } from '@/effects/DeepSpace';
import type { GalaxyCamera } from '@/logic/GalaxyCamera';
import type { MoonLayout, ItemLayout } from '@/logic/GalaxyLayout';
import type { Homecoming } from '@/logic/orbitProgress';

interface Spark {
  moon: MoonLayout;
  target: ItemLayout;
  from: number;
  count: number;
}

export interface Arrival { start: number; sparks: Spark[]; y: number }

// Long flights send a single brighter spark to each visited level ring.
export function planReturn(event: Homecoming, moons: MoonLayout[], items: Map<string, ItemLayout[]>): Spark[] {
  const bundle = event.rounds.reduce((sum, r) => sum + r.correct, 0) > 24;
  const byRing = new Map<string, Spark>();
  const sparks: Spark[] = [];
  const { left, width } = event.origin ?? { left: .1, width: .8 };
  for (const round of event.rounds) {
    if (!round.correct) continue;
    const moon = moons.find(m => m.chapterId === round.chapter);
    const target = moon && items.get(moon.id)?.find(i => i.itemId === round.id);
    if (!moon || !target) continue;
    const key = moon.id + '/' + target.level;
    const from = left + width * round.fraction;
    if (bundle) {
      const spark = byRing.get(key);
      if (spark) {
        spark.from = (spark.from * spark.count + from * round.correct) / (spark.count + round.correct);
        spark.count += round.correct;
      } else byRing.set(key, { moon, target, from, count: round.correct });
    } else {
      for (let i = 0; i < round.correct; i++) sparks.push({ moon, target, from, count: 1 });
    }
  }
  return bundle ? [...byRing.values()] : sparks;
}

// Each path follows the live camera while the player pans.
export function paintReturn(ctx: CanvasRenderingContext2D, camera: GalaxyCamera, arrival: Arrival): boolean {
  const elapsed = performance.now() - arrival.start;
  const step = Math.min(115, 930 / Math.max(1, arrival.sparks.length - 1));
  if (elapsed > 2650 || !arrival.sparks.length) return false;
  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 0; i < arrival.sparks.length; i++) {
    const ms = elapsed - i * step;
    if (ms < 0 || ms > 1560) continue;
    const spark = arrival.sparks[i];
    const point = camera.worldToScreen(spark.target);
    const center = camera.worldToScreen(spark.moon);
    const size = 4 + Math.min(4, Math.log2(spark.count));
    const t = ms / 880;
    ctx.save();
    if (t < 1) {
      const startX = spark.from * surfaceSize(ctx.canvas).width;
      const startY = arrival.y * surfaceSize(ctx.canvas).height;
      const bend = (i % 2 ? -1 : 1) * Math.min(65, surfaceSize(ctx.canvas).width * .1);
      const path = (u: number) => ({
        x: startX + (point.x - startX) * u + Math.sin(u * Math.PI) * bend,
        y: startY + (point.y - startY) * u - Math.sin(u * Math.PI) * Math.min(92, startY * .75),
      });
      const p = path(t);
      ctx.strokeStyle = '#78dafa';
      for (let j = 0; j < 8; j++) {
        const a = path(Math.max(0, t - j * .012));
        const b = path(Math.max(0, t - (j + 1) * .012));
        ctx.globalAlpha = (8 - j) / 10;
        ctx.lineWidth = (8 - j) * .37;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      }
      ctx.globalAlpha = 1;
      glow(ctx, p.x, p.y, size * 4, '#71dfff');
      ctx.translate(p.x, p.y);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = '#dff9ff';
      ctx.fillRect(-size * .72, -size * .72, size * 1.44, size * 1.44);
    } else {
      const wave = (ms - 880) / 680;
      const radius = Math.hypot(point.x - center.x, point.y - center.y);
      const angle = Math.atan2(point.y - center.y, point.x - center.x);
      ctx.globalAlpha = 1 - wave;
      glow(ctx, point.x, point.y, size * 6, '#b4efff');
      ctx.strokeStyle = '#9deaff';
      ctx.lineWidth = 2.4;
      for (const dir of [-1, 1]) {
        const a = angle + dir * wave * Math.PI;
        ctx.beginPath();
        ctx.arc(center.x, center.y, radius, a - .23, a + .23);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
  ctx.restore();
  return true;
}
