import { surfaceRatio, surfaceSize } from '@/core/canvasSurface';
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
/** A word that takes two shots wears a second rim. The first shot breaks it. */
export type Rim = 'double' | 'broken';
const RIM = 6;
const font = (size: number) => '600 ' + size + 'px system-ui, sans-serif';

interface LabelSize { size: number; width: number; height: number }

/** The drawn label and the hit zone share this size. */
export function labelSize(text: string, scale: number, available: number, rim?: Rim,
  measure: (text: string, font: string) => number = measureText): LabelSize {
  const outer = rim ? RIM * 2 : 0;
  const cap = Math.max(64, available - 42 - outer);
  let size = clamp((available < 560 ? 17 : 19) * scale, 14, 25);
  const measured = measure(text, font(size));
  if (measured > cap) size = Math.max(13, size * cap / measured);
  return {
    size,
    width: Math.min(available - 10, Math.max(58, measure(text, font(size)) + 30) + outer),
    height: Math.ceil(size + 16) + outer,
  };
}

let ruler: CanvasRenderingContext2D | null | undefined;
function measureText(text: string, style: string): number {
  if (ruler === undefined) {
    ruler = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  }
  if (!ruler) return text.length * 9;
  ruler.font = style;
  return ruler.measureText(text).width;
}

export class WordLayer {
  private boxes: Box[] = [];

  draw(ctx: CanvasRenderingContext2D, pos: Vector2, text: string, scale: number, style: Style, rim?: Rim, focus?: { spans: Span[]; text: string } | null) {
    if (!text) return;
    ctx.save();
    const available = surfaceSize(ctx.canvas).width;
    const { size, width, height } = labelSize(text, scale, available, rim);
    ctx.font = font(size);
    const box = placeWord(pos, width, height, available, this.boxes);
    this.boxes.push(box);
    const { x, y } = box;
    const inset = rim ? RIM : 0;
    const w = box.width - inset * 2, h = box.height - inset * 2;
    const left = x - w / 2, top = y - h / 2;
    const tint = rim === 'broken' ? '#ffb066' : wordColors[style];
    const aim = clamp(pos.x, left + 6, left + w - 6);

    const trail = ctx.createLinearGradient(0, top - 48, 0, top);
    trail.addColorStop(0, 'transparent');
    trail.addColorStop(1, tint + '55');
    ctx.fillStyle = trail;
    ctx.fillRect(aim - 0.65, top - 48, 1.3, 48);
    ctx.fillRect(aim - 6, top - 24, 0.65, 24);
    ctx.fillRect(aim + 5, top - 18, 0.65, 18);

    if (rim === 'double') {
      ctx.beginPath();
      ctx.roundRect(left - RIM, top - RIM, w + RIM * 2, h + RIM * 2, (h + RIM * 2) * 0.46);
      ctx.fillStyle = '#0b132df7';
      ctx.fill();
      ctx.strokeStyle = tint + 'e0';
      ctx.lineWidth = 1.8;
      ctx.stroke();
    }
    const glass = ctx.createLinearGradient(0, top, 0, top + h);
    glass.addColorStop(0, '#243957f7');
    glass.addColorStop(0.35, '#12233ff5');
    glass.addColorStop(1, '#0b132df7');
    ctx.beginPath();
    ctx.roundRect(left, top, w, h, h * 0.46);
    ctx.fillStyle = glass;
    if (rim === 'broken') {
      ctx.shadowColor = '#ff8a3d';
      ctx.shadowBlur = 18 * surfaceRatio(ctx.canvas);
    }
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = tint + (style === 'neutral' && !rim ? '88' : 'd0');
    ctx.lineWidth = rim === 'broken' ? 1.8 : 1;
    ctx.stroke();
    if (rim === 'broken') paintCracks(ctx, left, top, w, h);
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
    ctx.restore();
  }
}

/** Cracks stay in the rounded ends, clear of the text. */
function paintCracks(ctx: CanvasRenderingContext2D, left: number, top: number, w: number, h: number): void {
  ctx.strokeStyle = '#ffcf8f';
  ctx.lineWidth = 1.3;
  for (const [x, side] of [[left + 8, 1], [left + w - 8, -1]]) {
    ctx.beginPath();
    ctx.moveTo(x + 3 * side, top + 1);
    ctx.lineTo(x, top + h * 0.28);
    ctx.lineTo(x + 4 * side, top + h * 0.5);
    ctx.lineTo(x - side, top + h * 0.72);
    ctx.lineTo(x + 3 * side, top + h - 1);
    ctx.moveTo(x + 4 * side, top + h * 0.5);
    ctx.lineTo(x - 7 * side, top + h * 0.6);
    ctx.stroke();
  }
}
