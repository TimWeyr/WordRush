import { surfaceRatio, surfaceSize } from '@/core/canvasSurface';
import { wordColors } from '@/core/feedbackPaint';
import { focusedWord } from '@/core/wordFocus';
import { hasSequence } from '@/logic/answerSelection';
import type { PlannedSpawn } from '@/logic/spawnPlan';
import { plainContext } from '@/logic/flightFeedback';
import type { BaseEntry, CorrectEntry, DistractorEntry, VisualConfig } from '@/types/content.types';
import type { Vector2 } from '@/types/game.types';

const PULSES = 3;
const FADE = 0.3;
/** Time left to look around after the ship leaves a word. */
const AFTER_READING = 2;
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

const font = (size: number, weight = 600) => weight + ' ' + size + 'px system-ui, sans-serif';

export function wrapText(text: string, measure: (text: string) => number, width: number): string[] {
  const lines: string[] = [];
  for (const word of text.split(' ')) {
    const last = lines[lines.length - 1];
    if (last !== undefined && measure(last + ' ' + word) <= width) lines[lines.length - 1] = last + ' ' + word;
    else lines.push(word);
  }
  return lines;
}

interface Panel { x: number; y: number; width: number; height: number }
export interface Note { label: string; context: string; redirect?: string }
interface Focused { note: Note; kind: 'solution' | 'decoy' | 'base'; box: Panel }

/** Shows the words of a round once, sorted into right and wrong, before they fly neutrally. */
export class RoundHint {
  readonly solutions: string[];
  readonly decoys: string[];
  readonly duration: number;
  private readonly seed = Math.random();
  private age = 0;
  private layout?: { key: string; value: HintLayout; base: Panel };
  private readonly notes: { solutions: Note[]; decoys: Note[]; base?: Note };
  private start?: Vector2;
  private focus?: Focused;
  /** Seconds the round still waits for the reader. */
  private patience = 0;
  private read = false;

  constructor(planned: readonly PlannedSpawn[], base?: BaseEntry) {
    const text = ({ entry, visual }: { entry: { word?: string }; visual: VisualConfig }) =>
      focusedWord(entry.word ?? '', visual.appearance)?.text ?? entry.word ?? '';
    const note = (mark: string, { type, entry }: PlannedSpawn): Note => ({
      label: mark + text(entry), context: plainContext(entry.context),
      redirect: type === 'distractor' ? plainContext((entry as DistractorEntry).redirect) || undefined : undefined,
    });
    const right = planned.filter(spawn => spawn.type === 'correct' && text(spawn.entry));
    const wrong = planned.filter(spawn => spawn.type === 'distractor' && text(spawn.entry));
    // Alphabetical, because the flight order must stay a surprise. A real sequence keeps its numbers.
    const sorted = (notes: Note[]) => notes.sort((a, b) => a.label.localeCompare(b.label, 'de'));
    const order = (spawn: PlannedSpawn) => (spawn.entry as CorrectEntry).collectionOrder ?? 0;
    const solutions = hasSequence(right.map(spawn => spawn.entry as CorrectEntry))
      ? [...right].sort((a, b) => order(a) - order(b)).map(spawn => note(`✓ ${order(spawn) ? order(spawn) + '. ' : ''}`, spawn))
      : sorted(right.map(spawn => note('✓ ', spawn)));
    const context = plainContext(base?.context);
    this.notes = { solutions, decoys: sorted(wrong.map(spawn => note('✕ ', spawn))),
      base: base && context ? { label: text({ entry: base, visual: base.visual }), context } : undefined };
    this.solutions = solutions.map(entry => entry.label);
    this.decoys = this.notes.decoys.map(entry => entry.label);
    const count = this.solutions.length + this.decoys.length;
    this.duration = count ? 3.2 + count * 0.12 : 0;
  }

  get active(): boolean {
    return this.age < this.duration;
  }

  /** What the ship touches right now. */
  get reading(): Note | undefined {
    return this.focus?.note;
  }

  update(deltaTime: number): void {
    if (this.focus && this.patience > 0) {
      this.patience -= deltaTime;
      return;
    }
    this.age += deltaTime;
  }

  skip(): void {
    if (this.age < MIN_VISIBLE && !this.read) return;
    this.focus = undefined;
    this.age = Math.max(this.age, this.duration - FADE);
  }

  /** The ship reads a word or the base by touching it. Resting where the last round ended does not count. */
  touch(ship: Vector2, radius: number): void {
    if (!this.layout || this.age < FADE || this.age > this.duration - FADE) {
      this.focus = undefined;
      return;
    }
    this.start ??= { ...ship };
    if (!this.read && Math.hypot(ship.x - this.start.x, ship.y - this.start.y) < 12) return;
    const { value: { solutions, decoys, height }, base } = this.layout;
    let next: Focused | undefined;
    let nearest = radius * 0.7;
    const consider = (note: Note | undefined, kind: Focused['kind'], box: Panel) => {
      const distance = Math.hypot(Math.max(0, Math.abs(ship.x - box.x) - box.width / 2),
        Math.max(0, Math.abs(ship.y - box.y) - box.height / 2));
      if (!note || distance >= nearest) return;
      nearest = distance;
      next = { note, kind, box };
    };
    solutions.forEach((word, i) => consider(this.notes.solutions[i], 'solution', { ...word, height }));
    decoys.forEach((word, i) => consider(this.notes.decoys[i], 'decoy', { ...word, height }));
    consider(this.notes.base, 'base', base);
    if (next && next.note !== this.focus?.note) {
      this.read = true;
      // Long enough to read twice, but a forgotten ship cannot hold the round forever.
      this.patience = 3 + next.note.context.length * 0.09;
    }
    if (!next && this.focus) this.age = Math.min(this.age, this.duration - AFTER_READING);
    this.focus = next;
  }

  /** Three soft swells, never fully dark. Without motion, or once somebody reads, the words only stand there. */
  opacity(still = false): number {
    if (!this.active) return 0;
    if (still) return 1;
    const edge = Math.min(1, this.age / FADE, (this.duration - this.age) / FADE);
    const swell = this.read ? 1 : 0.76 - 0.24 * Math.cos(this.age / this.duration * PULSES * 2 * Math.PI);
    return edge * swell;
  }

  render(ctx: CanvasRenderingContext2D, baseY: number, still = false, covered: () => { top: number; inset: number } = () => ({ top: 110, inset: 0 })): void {
    const alpha = this.opacity(still);
    if (alpha <= 0) return;
    const { width } = surfaceSize(ctx.canvas);
    ctx.save();
    // The instruments slide in during the first frames. Settle the layout once they stand.
    const key = [width, baseY, Math.min(this.age, FADE)].join('|');
    if (this.layout?.key !== key) {
      this.layout = { key, base: { x: width / 2, y: baseY, width: width * 0.8, height: 70 },
        value: layoutHint(this.solutions, this.decoys,
          { width, base: baseY, ...covered() }, (text, size) => {
            ctx.font = font(size);
            return ctx.measureText(text).width;
          }, this.seed) };
    }
    const { size, height, solutions, decoys } = this.layout.value;
    const focus = this.focus;
    ctx.font = font(size);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 1;
    const pill = (text: string, x: number, y: number, w: number, tint: string) => {
      ctx.beginPath();
      ctx.roundRect(x - w / 2, y - height / 2, w, height, height * 0.46);
      ctx.fillStyle = '#0f1d37f2';
      ctx.fill();
      ctx.strokeStyle = tint;
      ctx.stroke();
      ctx.fillStyle = tint;
      ctx.fillText(text, x, y, w - 14);
    };
    ctx.globalAlpha = alpha * (focus ? 0.35 : 1);
    for (const [words, notes, tint] of [[solutions, this.notes.solutions, wordColors.solution],
      [decoys, this.notes.decoys, wordColors.decoy]] as const) {
      words.forEach((word, i) => {
        if (notes[i] !== focus?.note) pill(word.text, word.x, word.y, word.width, tint);
      });
    }
    if (focus) {
      ctx.globalAlpha = alpha;
      const { note, kind, box } = focus;
      if (note.context) this.renderReader(ctx, focus, covered().top, baseY);
      if (kind !== 'base') {
        ctx.font = font(size);
        ctx.textAlign = 'center';
        const text = note.redirect ? '→ ' + note.redirect : note.label;
        const tint = note.redirect ? wordColors.redirect : wordColors[kind];
        const w = Math.min(width - 12, Math.max(box.width, ctx.measureText(text).width + 26));
        ctx.lineWidth = 2;
        ctx.shadowColor = tint;
        ctx.shadowBlur = 12 * surfaceRatio(ctx.canvas);
        pill(text, Math.max(w / 2 + 6, Math.min(width - w / 2 - 6, box.x)), box.y, w, tint);
      }
    }
    ctx.restore();
  }

  /** One fixed place between the two groups. It moves only when it would hide the touched word. */
  private renderReader(ctx: CanvasRenderingContext2D, { note, kind, box }: Focused, top: number, baseY: number): void {
    const { width } = surfaceSize(ctx.canvas);
    const { solutions, decoys, height } = this.layout!.value;
    const area = { top, bottom: baseY - ABOVE_PLATE };
    const w = Math.min(520, width - 24);
    const above = Math.max(area.top, ...decoys.map(word => word.y + height / 2));
    const below = Math.min(area.bottom, ...solutions.map(word => word.y - height / 2));
    const hidden = { top: box.y - height / 2 - 10, bottom: box.y + height / 2 + 10 };
    const space = kind === 'base' ? area.bottom - area.top
      : Math.max(hidden.top - area.top, area.bottom - hidden.bottom);
    let size = 17, lines: string[] = [], h = 0;
    for (; size >= 11; size--) {
      ctx.font = font(size, 500);
      lines = wrapText(note.context, text => ctx.measureText(text).width, w - 32);
      h = 24 + 20 + lines.length * (size + 6);
      if (h <= space) break;
    }
    let y = Math.max(area.top, Math.min(area.bottom - h, (above + below - h) / 2));
    if (kind !== 'base' && y < hidden.bottom && y + h > hidden.top) {
      const over = hidden.top - h, under = hidden.bottom;
      // Beside the base sits the fire button, so solutions prefer the room above them.
      const fitsUnder = under + h <= area.bottom, fitsOver = over >= area.top;
      y = fitsOver && (kind === 'solution' || !fitsUnder) ? over
        : fitsUnder ? under : Math.max(area.top, over);
    }
    const tint = kind === 'base' ? '#89e7ff' : wordColors[kind];
    const x = (width - w) / 2;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 14);
    ctx.fillStyle = '#0b1730fa';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = tint;
    ctx.stroke();
    ctx.textAlign = 'left';
    ctx.fillStyle = tint;
    ctx.font = font(13);
    ctx.fillText(note.label, x + 16, y + 20, w - 32);
    ctx.fillStyle = '#f1f6ff';
    ctx.font = font(Math.max(11, size), 500);
    lines.forEach((line, i) => ctx.fillText(line, x + 16, y + 34 + (i + 0.5) * (size + 6), w - 32));
  }
}
