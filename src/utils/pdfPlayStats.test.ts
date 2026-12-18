import { describe, expect, it } from 'vitest';
import {
  formatOverview,
  formatPlayLine,
  outcomeBars,
  playedRounds,
  tallyEvents,
  timeBuckets,
  type PlayEventRow,
} from '@/utils/pdfPlayStats';

function event(partial: Partial<PlayEventRow>): PlayEventRow {
  return {
    itemId: 'F10_1',
    chapterId: 'f10',
    themeId: 'diag',
    word: 'Tremor',
    eventType: 'correct_collected',
    reactionTime: 0.84,
    timestamp: '2026-12-01T10:00:00.000Z',
    ...partial,
  };
}

describe('pdf play stats', () => {
  it('counts a round without turning telemetry into the line', () => {
    const tally = tallyEvents([
      event({}),
      event({ eventType: 'correct_reached_base', reactionTime: null }),
      event({ eventType: 'correct_shot', reactionTime: 2 }),
      event({ eventType: 'distractor_shot', word: 'Manie' }),
    ]);
    expect(formatPlayLine(tally)).toBe('1 gesammelt  ·  1 verpasst  ·  1 daneben  ·  0,8 s');
    expect(playedRounds([event({ itemId: 'a' }), event({ itemId: 'a' }), event({ itemId: 'b' })])).toBe(2);
  });

  it('counts a shield contact among distractors that got through', () => {
    const tally = tallyEvents([event({ eventType: 'distractor_hit_shield' })]);
    expect(tally.distractorsThrough).toBe(1);
    expect(tally.distractorsStopped).toBe(0);
  });

  it('keeps charts for a full log and for a thin one', () => {
    const sparse = [event({}), event({ eventType: 'correct_reached_base' })];
    expect(outcomeBars(tallyEvents(sparse)).map(bar => bar.label)).toEqual(['Gesammelt', 'Verpasst']);
    expect(timeBuckets(sparse)).toHaveLength(1);

    const played: PlayEventRow[] = [];
    for (let day = 1; day <= 4; day += 1) {
      for (let n = 0; n < 4; n += 1) {
        played.push(event({
          eventType: n % 2 === 0 ? 'correct_collected' : 'correct_reached_base',
          timestamp: `2026-12-${String(day).padStart(2, '0')}T09:00:00.000Z`,
        }));
      }
    }
    const bars = outcomeBars(tallyEvents(played));
    expect(bars.map(bar => bar.label)).toEqual(['Gesammelt', 'Verpasst']);
    const buckets = timeBuckets(played);
    expect(buckets.length).toBeGreaterThanOrEqual(2);
    expect(buckets[0]?.collected).toBeGreaterThan(0);
    expect(formatOverview(tallyEvents(played), playedRounds(played))).toContain('Züge');
  });
});
