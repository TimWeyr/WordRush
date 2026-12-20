import type { FlightAction } from './ShooterEngine';
import type { Item } from '@/types/content.types';
import { baseCredit, type PlayMode } from './learningRules';
import { hasSequence } from './answerSelection';
import { calculateMaxPossibleScore } from '@/utils/ScoreCalculator';

export type Mark = 'ok' | 'error' | 'miss';
export function status(event: FlightAction['event']): Mark | 'bonus' {
  if (event === 'order') return 'bonus';
  if (event === 'correct_collected' || event === 'distractor_shot') return 'ok';
  if (event === 'correct_shot' || event === 'distractor_hit_ship') return 'error';
  return 'miss';
}

export interface Leg {
  index: number;
  count: number;
  goal: number;
  marks: Mark[];
  points: number; // Net of deductions, including order but excluding reaction speed.
  speed: number;
  done: boolean;
}
export interface Track {
  count: number;
  legs: Leg[];
  goal?: number;
  points: number;
  speed: number;
}

export function perfect(leg: Leg) {
  return leg.done && leg.count > 0 && leg.marks.length === leg.count && leg.marks.every(m => m === 'ok');
}

// Only show a flight target if every selectable subset has the same value.
// Later rounds can still use history that arrives while playing.
export function remainingGoals(items: Item[], mode: PlayMode, maxCorrect: number, maxDistractors: number) {
  const sums: (number | undefined)[] = new Array(items.length + 1);
  sums[items.length] = 0;
  function variable(entries: { points: number }[], limit: number) {
    return limit > 0 && entries.length > limit && entries.some(e =>
      baseCredit(Math.abs(e.points), mode) !== baseCredit(Math.abs(entries[0].points), mode));
  }
  for (let i = items.length - 1; i >= 0; i--) {
    const { correct, distractors } = items[i];
    const rest = sums[i + 1];
    if (rest === undefined || (!hasSequence(correct) && variable(correct, maxCorrect)) ||
        variable(distractors, maxDistractors)) break;
    sums[i] = rest + calculateMaxPossibleScore({
      correct: correct.slice(0, maxCorrect), distractors: distractors.slice(0, maxDistractors),
    }, mode);
  }
  return sums;
}

export function startLeg(track: Track, index: number, count: number, goal: number, future?: number): Track {
  const leg: Leg = { index, count, goal, marks: [], points: 0, speed: 0, done: false };
  const legs = [...track.legs, leg];
  return { ...track, legs, goal: future === undefined ? undefined : legs.reduce((v,l) => v + l.goal, future) };
}

export function advance(track: Track, action?: FlightAction): Track {
  const legs = track.legs.slice();
  const last = legs[legs.length - 1];
  if (!last || last.done || (action && action.round !== last.index)) return track;
  const speed = action?.speedBonus ?? 0;
  const points = (action?.points ?? 0) - speed;
  const mark = action && status(action.event);
  legs[legs.length - 1] = {
    ...last, done: !action, points: last.points + points, speed: last.speed + speed,
    marks: !mark || mark === 'bonus' ? last.marks : [...last.marks, mark],
  };
  return { ...track, legs, points: track.points + points, speed: track.speed + speed };
}

// Keep the same proportions on the small track and in the recap.
export function segment(leg: Leg): string {
  const n = Math.max(1, leg.count);
  if (perfect(leg)) return 'linear-gradient(90deg,var(--rail-ok),#dcfaff,var(--rail-ok))';
  if (!leg.marks.length) return 'var(--rail-empty)';
  const colors = { ok: 'var(--rail-ok)', error: 'var(--rail-error)', miss: 'var(--rail-miss)' };
  const stops: string[] = [];
  let from = 0;
  for (let i = 0; i < leg.marks.length; i++) {
    if (leg.marks[i + 1] === leg.marks[i]) continue;
    stops.push(colors[leg.marks[i]] + ' ' + from + '% ' + (i + 1) * 100 / n + '%');
    from = (i + 1) * 100 / n;
  }
  stops.push('var(--rail-empty) ' + from + '% 100%');
  return 'linear-gradient(90deg,' + stops.join(',') + ')';
}
