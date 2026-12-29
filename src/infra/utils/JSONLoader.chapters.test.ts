import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RoundWithItems } from '@/infra/utils/SupabaseLoader';

const loadRoundsWithItems = vi.fn();
const loadUniverseRowResult = vi.fn();

vi.mock('@/infra/utils/SupabaseLoader', () => ({
  supabaseLoader: {
    loadRoundsWithItems: (...args: unknown[]) => loadRoundsWithItems(...args),
    loadUniverseRowResult: (...args: unknown[]) => loadUniverseRowResult(...args),
    loadThemeRowsResult: async () => ({ ok: true, data: [{ id: 't', uuid: 't-uuid', name: 'T' }] }),
    loadChapterRowsResult: async () => ({ ok: true, data: ['a', 'b', 'empty'].map(id => ({ id, uuid: id + '-uuid', themes_uuid: 't-uuid' })) }),
  },
}));

const { jsonLoader } = await import('@/infra/utils/JSONLoader');

function round(chapter: string, id: string, extra: Partial<RoundWithItems> = {}): RoundWithItems {
  return {
    id, uuid: id, level: 1, published: true, free_tier: false, game: 'sw', chapter_id: chapter,
    chapters: { id: chapter },
    items: [
      { uuid: id + '-base', round_uuid: id, object_type: 'base', word: id },
      { uuid: id + '-correct', round_uuid: id, object_type: 'correct', word: 'ja' },
    ],
    ...extra,
  } as RoundWithItems;
}
const keys = (...chapterIds: string[]) => chapterIds.map(id => ({ id, uuid: id + '-uuid' }));
const refs = ['a', 'b'].map(chapterId => ({ themeId: 't', chapterId }));
const ids = (items: { id: string }[]) => items.map(item => item.id);

describe('chapter loading from Supabase', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_USE_SUPABASE_CONTENT', 'true');
    jsonLoader.clearCache();
    loadRoundsWithItems.mockReset();
    loadUniverseRowResult.mockReset().mockResolvedValue({ ok: true, data: { id: 'u', uuid: 'u-uuid', name: 'U' } });
  });

  it('bundles chapters, keeps their order and caches empty ones', async () => {
    loadRoundsWithItems.mockResolvedValue([round('b', 'b1'), round('a', 'a1'), round('a', 'a2', { game: 's' })]);
    const all = [...refs, { themeId: 't', chapterId: 'empty' }];
    expect(ids(await jsonLoader.loadChapters('u', all))).toEqual(['a1', 'b1']);
    await jsonLoader.loadChapters('u', all);
    await jsonLoader.loadChapter('u', 't', 'empty');
    expect(loadRoundsWithItems.mock.calls).toEqual([[keys('a', 'b', 'empty')]]);
  });

  it('shares a running load and only asks for what is missing', async () => {
    loadRoundsWithItems.mockImplementation(async (wanted: { id: string }[]) => wanted.map(({ id }) => round(id, id + '1')));
    const [one, both] = await Promise.all([jsonLoader.loadChapter('u', 't', 'a'), jsonLoader.loadChapters('u', refs)]);
    expect(ids(one)).toEqual(['a1']);
    expect(ids(both)).toEqual(['a1', 'b1']);
    expect(loadRoundsWithItems.mock.calls).toEqual([[keys('a')], [keys('b')]]);
  });

  it('reports a database error once, does not cache it, and recovers', async () => {
    loadRoundsWithItems.mockRejectedValueOnce(new Error('timeout'));
    await expect(jsonLoader.loadChapters('u', refs)).rejects.toThrow('timeout');
    expect(loadRoundsWithItems).toHaveBeenCalledTimes(1);
    loadRoundsWithItems.mockResolvedValue([round('a', 'a1')]);
    expect(ids(await jsonLoader.loadChapters('u', refs))).toEqual(['a1']);
  });

  it('keeps an editor save when an older load finishes later', async () => {
    let finish!: (rounds: RoundWithItems[]) => void;
    loadRoundsWithItems.mockReturnValue(new Promise(resolve => { finish = resolve; }));
    const old = jsonLoader.loadChapter('u', 't', 'a');
    await vi.waitFor(() => expect(loadRoundsWithItems).toHaveBeenCalled());
    jsonLoader.primeChapterCache('u', 't', 'a', []);
    finish([round('a', 'old')]);
    expect(ids(await old)).toEqual(['old']);
    expect(await jsonLoader.loadChapter('u', 't', 'a')).toEqual([]);
  });

  it('loads the free rounds of a universe once, and again after an edit', async () => {
    loadRoundsWithItems.mockResolvedValue([round('b', 'b1', { free_tier: true })]);
    const [first] = await Promise.all([jsonLoader.loadFreeRounds('u'), jsonLoader.loadFreeRounds('u')]);
    expect(ids(first)).toEqual(['b1']);
    expect(loadRoundsWithItems.mock.calls).toEqual([[keys('a', 'b', 'empty'), true]]);
    jsonLoader.invalidateChapterCache('u', 't', 'a');
    await jsonLoader.loadFreeRounds('u');
    expect(loadRoundsWithItems).toHaveBeenCalledTimes(2);
  });

  it('opens a universe, its theme and the galaxy with one load', async () => {
    await Promise.all([jsonLoader.loadUniverse('u'), jsonLoader.loadTheme('u', 't'), jsonLoader.loadGalaxyView('u')]);
    expect(loadUniverseRowResult).toHaveBeenCalledTimes(1);
    jsonLoader.invalidateThemeCache('u', 't');
    await jsonLoader.loadTheme('u', 't');
    expect(loadUniverseRowResult).toHaveBeenCalledTimes(2);
  });
});
