import type { SkyMoon, Star } from '@/logic/wordColor';
import type { FlightAction } from '@/logic/ShooterEngine';
import type { Theme } from '@/types/content.types';
import { readStore, writeStore } from './rewardStore';

const KEY = 'wf_stars';
const plain = (word: string) => word.trim().toLowerCase();

/**
 * Adds the solutions collected in one flight to the player's sky on this device.
 * Returns the moons of this flight, those with the most new stars first.
 */
export function collectStars(
  player: string | undefined, universe: string, actions: readonly FlightAction[],
  planets: ReadonlyMap<string, Theme>,
): SkyMoon[] {
  const store = readStore<Star[]>(KEY);
  const moons = new Map<string, SkyMoon>();
  for (const { star, word } of actions) {
    if (!star || !plain(word)) continue;
    const key = JSON.stringify([player ?? null, universe, star.theme, star.chapter]);
    let moon = moons.get(key);
    if (!moon) {
      const saved = store[key];
      const chapter = planets.get(star.theme)?.chapters[star.chapter];
      moon = { id: key, name: chapter?.title || star.chapter, stars: Array.isArray(saved) ? [...saved] : [], fresh: [] };
      moons.set(key, moon);
    }
    const at = moon.stars.findIndex(([known]) => plain(known) === plain(word));
    if (at < 0) {
      moon.stars.push([word, star.color]);
      moon.fresh.push(word);
    } else {
      moon.stars[at] = [moon.stars[at][0], star.color];
    }
  }
  if (!moons.size) return [];
  writeStore(KEY, { ...store, ...Object.fromEntries([...moons].map(([key, moon]) => [key, moon.stars])) });
  return [...moons.values()].sort((a, b) => b.fresh.length - a.fresh.length);
}
