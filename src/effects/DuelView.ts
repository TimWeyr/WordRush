import { surfaceRatio, surfaceSize } from '@/core/canvasSurface';
import { focusedWord, underline, type Span } from '@/core/wordFocus';
import { HOLD, openWords, PULL, pullTime, wantedRole, type DuelChoice, type DuelField, type DuelRound, type DuelTarget,
  type DuelWords } from '@/logic/duel';
import type { Vector2 } from '@/types/game.types';
import type { VisualConfig } from '@/types/content.types';

interface Box { x: number; y: number; w: number; h: number }
interface Label { size: number; lines: { text: string; offset: number }[]; spans: Span[] }

const FONT = 'px system-ui, sans-serif';
const RIGHT = '#62f0d7';
const WRONG = '#ffb265';
const TASK = { right: 'Tippe die richtigen an', wrong: 'Tippe die falschen an' };

/** Sizes for one screen. Low screens such as a phone on its side get flatter plates. */
export function duelMetrics(width: number, height: number, words: DuelWords) {
  const low = height < 560;
  // Wide screens have room for the words beside the base.
  const wide = !low && width >= 1000;
  const base = low ? 40 : wide ? 66 : 58;
  const word = low ? 40 : wide ? 58 : 52;
  const gap = words === 4 ? (low ? 6 : 9) : (low ? 12 : 24);
  const group = wide ? base : words === 4 ? base + 2 * (word + gap) : base + gap + word;
  const column = wide ? Math.min(words === 4 ? 1280 : 960, width - 48) : Math.min(620, width - 24);
  const ship: Vector2 = { x: width / 2, y: height - (low ? 38 : 112) };
  const top = low ? 88 : 108;
  const miss = Math.max(top + 24, ship.y - (low ? 30 : 48) - group);
  const field: DuelField = { top, miss, read: top + (miss - top) * 0.6, spacing: group + Math.max(14, (miss - top) * (wide ? 0.2 : 0.1)) };
  return { base, word, gap, group, column, ship, field, words, width, height, low, wide };
}
export type DuelMetrics = ReturnType<typeof duelMetrics>;

/** Places of the base and its words, relative to the top of the round and its centre line. */
function places(m: DuelMetrics, count: number): { base: Box; words: Box[] } {
  if (m.wide) {
    const gap = 16, sides = m.words / 2;
    const baseWidth = m.column * (m.words === 4 ? 0.25 : 0.36);
    const w = (m.column - baseWidth) / m.words - gap;
    // Numbered from left to right, from the inside when some are missing.
    const first = sides - Math.ceil(count / 2);
    return {
      base: { x: -baseWidth / 2, y: 0, w: baseWidth, h: m.base },
      words: Array.from({ length: count }, (_, i) => {
        const slot = first + i;
        const x = slot < sides ? -baseWidth / 2 - (sides - slot) * (w + gap) : baseWidth / 2 + gap + (slot - sides) * (w + gap);
        return { x, y: (m.base - m.word) / 2, w, h: m.word };
      }),
    };
  }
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

/** A word on its way to the base. */
function pulled(from: Box, base: Box, since: number): Box {
  const t = Math.min(1, since / PULL);
  const eased = t * t * (3 - 2 * t);
  return { ...from, x: from.x + (base.x + base.w / 2 - from.x - from.w / 2) * eased,
    y: from.y + (base.y + base.h / 2 - from.y - from.h / 2) * eased };
}

function depth(m: DuelMetrics, round: DuelRound): number {
  const { top, read } = m.field;
  return Math.max(0, Math.min(1, 1 - (read - round.y) / Math.max(1, read - top + m.field.spacing)));
}

const scaleOf = (m: DuelMetrics, round: DuelRound) => round.result ? 1 : 0.72 + 0.28 * depth(m, round);

/** Centre of a word on screen. */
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

  paint(ctx: CanvasRenderingContext2D, m: DuelMetrics, rounds: readonly DuelRound[], active: DuelRound | undefined,
    target: DuelTarget, still = false): void {
    // Farthest first, so the round to answer is never covered.
    for (let i = rounds.length - 1; i >= 0; i--) {
      if (target === 'right') this.beams(ctx, m, rounds[i], still);
      this.paintRound(ctx, m, rounds[i], rounds[i] === active, target, still);
    }
  }

  /** The task in large letters before the first round. */
  announce(ctx: CanvasRenderingContext2D, m: DuelMetrics, target: DuelTarget, alpha: number): void {
    const y = m.height * 0.42;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 ' + Math.min(44, m.width / 12) + FONT;
    ctx.fillStyle = target === 'right' ? RIGHT : WRONG;
    ctx.fillText(TASK[target], m.width / 2, y, m.width - 32);
    ctx.font = '500 ' + (m.low ? 15 : 17) + FONT;
    ctx.fillStyle = '#e2eefc';
    ctx.fillText(target === 'right' ? 'Der Greifstrahl zieht sie zur Basis.' : 'Dein Schiff schießt sie ab.', m.width / 2, y + 40, m.width - 32);
    ctx.restore();
  }

  /** The task stays readable next to the ship. */
  remind(ctx: CanvasRenderingContext2D, m: DuelMetrics, target: DuelTarget): void {
    ctx.save();
    ctx.font = '600 14' + FONT;
    ctx.textBaseline = 'middle';
    ctx.textAlign = m.low ? 'left' : 'center';
    ctx.fillStyle = target === 'right' ? RIGHT : WRONG;
    ctx.globalAlpha = 0.85;
    ctx.fillText(TASK[target], m.low ? m.ship.x + 44 : m.width / 2, m.low ? m.ship.y : m.height - 22);
    ctx.restore();
  }

  /** From the ship to each word that was just tapped. A wrong word does not come along. */
  private beams(ctx: CanvasRenderingContext2D, m: DuelMetrics, round: DuelRound, still: boolean): void {
    const { base, words } = places(m, round.choices.length);
    const s = scaleOf(m, round);
    round.choices.forEach((choice, i) => {
      const since = choice.since ?? PULL;
      if (!choice.shot || since >= PULL) return;
      const right = choice.role === 'correct';
      const box = right && !still ? pulled(words[i], base, since) : words[i];
      const x = m.width / 2 + (box.x + box.w / 2) * s, y = round.y + (box.y + box.h / 2) * s;
      const from = { x: m.ship.x, y: m.ship.y - 18 };
      const length = Math.hypot(x - from.x, y - from.y) || 1;
      const nx = -(y - from.y) / length, ny = (x - from.x) / length;
      const swing = still ? 0 : 7;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      const path = (side: number) => {
        ctx.beginPath();
        ctx.moveTo(from.x, from.y);
        const steps = 28;
        for (let k = 1; k <= steps; k++) {
          const t = k / steps;
          const off = side * swing * Math.sin(t * Math.PI) * Math.sin(t * 22 - since * 40);
          ctx.lineTo(from.x + (x - from.x) * t + nx * off, from.y + (y - from.y) * t + ny * off);
        }
        ctx.stroke();
      };
      ctx.strokeStyle = ctx.shadowColor = right ? RIGHT : WRONG;
      ctx.shadowBlur = 14 * surfaceRatio(ctx.canvas);
      ctx.lineWidth = 4;
      ctx.globalAlpha = 0.75;
      path(1);
      ctx.shadowBlur = 0;
      ctx.strokeStyle = '#eaffff';
      ctx.lineWidth = 1.5;
      ctx.globalAlpha = 1;
      path(-1);
      ctx.restore();
    });
  }

  private paintRound(ctx: CanvasRenderingContext2D, m: DuelMetrics, round: DuelRound, active: boolean,
    target: DuelTarget, still: boolean): void {
    const near = depth(m, round);
    // Rounds appear below the instruments instead of sliding out from under them.
    const entrance = Math.max(0, Math.min(1, (round.y - m.field.top + 60) / 60));
    const fade = round.result === 'ok' ? Math.min(1, 1 - (round.settledFor - pullTime(target)) / HOLD.ok)
      : round.result ? Math.min(1, (HOLD[round.result] - round.settledFor) / 0.25) : entrance * (active ? 1 : 0.2 + 0.55 * near);
    if (fade <= 0) return;
    const { base, words } = places(m, round.choices.length);
    const s = scaleOf(m, round);
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.translate(m.width / 2, round.y);
    ctx.scale(s, s);
    // The base lights up when a word arrives.
    const arrived = target === 'right' && round.choices.some(({ role, since = 0 }) =>
      role === 'correct' && since >= PULL * 0.8 && since < PULL + 0.3);
    const tint = round.result === 'ok' || (arrived && !round.result) ? RIGHT : round.result ? WRONG : active ? '#89e7ff' : '#6fa9d8';
    if (m.wide) this.rail(ctx, base, words, tint);
    else if (m.words === 2) this.fork(ctx, base, words, tint);
    this.plate(ctx, base, tint);
    this.text(ctx, round.item.base.word ?? '', round.item.base.visual, base, m.wide ? 24 : 22);
    const collecting: number[] = [];
    round.choices.forEach((choice, i) => {
      const role = choice.role === 'distractor' ? 'wrong' : 'right';
      const done = choice.shot && choice.role === wantedRole(target);
      if (done && target === 'right' && !still && (!round.result || round.result === 'ok')) {
        if ((choice.since ?? 0) < PULL) collecting.push(i);
        this.slot(ctx, words[i], fade);
        return;
      }
      // The hit word bursts. After a mistake every word shows where it belongs.
      const marked = round.result || done;
      ctx.save();
      if (done && (target === 'wrong' || !round.result)) ctx.globalAlpha = fade * 0.32;
      this.word(ctx, choice, words[i], marked ? role : undefined);
      ctx.restore();
    });
    // Words on their way pass over everything else.
    for (const i of collecting) {
      const { since = 0 } = round.choices[i];
      const t = since / PULL;
      const box = pulled(words[i], base, since);
      const size = 1 - 0.6 * t * t;
      ctx.save();
      ctx.globalAlpha = fade * Math.min(1, (1 - t) * 3);
      ctx.translate(box.x + box.w / 2, box.y + box.h / 2);
      ctx.scale(size, size);
      this.word(ctx, round.choices[i], { x: -box.w / 2, y: -box.h / 2, w: box.w, h: box.h }, 'right');
      ctx.restore();
    }
    ctx.restore();
    // A low screen has no room below the round. The instruments show the count as well.
    if (active && m.words === 4 && !m.low) {
      const left = openWords(round, target).length;
      const kind = target === 'right' ? 'richtige' : 'falsche';
      ctx.save();
      ctx.font = '600 14' + FONT;
      ctx.textAlign = 'center';
      ctx.fillStyle = target === 'right' ? '#a9ffec' : '#ffcf8a';
      ctx.globalAlpha = fade;
      ctx.fillText(left === 1 ? `Noch 1 ${kind}r` : `Noch ${left} ${kind}`, m.width / 2, round.y + m.group * s + 19);
      ctx.restore();
    }
  }

  private word(ctx: CanvasRenderingContext2D, choice: DuelChoice, box: Box, result?: 'right' | 'wrong'): void {
    this.pill(ctx, box, result);
    this.text(ctx, choice.entry.entry.word ?? '', choice.entry.visual, box, 18,
      result ? (result === 'wrong' ? '✕\u00a0' : '✓\u00a0') : '');
  }

  /** The place a collected word has left. */
  private slot(ctx: CanvasRenderingContext2D, { x, y, w, h }: Box, fade: number): void {
    ctx.save();
    ctx.globalAlpha = fade * 0.3;
    ctx.strokeStyle = RIGHT;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([3, 6]);
    ctx.beginPath();
    ctx.arc(x + h / 2, y + h / 2, h / 2, Math.PI / 2, Math.PI * 1.5);
    ctx.arc(x + w - h / 2, y + h / 2, h / 2, -Math.PI / 2, Math.PI / 2);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }

  /** Links neighbours on a wide screen. */
  private rail(ctx: CanvasRenderingContext2D, base: Box, words: Box[], tint: string): void {
    const row = [base, ...words].sort((a, b) => a.x - b.x);
    ctx.strokeStyle = tint + 'b0';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 1; i < row.length; i++) {
      ctx.moveTo(row[i - 1].x + row[i - 1].w, base.h / 2);
      ctx.lineTo(row[i].x, base.h / 2);
    }
    ctx.stroke();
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
