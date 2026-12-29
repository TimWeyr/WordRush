import { surfaceSize } from '@/core/canvasSurface';
import { underline, type Span } from '@/core/wordFocus';
import { wordColors } from './feedbackPaint';
import type { Vector2 } from '@/types/game.types';

interface Box { x: number; y: number; width: number; height: number }
const clamp = (x: number, min: number, max: number) => Math.min(max, Math.max(min, x));

/** Move ink only. The targeting notch always points back to the original x. */
export function placeWord(pos: Vector2, width: number, height: number, canvasWidth: number, prior: Box[]): Box {
  const margin = 5;
  const w = Math.max(1, Math.min(canvasWidth - margin * 2, width));
  const x = clamp(pos.x, w / 2 + margin, canvasWidth - w / 2 - margin);
  let y = pos.y;
  // Prefer a small vertical separation to shifting the aim horizontally.
  const neighbors = prior.filter(b => Math.abs(b.x - x) < (b.width + w) / 2 + 3);
  const candidates = [y];
  for (const b of neighbors) {
    const gap = (b.height + height) / 2 + 3;
    candidates.push(b.y - gap, b.y + gap);
  }
  let best = Infinity;
  for (const candidate of candidates) {
    const shift = Math.abs(candidate - pos.y);
    if (shift > height + 5) continue;
    const overlap = neighbors.reduce((sum, b) => sum + Math.max(0,
      (b.height + height) / 2 + 3 - Math.abs(candidate - b.y)), 0);
    const cost = shift + 2.5 * overlap;
    if (cost < best) {
      y = candidate;
      best = cost;
    }
  }
  return { x, y, width: w, height };
}

type Style = keyof typeof wordColors;

export class WordLayer {
  private boxes: Box[] = [];

  draw(ctx: CanvasRenderingContext2D, pos: Vector2, text: string, scale: number, style: Style, hp = 0, focus?: { spans: Span[]; text: string } | null) {
    if (!text) return;
    ctx.save();
    const available = surfaceSize(ctx.canvas).width;
    const cap = Math.max(64, available - 42);
    let size = clamp((available < 560 ? 17 : 19) * scale, 14, 25);
    ctx.font = '600 ' + size + 'px system-ui, sans-serif';
    const measured = ctx.measureText(text).width;
    if (measured > cap) size = Math.max(13, size * cap / measured);
    ctx.font = '600 ' + size + 'px system-ui, sans-serif';
    const label = ctx.measureText(text).width;
    const box = placeWord(pos, Math.max(58, label + 30), Math.ceil(size + 16), available, this.boxes);
    this.boxes.push(box);
    const {x, y, width: w, height: h} = box;
    const left = x - w / 2, top = y - h / 2;
    const tint = wordColors[style];
    const aim = clamp(pos.x, left + 6, left + w - 6);

    const trail = ctx.createLinearGradient(0, top - 48, 0, top);
    trail.addColorStop(0, 'transparent');
    trail.addColorStop(1, tint + '55');
    ctx.fillStyle = trail;
    ctx.fillRect(aim - 0.65, top - 48, 1.3, 48);
    ctx.fillRect(aim - 6, top - 24, 0.65, 24);
    ctx.fillRect(aim + 5, top - 18, 0.65, 18);

    const glass = ctx.createLinearGradient(0, top, 0, top + h);
    glass.addColorStop(0, '#243957f7');
    glass.addColorStop(0.35, '#12233ff5');
    glass.addColorStop(1, '#0b132df7');
    ctx.beginPath();
    ctx.roundRect(left, top, w, h, h * 0.46);
    ctx.fillStyle = glass;
    ctx.fill();
    ctx.strokeStyle = tint + (style === 'neutral' ? '88' : 'd0');
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(left + 15, top + 1);
    ctx.lineTo(left + w - 15, top + 1);
    ctx.strokeStyle = '#ffffff36';
    ctx.stroke();
    ctx.fillStyle = tint;
    const edge = y + (pos.y < y ? -h / 2 : h / 2);
    ctx.beginPath();
    ctx.moveTo(aim - 4, edge);
    ctx.lineTo(aim, edge + (pos.y < y ? -3 : 3));
    ctx.lineTo(aim + 4, edge);
    ctx.fill();
    if (Math.abs(pos.y - y) > h / 2) {
      ctx.strokeStyle = tint;
      ctx.beginPath();
      ctx.moveTo(aim, edge);
      ctx.lineTo(pos.x, pos.y);
      ctx.stroke();
    }
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillStyle = style === 'neutral' ? '#f5faff' : tint;
    ctx.fillText(text, x, y - 0.5, Math.max(1, w - 20));
    if (focus) underline(ctx, text, focus.spans, focus.text.length - text.length,
      x, y - .5, Math.max(1, w - 20), size, '#64ffe0');
    if (hp > 0) {
      ctx.fillStyle = '#ffe1a3';
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.fillText('×' + hp, left + w - 13, top - 7);
    }
    ctx.restore();
  }
}
