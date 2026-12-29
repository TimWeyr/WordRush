import { countBossWins } from './bossWins';
import { getDaily } from './dailyMissions';
import { readStore, writeStore } from './rewardStore';
import { isUnlocked, LASERS, shipPath, SHIPS, type Merits } from '@/logic/hangar';

/** Without an entry the planet decides, as it always did. */
export interface Loadout { ship?: string; laser?: string }
const KEY = 'wf_hangar';

/** With the time of the choice, so the newer one wins between two devices. */
export interface SavedLoadout extends Loadout { at?: string }

export const savedLoadout = (player?: string): SavedLoadout | undefined => readStore<SavedLoadout>(KEY)[player ?? 'guest'];

export const getMerits = (player?: string): Merits => ({ daily: getDaily(player).total, bosses: countBossWins(player) });

/** Only parts this player has opened. */
export function getLoadout(player?: string): Loadout {
  const saved = savedLoadout(player);
  const merits = getMerits(player);
  const own = (parts: typeof SHIPS, id?: string) => parts.find(part => part.id === id && isUnlocked(part, merits))?.id;
  return { ship: own(SHIPS, saved?.ship), laser: own(LASERS, saved?.laser) };
}

export const storeLoadout = (player: string | undefined, loadout: SavedLoadout): void =>
  writeStore(KEY, { ...readStore(KEY), [player ?? 'guest']: loadout });
export const saveLoadout = (player: string | undefined, loadout: Loadout): void =>
  storeLoadout(player, { ...loadout, at: new Date().toISOString() });

export function flightLook(player?: string): { shipSkin?: string; laserColor?: string } {
  const { ship, laser } = getLoadout(player);
  return { shipSkin: ship && shipPath(ship), laserColor: LASERS.find(part => part.id === laser)?.color };
}
