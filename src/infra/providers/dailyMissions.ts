import { dailyStatus, localDay, type DailyStatus } from '@/logic/dailyMission';

const KEY = 'wf_daily_missions';

function read(): Record<string, string[]> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved as Record<string, string[]> : {};
  } catch {
    return {};
  }
}
function daysOf(player?: string): string[] {
  const days = read()[player ?? 'guest'];
  return Array.isArray(days) ? days : [];
}

export const getDaily = (player?: string): DailyStatus => dailyStatus(daysOf(player));

/** Finished days live on this device, like records and boss wins. */
export function finishDaily(player?: string): DailyStatus {
  const days = [...new Set([...daysOf(player), localDay()])];
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...read(), [player ?? 'guest']: days }));
  } catch {
    // A full storage only costs the series.
  }
  return dailyStatus(days);
}
