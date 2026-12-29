import type { Item } from '@/types/content.types';
import { roundKey } from './trainingMission';

export type Mission = 'standard' | 'reverse' | 'listen';

/**
 * Worlds where the base is always the foreign word and every decoy names its translation.
 * English mixes both directions with grammar rounds, so it cannot be turned around safely.
 */
const LANGUAGE_WORLDS: Record<string, string> = { spanisch: 'es-ES' };

export const speechLanguage = (universeId?: string): string | undefined =>
  universeId ? LANGUAGE_WORLDS[universeId] : undefined;

/**
 * German is shown, the Spanish word has to be found. The answers drop their ids:
 * this is a different exercise and must not change the progress of the original one.
 */
export function reverseItem(item: Item): Item | undefined {
  const target = item.base.word?.trim();
  const [solution] = item.correct;
  if (!target || item.correct.length !== 1 || !solution.entry.word) return undefined;
  const taken = new Set([target.toLowerCase()]);
  const distractors = item.distractors.flatMap(decoy => {
    const word = decoy.redirect?.trim();
    if (!word || !decoy.entry.word || taken.has(word.toLowerCase())) return [];
    taken.add(word.toLowerCase());
    return [{ ...decoy, uuid: undefined, entry: { ...decoy.entry, word, image: undefined }, redirect: decoy.entry.word }];
  });
  if (!distractors.length) return undefined;
  return {
    ...item,
    base: { ...item.base, word: solution.entry.word, image: undefined },
    correct: [{ ...solution, uuid: undefined, entry: { ...solution.entry, word: target, image: undefined } }],
    distractors,
  };
}

export const BOSS_ROUNDS = 12;
/** The share of a planet's answers a player must have met before its boss appears. */
export const BOSS_UNLOCK = 0.5;
/** Right decisions needed to win. */
const BOSS_SHARE = 0.8;

/** One round from each moon in turn, so the fight covers the whole planet. */
export function bossRounds(items: readonly Item[], random: () => number = Math.random): Item[] {
  const moons = new Map<string, Item[]>();
  for (const item of items) moons.set(item.chapter, [...moons.get(item.chapter) ?? [], item]);
  const shuffle = <T,>(list: T[]) => list.map(value => ({ value, at: random() })).sort((a, b) => a.at - b.at).map(e => e.value);
  const queues = shuffle([...moons.values()]).map(shuffle);
  const chosen = new Map<string, Item>();
  while (chosen.size < BOSS_ROUNDS && queues.some(queue => queue.length)) {
    for (const queue of queues) {
      const item = queue.pop();
      if (item && chosen.size < BOSS_ROUNDS) chosen.set(roundKey(item), item);
    }
  }
  return [...chosen.values()];
}

export function bossHealth(items: readonly Item[], maxCorrect: number, maxDistractors: number): number {
  const total = items.reduce((sum, item) =>
    sum + Math.min(item.correct.length, maxCorrect) + Math.min(item.distractors.length, maxDistractors), 0);
  return Math.max(1, Math.ceil(total * BOSS_SHARE));
}
