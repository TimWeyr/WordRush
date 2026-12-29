import { status, type Mark } from './flightTrack';
import type { FlightAction } from './ShooterEngine';

export interface FlightOutcome {
  stars: 0 | 1 | 2 | 3;
  headline: string;
  /** Rounds without any mistake or miss, and the ones worth repeating. */
  perfect: number;
  repeat: number;
}

/** Stars reward right decisions, not speed. An aborted flight earns none. */
export function flightOutcome(actions: readonly FlightAction[], finished: boolean): FlightOutcome {
  const rounds = new Map<number, Mark[]>();
  for (const { round, event } of actions) {
    const mark = status(event);
    if (mark !== 'bonus') rounds.set(round, [...rounds.get(round) ?? [], mark]);
  }
  const marks = [...rounds.values()].flat();
  const right = marks.filter(mark => mark === 'ok').length;
  const share = marks.length ? right / marks.length : 0;
  const perfect = [...rounds.values()].filter(list => list.every(mark => mark === 'ok')).length;
  const stars = !finished ? 0 : share === 1 ? 3 : share >= 0.8 ? 2 : share >= 0.5 ? 1 : 0;
  const headline = !finished ? 'Beim nächsten Mal klappt es!'
    : ['Dranbleiben lohnt sich!', 'Mission geschafft!', 'Stark geflogen!', 'Mission perfekt abgeschlossen!'][stars];
  return { stars, headline, perfect, repeat: rounds.size - perfect };
}

export interface FlightRecord { best: number; previous?: number; beaten: boolean }

export function compareRecord(score: number, previous?: number): FlightRecord {
  const beaten = previous !== undefined && score > previous;
  return { best: Math.max(score, previous ?? score), previous, beaten };
}
