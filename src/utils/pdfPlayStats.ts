export interface PlayEventRow {
  itemId: string;
  chapterId: string;
  word: string;
  eventType: string;
  reactionTime: number | null;
  timestamp: string;
}

export interface PlayTally {
  events: number;
  collected: number;
  missed: number;
  wrongShots: number;
  distractorsStopped: number;
  distractorsThrough: number;
  bestReaction: number | null;
}

export interface TimeBucket {
  label: string;
  collected: number;
  missed: number;
}

export interface OutcomeBar {
  label: string;
  count: number;
}

const MONTHS = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];

export function emptyTally(): PlayTally {
  return {
    events: 0,
    collected: 0,
    missed: 0,
    wrongShots: 0,
    distractorsStopped: 0,
    distractorsThrough: 0,
    bestReaction: null,
  };
}

export function tallyEvents(events: readonly PlayEventRow[]): PlayTally {
  const tally = emptyTally();
  for (const event of events) addEvent(tally, event);
  return tally;
}

export function playedRounds(events: readonly PlayEventRow[]): number {
  const ids = new Set<string>();
  for (const event of events) {
    if (event.itemId) ids.add(event.itemId);
  }
  return ids.size;
}

function addEvent(tally: PlayTally, event: PlayEventRow): void {
  tally.events += 1;
  switch (event.eventType) {
    case 'correct_collected':
      tally.collected += 1;
      if (event.reactionTime !== null && event.reactionTime > 0) {
        tally.bestReaction = tally.bestReaction === null
          ? event.reactionTime
          : Math.min(tally.bestReaction, event.reactionTime);
      }
      break;
    case 'correct_reached_base':
      tally.missed += 1;
      break;
    case 'correct_shot':
      tally.wrongShots += 1;
      break;
    case 'distractor_shot':
      tally.distractorsStopped += 1;
      break;
    case 'distractor_hit_ship':
    case 'distractor_hit_base':
    case 'distractor_reached_base':
      tally.distractorsThrough += 1;
      break;
    default:
      break;
  }
}

export function formatPlayLine(tally: PlayTally): string | null {
  if (tally.events === 0) return null;
  const parts: string[] = [];
  if (tally.collected > 0) parts.push(`${tally.collected} gesammelt`);
  if (tally.missed > 0) parts.push(`${tally.missed} verpasst`);
  if (tally.wrongShots > 0) parts.push(`${tally.wrongShots} daneben`);
  if (parts.length === 0 && tally.distractorsStopped > 0) parts.push(`${tally.distractorsStopped} Ablenker gestoppt`);
  if (tally.bestReaction !== null) parts.push(`${formatSeconds(tally.bestReaction)} s`);
  return parts.length > 0 ? parts.join('  ·  ') : null;
}

export function formatOverview(tally: PlayTally, rounds: number): string | null {
  if (tally.events === 0) return null;
  const parts = [`${tally.events} Züge`, `${rounds} Runden`];
  if (tally.collected > 0) parts.push(`${tally.collected} gesammelt`);
  if (tally.missed > 0) parts.push(`${tally.missed} verpasst`);
  if (tally.wrongShots > 0) parts.push(`${tally.wrongShots} daneben`);
  if (tally.bestReaction !== null) parts.push(`beste Reaktion ${formatSeconds(tally.bestReaction)} s`);
  return parts.join('  ·  ');
}

export function outcomeBars(tally: PlayTally): OutcomeBar[] {
  if (tally.events < 8) return [];
  const bars = [
    { label: 'Gesammelt', count: tally.collected },
    { label: 'Verpasst', count: tally.missed },
    { label: 'Daneben', count: tally.wrongShots },
    { label: 'Ablenker gestoppt', count: tally.distractorsStopped },
    { label: 'Ablenker durch', count: tally.distractorsThrough },
  ].filter(bar => bar.count > 0);
  return bars.length >= 2 ? bars : [];
}

export function timeBuckets(events: readonly PlayEventRow[]): TimeBucket[] {
  const dated = events.filter(event => !Number.isNaN(Date.parse(event.timestamp)));
  if (dated.length < 12) return [];
  const days = new Set(dated.map(event => dayKey(event.timestamp)));
  if (days.size < 2) return [];
  const stamps = dated.map(event => Date.parse(event.timestamp));
  const spanDays = (Math.max(...stamps) - Math.min(...stamps)) / 86_400_000;
  const grouped = new Map<string, TimeBucket>();
  for (const event of dated) {
    const key = spanDays <= 21 ? dayKey(event.timestamp) : weekKey(event.timestamp);
    const bucket = grouped.get(key) ?? { label: shortDate(key), collected: 0, missed: 0 };
    if (event.eventType === 'correct_collected') bucket.collected += 1;
    if (event.eventType === 'correct_reached_base') bucket.missed += 1;
    grouped.set(key, bucket);
  }
  const buckets = [...grouped.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, bucket]) => bucket);
  return buckets.length >= 2 ? buckets.slice(-8) : [];
}

function formatSeconds(value: number): string {
  return value.toFixed(1).replace('.', ',');
}

function dayKey(timestamp: string): string {
  const date = new Date(timestamp);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function weekKey(timestamp: string): string {
  const date = new Date(timestamp);
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  day.setDate(day.getDate() - ((day.getDay() + 6) % 7));
  const month = String(day.getMonth() + 1).padStart(2, '0');
  const dateNumber = String(day.getDate()).padStart(2, '0');
  return `${day.getFullYear()}-${month}-${dateNumber}`;
}

function shortDate(key: string): string {
  const [, month, day] = key.split('-').map(Number);
  return `${day}. ${MONTHS[(month || 1) - 1]}`;
}
