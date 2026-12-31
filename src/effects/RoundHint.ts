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
/** From the centre of the base to the lowest word: clear of the ship, or right above the plate if space is short. */
const ABOVE_SHIP = 168;
const ABOVE_PLATE = 45;

export interface HintWord { text: string; x: number; y: number; width: number }
export interface HintLayout { size: number; height: number; solutions: HintWord[]; decoys: HintWord[] }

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
  /** Lower edge of the flight instruments. */
  top: number;
  /** Centre of the base. */
  base: number;
  /** Space on the right that the fire button covers beside the base. */
  inset?: number;
}

/** A repeatable value from -1 to 1, so that the words stay put while they glow. */
const scatter = (seed: number, index: number): number => {
  const wave = Math.sin((index + 1) * 12.9898 + seed * 78.233) * 43758.5453;
  return (wave - Math.floor(wave)) * 2 - 1;
};

/**
 * Loose groups: decoys float below the instruments, solutions above the ship.
 * Crowded or low screens first give up the free space, then the type size.
 */
export function layoutHint(
  solutions: readonly string[], decoys: readonly string[], area: HintArea,
  measure: (text: string, size: number) => number, seed = 0,
): HintLayout {
  const largest = area.width < 560 ? 17 : 19;
  for (const room of [1, 0.5, 0]) {
    const top = area.top + room * Math.min(70, area.base * 0.08);
    const bottom = area.base - ABOVE_PLATE - room * (ABOVE_SHIP - ABOVE_PLATE);
    const full = Math.min(area.width - 20, room ? 660 : Infinity);
    // Only words level with the fire button have to make way for it.
    const inset = room === 1 ? 0 : area.inset ?? 0;
    for (let size = largest; size >= (room ? 14 : 9); size--) {
      const height = size + (size > 13 ? 14 : 6);
      const gap = room ? 8 + 12 * room : size > 13 ? 7 : 3;
      const step = height + gap;
      const wobble = room ? gap * 0.45 : 0;
      const lines = (words: readonly string[], width: number) =>
        wrap(words, text => measure(text, size), width, 26, 8 + 10 * room);
      const near = lines(solutions, Math.min(full, area.width - 20 - inset)), far = lines(decoys, full);
      const last = size === 9;
      if (!last && (near.length + far.length) * step + 20 > bottom - top) continue;
      const place = (rows: ReturnType<typeof wrap>, first: number, width: number, salt: number): HintWord[] =>
        rows.flatMap((row, index) => {
          const between = 8 + 10 * room;
          const free = width - row.reduce((sum, word) => sum + word.width, (row.length - 1) * between);
          const left = (area.width - 20 - width) / 2 * (inset ? 0 : 1) + 10;
          let x = left + free / 2 * (1 + 0.7 * room * scatter(seed, salt + index));
          return row.map((word, column) => {
            const placed = { ...word, x: x + word.width / 2,
              y: first + index * step + wobble * scatter(seed, salt + 40 + index * 7 + column) };
            x += word.width + between;
            return placed;
          });
        });
      return { size, height,
        decoys: place(far, top + height / 2 + wobble, full, 0),
        solutions: place(near, bottom - height / 2 - wobble - (near.length - 1) * step,
          Math.min(full, area.width - 20 - inset), 100) };
    }
  }
  throw new Error('unreachable');
}

/** Shows the words of a round once, sorted into right and wrong, before they fly neutrally. */
export class RoundHint {
  readonly solutions: string[];
  readonly decoys: string[];
  readonly duration: number;
  private readonly seed = Math.random();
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
        { width, base: baseY, ...covered() }, (text, size) => {
          ctx.font = font(size);
          return ctx.measureText(text).width;
        }, this.seed) };
    }
    const { size, height, solutions, decoys } = this.layout.value;
    ctx.globalAlpha = alpha;
    ctx.font = font(size);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 1;
    for (const [words, tint] of [[solutions, wordColors.solution], [decoys, wordColors.decoy]] as const) {
      ctx.strokeStyle = tint;
      for (const word of words) {
        ctx.beginPath();
        ctx.roundRect(word.x - word.width / 2, word.y - height / 2, word.width, height, height * 0.46);
        ctx.fillStyle = '#0f1d37f2';
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = tint;
        ctx.fillText(word.text, word.x, word.y, word.width - 14);
      }
    }
    ctx.restore();
  }
}
