import { readStore, writeStore } from './rewardStore';

const KEY = 'wf_boss_wins';
const keyOf = (player: string | undefined, universe: string, theme: string) => JSON.stringify([player ?? null, universe, theme]);

/** Beaten planets of a player. */
export function winsOf(player?: string): [universe: string, theme: string][] {
  return Object.keys(readStore(KEY)).flatMap(key => {
    try {
      const [owner, universe, theme] = JSON.parse(key) as [string | null, string, string];
      return owner === (player ?? null) ? [[universe, theme] as [string, string]] : [];
    } catch {
      return [];
    }
  });
}

export function addWins(player: string | undefined, wins: readonly (readonly [string, string])[]): void {
  const saved = readStore<string>(KEY);
  const fresh = wins.map(([universe, theme]) => keyOf(player, universe, theme)).filter(key => !saved[key]);
  const now = new Date().toISOString();
  if (fresh.length) writeStore(KEY, { ...saved, ...Object.fromEntries(fresh.map(key => [key, now])) });
}

export const saveBossWin = (player: string | undefined, universe: string, theme: string): void =>
  addWins(player, [[universe, theme]]);
export const hasBossWin = (player: string | undefined, universe: string, theme: string): boolean =>
  !!readStore(KEY)[keyOf(player, universe, theme)];
export const countBossWins = (player?: string): number => winsOf(player).length;
