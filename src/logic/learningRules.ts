export type PlayMode = 'lernmodus' | 'shooter' | 'duell';
export type RuleResult = 'correct' | 'incorrect' | 'bonus';

export interface ScoredAction {
  result: RuleResult;
  points: number;
}

function learningMultiplier(mode: PlayMode, colorCoded: boolean): number {
  return mode === 'lernmodus' || colorCoded ? 0.1 : 1;
}

/** Base credit without the reaction bonus, rounded per word in learning mode. */
export function baseCredit(points: number, mode: PlayMode): number {
  return Math.floor(points * learningMultiplier(mode, false));
}

/** Points for collecting a correct object. Reaction bonus exists only at full points. */
export function scoreCorrectCollection(input: {
  mode: PlayMode;
  colorCoded: boolean;
  basePoints: number;
  reactionTimeSeconds: number;
}): ScoredAction {
  const multiplier = learningMultiplier(input.mode, input.colorCoded);
  let points = input.basePoints * multiplier;
  if (multiplier === 1) {
    const bonusFactor = Math.max(0, 1 - input.reactionTimeSeconds / 5);
    points *= 1 + bonusFactor * 0.5;
  }
  return { result: 'correct', points: Math.floor(points) };
}

/** Points for shooting a distractor. No reaction bonus. */
export function scoreDistractorShot(input: {
  mode: PlayMode;
  colorCoded: boolean;
  basePoints: number;
}): ScoredAction {
  const points = input.basePoints * learningMultiplier(input.mode, input.colorCoded);
  return { result: 'correct', points: Math.floor(points) };
}

/** Penalty for shooting a correct object. */
export function scoreCorrectShot(basePoints: number): ScoredAction {
  return { result: 'incorrect', points: -basePoints };
}

/**
 * A correct word that falls through the base.
 * It is not a collect, adds no streak and scores nothing.
 * The result field is not used for painting.
 */
export function scoreCorrectReachedBase(): ScoredAction {
  return { result: 'bonus', points: 0 };
}

export interface StreakStep {
  streak: number;
  activateShield: boolean;
}

/** Collecting a correct object. Shield starts at five and the counter returns to zero. */
export function streakAfterCorrect(streak: number, shielded: boolean): StreakStep {
  const next = streak + 1;
  if (next >= 5 && !shielded) {
    return { streak: 0, activateShield: true };
  }
  return { streak: next, activateShield: false };
}

export interface BrokenStreak {
  streak: 0;
  previousStreak: number;
  streakBroken: boolean;
}

/** A mistake clears the counter. Absorbing a hit with the shield does not. */
export function streakAfterMistake(streak: number): BrokenStreak {
  return { streak: 0, previousStreak: streak, streakBroken: streak > 0 };
}

/** Speed after a finished round. Failure never drops below 1. */
export function nextSpeedMultiplier(current: number, success: boolean): number {
  if (success) return current * 1.05;
  return Math.max(1, current * 0.95);
}

export type LearningRecord =
  | { kind: 'attempt'; success: boolean }
  | { kind: 'item-score'; score: number };

/** What a finished round writes into the learning store. */
export function recordsForRound(perfect: boolean, roundScore: number): LearningRecord[] {
  return [
    { kind: 'attempt', success: perfect },
    { kind: 'item-score', score: roundScore },
  ];
}

/** How one played object ended. Kept for a later rematch, not stored yet. */
export type RoundResult =
  | 'collected'
  | 'correct_shot'
  | 'correct_missed'
  | 'distractor_shot'
  | 'distractor_hit_ship'
  | 'distractor_hit_shield'
  | 'distractor_hit_base'
  | 'distractor_missed';

/**
 * Active mistake: the player shot a solution or a distractor hit the ship.
 * Miss: the object was not cleared and the streak rules do not treat it as a mistake.
 * Shield contact is a miss because it costs neither health nor streak.
 */
export type DecisionClass = 'success' | 'mistake' | 'miss';

export function decisionClass(result: RoundResult): DecisionClass {
  if (result === 'collected' || result === 'distractor_shot') return 'success';
  if (result === 'correct_shot' || result === 'distractor_hit_ship') return 'mistake';
  return 'miss';
}

/** Perfect means at least one played object and every one of them resolved successfully. */
export function isPerfectRound(results: readonly RoundResult[]): boolean {
  return results.length > 0 && results.every(result => decisionClass(result) === 'success');
}

export interface OrderedPlay {
  collectionOrder: number;
  result?: RoundResult;
}

/**
 * Award an order bonus only when every played ordered solution was collected
 * as 1, 2, 3, ... Collecting the first of several is not enough.
 */
export function collectionOrderBonusApplies(input: {
  ordered: readonly OrderedPlay[];
  collectedSequence: readonly number[];
}): boolean {
  if (input.ordered.length < 2) return false;
  if (input.ordered.some(item => item.result !== 'collected')) return false;
  if (input.collectedSequence.length !== input.ordered.length) return false;
  return input.collectedSequence.every((value, index) => value === index + 1);
}

/** Shared by the actual award and the reference score. Ignore unordered words. */
export function orderBonusPoints(
  solutions: readonly { collectionOrder?: number; points: number }[],
  mode: PlayMode,
): number {
  const ordered = solutions.filter(
    (entry): entry is { collectionOrder: number; points: number } => entry.collectionOrder !== undefined,
  );
  ordered.sort((a, b) => a.collectionOrder - b.collectionOrder);
  if (ordered.length < 2 || !ordered.every((entry, i) => entry.collectionOrder === i + 1)) return 0;
  return ordered.reduce((total, entry) => total + Math.max(0, baseCredit(entry.points, mode)), 0);
}
