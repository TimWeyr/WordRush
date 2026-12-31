import { surfaceRatio, surfaceSize } from '@/core/canvasSurface';
import { focusedWord, underline, type Span } from '@/core/wordFocus';
import { HOLD, openWrong, type DuelField, type DuelRound, type DuelWords } from '@/logic/duel';
import type { Vector2 } from '@/types/game.types';
import type { VisualConfig } from '@/types/content.types';

interface Box { x: number; y: number; w: number; h: number }
interface Label { size: number; lines: { text: string; offset: number }[]; spans: Span[] }

const FONT = 'px system-ui, sans-serif';
const RIGHT = '#62f0d7';
const WRONG = '#ffb265';

/** Sizes for one screen. Low screens such as a phone on its side get flatter plates. */
export function duelMetrics(width: number, height: number, words: DuelWords) {
  const low = height < 560;
  const base = low ? 40 : 58;
  const word = low ? 40 : 52;
  const gap = words === 4 ? (low ? 6 : 9) : (low ? 12 : 24);
  const group = words === 4 ? base + 2 * (word + gap) : base + gap + word;
  const column = Math.min(620, width - 24);
  const ship: Vector2 = { x: width / 2, y: height - (low ? 38 : 112) };
  const top = low ? 88 : 108;
  const miss = Math.max(top + 24, ship.y - (low ? 30 : 48) - group);
  const field: DuelField = { top, miss, read: top + (miss - top) * 0.6, spacing: group + Math.max(14, (miss - top) * 0.1) };
  return { base, word, gap, group, column, ship, field, words, width, low };
}
export type DuelMetrics = ReturnType<typeof duelMetrics>;

/** Places of the base and its words, relative to the top of the round and its centre line. */
function places(m: DuelMetrics, count: number): { base: Box; words: Box[] } {
  const w = (m.column - 14) / 2;
  const x = (side: number) => (side ? 7 : -7 - w);
  if (m.words === 2) {
    const baseWidth = Math.min(m.column, 460);
    return { base: { x: -baseWidth * 0.39, y: 0, w: baseWidth * 0.78, h: m.base },
      words: [0, 1].map(i => ({ x: x(i), y: m.base + m.gap, w, h: m.word })) };
  }
  const rows = [0, m.word + m.gap + m.base + m.gap];
  return {
    base: { x: -m.column * 0.47, y: m.word + m.gap, w: m.column * 0.94, h: m.base },
    // A third word stands alone below the base.
    words: Array.from({ length: count }, (_, i) => ({
      x: count === 3 && i === 2 ? -w / 2 : x(i % 2), y: rows[Math.floor(i / 2)], w, h: m.word })),
  };
}

function depth(m: DuelMetrics, round: DuelRound): number {
  const { top, read } = m.field;
  return Math.max(0, Math.min(1, 1 - (read - round.y) / Math.max(1, read - top + m.field.spacing)));
}

const scaleOf = (m: DuelMetrics, round: DuelRound) => round.result ? 1 : 0.72 + 0.28 * depth(m, round);

/** Centre of a word on screen, where the beam ends. */
export function wordCentre(m: DuelMetrics, round: DuelRound, index: number): Vector2 {
  const box = places(m, round.choices.length).words[index];
  const s = scaleOf(m, round);
  return { x: m.width / 2 + (box.x + box.w / 2) * s, y: round.y + (box.y + box.h / 2) * s };
}

/** With two words a whole half of the screen counts. Four words need a tap close to one of them. */
export function wordAt(m: DuelMetrics, round: DuelRound, point: Vector2): number {
  if (m.words === 2) return point.x < m.width / 2 ? 0 : 1;
  const s = scaleOf(m, round);
  const x = (point.x - m.width / 2) / s, y = (point.y - round.y) / s;
  return places(m, round.choices.length).words.findIndex(box =>
    x >= box.x - 7 && x <= box.x + box.w + 7 && y >= box.y - 8 && y <= box.y + box.h + 8);
}

export class DuelView {
  private readonly labels = new Map<string, Label>();

  paint(ctx: CanvasRenderingContext2D, m: DuelMetrics, rounds: readonly DuelRound[], active?: DuelRound): void {
    // Farthest first, so the round to answer is never covered.
    for (let i = rounds.length - 1; i >= 0; i--) this.paintRound(ctx, m, rounds[i], rounds[i] === active);
  }

  private paintRound(ctx: CanvasRenderingContext2D, m: DuelMetrics, round: DuelRound, active: boolean): void {
    const near = depth(m, round);
    // Rounds appear below the instruments instead of sliding out from under them.
    const entrance = Math.max(0, Math.min(1, (round.y - m.field.top + 60) / 60));
    const fade = round.result === 'ok' ? 1 - round.settledFor / HOLD.ok
      : round.result ? Math.min(1, (HOLD[round.result] - round.settledFor) / 0.25) : entrance * (active ? 1 : 0.2 + 0.55 * near);
    if (fade <= 0) return;
    const { base, words } = places(m, round.choices.length);
    const s = scaleOf(m, round);
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.translate(m.width / 2, round.y);
    ctx.scale(s, s);
    const tint = round.result === 'ok' ? RIGHT : round.result ? WRONG : active ? '#89e7ff' : '#6fa9d8';
    if (m.words === 2) this.fork(ctx, base, words, tint);
    this.plate(ctx, base, tint);
    this.text(ctx, round.item.base.word ?? '', round.item.base.visual, base, 22);
    round.choices.forEach((choice, i) => {
      const wrong = choice.role === 'distractor';
      // The hit word bursts. After a mistake every word shows where it belongs.
      const gone = wrong && choice.shot;
      ctx.save();
      if (gone) ctx.globalAlpha = fade * 0.32;
      this.pill(ctx, words[i], !round.result && !gone ? undefined : wrong ? 'wrong' : 'right');
      this.text(ctx, choice.entry.entry.word ?? '', choice.entry.visual, words[i], 18,
        round.result || gone ? (wrong ? '✕\u00a0' : '✓\u00a0') : '');
      ctx.restore();
    });
    ctx.restore();
    // A low screen has no room below the round. The instruments show the count as well.
    if (active && m.words === 4 && !m.low) {
      const left = openWrong(round).length;
      ctx.save();
      ctx.font = '600 14' + FONT;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffcf8a';
      ctx.globalAlpha = fade;
      ctx.fillText(left === 1 ? 'Noch 1 falscher' : `Noch ${left} falsche`, m.width / 2, round.y + m.group * s + 19);
      ctx.restore();
    }
  }

  private fork(ctx: CanvasRenderingContext2D, base: Box, words: Box[], tint: string): void {
    const from = base.y + base.h, to = words[0].y, mid = (from + to) / 2;
    ctx.strokeStyle = tint + 'b0';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, from);
    ctx.lineTo(0, mid);
    for (const box of words) {
      const x = box.x + box.w / 2;
      ctx.moveTo(0, mid);
      ctx.lineTo(x, mid);
      ctx.lineTo(x, to);
    }
    ctx.stroke();
  }

  private plate(ctx: CanvasRenderingContext2D, { x, y, w, h }: Box, tint: string): void {
    const cut = 14;
    const fill = ctx.createLinearGradient(0, y, 0, y + h);
    fill.addColorStop(0, '#18406b');
    fill.addColorStop(1, '#0b1734');
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(x + cut, y);
    ctx.lineTo(x + w - cut, y);
    ctx.lineTo(x + w, y + cut);
    ctx.lineTo(x + w, y + h - cut);
    ctx.lineTo(x + w - cut, y + h);
    ctx.lineTo(x + cut, y + h);
    ctx.lineTo(x, y + h - cut);
    ctx.lineTo(x, y + cut);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = tint;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  private pill(ctx: CanvasRenderingContext2D, { x, y, w, h }: Box, result?: 'right' | 'wrong'): void {
    const r = h / 2;
    ctx.beginPath();
    ctx.arc(x + r, y + r, r, Math.PI / 2, Math.PI * 1.5);
    ctx.arc(x + w - r, y + r, r, -Math.PI / 2, Math.PI / 2);
    ctx.closePath();
    if (result) ctx.fillStyle = result === 'right' ? '#0d3a41' : '#40250f';
    else {
      const fill = ctx.createLinearGradient(0, y, 0, y + h);
      fill.addColorStop(0, '#253c61');
      fill.addColorStop(1, '#0d1733');
      ctx.fillStyle = fill;
    }
    ctx.fill();
    ctx.save();
    ctx.strokeStyle = result === 'right' ? RIGHT : result ? WRONG : '#96caff';
    ctx.lineWidth = 1.5;
    if (result === 'wrong') ctx.setLineDash([6, 4]);
    if (result === 'right') {
      ctx.shadowColor = RIGHT;
      ctx.shadowBlur = 12 * surfaceRatio(ctx.canvas);
    }
    ctx.stroke();
    ctx.restore();
  }

  private text(ctx: CanvasRenderingContext2D, raw: string, visual: VisualConfig, box: Box, largest: number, mark = ''): void {
    const max = box.w - 22;
    const label = this.fit(ctx, raw, visual, max, box.h - 8, largest, mark);
    ctx.fillStyle = '#f6faff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '600 ' + label.size + FONT;
    const step = label.size + 2;
    label.lines.forEach((line, i) => {
      const x = box.x + box.w / 2;
      const y = box.y + box.h / 2 + (i - (label.lines.length - 1) / 2) * step;
      ctx.fillStyle = '#f6faff';
      ctx.fillText(line.text, x, y, max);
      underline(ctx, line.text, label.spans, line.offset, x, y, max, label.size, '#64ffe0');
    });
  }

  /** The largest size at which the words fit their plate. Measured once per word and size. */
  private fit(ctx: CanvasRenderingContext2D, raw: string, visual: VisualConfig, width: number, height: number,
    largest: number, mark: string): Label {
    const key = [mark, raw, Math.round(width), height, surfaceSize(ctx.canvas).width].join('|');
    const known = this.labels.get(key);
    if (known) return known;
    const focus = focusedWord(raw, visual?.appearance);
    const text = mark + (focus?.text ?? raw);
    const spans = (focus?.spans ?? []).map(span => ({ start: span.start + mark.length, end: span.end + mark.length }));
    let label: Label = { size: 11, lines: [{ text, offset: 0 }], spans };
    for (let size = largest; size >= 11; size--) {
      ctx.font = '600 ' + size + FONT;
      const lines: Label['lines'] = [];
      for (const match of text.matchAll(/[^ \t\n]+/g)) {
        const last = lines[lines.length - 1];
        const end = (match.index ?? 0) + match[0].length;
        const longer = last && text.slice(last.offset, end);
        if (last && ctx.measureText(longer).width <= width) last.text = longer;
        else lines.push({ text: match[0], offset: match.index ?? 0 });
      }
      label = { size, lines, spans };
      if (lines.length * (size + 2) <= height && lines.every(line => ctx.measureText(line.text).width <= width)) break;
    }
    this.labels.set(key, label);
    return label;
  }
}
