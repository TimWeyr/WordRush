// The URL is the screen. A round's score, lasers and objects are not in the link:
// leaving the game URL ends the session, and opening it again starts the round fresh.

import type { GameMode } from '@/types/game.types';
import type { GameplayPreset } from '@/types/progress.types';

export type MissionKind = 'boss' | 'daily';
const KINDS: readonly string[] = ['boss', 'daily'] satisfies MissionKind[];
const isKind = (value: string | null): value is MissionKind => value !== null && KINDS.includes(value);

export type PlayScreen = 'universe' | 'planet' | 'game';

export interface PlayRequest {
  chapterIds: string[];
  index: number;
  itemId?: string;
  single?: boolean;
  level?: number;
  /** A training mission: exactly these rounds, in this order. */
  rounds?: string[];
  /** What the rounds are for. Plain training when missing. */
  kind?: MissionKind;
  loadAll: boolean;
}

export interface UniverseFilter {
  key: 'universes' | 'universeIds';
  ids: string;
}

export interface PlayLocation {
  universeFilter?: UniverseFilter;
  universeId?: string;
  themeId?: string;
  mode?: GameMode;
  preset?: GameplayPreset;
  play?: PlayRequest;
}

const PRESETS: readonly GameplayPreset[] = ['zen', 'easy', 'medium', 'hard', 'custom'];

export function screenOf(location: PlayLocation): PlayScreen {
  if (location.play && location.universeId && location.themeId) return 'game';
  if (location.universeId && location.themeId) return 'planet';
  return 'universe';
}

/**
 * A different screen, or a different round, writes a history entry.
 * A correction of the same link — mode, preset, the open world, a bad index — replaces it.
 */
export function historyMode(current: PlayLocation, next: PlayLocation): 'push' | 'replace' {
  if (screenOf(current) !== screenOf(next)) return 'push';
  if (screenOf(current) !== 'game' || !current.play || !next.play) return 'replace';
  if (sameRound(current.play, next.play) || isIndexClamp(current.play, next.play)) return 'replace';
  return 'push';
}

export function parsePlayLocation(search: string): PlayLocation {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const location: PlayLocation = {};

  const universeIds = params.get('universeIds');
  const universes = params.get('universes');
  if (universeIds) location.universeFilter = { key: 'universeIds', ids: universeIds };
  else if (universes) location.universeFilter = { key: 'universes', ids: universes };

  const universeId = params.get('universe')?.trim();
  const themeId = params.get('theme')?.trim();
  if (universeId) location.universeId = universeId;
  if (themeId) location.themeId = themeId;

  const mode = params.get('mode');
  if (mode === 'lernmodus' || mode === 'shooter' || mode === 'duell') location.mode = mode;

  const preset = params.get('preset');
  if (preset && isPreset(preset)) location.preset = preset;

  const chapterIds = params.getAll('chapter').map(id => id.trim()).filter(id => id.length > 0);
  if (chapterIds.length > 0 && location.universeId && location.themeId) {
    const index = readIndex(params.get('index'));
    const itemId = params.get('item')?.trim();
    const level = readLevel(params.get('level'));
    const kind = params.get('kind');
    const rounds = params.getAll('round').map(id => id.trim()).filter(id => id.length > 0);
    location.play = {
      chapterIds,
      index,
      loadAll: params.get('all') === '1' || rounds.length > 0,
      ...(rounds.length ? { rounds } : {}),
      ...(rounds.length && isKind(kind) ? { kind } : {}),
      ...(itemId ? { itemId } : {}),
      ...(itemId && params.get('single') === '1' ? { single: true } : {}),
      ...(level !== undefined ? { level } : {}),
    };
  }

  return location;
}

export function buildPlaySearch(location: PlayLocation): string {
  const params = new URLSearchParams();
  if (location.universeFilter && location.universeFilter.ids.length > 0) {
    params.set(location.universeFilter.key, location.universeFilter.ids);
  }
  if (location.universeId) params.set('universe', location.universeId);
  if (location.themeId) params.set('theme', location.themeId);
  if (location.mode) params.set('mode', location.mode);
  if (location.preset) params.set('preset', location.preset);

  const play = location.play;
  if (play && location.universeId && location.themeId) {
    for (const chapterId of play.chapterIds) {
      if (chapterId.trim().length > 0) params.append('chapter', chapterId);
    }
    if (play.index > 0) params.set('index', String(play.index));
    if (play.itemId) params.set('item', play.itemId);
    if (play.itemId && play.single) params.set('single', '1');
    if (play.level !== undefined) params.set('level', String(play.level));
    if (play.loadAll) params.set('all', '1');
    for (const id of play.rounds ?? []) params.append('round', id);
    if (play.rounds?.length && play.kind) params.set('kind', play.kind);
  }

  return params.toString();
}

function sameRound(current: PlayRequest, next: PlayRequest): boolean {
  return current.chapterIds.join('\n') === next.chapterIds.join('\n')
    && current.index === next.index
    && current.itemId === next.itemId
    && current.single === next.single
    && current.level === next.level
    && current.rounds?.join('\n') === next.rounds?.join('\n')
    && current.kind === next.kind
    && current.loadAll === next.loadAll;
}

function isIndexClamp(current: PlayRequest, next: PlayRequest): boolean {
  const last = current.chapterIds.length - 1;
  return current.chapterIds.join('\n') === next.chapterIds.join('\n')
    && current.itemId === next.itemId
    && current.single === next.single
    && current.level === next.level
    && current.loadAll === next.loadAll
    && current.index > last
    && next.index === last;
}

function isPreset(value: string): value is GameplayPreset {
  return (PRESETS as readonly string[]).includes(value);
}

function readIndex(value: string | null): number {
  if (!value) return 0;
  const index = Number(value);
  if (!Number.isInteger(index) || index < 0) return 0;
  return index;
}

function readLevel(value: string | null): number | undefined {
  if (!value) return undefined;
  const level = Number(value);
  if (!Number.isInteger(level) || level < 0) return undefined;
  return level;
}

// Only include recognised game parameters when returning from sign-in.
export function gameLoginUrl() {
  const search = buildPlaySearch(parsePlayLocation(window.location.search));
  return search ? '/login?redirect=' + encodeURIComponent('/?' + search) : '/login';
}
