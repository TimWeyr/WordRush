import { dailyStatus, localDay, type DailyStatus } from '@/logic/dailyMission';
import { readStore, writeStore } from './rewardStore';

const KEY = 'wf_daily_missions';

export function daysOf(player?: string): string[] {
  const days = readStore<unknown>(KEY)[player ?? 'guest'];
  return Array.isArray(days) ? days.filter((day): day is string => typeof day === 'string') : [];
}

export function addDays(player: string | undefined, days: readonly string[]): void {
  const before = daysOf(player);
  const all = [...new Set([...before, ...days])];
  if (all.length > before.length) writeStore(KEY, { ...readStore(KEY), [player ?? 'guest']: all });
}

export const getDaily = (player?: string): DailyStatus => dailyStatus(daysOf(player));

export function finishDaily(player?: string): DailyStatus {
  addDays(player, [localDay()]);
  return getDaily(player);
}
