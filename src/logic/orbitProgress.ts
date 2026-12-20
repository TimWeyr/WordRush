import type { Item } from '@/types/content.types';
import type { AnswerEvent } from './answerSelection';

export interface Counts { total: number; seen: number; secure: number; practice: number }
export type Status = 1 | 2 | 3; // encountered, secure, review
export type Change = [round: string, answer: string, day: number, status: Status];
export type Summary = [theme: string, chapter: string | null, round: string | null,
  level: number | null, total: number, seen: number, secure: number, practice: number,
  slug?: string, label?: string, free?: boolean];
export interface Snapshot { today: string; rows: Summary[]; history: Change[] }

export function empty(): Counts {
  return { total: 0, seen: 0, secure: 0, practice: 0 };
}

function add(map: Map<string, Counts>, key: string, count: Counts) {
  const sums = map.get(key) ?? empty();
  sums.total += count.total;
  sums.seen += count.seen;
  sums.secure += count.secure;
  sums.practice += count.practice;
  map.set(key, sums);
}

export function progressAt(data: Snapshot, day = 0) {
  const planets = new Map<string, Counts>();
  const moons = new Map<string, Counts>();
  const rings = new Map<string, Counts>();
  const rounds = new Map<string, Counts>();
  const answers = new Map<string, Status>();
  // The SQL result includes the starting balance on day -30, then only
  // answers with activity that day. Replay in chronological order.
  for (const [round, id, when, status] of data.history) {
    if (when > day) break;
    const prev = answers.get(id);
    const count = rounds.get(round) ?? empty();
    if (!prev) count.seen++;
    count.secure += Number(status === 2) - Number(prev === 2);
    count.practice += Number(status === 3) - Number(prev === 3);
    answers.set(id, status);
    rounds.set(round, count);
  }
  for (const [theme, chapter, id, level, total, seen, secure, practice] of data.rows) {
    const count = day === 0 || !id ? { total, seen, secure, practice } : (rounds.get(id) ?? empty());
    count.total = total;
    add(planets, theme, count);
    if (!chapter || !id) continue;
    add(moons, theme + '/' + chapter, count);
    add(rings, theme + '/' + chapter + '/' + level, count);
    rounds.set(id, count);
  }
  return { planets, moons, rings, rounds, answers };
}

export type Progress = ReturnType<typeof progressAt>;
export const progressText = (c: Counts) =>
  `${c.seen}/${c.total} gespielt · ${c.secure} sicher · ${c.practice} üben`;

// Guests never read anonymous event rows. Keep only the current tab's
// last decision state, mirroring the SQL rules for assisted play and misses.
const guest = new Map<string, Status>();
export function guestDecision(e: AnswerEvent): void {
  if (!e.item_uuid) return;
  const before = guest.get(e.item_uuid);
  let status: Status = before ?? 1;
  if (e.game_mode === 'shooter') {
    if (['correct_shot','distractor_hit_ship'].includes(e.event_type)) status = 3;
    if (['correct_collected','distractor_shot'].includes(e.event_type)) {
      // Only a preceding explicit success counts towards a streak.
      status = guestSuccess.has(e.item_uuid) ? 2 : 1;
      guestSuccess.add(e.item_uuid);
    } else if (status === 3) guestSuccess.delete(e.item_uuid);
  }
  guest.set(e.item_uuid, status);
}
const guestSuccess = new Set<string>();

export function guestSnapshot(items: Item[]): Snapshot {
  const rows: Summary[] = [];
  const history: Change[] = [];
  for (const item of items) {
    if (!item.freeTier || item.published === false || !item.chapter) continue;
    const rid = item.roundUuid ?? [item.theme,item.chapter,item.id].join('/');
    const answers = [...item.correct, ...item.distractors];
    const c = empty();
    for (const a of answers) {
      const status = a.uuid && guest.get(a.uuid);
      if (!a.uuid || !status) continue;
      c.seen++;
      if (status === 2) c.secure++;
      if (status === 3) c.practice++;
      history.push([rid,a.uuid,0,status]);
    }
    if (answers.length) rows.push([item.theme,item.chapter,rid,item.level,answers.length,
      c.seen,c.secure,c.practice,item.id,item.base.word || item.id,true]);
  }
  return { rows, history, today: new Date().toISOString().slice(0,10) };
}

export interface Homecoming {
  player?: string; universe: string; theme: string; wholePlanet?: boolean;
  origin?: { left: number; width: number; y: number };
  rounds: { chapter: string; id: string; title: string; correct: number; played: number; fraction: number }[];
}
let last: Homecoming | undefined;
export function rememberFlight(flight: Homecoming | undefined) { last = flight; }
export function takeFlight(player: string | undefined, universe: string, theme: string) {
  const result = last;
  last = undefined;
  if (result?.player === player && result?.universe === universe && result.theme === theme) return result;
}

// Refresh a mounted map if the last batch arrives after leaving the game.
export const progressWrites = new EventTarget();
