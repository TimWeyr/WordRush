import { surfaceSize, surfaceRatio } from '@/core/canvasSurface';
import type { Vector2 } from '@/types/game.types';
import type { Renderer } from '@/core/Renderer';
import { Particle } from '@/entities/Particle';

// The live ship position is read only. The removed word never re-enters collision detection.
export class Capture extends Particle {
  constructor(position: Vector2, private readonly target: Vector2, private readonly word: string, color = '#b5fff2') {
    super({ position, velocity: { x: 0, y: 0 }, color, size: 1, lifetime: 0.26 });
  }

  render(renderer: Renderer) {
    const ctx = renderer.getContext();
    const t = 1 - this.lifetime / this.maxLifetime;
    const k = (1 - t) ** 2;
    const x = this.target.x + k * (this.position.x - this.target.x);
    const y = this.target.y + k * (this.position.y - this.target.y);
    ctx.save();
    ctx.translate(x, y);
    ctx.globalAlpha = 1 - t;
    ctx.fillStyle = this.color;
    ctx.shadowColor = this.word ? '#49f3dc' : this.color;
    ctx.shadowBlur = 6 * surfaceRatio(ctx.canvas);
    for (let i = 0; i < 10; i++) {
      const angle = i * Math.PI / 5 + t;
      const r = 18 + k * (32 + (i % 3) * 7);
      ctx.fillRect(Math.cos(angle) * r, Math.sin(angle) * r, 2, 2);
    }
    ctx.scale(k, k);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '600 17px system-ui, sans-serif';
    ctx.fillText(this.word, 0, 0, surfaceSize(ctx.canvas).width * 0.9);
    ctx.restore();
  }
}
