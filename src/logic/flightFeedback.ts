import type { ContextEventData } from '@/types/game.types';
import type { FlightAction } from './ShooterEngine';

export type FlightNotice = ContextEventData & {
  action?: FlightAction;
  headline: string;
  hint: string;
  error: boolean;
  durationMs: number;
};

export function plainContext(value = '') {
  return value.replace(/\(([^()]*)\)\[([^\]]*)\]/g, '$1 ($2)')
    .replace(/\*\+/g, ' · ').replace(/[{}*]/g, '').replace(/\s+/g, ' ').trim();
}

export function makeNotice(data: ContextEventData, action?: FlightAction): FlightNotice {
  const { word, type } = data;
  const error = type !== 'correct_collected' && type !== 'distractor_shot';
  const base = action?.base;
  const correction = plainContext(action?.redirect);
  const title: Partial<Record<ContextEventData['type'], string>> = {
    correct_shot: 'gehört dazu', correct_collected: 'eingesammelt',
    distractor_shot: 'abgewehrt', distractor_collision: 'getroffen',
    distractor_reached_base: 'durchgekommen', correct_reached_base: 'verpasst',
  };
  const headline = word + ' · ' + (action?.tapped ? 'gehört nicht dazu' : title[type] ?? 'Hinweis');
  const context = plainContext(data.context);
  const pairing = base && (type === 'correct_shot' || type === 'correct_collected' || type === 'correct_reached_base')
    ? base + ' → ' + word : '';
  const fallback = base ? word + ' passt hier nicht zu „' + base + '“.' : 'Ablenker abschießen';
  // Keep the full explanation in the reader. A short correction takes priority over a paragraph.
  const standardHint = correction && correction.toLowerCase() !== word.toLowerCase()
    ? word + ' → ' + correction
    : (context && context.length <= 60 && type !== 'correct_shot' ? context : pairing || fallback);
  const hint = action?.film && !error ? [correction || base, action.film].filter(Boolean).join(' · ') : standardHint;
  const level = Math.min(10, Math.max(1, action?.level ?? 1));
  const chars = Math.min(headline.length, 32) + Math.min(hint.length, 46);
  const durationMs = Math.min(2350, Math.max(1050, 670 + 19 * chars + (level - 1) * 55));
  return { ...data, action, headline, hint, error, durationMs };
}

// Short ease into slow motion, gradual recovery. A second hit cannot prolong it.
export const SLOW_MS = 850;
export function wordSpeed(elapsedMs: number) {
  if (elapsedMs >= SLOW_MS || elapsedMs <= 0) return 1;
  const t = elapsedMs < 105 ? elapsedMs / 105 : (SLOW_MS - elapsedMs) / (SLOW_MS - 105);
  return 1 - 0.68 * t * t * (3 - 2 * t);
}
