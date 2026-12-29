import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  rewards: [] as { user_id: string; kind: string; key: string }[],
  loadouts: [] as { user_id: string; ship: string | null; laser: string | null; chosen_at: string }[],
  fail: false, reads: 0, onRead: undefined as (() => void) | undefined,
}));
vi.mock('@/infra/supabase/client', () => {
  const error = { code: 'PGRST205', message: 'missing table' };
  return { supabase: { from: (table: string) => table === 'wordrush_rewards' ? {
    select: () => ({ eq: async (_: string, id: string) => {
      db.reads++;
      const data = db.rewards.filter(row => row.user_id === id);
      db.onRead?.();
      return db.fail ? { data: null, error } : { data, error: null };
    } }),
    upsert: async (rows: typeof db.rewards) => { db.rewards.push(...rows); return { error: null }; },
  } : {
    select: () => ({ eq: (_: string, id: string) => ({ maybeSingle: async () =>
      db.fail ? { data: null, error } : { data: db.loadouts.find(row => row.user_id === id) ?? null, error: null } }) }),
    upsert: async (row: (typeof db.loadouts)[number]) => {
      db.loadouts = [...db.loadouts.filter(old => old.user_id !== row.user_id), row];
      return { error: null };
    },
  } } };
});
import { syncRewards } from './rewardSync';
import { addDays, daysOf } from './dailyMissions';
import { saveBossWin, winsOf } from './bossWins';
import { getLoadout, saveLoadout } from './hangar';

const device = () => {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
};

describe('reward sync', () => {
  beforeEach(() => {
    Object.assign(db, { rewards: [], loadouts: [], fail: false, reads: 0, onRead: undefined });
    device();
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

  it('unites two devices and uploads what was earned before', async () => {
    addDays('x', ['2026-12-27']);
    saveBossWin('x', 'spanisch', 'p/1');
    saveBossWin(undefined, 'spanisch', 'guest');
    await syncRewards('x');
    device();
    addDays('x', ['2026-12-28']);
    await syncRewards('x');
    expect(daysOf('x').sort()).toEqual(['2026-12-27', '2026-12-28']);
    expect(winsOf('x')).toEqual([['spanisch', 'p/1']]);
    expect(db.rewards.map(row => row.key).sort()).toEqual(['2026-12-27', '2026-12-28', 'spanisch/p/1']);
    await syncRewards('x');
    expect(db.rewards).toHaveLength(3);
  });

  it('keeps the newer hangar choice', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: 1000 });
    saveLoadout('x', { ship: 'default' });
    await syncRewards('x');
    device();
    await syncRewards('x');
    expect(getLoadout('x').ship).toBe('default');
    vi.setSystemTime(2000);
    saveLoadout('x', { laser: 'mint' });
    await syncRewards('x');
    expect(db.loadouts[0]).toMatchObject({ ship: null, laser: 'mint' });
  });

  it('stays local without the tables and never asks for guests', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    db.fail = true;
    addDays('x', ['2026-12-27']);
    await syncRewards('x');
    expect(daysOf('x')).toEqual(['2026-12-27']);
    expect(warn).toHaveBeenCalledTimes(1);
    await syncRewards();
    expect(db.reads).toBe(1);
    warn.mockRestore();
  });

  it('runs once more for a reward earned during the sync', async () => {
    db.onRead = () => {
      db.onRead = undefined;
      saveBossWin('x', 'spanisch', 'late');
      void syncRewards('x');
    };
    await syncRewards('x');
    expect(db.reads).toBe(2);
    expect(db.rewards.map(row => row.key)).toEqual(['spanisch/late']);
  });
});
