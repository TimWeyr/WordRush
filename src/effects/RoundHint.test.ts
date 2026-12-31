import { describe, expect, it } from 'vitest';
import { layoutHint, RoundHint } from './RoundHint';
import type { PlannedSpawn } from '@/logic/spawnPlan';

const spawn = (type: 'correct' | 'distractor', word: string, collectionOrder?: number) => ({
  type, spawnTime: 0, entry: { entry: { word, type: 'text' }, visual: {}, collectionOrder },
}) as unknown as PlannedSpawn;

describe('RoundHint', () => {
  it('sorts words into right and wrong without giving away the flight order', () => {
    const hint = new RoundHint([spawn('distractor', 'Zoo'), spawn('correct', 'Boot'), spawn('distractor', 'Uhr'), spawn('correct', 'Amt')]);
    expect(hint.solutions).toEqual(['✓ Amt', '✓ Boot']);
    expect(hint.decoys).toEqual(['✕ Uhr', '✕ Zoo']);
  });

  it('keeps a real sequence in its order', () => {
    expect(new RoundHint([spawn('correct', 'Amt', 2), spawn('correct', 'Boot', 1)]).solutions)
      .toEqual(['✓ 1. Boot', '✓ 2. Amt']);
  });

  it('swells softly, ends by itself, and ignores a press left over from the last round', () => {
    const hint = new RoundHint([spawn('correct', 'Amt')]);
    hint.update(0.1);
    hint.skip();
    expect(hint.duration).toBeGreaterThan(3);
    const seen: number[] = [];
    for (; hint.active; hint.update(0.05)) seen.push(hint.opacity());
    expect(seen.length).toBeGreaterThan(50);
    expect(Math.min(...seen.slice(8, -8))).toBeGreaterThan(0.45);
    expect(hint.opacity()).toBe(0);

    const skipped = new RoundHint([spawn('correct', 'Amt')]);
    skipped.update(1);
    expect(skipped.opacity(true)).toBe(1);
    skipped.skip();
    skipped.update(0.31);
    expect(skipped.active).toBe(false);
  });

  it('has nothing to show for a round without words', () => {
    expect(new RoundHint([]).active).toBe(false);
  });

  const measure = (text: string, size: number) => text.length * size * 0.52;
  const overlaps = (words: { x: number; y: number; width: number }[], height: number) => words.some((a, i) =>
    words.slice(i + 1).some(b => Math.abs(a.y - b.y) < height && Math.abs(a.x - b.x) < (a.width + b.width) / 2));

  it.each([[320, 640], [390, 844], [740, 360], [1100, 700]])('fits twenty long words on %i×%i', (width, height) => {
    const words = Array.from({ length: 10 }, (_, i) => '✕ Generalisierte Angststörung ' + i);
    for (let seed = 0; seed < 1; seed += 0.05) {
      const layout = layoutHint(words, words, { width, top: 90, base: height - 70, inset: width < 560 ? 70 : 0 }, measure, seed);
      const all = [...layout.decoys, ...layout.solutions];
      expect(all).toHaveLength(20);
      expect(overlaps(all, layout.height)).toBe(false);
      for (const word of all) {
        expect(word.y - layout.height / 2).toBeGreaterThanOrEqual(90);
        expect(word.y + layout.height / 2).toBeLessThanOrEqual(height - 115);
        expect(word.x - word.width / 2).toBeGreaterThanOrEqual(0);
        expect(word.x + word.width / 2).toBeLessThanOrEqual(width);
      }
    }
  });

  it('leaves air below the instruments, keeps solutions above the ship, and does not line words up', () => {
    const words = ['✓ Amt', '✓ Boot', '✓ Generalisierte Angststörung', '✓ Halluzination'];
    const layout = layoutHint(words, words, { width: 390, top: 90, base: 774, inset: 70 }, measure, 0.3);
    expect(Math.min(...layout.decoys.map(word => word.y - layout.height / 2))).toBeGreaterThan(130);
    // The ship starts 100 above the base.
    expect(Math.max(...layout.solutions.map(word => word.y + layout.height / 2))).toBeLessThan(774 - 150);
    expect(new Set(layout.solutions.map(word => Math.round(word.y))).size).toBeGreaterThan(2);
  });
});

describe('reading during the hint', () => {
  const canvas = { width: 390, height: 844 };
  const ctx = (drawn: string[]) => new Proxy({ canvas }, {
    get: (target, key) => key === 'canvas' ? target.canvas
      : key === 'measureText' ? (text: string) => ({ width: text.length * 9 })
        : key === 'fillText' ? (text: string) => { drawn.push(text); } : () => undefined,
    set: () => true,
  }) as unknown as CanvasRenderingContext2D;
  const planned = [
    { type: 'correct', spawnTime: 0, entry: { entry: { word: 'Illusion' }, visual: {}, context: 'Etwas Reales wird verkannt.' } },
    { type: 'distractor', spawnTime: 0, entry: { entry: { word: 'Amnesie' }, visual: {}, context: 'Betrifft das *Gedächtnis*.', redirect: 'Gedächtnisstörung' } },
  ] as unknown as PlannedSpawn[];
  const base = { type: 'text', word: 'Wahrnehmung', context: 'Sinneseindrücke.', visual: {} };
  const draw = (hint: RoundHint) => {
    const drawn: string[] = [];
    hint.render(ctx(drawn), 774);
    return drawn;
  };
  /** Sweep the ship upwards until it reads the wanted word. */
  const fly = (hint: RoundHint, label: string) => {
    for (let y = 774; y > 60; y -= 6) for (let x = 30; x < 390; x += 30) {
      hint.touch({ x, y }, 30);
      if (hint.reading?.label === label) return;
    }
    throw new Error('Never touched ' + label);
  };
  const shown = () => {
    const hint = new RoundHint(planned, base);
    draw(hint);
    hint.update(0.5);
    draw(hint);
    return hint;
  };

  it('turns a touched decoy into its redirect and shows the context', () => {
    const hint = shown();
    expect(draw(hint)).toEqual(expect.arrayContaining(['✕ Amnesie', '✓ Illusion']));
    fly(hint, '✕ Amnesie');
    const drawn = draw(hint).join(' ');
    expect(drawn).toContain('→ Gedächtnisstörung');
    expect(drawn).toContain('Betrifft das Gedächtnis.');
    hint.touch({ x: 195, y: 420 }, 30);
    expect(draw(hint).join(' ')).not.toContain('→');
  });

  it('reads solutions and the base in the same way', () => {
    const hint = shown();
    fly(hint, '✓ Illusion');
    expect(draw(hint).join(' ')).toContain('Etwas Reales wird verkannt.');
    fly(hint, 'Wahrnehmung');
    expect(draw(hint).join(' ')).toContain('Sinneseindrücke.');
  });

  it('waits for the reader, but not forever, and leaves time to look around', () => {
    const hint = shown();
    fly(hint, '✕ Amnesie');
    hint.update(5);
    hint.update(0.1);
    expect(hint.active).toBe(true);
    hint.touch({ x: 195, y: 420 }, 30);
    hint.update(2.5);
    // Reading again shortly before the end leaves two more seconds.
    fly(hint, '✓ Illusion');
    hint.touch({ x: 195, y: 420 }, 30);
    hint.update(1.9);
    expect(hint.active).toBe(true);
    hint.update(0.2);
    expect(hint.active).toBe(false);

    const idle = shown();
    fly(idle, '✕ Amnesie');
    for (let i = 0; i < 20; i++) idle.update(0.6);
    expect(idle.active).toBe(false);
  });

  it('ignores a ship that has not moved, and fire ends the reading', () => {
    const hint = shown();
    for (let i = 0; i < 5; i++) hint.touch({ x: 195, y: 774 }, 30);
    expect(hint.reading).toBeUndefined();
    fly(hint, '✕ Amnesie');
    hint.skip();
    expect(hint.reading).toBeUndefined();
    hint.update(0.31);
    expect(hint.active).toBe(false);
  });
});
