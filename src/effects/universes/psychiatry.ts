import { glow, type Ctx, type SkyPath } from '../paint';
import type { UniverseStyle } from './style';

const tau = Math.PI * 2;

function paintDendrites(ctx: Ctx, w: number, h: number, rand: () => number): SkyPath[] {
  const paths: SkyPath[] = [];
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

// Nerve cells at both edges, with impulses running along the main branches.
export const psychiatry: UniverseStyle = {
  mist: { left: [63.8, 70.1, 159], right: [98, 44, 159] },
  pulse: '#aedefe',
  paintSky: paintDendrites,
};
