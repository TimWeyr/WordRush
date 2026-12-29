import { jsonLoader, type ChapterRef } from '@/infra/utils/JSONLoader';
import { loadSnapshot } from '@/infra/providers/useOrbitProgress';
import { dueRounds, freshRounds, insertPartners, MISSION_ROUNDS, roundKey, wordKey, type TrainingMission } from '@/logic/trainingMission';
import type { Item } from '@/types/content.types';

const playable = (item: Item) => item.published !== false && (item.correct.length > 0 || item.distractors.length > 0);

/**
 * Loads the progress once and the chosen chapters in one bundle, plus one for mixed-up words.
 * A daily mission fills up with new rounds, so there is one every day.
 */
export async function prepareTraining(universe: string, player?: string, theme?: string, daily = false): Promise<TrainingMission> {
  const data = await loadSnapshot({ universe, theme, player, timeline: true });
  const picks = dueRounds(theme ? { ...data, rows: data.rows.filter(row => row[0] === theme) } : data);
  if (daily) picks.push(...freshRounds(data, MISSION_ROUNDS - picks.length));
  if (!picks.length) return { items: [], mistakes: 0, refresh: 0, partners: 0, fresh: 0 };

  const load = async (refs: ChapterRef[]) => {
    const unique = new Map(refs.map(ref => [ref.themeId + '\n' + ref.chapterId, ref]));
    const items = await jsonLoader.loadChapters(universe, [...unique.values()]);
    return new Map(items.filter(item => playable(item) && (player || item.freeTier)).map(item => [roundKey(item), item]));
  };
  const pool = await load(picks.map(pick => ({ themeId: pick.theme, chapterId: pick.chapter })));
  const found = picks.filter(pick => pool.has(pick.key));
  const chosen = found.map(pick => pool.get(pick.key)!);

  const status = new Map(data.history.map(([, answer, , state]) => [answer, state]));
  const confused = (item: Item) => item.distractors
    .filter(entry => entry.uuid && status.get(entry.uuid) === 3).map(entry => entry.redirect);
  const wanted = new Set(chosen.flatMap(confused).map(wordKey).filter(Boolean));
  const rows = data.rows.filter(row => row[1] && row[2] && wanted.has(wordKey(row[9])));
  const others = rows.length ? await load(rows.map(row => ({ themeId: row[0], chapterId: row[1]! }))) : pool;
  const byWord = new Map(rows.flatMap(row => {
    const item = others.get(row[2]!);
    return item ? [[wordKey(row[9]), item] as const] : [];
  }));

  const { items, partners } = insertPartners(chosen, confused, word => byWord.get(word));
  const kept = new Set(items.map(roundKey));
  const mistakes = found.filter(pick => pick.practice && kept.has(pick.key)).length;
  const fresh = found.filter(pick => !pick.practice && !pick.due && kept.has(pick.key)).length;
  return { items, mistakes, partners, fresh, refresh: items.length - mistakes - partners - fresh };
}
