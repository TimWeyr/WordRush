import { describe, expect, it } from 'vitest';
import { calculateMaxPossibleScore } from '@/utils/ScoreCalculator';
import type { Item } from '@/types/content.types';

function item(withOrder: boolean): Item {
  return {
    id: 'score',
    theme: 'theme',
    chapter: 'chapter',
    level: 1,
    base: { type: 'text', visual: {} },
    correct: [
      {
        entry: { word: 'a', type: 'text' },
        spawnPosition: 0.5,
        spawnSpread: 0.1,
        speed: 1,
        points: 100,
        pattern: 'linear_inward',
        context: '',
        visual: {},
        collectionOrder: withOrder ? 1 : undefined,
      },
    ],
    distractors: [
      {
        entry: { word: 'b', type: 'text' },
        spawnPosition: 0.5,
        spawnSpread: 0.1,
        speed: 1,
        points: 50,
        damage: 1,
        redirect: '',
        context: '',
        visual: {},
      },
    ],
    meta: { difficultyScaling: { speedMultiplierPerReplay: 1.1, colorContrastFade: false } },
  };
}

describe('calculateMaxPossibleScore', () => {
  it('adds correct and distractor points when no collection order is set', () => {
    expect(calculateMaxPossibleScore(item(false))).toBe(150);
  });

  it('does not award an order bonus for one numbered solution', () => {
    expect(calculateMaxPossibleScore(item(true))).toBe(150);
  });

  it('doubles just the ordered base credit in either mode, even after shuffling', () => {
    const round = item(true);
    round.correct.unshift({ ...round.correct[0], collectionOrder: 2 });
    round.correct.push({ ...round.correct[0], collectionOrder: undefined, points: 70 });
    expect(calculateMaxPossibleScore(round)).toBe(520);
    expect(calculateMaxPossibleScore(round, 'lernmodus')).toBe(52);
    round.correct[0].collectionOrder = 3;
    expect(calculateMaxPossibleScore(round)).toBe(320);
  });
});
