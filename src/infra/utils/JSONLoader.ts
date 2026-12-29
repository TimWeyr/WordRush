// JSON Content Loader
// Loads Universe, Theme, and Chapter data from content/ folder
// Supports both JSON files and Supabase database (via feature flag)

import type { Universe, Theme, Item } from '@/types/content.types';
import { supabaseLoader, type ChapterKey, type RoundWithItems } from '@/infra/utils/SupabaseLoader';
import { 
  transformRoundsToItems, 
  transformUniverseRow, 
  transformThemeRow, 
  transformChapterRow 
} from '@/infra/utils/DBToItemTransformer';
import type { ChapterConfig } from '@/types/content.types';
import type { LoadResult } from '@/infra/content/loadResult';

export interface ChapterRef { themeId: string; chapterId: string }
type GalaxyView = LoadResult<{ universe: Universe | null; themes: Theme[] }>;

const fromSupabase = () => import.meta.env.VITE_USE_SUPABASE_CONTENT === 'true';

const MAX_CHAPTER_CACHE_ENTRIES = 50;

class JSONLoader {
  private cache: Map<string, any> = new Map();
  // Filled by the galaxy query. Rounds are looked up by chapter UUID.
  private readonly chapterUuids = new Map<string, string>();
  // Requests on their way. An invalidation drops the entry, so a late answer never lands in the cache.
  private readonly galaxyLoads = new Map<string, Promise<GalaxyView>>();
  private readonly chapterLoads = new Map<string, Promise<Map<string, Item[]>>>();

  private setChapterCache(key: string, items: Item[]): void {
    // Refresh LRU order on write
    if (this.cache.has(key)) {
      this.cache.delete(key);
    }
    this.cache.set(key, items);

    let chapterCount = 0;
    for (const k of this.cache.keys()) {
      if (k.startsWith('chapter:')) chapterCount += 1;
    }
    if (chapterCount <= MAX_CHAPTER_CACHE_ENTRIES) return;

    let toEvict = chapterCount - MAX_CHAPTER_CACHE_ENTRIES;
    for (const k of this.cache.keys()) {
      if (!k.startsWith('chapter:')) continue;
      this.cache.delete(k);
      toEvict -= 1;
      if (toEvict <= 0) break;
    }
  }

  private getChapterCache(key: string): Item[] | undefined {
    if (!this.cache.has(key)) return undefined;
    const value = this.cache.get(key) as Item[];
    // Refresh LRU order on read
    this.cache.delete(key);
    this.cache.set(key, value);
    return value;
  }

  // Fix UTF-8 encoding issues (Ã¤ → ä, Ã¶ → ö, Ã¼ → ü, etc.)
  private fixUTF8(obj: any): any {
    if (typeof obj === 'string') {
      return obj
        .replace(/Ã¤/g, 'ä')
        .replace(/Ã¶/g, 'ö')
        .replace(/Ã¼/g, 'ü')
        .replace(/Ã„/g, 'Ä')
        .replace(/Ã–/g, 'Ö')
        .replace(/Ãœ/g, 'Ü')
        .replace(/ÃŸ/g, 'ß')
        .replace(/Ã©/g, 'é')
        .replace(/Ã¨/g, 'è')
        .replace(/Ã /g, 'à')
        .replace(/Ã¡/g, 'á');
    } else if (Array.isArray(obj)) {
      return obj.map(item => this.fixUTF8(item));
    } else if (obj && typeof obj === 'object') {
      const fixed: any = {};
      for (const key in obj) {
        fixed[key] = this.fixUTF8(obj[key]);
      }
      return fixed;
    }
    return obj;
  }

  /**
   * 🚀 OPTIMIZED: Load ONLY universe metadata (for dropdown)
   * No theme data loaded - super fast!
   * Use this for initial dropdown population.
   */
  async loadUniversesList(): Promise<Array<{ id: string; name: string; icon: string; available: boolean }>> {
    if (import.meta.env.VITE_USE_SUPABASE_CONTENT === 'true') {
      console.log('📋 [JSONLoader] Loading universe list (metadata only)...');
      const universeRows = await supabaseLoader.loadUniverses();
      return universeRows.map(row => ({
        id: row.id,
        name: row.name,
        icon: row.icon || '🌌',
        available: row.available ?? true
      }));
    }
    
    // JSON fallback
    console.log('📋 [JSONLoader] Loading universe list from JSON...');
    const universes = await this.loadUniversesFromJSON();
    return universes.map(u => ({
      id: u.id,
      name: u.name,
      icon: u.icon,
      available: u.available
    }));
  }

  // Load all available universes (with theme IDs)
  // NOTE: This loads theme IDs for all universes. Use loadUniversesList() if you only need metadata.
  async loadUniverses(): Promise<Universe[]> {
    // Feature flag check
    if (import.meta.env.VITE_USE_SUPABASE_CONTENT === 'true') {
      console.log('🔄 [JSONLoader] Using Supabase for content loading');
      return await this.loadUniversesFromSupabase();
    }
    
    console.log('📁 [JSONLoader] Using JSON files for content loading');
    return await this.loadUniversesFromJSON();
  }

  // Load universes from JSON files (legacy)
  private async loadUniversesFromJSON(): Promise<Universe[]> {
    const universes: Universe[] = [];
    
    // Try to load common universe files
    let universeIds = ['psychiatrie', 'englisch', 'music', 'fussball', 'mathe', 'spanisch', 'pokemon', 'memes', 'essen', 'tiere', 'filme', 'alltag', 'geschichte', 'stvo', 'checkst_du', 'therapie'];
    
    // Check URL parameters for universe filtering
    // Allows embedding specific universes via URL: ?universes=psychiatrie,englisch
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const urlUniverseIds = params.get('universeIds') || params.get('universes');
      
      if (urlUniverseIds) {
        // Parse comma-separated list and remove array brackets/quotes if present
        const cleaned = urlUniverseIds.replace(/[[\]"']/g, '');
        universeIds = cleaned.split(',').map(id => id.trim()).filter(id => id.length > 0);
      }
    }
    
    for (const id of universeIds) {
      try {
        const universe = await this.loadUniverseFromJSON(id);
        if (universe && universe.available) {
          universes.push(universe);
        }
      } catch (error) {
        console.warn(`Failed to load universe: ${id}`, error);
      }
    }
    
    return universes;
  }

  // Load universes from Supabase
  // 🚀 PERFORMANCE: Uses batch loading for themes (1 query instead of N queries)
  private async loadUniversesFromSupabase(): Promise<Universe[]> {
    try {
      console.time('⏱️ [JSONLoader] Total universe loading time');
      
      // Phase 1: Load all universe basics (1 query)
      console.time('⏱️ Phase 1: Universe basics');
      const universeRows = await supabaseLoader.loadUniverses();
      console.timeEnd('⏱️ Phase 1: Universe basics');
      
      if (universeRows.length === 0) {
        console.log('✅ [JSONLoader] No universes found in database');
        return [];
      }
      
      // Phase 2: Batch load ALL themes for ALL universes (1 query!)
      console.time('⏱️ Phase 2: Batch load themes');
      const universeUuids = universeRows.map(row => row.uuid);
      const themesMap = await supabaseLoader.loadAllThemeIdsBatch(universeUuids);
      console.timeEnd('⏱️ Phase 2: Batch load themes');
      
      // Phase 3: Transform all universes
      console.time('⏱️ Phase 3: Transform data');
      const universes: Universe[] = [];
      for (const row of universeRows) {
        // Get themes from batch result
        const themeIds = themesMap.get(row.uuid) || [];
        
        // Transform
        const universe = transformUniverseRow(row, themeIds);
        universes.push(universe);
      }
      console.timeEnd('⏱️ Phase 3: Transform data');
      
      console.timeEnd('⏱️ [JSONLoader] Total universe loading time');
      console.log(`✅ [JSONLoader] Loaded ${universes.length} universes with ${themesMap.size} theme groups from Supabase (2 queries total!)`);
      
      return universes;
    } catch (error) {
      console.error('❌ [JSONLoader] Failed to load universes from Supabase, falling back to JSON:', error);
      return await this.loadUniversesFromJSON();
    }
  }

  // Load a specific universe
  async loadUniverse(universeId: string): Promise<Universe | null> {
    // Feature flag check
    if (import.meta.env.VITE_USE_SUPABASE_CONTENT === 'true') {
      return await this.loadUniverseFromSupabase(universeId);
    }
    
    return await this.loadUniverseFromJSON(universeId);
  }

  // Load universe from JSON file (legacy)
  private async loadUniverseFromJSON(universeId: string): Promise<Universe | null> {
    const cacheKey = `universe:${universeId}:json`;
    if (this.cache.has(cacheKey)) {
      return this.cache.get(cacheKey);
    }

    try {
      // Force UTF-8 encoding
      const response = await fetch(`/content/themes/universe.${universeId}.json`, {
        headers: { 'Content-Type': 'application/json; charset=utf-8' }
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      
      // Get as text first, then parse
      const text = await response.text();
      const data = JSON.parse(text);
      const universe: Universe = this.fixUTF8(data);
      this.cache.set(cacheKey, universe);
      return universe;
    } catch (error) {
      console.error(`Failed to load universe ${universeId}:`, error);
      return null;
    }
  }

  // Load universe from Supabase. Shares the galaxy query. Throws on a database error.
  private async loadUniverseFromSupabase(universeId: string): Promise<Universe | null> {
    const view = await this.loadGalaxyView(universeId);
    if (!view.ok) throw new Error(view.error);
    return view.data.universe;
  }

  // Load a specific theme
  async loadTheme(universeId: string, themeId: string): Promise<Theme | null> {
    // Feature flag check
    if (import.meta.env.VITE_USE_SUPABASE_CONTENT === 'true') {
      return await this.loadThemeFromSupabase(universeId, themeId);
    }
    
    return await this.loadThemeFromJSON(universeId, themeId);
  }

  // Load theme from JSON file (legacy)
  private async loadThemeFromJSON(universeId: string, themeId: string): Promise<Theme | null> {
    const cacheKey = `theme:${universeId}:${themeId}:json`;
    if (this.cache.has(cacheKey)) {
      return this.cache.get(cacheKey);
    }

    try {
      const response = await fetch(`/content/themes/${universeId}/themes.${themeId}.json`, {
        headers: { 'Content-Type': 'application/json; charset=utf-8' }
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: Theme file not found`);
      }
      
      const text = await response.text();
      
      // Check if response is actually JSON (not HTML error page)
      if (text.trim().startsWith('<!') || text.trim().startsWith('<?')) {
        throw new Error(`Invalid response: received HTML instead of JSON`);
      }
      
      const data = JSON.parse(text);
      const theme: Theme = this.fixUTF8(data);
      this.cache.set(cacheKey, theme);
      return theme;
    } catch (error) {
      console.warn(`Failed to load theme ${themeId} (universe: ${universeId}):`, error instanceof Error ? error.message : error);
      return null;
    }
  }

  /**
   * Galaxy screen load. A failed query is not cached. An empty theme list is.
   * Parallel callers share one load.
   */
  async loadGalaxyView(universeId: string): Promise<GalaxyView> {
    const cached = this.cache.get(`galaxy-view:${universeId}`) as { universe: Universe; themes: Theme[] } | undefined;
    if (cached) return { ok: true, data: cached };
    const running = this.galaxyLoads.get(universeId);
    if (running) return running;

    const load = this.fetchGalaxyView(universeId);
    this.galaxyLoads.set(universeId, load);
    try {
      const view = await load;
      if (this.galaxyLoads.get(universeId) === load && view.ok && view.data.universe) {
        this.cache.set(`galaxy-view:${universeId}`, view.data);
      }
      return view;
    } finally {
      if (this.galaxyLoads.get(universeId) === load) this.galaxyLoads.delete(universeId);
    }
  }

  private async fetchGalaxyView(universeId: string): Promise<GalaxyView> {
    const universeRow = await supabaseLoader.loadUniverseRowResult(universeId);
    if (!universeRow.ok) return universeRow;
    if (!universeRow.data) return { ok: true, data: { universe: null, themes: [] } };

    const themeRows = await supabaseLoader.loadThemeRowsResult(universeRow.data.uuid);
    if (!themeRows.ok) return themeRows;
    if (themeRows.data.length === 0) {
      const universe = transformUniverseRow(universeRow.data, []);
      return { ok: true, data: { universe, themes: [] } };
    }

    const chapterRows = await supabaseLoader.loadChapterRowsResult(themeRows.data.map((row) => row.uuid));
    if (!chapterRows.ok) return chapterRows;

    const chaptersByTheme = new Map<string, typeof chapterRows.data>();
    for (const chapter of chapterRows.data) {
      if (!chapter.themes_uuid) continue;
      const group = chaptersByTheme.get(chapter.themes_uuid) ?? [];
      group.push(chapter);
      chaptersByTheme.set(chapter.themes_uuid, group);
    }

    const themes: Theme[] = themeRows.data.map((themeRow) => {
      const chaptersMap: Record<string, ChapterConfig> = {};
      for (const row of chaptersByTheme.get(themeRow.uuid) ?? []) {
        if (!row.id) continue;
        chaptersMap[row.id] = transformChapterRow(row);
        this.chapterUuids.set(row.id, row.uuid);
      }
      return transformThemeRow(themeRow, chaptersMap);
    });

    const universe = transformUniverseRow(
      universeRow.data,
      themes.map((theme) => theme.id),
    );
    return { ok: true, data: { universe, themes } };
  }

  // Load theme from Supabase. Shares the galaxy query. Throws on a database error.
  private async loadThemeFromSupabase(universeId: string, themeId: string): Promise<Theme | null> {
    const view = await this.loadGalaxyView(universeId);
    if (!view.ok) throw new Error(view.error);
    return view.data.themes.find((theme) => theme.id === themeId) ?? null;
  }

  // Load a chapter (returns array of items)
  // Supports multiple file formats:
  // - chapterId.json (legacy single file)
  // - chapterId.1.json, chapterId.2.json, etc. (level-based files)
  // All files are merged into a single array
  // Supabase mode throws on a database error, so callers can tell "empty" from "failed".
  async loadChapter(universeId: string, themeId: string, chapterId: string, filterPublished: boolean = false): Promise<Item[]> {
    // Feature flag check
    if (import.meta.env.VITE_USE_SUPABASE_CONTENT === 'true') {
      const items = await this.loadChapters(universeId, [{ themeId, chapterId }]);
      return filterPublished ? items.filter(item => item.published !== false) : items;
    }
    
    return await this.loadChapterFromJSON(universeId, themeId, chapterId, filterPublished);
  }

  // Load chapter from JSON files (legacy)
  private async loadChapterFromJSON(universeId: string, themeId: string, chapterId: string, filterPublished: boolean = false): Promise<Item[]> {
    const cacheKey = `chapter:${universeId}:${themeId}:${chapterId}:${filterPublished}:json`;
    if (this.cache.has(cacheKey)) {
      return this.cache.get(cacheKey);
    }

    try {
      const basePath = `/content/themes/${universeId}/${themeId}`;
      const allItems: Item[] = [];
      
      // Try loading main file (legacy format)
      try {
        const mainFile = await this.loadChapterFile(`${basePath}/${chapterId}.json`);
        if (mainFile.length > 0) {
          allItems.push(...mainFile);
          console.log(`📄 Loaded ${mainFile.length} items from ${chapterId}.json`);
        }
      } catch (error) {
        // Main file doesn't exist, that's okay
      }
      
      // Try loading level-based files (chapterId.1.json, chapterId.2.json, etc.)
      // Try up to 10 levels
      for (let level = 1; level <= 10; level++) {
        try {
          const levelFile = await this.loadChapterFile(`${basePath}/${chapterId}.${level}.json`);
          if (levelFile.length > 0) {
            allItems.push(...levelFile);
            console.log(`📄 Loaded ${levelFile.length} items from ${chapterId}.${level}.json`);
          }
        } catch (error) {
          // Level file doesn't exist, stop trying higher levels
          if (level > 1) break; // Only break if we've tried at least one level file
        }
      }
      
      if (allItems.length === 0) {
        throw new Error(`No chapter files found for ${chapterId}`);
      }
      
      // Filter by published status if requested
      let items = allItems;
      if (filterPublished) {
        items = allItems.filter(item => item.published !== false); // Default to true if not specified
      }

      // Filter by game: only include rounds that belong to WordRush ('w' or 'sw')
      const beforeGameFilter = items.length;
      items = items.filter(item => !item.game || item.game.includes('w'));
      const gameFiltered = beforeGameFilter - items.length;
      
      console.log(`✅ Loaded ${items.length} total items from chapter ${chapterId} (${allItems.length - items.length} unpublished filtered out${gameFiltered > 0 ? `, ${gameFiltered} non-WordRush filtered out` : ''})`);
      
      this.setChapterCache(cacheKey, items);
      return items;
    } catch (error) {
      console.error(`Failed to load chapter ${chapterId} (universe: ${universeId}, theme: ${themeId}):`, error instanceof Error ? error.message : error);
      return [];
    }
  }

  /**
   * Load many chapters together, in the given order. Use this instead of a loop over loadChapter:
   * it bundles everything that is not cached yet, and stops at the first database error.
   */
  async loadChapters(universeId: string, refs: ChapterRef[]): Promise<Item[]> {
    if (!fromSupabase()) {
      const all: Item[] = [];
      for (const ref of refs) all.push(...await this.loadChapter(universeId, ref.themeId, ref.chapterId));
      return all;
    }

    const keyOf = (ref: ChapterRef) => `chapter:${universeId}:${ref.themeId}:${ref.chapterId}:false:supabase`;
    const missing = refs.filter(ref => !this.cache.has(keyOf(ref)) && !this.chapterLoads.has(keyOf(ref)));
    if (missing.length > 0) {
      const load = this.fetchChapters(universeId, missing, keyOf);
      for (const ref of missing) this.chapterLoads.set(keyOf(ref), load);
      const settle = (loaded?: Map<string, Item[]>) => {
        for (const key of missing.map(keyOf)) {
          if (this.chapterLoads.get(key) !== load) continue;
          this.chapterLoads.delete(key);
          if (loaded) this.setChapterCache(key, loaded.get(key) ?? []);
        }
      };
      void load.then(settle, () => settle());
    }

    const chapters = await Promise.all(refs.map(async (ref): Promise<Item[]> => {
      const key = keyOf(ref);
      const running = this.chapterLoads.get(key);
      return running ? (await running).get(key) ?? [] : this.getChapterCache(key) ?? [];
    }));
    return chapters.flat();
  }

  private async fetchChapters(universeId: string, refs: ChapterRef[], keyOf: (ref: ChapterRef) => string): Promise<Map<string, Item[]>> {
    const view = await this.loadGalaxyView(universeId);
    if (!view.ok) throw new Error(view.error);
    const rounds = await supabaseLoader.loadRoundsWithItems(this.chapterKeys(refs));
    return new Map(refs.map(ref => [keyOf(ref), this.wordRushItems(
      rounds.filter(round => round.chapters.id === ref.chapterId), ref.themeId)]));
  }

  private chapterKeys(refs: ChapterRef[]): ChapterKey[] {
    return refs.flatMap(({ chapterId: id }) => {
      const uuid = this.chapterUuids.get(id);
      return uuid ? [{ id, uuid }] : [];
    });
  }

  private wordRushItems(rounds: RoundWithItems[], themeId: string): Item[] {
    if (rounds.length === 0) return [];
    return transformRoundsToItems(rounds, rounds.flatMap(round => round.items), themeId)
      .filter(item => !item.game || item.game.includes('w'));
  }

  /** The rounds a guest may play. Enough for the guest progress, without loading the whole universe. */
  async loadFreeRounds(universeId: string): Promise<Item[]> {
    const view = await this.loadGalaxyView(universeId);
    if (!view.ok) throw new Error(view.error);
    const refs = view.data.themes.flatMap(theme =>
      Object.keys(theme.chapters).map(chapterId => ({ themeId: theme.id, chapterId })));
    if (!fromSupabase()) return (await this.loadChapters(universeId, refs)).filter(item => item.freeTier);

    const cacheKey = `free-rounds:${universeId}`;
    const cached = this.cache.get(cacheKey) as Promise<Item[]> | undefined;
    if (cached) return cached;
    const load = supabaseLoader.loadRoundsWithItems(this.chapterKeys(refs), true).then(rounds =>
      refs.flatMap(ref => this.wordRushItems(rounds.filter(round => round.chapters.id === ref.chapterId), ref.themeId)));
    this.cache.set(cacheKey, load);
    load.catch(() => { if (this.cache.get(cacheKey) === load) this.cache.delete(cacheKey); });
    return load;
  }

  // Helper method to load a single chapter file
  private async loadChapterFile(filePath: string): Promise<Item[]> {
    const response = await fetch(filePath, {
      headers: { 'Content-Type': 'application/json; charset=utf-8' }
    });
    
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: File not found`);
    }
    
    const text = await response.text();
    
    // Check if response is actually JSON (not HTML error page)
    if (text.trim().startsWith('<!') || text.trim().startsWith('<?')) {
      throw new Error(`Invalid response: received HTML instead of JSON`);
    }
    
    const data = JSON.parse(text);
    return this.fixUTF8(data);
  }

  // Load ALL items from ALL chapters of a theme (for chaotic planet mode)
  async loadAllThemeItems(universeId: string, themeId: string, chapterIds: string[]): Promise<Item[]> {
    return this.loadChapters(universeId, chapterIds.map(chapterId => ({ themeId, chapterId })));
  }

  invalidateChapterCache(universeId: string, themeId: string, chapterId: string): void {
    for (const published of [true, false]) {
      this.cache.delete(`chapter:${universeId}:${themeId}:${chapterId}:${published}:json`);
      this.cache.delete(`chapter:${universeId}:${themeId}:${chapterId}:${published}:supabase`);
    }
    this.chapterLoads.delete(`chapter:${universeId}:${themeId}:${chapterId}:false:supabase`);
    this.cache.delete(`free-rounds:${universeId}`);
  }

  /** Remember the chapter the editor just saved, so the next open does not refetch it. */
  primeChapterCache(universeId: string, themeId: string, chapterId: string, items: Item[]): void {
    this.invalidateChapterCache(universeId, themeId, chapterId);
    this.setChapterCache(`chapter:${universeId}:${themeId}:${chapterId}:false:${fromSupabase() ? 'supabase' : 'json'}`, items);
  }

  // Clear cache
  clearCache(): void {
    this.cache.clear();
    this.galaxyLoads.clear();
    this.chapterLoads.clear();
  }

  private dropGalaxyView(universeId: string): void {
    this.galaxyLoads.delete(universeId);
    this.cache.delete(`galaxy-view:${universeId}`);
    this.cache.delete(`free-rounds:${universeId}`);
  }

  // Invalidate cache for a specific universe
  invalidateUniverseCache(universeId: string): void {
    this.dropGalaxyView(universeId);
    this.cache.delete(`universe:${universeId}:json`);
    console.log(`🗑️ [JSONLoader] Invalidated cache for universe: ${universeId}`);
  }

  // Invalidate cache for a specific theme
  invalidateThemeCache(universeId: string, themeId: string): void {
    this.dropGalaxyView(universeId);
    this.cache.delete(`theme:${universeId}:${themeId}:json`);
    console.log(`🗑️ [JSONLoader] Invalidated cache for theme: ${universeId}/${themeId}`);
  }
}

// Singleton instance
export const jsonLoader = new JSONLoader();

