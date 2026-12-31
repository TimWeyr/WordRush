import { decisionClass, type DecisionClass, type RoundResult } from '@/logic/learningRules';
import type { CorrectEntry, DistractorEntry } from '@/types/content.types';

const results = {
  correct_collected: 'collected',
  correct_shot: 'correct_shot',
  correct_reached_base: 'correct_missed',
  distractor_shot: 'distractor_shot',
  distractor_hit_ship: 'distractor_hit_ship',
  distractor_hit_shield: 'distractor_hit_shield',
  distractor_hit_base: 'distractor_hit_base',
  distractor_reached_base: 'distractor_missed',
} as const satisfies Record<string, RoundResult>;

export type AnswerEventType = keyof typeof results;

/** The small projection of game_events used for practice. Never infer success from points. */
export interface AnswerEvent {
  round_uuid: string;
  item_uuid: string | null;
  object_type: string | null;
  word: string | null;
  timestamp: string;
  game_mode: string | null;
  event_type: string;
}

type Answer = CorrectEntry | DistractorEntry;
type Role = 'correct' | 'distractor';

interface Attempt {
  at: number;
  kind: DecisionClass;
  assisted: boolean;
}

export function hasSequence(correct: readonly CorrectEntry[]): boolean {
  // The text editor uses 0 for an unordered set.
  return correct.some(answer => (answer.collectionOrder ?? 0) > 0);
}

const HOUR = 60 * 60 * 1000;
const SUCCESS_DAYS = [1, 3, 7] as const;

function label(word?: string | null): string {
  return word?.trim().toLowerCase() ?? '';
}

/** Events passed here have already been scoped to the player and round. */
function attemptsFor<T extends Answer>(
  answers: readonly T[], role: Role, events: readonly AnswerEvent[],
): Map<T, Attempt[]> {
  const ids = new Map<string, T>();
  const words = new Map<string, T | null>();
  for (const answer of answers) {
    if (answer.uuid) ids.set(answer.uuid, answer);
    const word = label(answer.entry.word);
    if (word) words.set(word, words.has(word) ? null : answer);
  }

  const attempts = new Map<T, Attempt[]>();
  for (const event of events) {
    if (event.object_type !== role || !Object.prototype.hasOwnProperty.call(results, event.event_type)) continue;
    if (!event.event_type.startsWith(role + '_')) continue;
    const at = Date.parse(event.timestamp);
    if (!Number.isFinite(at)) continue;
    const word = label(event.word);
    // Saving a round can recreate its item UUIDs. Never guess between homonyms.
    const answer = (event.item_uuid && ids.get(event.item_uuid)) || words.get(word);
    if (!answer || (word && word !== label(answer.entry.word))) continue;
    const list = attempts.get(answer) ?? [];
    // The local copy of a just-uploaded result may already be in the query.
    if (list.some(attempt => attempt.at === at)) continue;
    list.push({
      at,
      kind: decisionClass(results[event.event_type as AnswerEventType]),
      // A duel offers one of two, so a hit there may be a guess.
      assisted: event.game_mode === 'lernmodus' || event.game_mode === 'duell',
    });
    list.sort((a, b) => b.at - a.at);
    attempts.set(answer, list.slice(0, SUCCESS_DAYS.length));
  }
  return attempts;
}

/** Relative priority only. A future date never prevents filling the round. */
function reviewAt(attempts: readonly Attempt[]): number {
  const last = attempts[0];
  if (last.kind === 'mistake') return last.at;
  if (last.kind === 'miss') return last.at + HOUR;
  if (last.assisted) return last.at + 6 * HOUR;
  const streak = attempts.findIndex(a => a.kind !== 'success' || a.assisted);
  const successes = streak === -1 ? attempts.length : streak;
  return last.at + SUCCESS_DAYS[successes - 1] * 24 * HOUR;
}

/** What earlier answers say about each word. Tries with help never count as knowing it. */
export function wordKnowledge<T extends Answer>(answers: readonly T[], role: Role, events: readonly AnswerEvent[]): {
  /** Last real decision was a mistake. */
  open: Set<T>;
  /** Right three times in a row. */
  mastered: Set<T>;
} {
  const open = new Set<T>();
  const mastered = new Set<T>();
  for (const [answer, attempts] of attemptsFor(answers, role, events)) {
    if (hasOpenMistake(attempts)) open.add(answer);
    if (attempts.length === SUCCESS_DAYS.length && attempts.every(a => a.kind === 'success' && !a.assisted)) mastered.add(answer);
  }
  return { open, mastered };
}

/** A miss or a colour-aided try does not settle an earlier mistake. */
function hasOpenMistake(attempts: readonly Attempt[]): boolean {
  return attempts.find(a => a.kind !== 'miss' && !a.assisted)?.kind === 'mistake';
}

/** Input is shuffled before ranking so equal priorities have no database-order bias. */
export function chooseAnswers<T extends Answer>(
  shuffled: readonly T[], role: Role, limit: number, events: readonly AnswerEvent[],
  training = false,
): T[] {
  if (limit <= 0) return [];
  if (shuffled.length <= limit) return shuffled.slice();
  const history = attemptsFor(shuffled, role, events);
  const fresh: T[] = [];
  const known: { answer: T; last: Attempt; due: number; open: boolean }[] = [];
  for (const answer of shuffled) {
    const attempts = history.get(answer);
    if (attempts) known.push({
      answer, last: attempts[0], due: reviewAt(attempts),
      open: hasOpenMistake(attempts),
    });
    else fresh.push(answer);
  }

  // Easy words come first. The sort is stable, so equal levels keep their random order.
  fresh.sort((a, b) => (a.level ?? 1) - (b.level ?? 1));
  known.sort((a, b) => a.due - b.due);
  if (training) {
    // A training round is there for the open mistakes. New answers only fill what is left.
    const ranked = [...known.filter(a => a.open), ...known.filter(a => !a.open)].map(a => a.answer);
    return [...ranked, ...fresh].slice(0, limit);
  }
  // While exploring, reserve a small share for active mistakes, never the entire pool.
  const retries = known.filter(a => a.last.kind === 'mistake');
  const reserve = limit === 1 ? 0 : Math.min(retries.length, Math.max(1, Math.floor(limit / 3)));
  const selected = new Set(fresh.slice(0, limit - reserve));
  if (fresh.length > 0) {
    for (const retry of retries.slice(0, reserve)) selected.add(retry.answer);
  } else {
    // Even repeatedly missed words must not permanently crowd out the rest.
    const oldest = known.reduce((a, b) => a.last.at <= b.last.at ? a : b);
    selected.add(oldest.answer);
  }
  for (const item of known) {
    if (selected.size >= limit) break;
    selected.add(item.answer);
  }
  return [...selected];
}
