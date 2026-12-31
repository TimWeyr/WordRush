/** Start lane, speed and time of every word in a round. Computed fresh, never read from the content. */

export interface FlightWord {
  text: string;
  level?: number;
  /** Size of the drawn label, which is also the hit zone. */
  width: number;
  height: number;
  /** Earliest start in seconds. */
  spawnTime: number;
}

export interface FlightSlot {
  x: number;
  speed: number;
  spawnTime: number;
}

export interface FlightField {
  width: number;
  /** Way from the first to the last visible point. */
  distance: number;
  /** Pixels per second for a word of speed 1. */
  pixelsPerSecond: number;
  /** No word of an ordered round may pass another one, not even in a different lane. */
  ordered?: boolean;
  random?: () => number;
}

const LANES = 12;
const EDGE = 5;
const SIDE_GAP = 8;
const ROW_GAP = 6;

/** Short words are quick and long words are slow. A higher level slows any word down further. */
export function wordSpeed(text: string, level = 1): number {
  const byLength = Math.max(0.9, Math.min(1.12, 1.15 - text.length * 0.0095));
  const steps = Math.max(1, Math.min(10, level)) - 1;
  return byLength * (1 - 0.025 * steps);
}

/** Expects the words in start order and keeps it. No word reaches another one that is in its way. */
export function planFlight(words: readonly FlightWord[], field: FlightField): FlightSlot[] {
  const random = field.random ?? Math.random;
  const placed: (FlightSlot & { word: FlightWord })[] = [];
  let earliest = 0;
  for (const word of words) {
    const speed = wordSpeed(word.text, word.level);
    const half = Math.min(word.width / 2 + EDGE, field.width / 2);
    const room = field.width - 2 * half;
    const first = Math.floor(random() * LANES);
    let best: FlightSlot | undefined;
    for (let i = 0; i < LANES; i++) {
      const lane = (first + i * 5) % LANES;
      const x = half + room * (lane + random()) / LANES;
      let spawnTime = Math.max(earliest, word.spawnTime);
      for (const ahead of placed) {
        const inWay = Math.abs(ahead.x - x) < (ahead.word.width + word.width) / 2 + SIDE_GAP;
        if (inWay || field.ordered) {
          spawnTime = Math.max(spawnTime, clearStart(ahead, speed, (ahead.word.height + word.height) / 2 + ROW_GAP, field));
        }
      }
      if (!best || spawnTime < best.spawnTime - 0.02) best = { x, speed, spawnTime };
    }
    if (!best) continue;
    earliest = best.spawnTime;
    placed.push({ ...best, word });
  }
  return placed.map(({ x, speed, spawnTime }) => ({ x, speed, spawnTime }));
}

/** Earliest start that keeps the gap at the top and still at the bottom. Both words move at a constant speed. */
function clearStart(ahead: FlightSlot, speed: number, gap: number, field: FlightField): number {
  const aheadPace = ahead.speed * field.pixelsPerSecond;
  const pace = speed * field.pixelsPerSecond;
  // A word that stands still never clears the way.
  if (aheadPace <= 0 || pace <= 0) return ahead.spawnTime;
  return Math.max(
    ahead.spawnTime + gap / aheadPace,
    ahead.spawnTime + field.distance / aheadPace - (field.distance - gap) / pace,
  );
}

/** Zen words stand still. Take the spot that covers the least of the words already there. */
export function placeStill(
  size: { width: number; height: number },
  taken: readonly { x: number; y: number; width: number; height: number }[],
  area: { width: number; top: number; bottom: number },
  random: () => number = Math.random,
): { x: number; y: number } {
  const half = Math.min(size.width / 2 + EDGE, area.width / 2);
  let best = { x: area.width / 2, y: area.top };
  let least = Infinity;
  for (let i = 0; i < 40 && least > 0; i++) {
    const x = half + random() * (area.width - 2 * half);
    const y = area.top + random() * (area.bottom - area.top);
    const covered = taken.reduce((sum, box) => sum
      + Math.max(0, (box.width + size.width) / 2 + SIDE_GAP - Math.abs(box.x - x))
      * Math.max(0, (box.height + size.height) / 2 + ROW_GAP - Math.abs(box.y - y)), 0);
    if (covered < least) {
      least = covered;
      best = { x, y };
    }
  }
  return best;
}
