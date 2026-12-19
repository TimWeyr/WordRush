import { describe, expect, it } from 'vitest';
import { makeNotice, plainContext, SLOW_MS, wordSpeed } from './flightFeedback';
import { resolveGameplaySettings } from '@/config/gameplayPresets';
import type { ContextEventData } from '@/types/game.types';

const data: ContextEventData = {
  type: 'correct_shot', word: 'fork', context: 'Die Gabel zum Essen.',
  pointsChange: -100, position: {x: 100, y: 120},
};
const action = { event: 'correct_shot' as const, word: 'fork', base: 'Gabel', round: 0, points: -100 };

describe('flight feedback', () => {
  it('uses the original base, visible text and answer difficulty within a short window', () => {
    const short = makeNotice(data, action);
    expect(short.hint).toBe('Gabel → fork');
    expect(short.error).toBe(true);
    expect(short.durationMs).toBeGreaterThanOrEqual(1050);
    expect(makeNotice(data, {...action, level: 8}).durationMs).toBeGreaterThan(short.durationMs);
    expect(makeNotice({...data, context: 'X'.repeat(1000)}, action).durationMs).toBe(short.durationMs);
    const long = makeNotice({...data, word: 'A'.repeat(100)}, {...action, level: 10});
    expect(long.durationMs).toBeGreaterThan(short.durationMs);
    expect(long.durationMs).toBeLessThanOrEqual(2350);
  });

  it('prioritises a redirect and offers short context on successes', () => {
    const hint = makeNotice({...data, type: 'distractor_collision', word: 'pork'},
      {...action, redirect: '{**Schweinefleisch**}'});
    expect(hint.hint).toBe('pork → Schweinefleisch');
    const ok = makeNotice({...data, type: 'correct_collected'}, action);
    expect(ok.error).toBe(false);
    expect(ok.hint).toBe(data.context);
    expect(plainContext('(**ADHS**)[Kurzform]*+ {**Text**}')).toBe('ADHS (Kurzform) · Text');
  });

  it('returns to real time before the shortest banner expires', () => {
    expect(wordSpeed(0)).toBe(1);
    expect(wordSpeed(105)).toBeCloseTo(0.32);
    expect(wordSpeed(530)).toBeGreaterThan(wordSpeed(105));
    expect(wordSpeed(SLOW_MS)).toBe(1);
    expect(wordSpeed(Infinity)).toBe(1);
    expect(SLOW_MS).toBeLessThan(1050);
  });

  it('keeps older switches and slider zeros and defaults to slow motion', () => {
    expect(resolveGameplaySettings({showFeedback: false, objectSpeed: 0})).toMatchObject({
      feedbackMode: 'slow', objectSpeed: 0, showFeedback: false,
    });
    expect(resolveGameplaySettings({feedbackMode: 'flow'}).feedbackMode).toBe('flow');
  });
});
