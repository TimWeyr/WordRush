import { surfaceSize } from '@/core/canvasSurface';
import { wordColors } from '@/core/feedbackPaint';
import { focusedWord } from '@/core/wordFocus';
import { hasSequence } from '@/logic/answerSelection';
import type { PlannedSpawn } from '@/logic/spawnPlan';
import type { CorrectEntry } from '@/types/content.types';

const PULSES = 3;
const FADE = 0.3;
/** A press left over from the previous round must not swallow the hint. */
const MIN_VISIBLE = 0.6;
/** Distance from the centre of the base to the lowest word. */
const BASE_GAP = 45;

export interface HintRow { y: number; words: { text: string; x: number; width: number }[] }
export interface HintLayout { size: number; height: number; solutions: HintRow[]; decoys: HintRow[] }

function wrap(words: readonly string[], measure: (text: string) => number, width: number, padding: number, gap: number) {
  const rows: { text: string; width: number }[][] = [];
  let used = 0;
  for (const text of words) {
    const w = Math.min(width, measure(text) + padding);
    const row = rows[rows.length - 1];
    if (row && used + gap + w <= width) {
      row.push({ text, width: w });
      used += gap + w;
    } else {
      rows.push([{ text, width: w }]);
      used = w;
    }
  }
  return rows;
}

export interface HintArea {
  width: number;
  top: number;
  bottom: number;
  /** Space on the right that the fire button covers beside the base. */
  inset?: number;
}

/** Decoys hang from the top, solutions stand on the base. The type shrinks until both fit. */
export function layoutHint(
  solutions: readonly string[], decoys: readonly string[],
  area: HintArea,
  measure: (text: string, size: number) => number,
): HintLayout {
  const full = area.width - 20;
  const beside = full - (area.inset ?? 0);
  for (let size = area.width < 560 ? 17 : 19; ; size--) {
    const height = size + (size > 13 ? 14 : 6);
    const step = height + (size > 13 ? 7 : 3);
    const lines = (words: readonly string[], width: number) => wrap(words, text => measure(text, size), width, 26, 8);
    const near = lines(solutions, beside), far = lines(decoys, full);
    if (size > 9 && (near.length + far.length) * step + 20 > area.bottom - area.top) continue;
    const place = (rows: ReturnType<typeof wrap>, first: number, width: number): HintRow[] => rows.map((row, index) => {
      let x = 10 + (width - row.reduce((sum, word) => sum + word.width, (row.length - 1) * 8)) / 2;
      return { y: first + index * step, words: row.map(word => {
        const placed = { ...word, x: x + word.width / 2 };
        x += word.width + 8;
        return placed;
      }) };
    });
    return { size, height,
      decoys: place(far, area.top + height / 2, full),
      solutions: place(near, area.bottom - height / 2 - (near.length - 1) * step, beside) };
  }
}

/** Shows the words of a round once, sorted into right and wrong, before they fly neutrally. */
export class RoundHint {
  readonly solutions: string[];
  readonly decoys: string[];
  readonly duration: number;
  private age = 0;
  private layout?: { key: string; value: HintLayout };

  constructor(planned: readonly PlannedSpawn[]) {
    const solutions = planned.filter(spawn => spawn.type === 'correct').map(spawn => spawn.entry as CorrectEntry);
    const text = ({ entry, visual }: PlannedSpawn['entry']) =>
      focusedWord(entry.word ?? '', visual.appearance)?.text ?? entry.word ?? '';
    // Alphabetical, because the flight order must stay a surprise. A real sequence keeps its numbers.
    const sorted = (words: string[]) => words.filter(Boolean).sort((a, b) => a.localeCompare(b, 'de'));
    this.solutions = hasSequence(solutions)
      ? [...solutions].sort((a, b) => (a.collectionOrder ?? 0) - (b.collectionOrder ?? 0))
        .filter(entry => text(entry)).map(entry => `✓ ${entry.collectionOrder ? entry.collectionOrder + '. ' : ''}${text(entry)}`)
      : sorted(solutions.map(text)).map(word => '✓ ' + word);
    this.decoys = sorted(planned.filter(spawn => spawn.type === 'distractor').map(spawn => text(spawn.entry)))
      .map(word => '✕ ' + word);
    const count = this.solutions.length + this.decoys.length;
    this.duration = count ? 3.2 + count * 0.12 : 0;
  }

  get active(): boolean {
    return this.age < this.duration;
  }

  update(deltaTime: number): void {
    this.age += deltaTime;
  }

  skip(): void {
    if (this.age >= MIN_VISIBLE) this.age = Math.max(this.age, this.duration - FADE);
  }

  /** Three soft swells, never fully dark. Without motion the words only stand there. */
  opacity(still = false): number {
    if (!this.active) return 0;
    if (still) return 1;
    const edge = Math.min(1, this.age / FADE, (this.duration - this.age) / FADE);
    const swell = 0.76 - 0.24 * Math.cos(this.age / this.duration * PULSES * 2 * Math.PI);
    return edge * swell;
  }

  render(ctx: CanvasRenderingContext2D, baseY: number, still = false, covered: () => { top: number; inset: number } = () => ({ top: 110, inset: 0 })): void {
    const alpha = this.opacity(still);
    if (alpha <= 0) return;
    const { width } = surfaceSize(ctx.canvas);
    const font = (size: number) => '600 ' + size + 'px system-ui, sans-serif';
    ctx.save();
    // The instruments slide in during the first frames. Settle the layout once they stand.
    const key = [width, baseY, Math.min(this.age, FADE)].join('|');
    if (this.layout?.key !== key) {
      this.layout = { key, value: layoutHint(this.solutions, this.decoys,
        { width, bottom: baseY - BASE_GAP, ...covered() }, (text, size) => {
          ctx.font = font(size);
          return ctx.measureText(text).width;
        }) };
    }
    const { size, height, solutions, decoys } = this.layout.value;
    ctx.globalAlpha = alpha;
    ctx.font = font(size);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 1;
    for (const [rows, tint] of [[solutions, wordColors.solution], [decoys, wordColors.decoy]] as const) {
      ctx.strokeStyle = tint;
      for (const { y, words } of rows) for (const word of words) {
        ctx.beginPath();
        ctx.roundRect(word.x - word.width / 2, y - height / 2, word.width, height, height * 0.46);
        ctx.fillStyle = '#0f1d37f2';
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = tint;
        ctx.fillText(word.text, word.x, y, word.width - 14);
      }
    }
    ctx.restore();
  }
}
