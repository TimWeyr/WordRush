import type { Vector2 } from '@/types/game.types';
import type { Renderer } from '@/core/Renderer';
import { Particle } from '@/entities/Particle';

/** The collected word breaks into its letters. Its color appears here for the first time. */
export class WordBurst extends Particle {
  private readonly letters: string[];
  private offsets?: number[];

  constructor(position: Vector2, word: string, color: string) {
    super({ position, velocity: { x: 0, y: 0 }, color, size: 1, lifetime: 0.6 });
    this.letters = Array.from(word);
  }

  override render(renderer: Renderer): void {
    const ctx = renderer.getContext();
    const t = 1 - this.lifetime / this.maxLifetime;
    const out = 1 - (1 - t) ** 2;
    ctx.save();
    ctx.font = '700 18px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.globalAlpha = 1 - t * t;
    ctx.fillStyle = this.color;
    if (!this.offsets) {
      let x = 0;
      const middles = this.letters.map(letter => {
        const width = ctx.measureText(letter).width;
        x += width;
        return x - width / 2;
      });
      this.offsets = middles.map(middle => middle - x / 2);
    }
    this.letters.forEach((letter, i) => {
      const angle = i * 2.4;
      ctx.save();
      ctx.translate(
        this.position.x + this.offsets![i] * (1 + out * 0.5) + Math.cos(angle) * out * 14,
        this.position.y + Math.sin(angle) * out * 34,
      );
      ctx.rotate(Math.sin(angle * 1.7) * out * 1.3);
      ctx.fillText(letter, 0, 0);
      ctx.restore();
    });
    ctx.restore();
  }
}
