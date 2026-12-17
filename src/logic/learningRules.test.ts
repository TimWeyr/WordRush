import { describe, expect, it } from 'vitest';
import {
  collectionOrderBonusApplies,
  decisionClass,
  isPerfectRound,
  nextSpeedMultiplier,
  recordsForRound,
  scoreCorrectCollection,
  scoreCorrectReachedBase,
  scoreCorrectShot,
  scoreDistractorShot,
  streakAfterCorrect,
  streakAfterMistake,
} from '@/logic/learningRules';

describe('learning rules', () => {
  it('pays ten percent in lernmodus and skips the reaction bonus', () => {
    expect(scoreCorrectCollection({
      mode: 'lernmodus',
      colorCoded: true,
      basePoints: 100,
      reactionTimeSeconds: 0,
    })).toEqual({ result: 'correct', points: 10 });
  });

  it('pays the reaction bonus only at full shooter points', () => {
    expect(scoreCorrectCollection({
      mode: 'shooter',
      colorCoded: false,
      basePoints: 100,
      reactionTimeSeconds: 0,
    }).points).toBe(150);
    expect(scoreCorrectCollection({
      mode: 'shooter',
      colorCoded: false,
      basePoints: 100,
      reactionTimeSeconds: 5,
    }).points).toBe(100);
  });

  it('scores a shot distractor at ten percent in lernmodus and in full in shooter', () => {
    expect(scoreDistractorShot({ mode: 'lernmodus', colorCoded: true, basePoints: 50 }).points).toBe(5);
    expect(scoreDistractorShot({ mode: 'shooter', colorCoded: false, basePoints: 50 }).points).toBe(50);
  });

  it('penalises shooting a correct object by its full points', () => {
    expect(scoreCorrectShot(100)).toEqual({ result: 'incorrect', points: -100 });
  });

  it('arms the shield on the fifth collect and leaves an existing shield alone', () => {
    expect(streakAfterCorrect(4, false)).toEqual({ streak: 0, activateShield: true });
    expect(streakAfterCorrect(4, true)).toEqual({ streak: 5, activateShield: false });
  });

  it('clears a streak on a mistake and reports whether one existed', () => {
    expect(streakAfterMistake(3)).toEqual({ streak: 0, previousStreak: 3, streakBroken: true });
    expect(streakAfterMistake(0).streakBroken).toBe(false);
  });

  it('raises speed by five percent and never drops it below one', () => {
    expect(nextSpeedMultiplier(1, true)).toBeCloseTo(1.05);
    expect(nextSpeedMultiplier(1, false)).toBe(1);
    expect(nextSpeedMultiplier(1.05, false)).toBeCloseTo(1.05 * 0.95);
  });

  it('pays ten percent of a 200-point word and the shooter bonus only at full points', () => {
    expect(scoreCorrectCollection({
      mode: 'lernmodus',
      colorCoded: true,
      basePoints: 200,
      reactionTimeSeconds: 0,
    }).points).toBe(20);
    expect(scoreCorrectCollection({
      mode: 'shooter',
      colorCoded: false,
      basePoints: 200,
      reactionTimeSeconds: 5,
    }).points).toBe(200);
    expect(scoreCorrectCollection({
      mode: 'shooter',
      colorCoded: false,
      basePoints: 200,
      reactionTimeSeconds: 0,
    }).points).toBe(300);
  });

  it('scores a correct word that falls through as nothing', () => {
    expect(scoreCorrectReachedBase().points).toBe(0);
  });

  it('withholds the order bonus unless every played ordered solution was collected in order', () => {
    const played = [
      { collectionOrder: 1, result: 'collected' as const },
      { collectionOrder: 2, result: 'collected' as const },
    ];
    expect(collectionOrderBonusApplies({
      ordered: played,
      collectedSequence: [1, 2],
    })).toBe(true);
    expect(collectionOrderBonusApplies({
      ordered: [
        { collectionOrder: 1, result: 'collected' },
        { collectionOrder: 2, result: 'correct_missed' },
      ],
      collectedSequence: [1],
    })).toBe(false);
    expect(collectionOrderBonusApplies({
      ordered: played,
      collectedSequence: [2, 1],
    })).toBe(false);
    expect(collectionOrderBonusApplies({ ordered: [], collectedSequence: [] })).toBe(false);
  });

  it('separates a perfect round from an active mistake and a missed object', () => {
    expect(decisionClass('correct_shot')).toBe('mistake');
    expect(decisionClass('distractor_hit_ship')).toBe('mistake');
    expect(decisionClass('correct_missed')).toBe('miss');
    expect(decisionClass('distractor_hit_shield')).toBe('miss');
    expect(decisionClass('distractor_missed')).toBe('miss');
    expect(isPerfectRound(['collected', 'distractor_shot'])).toBe(true);
    expect(isPerfectRound([])).toBe(false);
    expect(isPerfectRound(['collected', 'correct_shot'])).toBe(false);
    expect(isPerfectRound(['collected', 'correct_missed'])).toBe(false);
    expect(isPerfectRound(['distractor_hit_shield'])).toBe(false);
  });

  it('records one attempt and the round score', () => {
    expect(recordsForRound(true, 40)).toEqual([
      { kind: 'attempt', success: true },
      { kind: 'item-score', score: 40 },
    ]);
  });
});
