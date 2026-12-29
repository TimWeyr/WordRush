import { countBossWins } from './bossWins';
import { getDaily } from './dailyMissions';
import { isUnlocked, LASERS, shipPath, SHIPS, type Merits } from '@/logic/hangar';

/** Without an entry the planet decides, as it always did. */
export interface Loadout { ship?: string; laser?: string }
const KEY = 'wf_hangar';

function read(): Record<string, Loadout> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved as Record<string, Loadout> : {};
  } catch {
    return {};
  }
}

export const getMerits = (player?: string): Merits => ({ daily: getDaily(player).total, bosses: countBossWins(player) });

/** Only parts this player has opened. */
export function getLoadout(player?: string): Loadout {
  const saved = read()[player ?? 'guest'];
  const merits = getMerits(player);
  const own = (parts: typeof SHIPS, id?: string) => parts.find(part => part.id === id && isUnlocked(part, merits))?.id;
  return { ship: own(SHIPS, saved?.ship), laser: own(LASERS, saved?.laser) };
}

export function saveLoadout(player: string | undefined, loadout: Loadout): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...read(), [player ?? 'guest']: loadout }));
  } catch {
    // A full storage only costs the choice.
  }
}

export function flightLook(player?: string): { shipSkin?: string; laserColor?: string } {
  const { ship, laser } = getLoadout(player);
  return { shipSkin: ship && shipPath(ship), laserColor: LASERS.find(part => part.id === laser)?.color };
}
