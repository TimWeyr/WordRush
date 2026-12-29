import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { existsSync } from 'node:fs';
import { isUnlocked, LASERS, needText, newParts, shipPath, SHIPS } from './hangar';
import { flightLook, getLoadout, saveLoadout } from '@/infra/providers/hangar';
import { countBossWins, saveBossWin } from '@/infra/providers/bossWins';

describe('hangar', () => {
  it('starts with one ship and one laser and names what comes next', () => {
    const none = { daily: 0, bosses: 0 };
    expect(SHIPS.filter(part => isUnlocked(part, none)).map(part => part.id)).toEqual(['default']);
    expect(LASERS.filter(part => isUnlocked(part, none)).map(part => part.id)).toEqual(['mint']);
    expect(needText(SHIPS[1], none)).toBe('Tagesmission 0 von 1');
    expect(needText(SHIPS[6], { daily: 9, bosses: 2 })).toBe('Endgegner 2 von 3');
    expect(SHIPS.every(ship => existsSync('public' + shipPath(ship.id)))).toBe(true);
  });

  it('announces a part only once', () => {
    expect(newParts({ daily: 2, bosses: 0 }, { daily: 3, bosses: 0 })).toEqual(['Raumschiff Kurier']);
    expect(newParts({ daily: 0, bosses: 1 }, { daily: 0, bosses: 2 })).toEqual(['Laser Rosa']);
    expect(newParts({ daily: 3, bosses: 0 }, { daily: 3, bosses: 0 })).toEqual([]);
  });

  describe('selection', () => {
    beforeEach(() => {
      const store = new Map<string, string>();
      vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
    });
    afterEach(() => { vi.unstubAllGlobals(); });

    it('leaves the look to the planet until a part is chosen', () => {
      expect(flightLook('x')).toEqual({ shipSkin: undefined, laserColor: undefined });
      saveLoadout('x', { ship: 'default', laser: 'mint' });
      expect(flightLook('x')).toEqual({ shipSkin: '/assets/ships/default_ship.svg', laserColor: '#63f9d1' });
      expect(getLoadout()).toEqual({});
    });

    it('uses a ship only for the player who earned it', () => {
      saveLoadout('x', { ship: 'history' });
      expect(getLoadout('x').ship).toBeUndefined();
      saveBossWin('y', 'spanisch', 'p1');
      saveBossWin('x', 'spanisch', 'p1');
      saveBossWin('x', 'spanisch', 'p1');
      expect([countBossWins('x'), countBossWins()]).toEqual([1, 0]);
      expect(getLoadout('x').ship).toBe('history');
    });
  });
});
