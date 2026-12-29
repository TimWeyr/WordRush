const KEY = 'wf_boss_wins';

function read(): Record<string, string> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved as Record<string, string> : {};
  } catch {
    return {};
  }
}
const keyOf = (player: string | undefined, universe: string, theme: string) => JSON.stringify([player ?? null, universe, theme]);

/** Beaten bosses live on this device, like the records. */
export function saveBossWin(player: string | undefined, universe: string, theme: string): void {
  const wins = read();
  const key = keyOf(player, universe, theme);
  if (wins[key]) return;
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...wins, [key]: new Date().toISOString() }));
  } catch {
    // A full storage only costs the badge.
  }
}
export const hasBossWin = (player: string | undefined, universe: string, theme: string): boolean =>
  !!read()[keyOf(player, universe, theme)];
export const countBossWins = (player?: string): number =>
  Object.keys(read()).filter(key => key.startsWith(JSON.stringify([player ?? null]).slice(0, -1) + ',')).length;
