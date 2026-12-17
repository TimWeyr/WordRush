import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ThemeRow, UniverseRow } from '@/types/database.types';

const loadUniverseRowResult = vi.fn();
const loadThemeRowsResult = vi.fn();
const loadChapterRowsResult = vi.fn();

vi.mock('@/infra/utils/SupabaseLoader', () => ({
  supabaseLoader: {
    loadUniverseRowResult: (...args: unknown[]) => loadUniverseRowResult(...args),
    loadThemeRowsResult: (...args: unknown[]) => loadThemeRowsResult(...args),
    loadChapterRowsResult: (...args: unknown[]) => loadChapterRowsResult(...args),
  },
}));

const { jsonLoader } = await import('@/infra/utils/JSONLoader');

function universeRow(id: string): UniverseRow {
  return {
    available: true,
    background_gradient: null,
    color_accent: null,
    color_primary: null,
    created_at: null,
    description: null,
    icon: null,
    id,
    language: null,
    laser_color: null,
    meta: null,
    music: null,
    name: id,
    particle_effect: null,
    ship_skin: null,
    updated_at: null,
    uuid: '00000000-0000-4000-8000-0000000000aa',
  };
}

function themeRow(): ThemeRow {
  return {
    background_gradient: null,
    color_accent: null,
    color_primary: null,
    created_at: null,
    description: null,
    icon: null,
    id: 'theme',
    laser_color: null,
    music: null,
    name: 'Theme',
    obsoloete_uuid: null,
    particle_effect: null,
    universe_uuid: '00000000-0000-4000-8000-0000000000aa',
    updated_at: null,
    uuid: '00000000-0000-4000-8000-0000000000bb',
  };
}

describe('loadGalaxyView', () => {
  beforeEach(() => {
    loadUniverseRowResult.mockReset();
    loadThemeRowsResult.mockReset();
    loadChapterRowsResult.mockReset();
  });

  it('does not cache a failed chapter load, then caches the next success', async () => {
    loadUniverseRowResult.mockResolvedValue({ ok: true, data: universeRow('retry-world') });
    loadThemeRowsResult.mockResolvedValue({ ok: true, data: [themeRow()] });
    loadChapterRowsResult.mockResolvedValueOnce({ ok: false, error: 'connection reset' });

    const failed = await jsonLoader.loadGalaxyView('retry-world');
    expect(failed).toEqual({ ok: false, error: 'connection reset' });

    loadChapterRowsResult.mockResolvedValue({ ok: true, data: [] });
    const recovered = await jsonLoader.loadGalaxyView('retry-world');
    expect(recovered.ok).toBe(true);
    if (!recovered.ok || !recovered.data.universe) throw new Error('expected themes');
    expect(recovered.data.themes).toHaveLength(1);
    expect(loadChapterRowsResult).toHaveBeenCalledTimes(2);

    await jsonLoader.loadGalaxyView('retry-world');
    expect(loadChapterRowsResult).toHaveBeenCalledTimes(2);
  });

  it('caches an empty theme list as a successful load', async () => {
    loadUniverseRowResult.mockResolvedValue({ ok: true, data: universeRow('empty-world') });
    loadThemeRowsResult.mockResolvedValue({ ok: true, data: [] });

    const first = await jsonLoader.loadGalaxyView('empty-world');
    expect(first).toMatchObject({ ok: true, data: { themes: [] } });

    await jsonLoader.loadGalaxyView('empty-world');
    expect(loadThemeRowsResult).toHaveBeenCalledTimes(1);
    expect(loadChapterRowsResult).not.toHaveBeenCalled();
  });
});
