import { describe, expect, it } from 'vitest';
import { placeStill, planFlight, wordSpeed, type FlightWord } from './flightPlan';

function seeded(seed: number): () => number {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

describe('flight plan', () => {
  it('makes short words quick, long words slow and hard words slower', () => {
    expect(wordSpeed('Tic')).toBeGreaterThan(wordSpeed('Panikattacke'));
    expect(wordSpeed('Panikattacke')).toBeGreaterThan(wordSpeed('Generalisierte Angststörung'));
    expect(wordSpeed('Tic', 6)).toBeLessThan(wordSpeed('Tic', 1));
  });

  it.each([390, 1280])('never lets a word touch another one at %i pixels', width => {
    const distance = 860;
    const pixelsPerSecond = 120;
    for (let round = 1; round <= 40; round++) {
      const random = seeded(round * 7919);
      const words: FlightWord[] = Array.from({ length: 10 }, (_, i) => {
        const text = 'x'.repeat(3 + Math.floor(random() * 32));
        return { text, level: 1 + Math.floor(random() * 8), spawnTime: i * 0.4, height: i % 5 ? 33 : 45,
          width: Math.min(width - 10, text.length * 9 + 30) };
      });
      const slots = planFlight(words, { width, distance, pixelsPerSecond, random });
      slots.forEach((slot, i) => {
        expect(slot.spawnTime).toBeGreaterThanOrEqual(words[i].spawnTime);
        expect(slot.x - words[i].width / 2).toBeGreaterThanOrEqual(4.99);
        expect(slot.x + words[i].width / 2).toBeLessThanOrEqual(width - 4.99);
      });
      for (let time = 0; time < 40; time += 0.1) {
        const boxes = slots.map((slot, i) => ({ ...words[i], x: slot.x, y: (time - slot.spawnTime) * slot.speed * pixelsPerSecond }))
          .filter(box => box.y >= 0 && box.y <= distance);
        for (const a of boxes) for (const b of boxes) {
          if (a === b || Math.abs(a.x - b.x) >= (a.width + b.width) / 2) continue;
          expect(Math.abs(a.y - b.y)).toBeGreaterThan((a.height + b.height) / 2);
        }
      }
    }
  });

  it('keeps an ordered round in order across lanes and survives a standstill', () => {
    const words = ['ein sehr langer erster Begriff', 'b'].map((text, i) => ({ text, width: 60, height: 33, spawnTime: i * 0.2 }));
    const field = { width: 1280, distance: 800, pixelsPerSecond: 100, ordered: true };
    const [first, second] = planFlight(words, field);
    const arrival = (slot: typeof first) => slot.spawnTime + field.distance / (slot.speed * 100);
    expect(arrival(second)).toBeGreaterThan(arrival(first));
    expect(planFlight(words, { ...field, pixelsPerSecond: 0 }).every(slot => Number.isFinite(slot.spawnTime))).toBe(true);
  });

  it('finds a free spot for a still word', () => {
    const taken = [{ x: 195, y: 100, width: 380, height: 33 }];
    const spot = placeStill({ width: 200, height: 33 }, taken, { width: 390, top: 80, bottom: 500 }, seeded(5));
    expect(Math.abs(spot.y - 100)).toBeGreaterThan(33);
  });
});
