import { beforeEach, describe, expect, it, vi } from 'vitest';
import { dailyStatus, localDay, seriesText } from './dailyMission';
import { freshRounds } from './trainingMission';
import { finishDaily, getDaily } from '@/infra/providers/dailyMissions';
import type { Summary } from './orbitProgress';

describe('daily mission', () => {
  it('keeps the series over one day off, not over two', () => {
    const days = ['2026-12-20', '2026-12-26', '2026-12-28', '2026-12-29'];
    expect(dailyStatus(days, '2026-12-29')).toEqual({ done: true, series: 3, total: 4 });
    expect(dailyStatus(days, '2026-12-31')).toEqual({ done: false, series: 3, total: 4 });
    expect(dailyStatus(days, '2027-01-01')).toEqual({ done: false, series: 0, total: 4 });
    expect(dailyStatus([], '2027-01-01')).toEqual({ done: false, series: 0, total: 0 });
  });

  it('uses the local calendar day', () => {
    expect(localDay(new Date(2026, 0, 3, 0, 5))).toBe('2026-01-03');
    expect(localDay(new Date(2026, 0, 3, 23, 55))).toBe('2026-01-03');
  });

  it('names the series without counting a single day as one', () => {
    expect(seriesText({ done: true, series: 1, total: 1 })).toBe('Deine erste Tagesmission');
    expect(seriesText({ done: true, series: 1, total: 6 })).toBe('6 Tagesmissionen insgesamt');
    expect(seriesText({ done: true, series: 3, total: 6 })).toBe('Serie: 3 Missionen');
  });

  it('fills up with new rounds, started moons first and easy ones before hard ones', () => {
    const row = (theme: string, moon: string, id: string, level: number, seen: number): Summary =>
      [theme, moon, id, level, 4, seen, 0, 0, id, id];
    const rows = [row('a', '1', 'a1', 1, 0), row('b', '1', 'b1', 1, 0), row('b', '2', 'hard', 3, 0),
      row('b', '2', 'easy', 1, 0), row('b', '2', 'seen', 1, 2)];
    const slugs = (limit: number) => freshRounds({ today: '', rows, history: [] }, limit).map(pick => pick.slug);
    expect(slugs(9)).toEqual(['easy', 'hard', 'b1', 'a1']);
    expect(slugs(1)).toEqual(['easy']);
    expect(slugs(0)).toEqual([]);
  });

  describe('storage', () => {
    beforeEach(() => {
      const store = new Map<string, string>();
      vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
      return () => vi.unstubAllGlobals();
    });
    it('counts a day once and keeps players apart', () => {
      finishDaily('x');
      expect(finishDaily('x')).toEqual({ done: true, series: 1, total: 1 });
      expect(getDaily()).toEqual({ done: false, series: 0, total: 0 });
      localStorage.setItem('wf_daily_missions', '{"guest":5}');
      expect(getDaily().total).toBe(0);
    });
  });
});
