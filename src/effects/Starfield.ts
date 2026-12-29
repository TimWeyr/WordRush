import { surfaceSize } from '@/core/canvasSurface';
import type { Renderer } from '@/core/Renderer';
import type { FlightMotion } from './FlightMotion';
import { glow, randomSource, seedFor } from './DeepSpace';

// Far pinpoints, drifting stars, then a handful of fast grains near the edges.
// Normalized positions keep the same sky through orientation changes.
const planes = [
  { rate: 10, pan: 6, size: .95, opacity: .46 },
  { rate: 38, pan: 18, size: 1.4, opacity: .57 },
  { rate: 165, pan: 39, size: 1.85, opacity: .72 },
];

export class Starfield {
  private count = 0;
  private readonly stars = Array.from({ length: 184 }, (_, i) => {
    const random = randomSource(seedFor('flight-' + i));
    const near = i % 16 === 0;
    const x = near ? (i % 32 ? 1 : -1) * (.54 + random() * .42) : random() * 2 - 1;
    return { x, y: near ? (.21 + i / 16 * .618034) % 1 : random(),
      variation: .72 + random() * .54, phase: random() * 6.28,
      plane: planes[near ? 2 : i % 3 ? 0 : 1], near };
  });

  constructor(width: number, height: number) {
    this.resize(width, height);
  }

  resize(width: number, height: number): void {
    this.count = Math.min(this.stars.length, Math.max(54, Math.round(width * height / 5300)));
  }

  render(renderer: Renderer, motion: FlightMotion, accent: string): void {
    const ctx = renderer.getContext();
    const { width, height } = surfaceSize(ctx.canvas);
    if (!width || !height) return;
    const { distance, strength, speed, time, pan } = motion;
    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 0; i < this.count; i++) {
      const { x, y, plane, variation, phase, near } = this.stars[i];
      if (near && !strength) continue;
      const progress = (y + distance * plane.rate * variation / height) % 1;
      const drift = near ? .32 : .045;
      const px = width * .5 * (1 + x * (1 + drift * (progress - .5))) - pan * plane.pan;
      const py = height * progress;
      const edge = Math.min(1, Math.abs(px / width - .5) * 2);
      const fade = Math.min(1, progress * 15, (1 - progress) * 15);
      const opacity = plane.opacity * fade * (.84 + .16 * Math.sin(time * 2 + phase))
        * (.24 + .76 * edge) * (near ? strength : 1);
      const size = plane.size * variation;
      const color = i % 7 === 0 ? accent : i % 11 === 0 ? '#ffdbab' : '#cbeaff';
      const trail = Math.min(44, plane.rate * speed * variation * .068) * edge;
      if (trail > 1) {
        ctx.globalAlpha = opacity * .58;
        ctx.strokeStyle = color;
        ctx.lineWidth = size * .64;
        ctx.beginPath();
        ctx.moveTo(px - x * drift * .5 * width / height * trail, py - trail);
        ctx.lineTo(px, py);
        ctx.stroke();
      }
      if (near) {
        ctx.globalAlpha = opacity * .48;
        glow(ctx, px, py, size * 3.8, color);
      }
      ctx.globalAlpha = opacity;
      ctx.fillStyle = color;
      ctx.fillRect(px - size / 2, py - size / 2, size, size);
    }
    ctx.restore();
    motion.encounter(ctx, width, height, accent);
  }
}
