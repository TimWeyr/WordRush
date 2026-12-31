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
