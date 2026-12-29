import { compareRecord, type FlightRecord } from '@/logic/flightOutcome';

const KEY = 'wf_flight_records';

/** Best scores live on this device, one per player, selection and difficulty. */
export function saveFlightRecord(flight: readonly (string | number | undefined)[], score: number): FlightRecord {
  const key = JSON.stringify(flight.map(part => part ?? null));
  let records: Record<string, number> = {};
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    if (saved && typeof saved === 'object' && !Array.isArray(saved)) records = saved as Record<string, number>;
  } catch {
    // Broken or blocked storage only costs the record, never the result screen.
  }
  const previous = typeof records[key] === 'number' ? records[key] : undefined;
  const record = compareRecord(score, previous);
  try {
    if (previous !== record.best) localStorage.setItem(KEY, JSON.stringify({ ...records, [key]: record.best }));
  } catch {
    // See above.
  }
  return record;
}
