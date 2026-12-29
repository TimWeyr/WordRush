export interface Merits {
  /** Finished missions of the day. */
  daily: number;
  /** Beaten bosses, one per planet. */
  bosses: number;
}
export interface Part {
  id: string;
  name: string;
  need: Partial<Merits>;
}
export interface LaserPart extends Part { color: string }

/** Looks only. No ship flies faster and no laser hits harder. */
export const SHIPS: readonly Part[] = [
  { id: 'default', name: 'Pionier', need: {} },
  { id: 'animal', name: 'Dschungel', need: { daily: 1 } },
  { id: 'daily', name: 'Kurier', need: { daily: 3 } },
  { id: 'medical', name: 'Sanitäter', need: { daily: 7 } },
  { id: 'meme', name: 'Neon', need: { daily: 14 } },
  { id: 'history', name: 'Bronze', need: { bosses: 1 } },
  { id: 'fussball', name: 'Phantom', need: { bosses: 3 } },
  { id: 'foerderung', name: 'Nova', need: { bosses: 8 } },
];
export const LASERS: readonly LaserPart[] = [
  { id: 'mint', name: 'Mint', color: '#63f9d1', need: {} },
  { id: 'gold', name: 'Gold', color: '#ffcd73', need: { daily: 2 } },
  { id: 'violet', name: 'Violett', color: '#b48cff', need: { daily: 5 } },
  { id: 'rose', name: 'Rosa', color: '#ff8fc7', need: { bosses: 2 } },
];

export const isUnlocked = ({ need }: Part, merits: Merits): boolean =>
  merits.daily >= (need.daily ?? 0) && merits.bosses >= (need.bosses ?? 0);

export function needText({ need }: Part, merits: Merits): string {
  return need.bosses ? `Endgegner ${merits.bosses} von ${need.bosses}` : `Tagesmission ${merits.daily} von ${need.daily ?? 0}`;
}

/** Names what the last success opened, for the result screen. */
export function newParts(before: Merits, after: Merits): string[] {
  const opened = (part: Part) => !isUnlocked(part, before) && isUnlocked(part, after);
  return [...SHIPS.filter(opened).map(part => `Raumschiff ${part.name}`),
    ...LASERS.filter(opened).map(part => `Laser ${part.name}`)];
}

export const shipPath = (id: string): string => `/assets/ships/${id}_ship.svg`;
