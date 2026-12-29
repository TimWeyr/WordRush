import { beforeEach, describe, expect, it, vi } from 'vitest';
import { saveFlightRecord } from '@/infra/providers/flightRecords';
import { flightOutcome } from './flightOutcome';
import type { FlightAction } from './ShooterEngine';

const act = (round: number, event: FlightAction['event']): FlightAction => ({ round, event, base: '', word: '', points: 0 });
const flight = (right: number, wrong: number) => [
  ...Array.from({ length: right }, (_, i) => act(i, 'correct_collected')),
  ...Array.from({ length: wrong }, (_, i) => act(right + i, 'correct_shot'))];

describe('flight outcome', () => {
  it.each([[5, 0, 3], [4, 1, 2], [1, 1, 1], [1, 2, 0], [0, 0, 0]])('gives %i right and %i wrong %i stars', (right, wrong, stars) => {
    expect(flightOutcome(flight(right, wrong), true)).toMatchObject({ stars, perfect: right, repeat: wrong });
  });

  it('gives no stars for an aborted flight and ignores the order bonus', () => {
    expect(flightOutcome(flight(3, 0), false).stars).toBe(0);
    expect(flightOutcome([act(0, 'correct_collected'), act(0, 'order')], true)).toMatchObject({ stars: 3, perfect: 1 });
  });
});

describe('flight records', () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
    return () => vi.unstubAllGlobals();
  });

  it('needs an earlier flight to celebrate and keeps selections apart', () => {
    expect(saveFlightRecord(['u', 'm'], 100)).toMatchObject({ best: 100, beaten: false, previous: undefined });
    expect(saveFlightRecord(['u', 'm'], 100).beaten).toBe(false);
    expect(saveFlightRecord(['u', 'm'], 150)).toMatchObject({ best: 150, beaten: true, previous: 100 });
    expect(saveFlightRecord(['u', 'm'], 90)).toMatchObject({ best: 150, beaten: false });
    expect(saveFlightRecord(['u', undefined], 10).previous).toBeUndefined();
  });

  it('survives broken storage', () => {
    store.set('wf_flight_records', '{oops');
    expect(saveFlightRecord(['u'], 5).best).toBe(5);
  });
});
