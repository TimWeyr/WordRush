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

  it('doubles only the correct points when a collection order exists', () => {
    expect(calculateMaxPossibleScore(item(true))).toBe(250);
  });
});
