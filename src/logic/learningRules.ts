export type PlayMode = 'lernmodus' | 'shooter';
export type RuleResult = 'correct' | 'incorrect' | 'bonus';

export interface ScoredAction {
  result: RuleResult;
  points: number;
}

function learningMultiplier(mode: PlayMode, colorCoded: boolean): number {
  return mode === 'lernmodus' || colorCoded ? 0.1 : 1;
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
