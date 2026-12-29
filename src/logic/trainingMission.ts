import type { Item } from '@/types/content.types';
import type { Snapshot, Status } from './orbitProgress';

export const MISSION_ROUNDS = 10;
/** Days without practice before an answer returns: seen once, then secure. */
const REST_DAYS: Record<Status, number> = { 1: 1, 2: 7, 3: 0 };

export interface TrainingPick {
  /** Key of the round in the progress snapshot. */
  key: string;
  theme: string;
  chapter: string;
  slug: string;
  practice: number;
  due: number;
}

export interface TrainingMission {
  items: Item[];
  /** Rounds chosen because of a mistake, as a refresher, and as the other half of a mix-up. */
  mistakes: number;
  refresh: number;
  partners: number;
  /** Rounds never played before. Only a daily mission has them. */
  fresh: number;
}

export const wordKey = (word?: string | null): string => word?.trim().toLowerCase() ?? '';
export const roundKey = (item: Item): string =>
  item.roundUuid ?? [item.theme, item.chapter, item.id].join('/');

/** The latest state of every answer decides. Rounds with open mistakes always come first. */
export function dueRounds(data: Snapshot, limit = MISSION_ROUNDS): TrainingPick[] {
  const answers = new Map<string, { round: string; day: number; status: Status }>();
  for (const [round, answer, day, status] of data.history) answers.set(answer, { round, day, status });

  const rounds = new Map<string, { practice: number; due: number; last: number }>();
  for (const { round, day, status } of answers.values()) {
    const sum = rounds.get(round) ?? { practice: 0, due: 0, last: -Infinity };
    if (status === 3) sum.practice++;
    else if (-day >= REST_DAYS[status]) sum.due++;
    sum.last = Math.max(sum.last, day);
    rounds.set(round, sum);
  }

  const picks: (TrainingPick & { last: number })[] = [];
  for (const [theme, chapter, key, , , , , , slug] of data.rows) {
    const sum = key && rounds.get(key);
    if (!sum || !key || !chapter || !slug || !(sum.practice || sum.due)) continue;
    picks.push({ key, theme, chapter, slug, ...sum });
  }
  return picks
    .sort((a, b) => b.practice - a.practice || a.last - b.last || b.due - a.due)
    .slice(0, limit)
    .map(({ last: _last, ...pick }) => pick);
}

/** Rounds never played, from moons and planets already started first, easy before hard. */
export function freshRounds(data: Snapshot, limit: number): TrainingPick[] {
  const planets = new Set<string>();
  const moons = new Map<string, { theme: string; started: boolean; picks: (TrainingPick & { level: number })[] }>();
  for (const [theme, chapter, key, level, , seen, , , slug] of data.rows) {
    if (!chapter || !key || !slug) continue;
    const id = theme + '/' + chapter;
    const moon = moons.get(id) ?? { theme, started: false, picks: [] };
    moons.set(id, moon);
    if (seen) {
      moon.started = true;
      planets.add(theme);
    } else moon.picks.push({ key, theme, chapter, slug, practice: 0, due: 0, level: level ?? 0 });
  }
  const rank = (moon: { theme: string; started: boolean }) => moon.started ? 2 : planets.has(moon.theme) ? 1 : 0;
  return [...moons.values()]
    .sort((a, b) => rank(b) - rank(a))
    .flatMap(moon => moon.picks.sort((a, b) => a.level - b.level))
    .slice(0, Math.max(0, limit))
    .map(({ level: _level, ...pick }) => pick);
}

/** Rounds asking for a word the player mixed up: hitting "Hund" (perro) in "pero" brings back "perro". */
export function insertPartners(
  chosen: readonly Item[], confused: (item: Item) => readonly string[],
  find: (word: string) => Item | undefined, limit = MISSION_ROUNDS,
): { items: Item[]; partners: number } {
  const result = new Map<string, Item>();
  const wanted = new Set(chosen.map(roundKey));
  let partners = 0;
  for (const item of chosen) {
    if (result.size >= limit) break;
    result.set(roundKey(item), item);
    for (const word of confused(item)) {
      const partner = word ? find(wordKey(word)) : undefined;
      if (!partner || result.size >= limit || result.has(roundKey(partner))) continue;
      if (!wanted.has(roundKey(partner))) partners++;
      result.set(roundKey(partner), partner);
    }
  }
  return { items: [...result.values()], partners };
}

/** What a finished flight leaves to repeat, straight from the rounds that were just played. */
export function repeatRounds(
  items: readonly Item[],
  actions: readonly { round: number; event: string; redirect?: string }[],
): Item[] {
  const open = new Set<number>();
  const confused = new Map<Item, string[]>();
  for (const { round, event, redirect } of actions) {
    if (['order', 'correct_collected', 'distractor_shot'].includes(event) || !items[round]) continue;
    open.add(round);
    if (event === 'distractor_hit_ship' && redirect) {
      confused.set(items[round], [...confused.get(items[round]) ?? [], redirect]);
    }
  }
  const chosen = [...open].sort((a, b) => a - b).map(index => items[index]);
  return insertPartners(chosen, item => confused.get(item) ?? [], word => items.find(item => wordKey(item.base.word) === word), Infinity).items;
}
