/** One day off keeps the series alive. It is an invitation, not a duty. */
const MAX_GAP = 2;

export const localDay = (date = new Date()): string =>
  [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(n => String(n).padStart(2, '0')).join('-');

const gap = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 864e5);

export interface DailyStatus {
  done: boolean;
  /** Finished missions of the running series. */
  series: number;
  total: number;
}

export function dailyStatus(days: readonly string[], today = localDay()): DailyStatus {
  const past = [...new Set(days)].filter(day => gap(day, today) >= 0).sort().reverse();
  let series = 0;
  let next = today;
  for (const day of past) {
    if (gap(day, next) > MAX_GAP) break;
    series++;
    next = day;
  }
  return { done: past[0] === today, series, total: past.length };
}

export const seriesText = ({ series, total }: DailyStatus): string =>
  series > 1 ? `Serie: ${series} Missionen` : total === 1 ? 'Deine erste Tagesmission' : `${total} Tagesmissionen insgesamt`;
