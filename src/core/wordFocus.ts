import type { Item, VisualConfig } from '@/types/content.types';

// Only the editor sees <u>. StreetSmarts, search, game events and scoring share plain word values.
// The visual field keeps both the original appearance and the editor spelling. Never render HTML.
const prefix = 'wr:u1:';
export interface Span { start: number; end: number }
export interface Focus { text: string; spans: Span[] }

export function parseFocus(word: string): Focus | null {
  if (!word.includes('<u>')) return null;
  let text = '';
  let cursor = 0;
  let open = -1;
  const spans: Span[] = [];
  for (const match of word.matchAll(/<\/?u>/g)) {
    text += word.slice(cursor, match.index);
    if (match[0] === '<u>') {
      if (open !== -1) return null;
      open = text.length;
    } else {
      if (open < 0 || !text.slice(open).trim()) return null;
      spans.push({ start: open, end: text.length });
      open = -1;
    }
    cursor = match.index! + match[0].length;
  }
  return open === -1 ? { text: text + word.slice(cursor), spans } : null;
}

function readStyle(appearance?: string): [string | undefined, string] | null {
  if (!appearance?.startsWith(prefix)) return null;
  try {
    const data: unknown = JSON.parse(appearance.slice(prefix.length));
    if (Array.isArray(data) && data.length === 2 && (data[0] == null || typeof data[0] === 'string') &&
        typeof data[1] === 'string') return [data[0] ?? undefined, data[1]];
  } catch { /* Treat unknown or damaged appearance data as plain text. */ }
  return null;
}

export function focusedWord(word: string, appearance?: string): Focus | null {
  const style = readStyle(appearance);
  if (!style) return parseFocus(word);
  const focus = parseFocus(style[1]);
  return focus?.text === word ? focus : null;
}

function convert(word: string | undefined, visual: VisualConfig, edit: boolean) {
  const saved = readStyle(visual?.appearance);
  if (edit) {
    if (!saved) return null;
    return {
      word: parseFocus(saved[1])?.text === word ? saved[1] : word,
      visual: { ...visual, appearance: saved[0] },
    };
  }
  const parsed = word && parseFocus(word);
  if (!parsed) return null;
  const original = saved ? saved[0] : visual?.appearance;
  return { word: parsed.text, visual: { ...visual, appearance: prefix + JSON.stringify([original ?? null, word]) } };
}

function convertItem(input: Item, edit: boolean): Item {
  const base = convert(input.base.word, input.base.visual, edit);
  function answer<T extends Item['correct'][number] | Item['distractors'][number]>(value: T): T {
    const result = convert(value.entry.word, value.visual, edit);
    if (!result) return value;
    return { ...value, entry: { ...value.entry, word: result.word }, visual: result.visual };
  }
  return { ...input, base: base ? { ...input.base, ...base } : input.base,
    correct: input.correct.map(answer), distractors: input.distractors.map(answer) };
}

export const forWordEditor = (item: Item): Item => convertItem(item, true);
export const forWordGame = (item: Item): Item => convertItem(item, false);

export function focusError(item: Item): string | undefined {
  const words = [item.base.word, ...item.correct.map(o => o.entry.word), ...item.distractors.map(o => o.entry.word)];
  for (const word of words) {
    if (!word || !/<\/?u\b/i.test(word)) continue;
    const parsed = parseFocus(word);
    if (!parsed || /<\/?u\b/i.test(parsed.text)) return 'Bitte nur vollständige, getrennte <u>…</u>-Paare im Wort verwenden.';
  }
}

// Coordinates match centered Canvas fillText, including maxWidth compression and line breaks.
export function underline(ctx: CanvasRenderingContext2D, text: string, spans: Span[], offset: number,
  x: number, y: number, width: number, size: number, color: string): void {
  if (!spans.length) return;
  const total = ctx.measureText(text).width;
  if (!total) return;
  const scale = Math.min(1, width / total);
  for (const span of spans) {
    const start = Math.max(0, span.start - offset), end = Math.min(text.length, span.end - offset);
    if (start >= end) continue;
    const left = ctx.measureText(text.slice(0, start)).width;
    const right = ctx.measureText(text.slice(0, end)).width;
    ctx.fillStyle = color;
    ctx.fillRect(x + (left - total / 2) * scale, y + size * .49, (right - left) * scale, Math.max(1.4, size * .085));
  }
}
