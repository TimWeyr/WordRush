import { surfaceSize, surfaceRatio } from '@/core/canvasSurface';
import { focusedWord, underline, type Span } from '@/core/wordFocus';
// Base Entity - stationary, represents current learning concept

import { GameObject } from './GameObject';
import type { Vector2 } from '@/types/game.types';
import type { BaseEntry } from '@/types/content.types';
import type { Renderer } from '@/core/Renderer';

export class BaseEntity extends GameObject {
  content: BaseEntry | null;
  word: string;
  damageBlink: number;
  private measuredKey = '';
  private lines: { text: string; offset: number }[] = [];
  private size = 20;
  private spans: Span[] = [];

  constructor(position: Vector2) {
    super(position, 50); // Fixed radius
    this.content = null;
    this.word = '';
    this.damageBlink = 0;
  }

  setContent(base: BaseEntry): void {
    this.content = base;
    const raw = base.word || '';
    const focus = focusedWord(raw, base.visual.appearance);
    this.word = focus?.text ?? raw;
    this.spans = focus?.spans ?? [];
  }

  update(deltaTime: number): void {
    // Base is stationary, only update blink effect
    if (this.damageBlink > 0) {
      this.damageBlink -= deltaTime;
    }
  }

  render(renderer: Renderer): void {
    if (!this.content) return;
    const ctx = renderer.getContext();
    const w = surfaceSize(ctx.canvas).width * 0.8;
    const { x, y } = this.position;
    const hit = this.damageBlink > 0;
    const tint = hit ? '#ff8b89' : '#89e7ff';
    const max = Math.max(1, w - 36);
    ctx.save();
    ctx.translate(x, y);
    const plate = ctx.createLinearGradient(0, -35, 0, 35);
    plate.addColorStop(0, hit ? '#52283e' : '#18385a');
    plate.addColorStop(0.4, '#101f3bf5');
    plate.addColorStop(1, '#090e24f5');
    ctx.fillStyle = plate;
    ctx.beginPath();
    ctx.moveTo(-w / 2 + 18, -35);
    ctx.lineTo(w / 2 - 18, -35);
    ctx.lineTo(w / 2, -17);
    ctx.lineTo(w / 2, 23);
    ctx.lineTo(w / 2 - 12, 35);
    ctx.lineTo(-w / 2 + 12, 35);
    ctx.lineTo(-w / 2, 23);
    ctx.lineTo(-w / 2, -17);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = tint + '80';
    ctx.stroke();
    ctx.fillStyle = tint;
    ctx.shadowColor = tint;
    ctx.shadowBlur = 7 * surfaceRatio(ctx.canvas);
    ctx.fillRect(-w * 0.16, -35, w * 0.32, 2);
    ctx.shadowBlur = 0;
    for (const side of [-1, 1]) {
      for (let i = -1; i <= 1; i++) ctx.fillRect(side * (w / 2 - 9), 6 * i, 2, 3);
    }

    const font = Math.max(15, Math.min(24, (surfaceSize(ctx.canvas).width < 520 ? 20 : 23) * (this.content.visual.size || 1)));
    const key = [this.word, max, font].join('|');
    if (this.measuredKey !== key) {
      this.measuredKey = key;
      for (let size = font; size >= 12; size--) {
        ctx.font = '600 ' + size + 'px system-ui, sans-serif';
        const lines: { text: string; offset: number }[] = [];
        for (const match of this.word.matchAll(/\S+/g)) {
          const last = lines[lines.length - 1];
          const offset = match.index!;
          const candidate = last && this.word.slice(last.offset, offset + match[0].length);
          if (last && ctx.measureText(candidate).width <= max) last.text = candidate;
          else lines.push({ text: match[0], offset });
        }
        this.lines = lines;
        this.size = size;
        if ((size + 2) * lines.length <= 61 && lines.every(l => ctx.measureText(l.text).width <= max)) break;
      }
    }
    const step = Math.min(this.size + 2, 61 / this.lines.length);
    ctx.fillStyle = '#f6faff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '600 ' + Math.min(this.size, step) + 'px system-ui, sans-serif';
    this.lines.forEach((line, i) => {
      const cy = (i - (this.lines.length - 1) / 2) * step;
      ctx.fillStyle = '#f6faff';
      ctx.fillText(line.text, 0, cy, max);
      underline(ctx, line.text, this.spans, line.offset, 0, cy, max, Math.min(this.size, step), '#64ffe0');
    });
    ctx.restore();
  }

  triggerBlink(): void {
    // Extend blink duration if already blinking, otherwise set to 0.5 seconds
    this.damageBlink = Math.max(this.damageBlink, 0.5); // Blink for 0.5 seconds (longer for better visibility)
  }
}

