import { forWordEditor, forWordGame } from '@/core/wordFocus';
import { useState, useMemo, useEffect, useEffectEvent, useRef, useCallback, type CSSProperties } from 'react';
import { useEditorMobile } from '@/hooks/useEditorMobile';
import { useNavigate, useParams } from 'react-router-dom';
import { EditorHeader } from './EditorHeader';
import { EditorSidebar } from './EditorSidebar';
import { TableView } from './TableView';
import { DetailView } from './DetailView';
import { ValidationPanel } from './ValidationPanel';
import { MetadataEditor } from './MetadataEditor';
import { CommandPalette, type PaletteCommand } from './CommandPalette';
import { ChapterFilmstrip } from './ChapterFilmstrip';
import { PlayDock } from './PlayDock';
import { useToast } from '../Toast/ToastContainer';
import { jsonLoader } from '@/infra/utils/JSONLoader';
import { jsonWriter } from '@/infra/utils/JSONWriter';
import type { Universe, Theme, Item, ChapterConfig } from '@/types/content.types';
import { setByPath } from './setByPath';
import { roleColors } from './colorStudio';
import { validateItems } from './editorValidation';
import { safeGetStorage, safeSetStorage } from './editorStorage';
import {
  UniverseOverviewTable,
  ThemeOverviewTable,
  ChapterOverviewTable,
  type ThemeRoundCount,
} from './HierarchyOverviewTable';
import './Editor.css';

function dirtyItemIds(baseline: Map<string, Item>, current: readonly Item[]): Item[] {
  return current.filter(item => baseline.get(item.id) !== item);
}

async function saveItems(items: readonly Item[], fallbackChapterId: string): Promise<string[]> {
  const errors: string[] = [];
  let cursor = 0;
  const workers = Array.from({ length: Math.min(4, items.length) }, async () => {
    while (cursor < items.length) {
      const item = items[cursor];
      cursor += 1;
      const chapterId = item.chapter || fallbackChapterId;
      const result = await jsonWriter.saveItem('', '', chapterId, item);
      if (!result.success) errors.push(`${item.id}: ${result.error || 'Unbekannter Fehler'}`);
    }
  });
  await Promise.all(workers);
  return errors;
}

function playSearch(universeId: string, themeId: string, chapterId: string, itemId?: string): string {
  const params = new URLSearchParams();
  params.set('universe', universeId);
  params.set('theme', themeId);
  params.append('chapter', chapterId);
  if (itemId) params.set('item', itemId);
  params.set('editorDock', '1');
  return `/?${params.toString()}`;
}

function EditorLayoutContent() {
  const navigate = useNavigate();
  const { universe: universeParam, theme: themeParam, chapter: chapterParam, itemId } = useParams();
  const { showToast, showConfirm } = useToast();

  const [universes, setUniverses] = useState<Universe[]>([]);
  const [universeThemes, setUniverseThemes] = useState<Theme[]>([]);
  const [loadingUniverseThemes, setLoadingUniverseThemes] = useState(false);
  const [themeRoundCounts, setThemeRoundCounts] = useState<Record<string, ThemeRoundCount>>({});
  const [loadingThemeRoundCounts, setLoadingThemeRoundCounts] = useState(false);
  const [overviewThemeItems, setOverviewThemeItems] = useState<Item[]>([]);
  const [loadingOverviewThemeItems, setLoadingOverviewThemeItems] = useState(false);
  const [requestedCreate, setRequestedCreate] = useState<'universe' | 'theme' | 'chapter' | null>(null);
  const [selectedUniverse, setSelectedUniverse] = useState<Universe | null>(null);
  const [selectedTheme, setSelectedTheme] = useState<Theme | null>(null);
  const [selectedChapter, setSelectedChapter] = useState<string>('');
  const [items, setItems] = useState<Item[]>([]);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingProgress, setLoadingProgress] = useState<{ current: number; total: number; message: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [dirtyIds, setDirtyIds] = useState<Set<string>>(() => new Set());
  const [loadRevision, setLoadRevision] = useState(0);
  const [savedRevision, setSavedRevision] = useState(0);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [playUrl, setPlayUrl] = useState<string | null>(null);
  const [playReloadKey, setPlayReloadKey] = useState(0);
  const [hitFlash, setHitFlash] = useState<{ word: string; kind: 'correct' | 'distractor' } | null>(null);
  const [pickedHit, setPickedHit] = useState<{ word: string; kind: 'correct' | 'distractor' } | null>(null);
  const [colorSuit, setColorSuit] = useState<'author' | 'play'>(() =>
    safeGetStorage('editorColorSuit') === 'play' ? 'play' : 'author'
  );
  const baselineRef = useRef<Map<string, Item>>(new Map());
  const draftSink = useRef<Item[]>([]);
  const savingRef = useRef(false);
  const chapterLoadSeqRef = useRef(0);

  const isEditorMobile = useEditorMobile();
  // Collapsed by default on desktop too so authors immediately see TableView/DetailView
  const [metadataEditorOpen, setMetadataEditorOpen] = useState(false);
  const [validationOpen, setValidationOpen] = useState(false);

  const syncDirtyState = useCallback((source: readonly Item[]) => {
    const dirty = dirtyItemIds(baselineRef.current, source);
    setHasUnsavedChanges(dirty.length > 0);
    setDirtyIds(new Set(dirty.map(item => item.id)));
  }, []);

  const validationSummary = useMemo(() => {
    if (!selectedChapter || items.length === 0) return { errors: 0, warnings: 0 };
    const { errorCount, warningCount } = validateItems(items);
    return { errors: errorCount, warnings: warningCount };
  }, [selectedChapter, items]);

  /** Mobile: hide header + sidebar while scrolling down in the main editor for more vertical space */
  const editorContentRef = useRef<HTMLDivElement>(null);
  const lastContentScrollTop = useRef(0);
  const [editorScrollChromeHidden, setEditorScrollChromeHidden] = useState(false);

  const handleEditorContentScroll = useCallback(() => {
    if (!isEditorMobile) return;
    const el = editorContentRef.current;
    if (!el) return;
    const st = el.scrollTop;
    const prev = lastContentScrollTop.current;
    const delta = st - prev;
    lastContentScrollTop.current = st;

    if (st <= 12) {
      setEditorScrollChromeHidden(false);
      return;
    }
    if (delta > 5 && st > 48) {
      setEditorScrollChromeHidden(true);
    } else if (delta < -5) {
      setEditorScrollChromeHidden(false);
    }
  }, [isEditorMobile]);

  useEffect(() => {
    if (!isEditorMobile) {
      setEditorScrollChromeHidden(false);
    }
  }, [isEditorMobile]);

  // View mode: 'table' or 'detail'
  const [viewMode, setViewMode] = useState<'table' | 'detail'>(itemId ? 'detail' : 'table');

  useEffect(() => {
    setEditorScrollChromeHidden(false);
    requestAnimationFrame(() => {
      lastContentScrollTop.current = editorContentRef.current?.scrollTop ?? 0;
    });
  }, [itemId, viewMode, selectedChapter, selectedUniverse?.id, selectedTheme?.id]);

  // Load universes on mount
  useEffect(() => {
    loadUniverses();
  }, []);

  // Load full Theme objects (names, icons, colors, chapters) for the active Universe via 1 cached batch query
  useEffect(() => {
    if (!selectedUniverse?.id) {
      setUniverseThemes([]);
      setThemeRoundCounts({});
      return;
    }
    let cancelled = false;
    setLoadingUniverseThemes(true);
    void jsonLoader
      .loadGalaxyView(selectedUniverse.id)
      .then((view) => {
        if (cancelled) return;
        setUniverseThemes(view.ok ? view.data.themes : []);
      })
      .catch((error) => {
        console.error('Failed to load galaxy view for editor:', error);
        if (!cancelled) setUniverseThemes([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingUniverseThemes(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedUniverse?.id, selectedTheme]);

  // Background-load per-theme round counts when viewing the Themes overview table (1 bundled batch query)
  useEffect(() => {
    if (!selectedUniverse?.id || selectedTheme || universeThemes.length === 0) return;
    let cancelled = false;
    const refs = universeThemes.flatMap((t) =>
      Object.keys(t.chapters).map((chapterId) => ({ themeId: t.id, chapterId })),
    );
    if (refs.length === 0) {
      setThemeRoundCounts({});
      return;
    }
    setLoadingThemeRoundCounts(true);
    void jsonLoader
      .loadChapters(selectedUniverse.id, refs)
      .then((allItems) => {
        if (cancelled) return;
        const counts: Record<string, ThemeRoundCount> = {};
        for (const t of universeThemes) {
          counts[t.id] = { total: 0, published: 0 };
        }
        for (const item of allItems) {
          const entry = counts[item.theme] ?? { total: 0, published: 0 };
          entry.total += 1;
          if (item.published !== false) entry.published += 1;
          counts[item.theme] = entry;
        }
        setThemeRoundCounts(counts);
      })
      .catch((error) => {
        console.error('Failed to load theme round counts:', error);
      })
      .finally(() => {
        if (!cancelled) setLoadingThemeRoundCounts(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedUniverse?.id, selectedTheme, universeThemes]);

  // Load all chapters of the active Theme (1 bundled cached query) when showing the Chapters overview table
  useEffect(() => {
    if (!selectedUniverse?.id || !selectedTheme || selectedChapter || items.length > 0) {
      setOverviewThemeItems([]);
      return;
    }
    const chapterIds = Object.keys(selectedTheme.chapters);
    if (chapterIds.length === 0) {
      setOverviewThemeItems([]);
      return;
    }
    let cancelled = false;
    setLoadingOverviewThemeItems(true);
    void jsonLoader
      .loadAllThemeItems(selectedUniverse.id, selectedTheme.id, chapterIds)
      .then((loaded) => {
        if (!cancelled) setOverviewThemeItems(loaded);
      })
      .catch((error) => {
        console.error('Failed to load chapter stats for theme overview:', error);
        if (!cancelled) setOverviewThemeItems([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingOverviewThemeItems(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedUniverse?.id, selectedTheme, selectedChapter, items.length]);

  // Set selected item when itemId param changes
  useEffect(() => {
    if (itemId) {
      setSelectedItemId(itemId);
      setViewMode('detail');
    }
  }, [itemId]);

  // AutoSave removed - all changes are saved explicitly to Supabase via jsonWriter
  // No LocalStorage drafts needed anymore

  const loadUniverses = async () => {
    setLoading(true);
    try {
      const loadedUniverses = await jsonLoader.loadUniverses();
      setUniverses(loadedUniverses);
    } catch (error) {
      console.error('Failed to load universes:', error);
    } finally {
      setLoading(false);
    }
  };

  const loadChapterData = useCallback(async (universeId: string, themeId: string, chapterId: string) => {
    const seq = ++chapterLoadSeqRef.current;
    setLoading(true);
    setLoadingProgress({ current: 0, total: 0, message: 'Loading chapter data...' });
    try {
      const universe = await jsonLoader.loadUniverse(universeId);
      if (seq !== chapterLoadSeqRef.current) return;
      if (!universe) throw new Error(`Universe ${universeId} not found`);
      setSelectedUniverse(universe);

      const theme = await jsonLoader.loadTheme(universeId, themeId);
      if (seq !== chapterLoadSeqRef.current) return;
      if (!theme) throw new Error(`Theme ${themeId} not found`);
      setSelectedTheme(theme);
      setSelectedChapter(chapterId);

      const loadedItems = (await jsonLoader.loadChapter(universeId, themeId, chapterId, false)).map(forWordEditor);
      if (seq !== chapterLoadSeqRef.current) return;
      baselineRef.current = new Map(loadedItems.map(item => [item.id, item]));
      draftSink.current = loadedItems;
      setItems(loadedItems);
      setHasUnsavedChanges(false);
      setLoadRevision(revision => revision + 1);
    } catch (error) {
      if (seq !== chapterLoadSeqRef.current) return;
      console.error('Failed to load chapter data:', error);
      showToast(`Failed to load chapter: ${error instanceof Error ? error.message : 'Unknown error'}`, 'error');
    } finally {
      if (seq === chapterLoadSeqRef.current) {
        setLoading(false);
      }
    }
  }, [showToast]);

  // Load data when params change
  useEffect(() => {
    if (universeParam && themeParam && chapterParam) {
      void loadChapterData(universeParam, themeParam, chapterParam);
      return;
    }
    chapterLoadSeqRef.current += 1;
    if (!universeParam) {
      setSelectedUniverse(null);
      setSelectedTheme(null);
      setSelectedChapter('');
      setSelectedItemId(null);
      setViewMode('table');
      baselineRef.current = new Map();
      draftSink.current = [];
      setItems([]);
      setHasUnsavedChanges(false);
      setLoadRevision(revision => revision + 1);
      return;
    }
    let cancelled = false;
    void (async () => {
      const universe = await jsonLoader.loadUniverse(universeParam);
      if (cancelled || !universe) return;
      setSelectedUniverse(universe);
      if (!themeParam) {
        setSelectedTheme(null);
        setSelectedChapter('');
        setSelectedItemId(null);
        setViewMode('table');
        baselineRef.current = new Map();
        draftSink.current = [];
        setItems([]);
        setHasUnsavedChanges(false);
        return;
      }
      const theme = await jsonLoader.loadTheme(universeParam, themeParam);
      if (cancelled || !theme) return;
      setSelectedTheme(theme);
      setSelectedChapter('');
      setSelectedItemId(null);
      setViewMode('table');
      baselineRef.current = new Map();
      draftSink.current = [];
      setItems([]);
      setHasUnsavedChanges(false);
    })().catch(error => {
      console.error('Failed to load universe:', error);
      if (!cancelled) showToast('Die Welt konnte nicht geladen werden', 'error');
    });
    return () => {
      cancelled = true;
    };
  }, [universeParam, themeParam, chapterParam, loadChapterData, showToast]);

  const confirmIfUnsaved = (action: () => void) => {
    if (!hasUnsavedChanges) {
      action();
      return;
    }
    showConfirm(
      'Es gibt ungespeicherte Änderungen. Wirklich wechseln und Änderungen verwerfen?',
      action,
      'Verwerfen',
      'Abbrechen'
    );
  };

  const handleUniverseChange = async (universeId: string) => {
    const universe = universes.find(u => u.id === universeId);
    if (!universe) return;
    confirmIfUnsaved(() => {
      console.log('🌍 [EditorLayout] Universe changed to:', universeId);
      setSelectedUniverse(universe);
      setSelectedTheme(null);
      setSelectedChapter('');
      setSelectedItemId(null);
      setViewMode('table');
      baselineRef.current = new Map();
      draftSink.current = [];
      setItems([]);
      setHasUnsavedChanges(false);
      navigate(`/editor/${universe.id}`);
      showToast(`Selected universe: ${universe.name}`, 'info', 2000);
    });
  };

  const handleThemeChange = async (themeId: string) => {
    if (!selectedUniverse) return;
    confirmIfUnsaved(() => {
      void (async () => {
        try {
          setLoading(true);
          const theme = await jsonLoader.loadTheme(selectedUniverse.id, themeId);
          if (theme) {
            console.log('🎨 [EditorLayout] Theme changed to:', themeId);
            setSelectedTheme(theme);
            setSelectedChapter('');
            setSelectedItemId(null);
            setViewMode('table');
            baselineRef.current = new Map();
            draftSink.current = [];
            setItems([]);
            setHasUnsavedChanges(false);
            showToast(`Selected theme: ${theme.name}`, 'info', 2000);
            navigate(`/editor/${selectedUniverse.id}/${themeId}`);
          }
        } catch (error) {
          console.error('Failed to load theme:', error);
          showToast('Failed to load theme', 'error');
          setItems([]);
        } finally {
          setLoading(false);
        }
      })();
    });
  };

  const handleChapterChange = async (chapterId: string) => {
    if (!selectedUniverse || !selectedTheme) return;
    if (chapterId === selectedChapter) return;
    confirmIfUnsaved(() => {
      console.log('📚 [EditorLayout] Chapter changed to:', chapterId);
      setSelectedChapter(chapterId);
      setSelectedItemId(null);
      setViewMode('table');
      navigate(`/editor/${selectedUniverse.id}/${selectedTheme.id}/${chapterId}`);
    });
  };

  const handleItemSelect = (itemId: string) => {
    setSelectedItemId(itemId);
    setViewMode('detail');
    // When "auto-load all theme items" is active, selectedChapter is '' but the item
    // knows its own chapter. Use item.chapter as fallback so the URL stays valid and
    // the detail view gets the correct chapterId for saving.
    const effectiveChapter = selectedChapter
      || items.find(i => i.id === itemId)?.chapter
      || '';
    if (effectiveChapter && effectiveChapter !== selectedChapter) {
      setSelectedChapter(effectiveChapter);
    }
    navigate(`/editor/${selectedUniverse?.id}/${selectedTheme?.id}/${effectiveChapter}/${itemId}`);
  };

  const handleBackToTable = () => {
    setSelectedItemId(null);
    setViewMode('table');
    navigate(`/editor/${selectedUniverse?.id}/${selectedTheme?.id}/${selectedChapter}`);
  };

  const handleCreateUniverse = async (universeData: Universe) => {
    try {
      console.log('🌌 Creating new universe:', universeData);
      const result = await jsonWriter.createUniverse(universeData);
      if (result.success) {
        showToast(
          `✅ Universe "${universeData.name}" created successfully!\n` +
          `⚠️ Note: New universes are automatically loaded from the database. No code changes needed!`,
          'success',
          5000
        );
        await loadUniverses(); // Reload universes
        // Find and select the newly created universe
        const updatedUniverses = await jsonLoader.loadUniverses();
        const newUniverse = updatedUniverses.find(u => u.id === universeData.id);
        if (newUniverse) {
          setSelectedUniverse(newUniverse);
          handleUniverseChange(universeData.id); // Auto-select new universe
        }
      } else {
        throw new Error(result.error || 'Failed to create universe');
      }
    } catch (error) {
      console.error('❌ Failed to create universe:', error);
      showToast(`Failed to create universe: ${error instanceof Error ? error.message : 'Unknown error'}`, 'error');
    }
  };

  const handleCreateTheme = async (themeData: Theme) => {
    if (!selectedUniverse) {
      showToast('Please select a universe first!', 'error');
      return;
    }
    
    try {
      console.log('🪐 Creating new theme:', themeData);
      const result = await jsonWriter.createTheme(selectedUniverse.id, themeData);
      if (result.success) {
        showToast(`✅ Theme "${themeData.name}" created successfully!`, 'success');
        
        // Invalidate cache for this universe to force reload with new theme
        jsonLoader.invalidateUniverseCache(selectedUniverse.id);
        
        // Reload universes list first
        await loadUniverses();
        
        // Reload the selected universe to get the new theme in the themes array
        const updatedUniverse = await jsonLoader.loadUniverse(selectedUniverse.id);
        if (updatedUniverse) {
          console.log('✅ Updated universe themes:', updatedUniverse.themes);
          setSelectedUniverse(updatedUniverse);
          
          // Verify the new theme is in the universe's themes array
          if (updatedUniverse.themes.includes(themeData.id)) {
            // Wait a bit to ensure state is updated, then load and select the theme
            await new Promise(resolve => setTimeout(resolve, 100));
            
            // Load the theme object and set it
            const newTheme = await jsonLoader.loadTheme(selectedUniverse.id, themeData.id);
            if (newTheme) {
              setSelectedTheme(newTheme);
              showToast(`✅ Theme "${themeData.name}" selected!`, 'success', 2000);
              navigate(`/editor/${selectedUniverse.id}/${themeData.id}`);
            } else {
              // Fallback: use handleThemeChange
              handleThemeChange(themeData.id);
            }
          } else {
            console.warn('⚠️ New theme not found in universe themes array:', {
              themeId: themeData.id,
              availableThemes: updatedUniverse.themes
            });
            handleThemeChange(themeData.id);
          }
        } else {
          throw new Error('Failed to reload universe after theme creation');
        }
      } else {
        throw new Error(result.error || 'Failed to create theme');
      }
    } catch (error) {
      console.error('❌ Failed to create theme:', error);
      showToast(`Failed to create theme: ${error instanceof Error ? error.message : 'Unknown error'}`, 'error');
    }
  };

  const handleCreateChapter = async (chapterData: ChapterConfig & { id: string }) => {
    if (!selectedUniverse || !selectedTheme) {
      showToast('Please select a universe and theme first!', 'error');
      return;
    }
    
    try {
      console.log('🌙 Creating new chapter:', chapterData);
      const result = await jsonWriter.createChapter(selectedUniverse.id, selectedTheme.id, chapterData);
      if (result.success) {
        showToast(`✅ Chapter "${chapterData.title}" created successfully!`, 'success');
        
        // Invalidate cache for this theme to force reload with new chapter
        jsonLoader.invalidateThemeCache(selectedUniverse.id, selectedTheme.id);
        
        // Reload theme to get updated chapters
        const updatedTheme = await jsonLoader.loadTheme(selectedUniverse.id, selectedTheme.id);
        if (updatedTheme) {
          console.log('✅ Updated theme chapters:', Object.keys(updatedTheme.chapters));
          setSelectedTheme(updatedTheme);
          
          // Verify the new chapter is in the theme's chapters map
          if (updatedTheme.chapters[chapterData.id]) {
            // Wait a bit to ensure state is updated
            await new Promise(resolve => setTimeout(resolve, 100));
            
            // Auto-select new chapter after theme is updated
            setSelectedChapter(chapterData.id);
            handleChapterChange(chapterData.id);
          } else {
            console.warn('⚠️ New chapter not found in theme chapters map:', {
              chapterId: chapterData.id,
              availableChapters: Object.keys(updatedTheme.chapters)
            });
            // Fallback: just set the chapter ID
            setSelectedChapter(chapterData.id);
            handleChapterChange(chapterData.id);
          }
        } else {
          throw new Error('Failed to reload theme after chapter creation');
        }
      } else {
        throw new Error(result.error || 'Failed to create chapter');
      }
    } catch (error) {
      console.error('❌ Failed to create chapter:', error);
      showToast(`Failed to create chapter: ${error instanceof Error ? error.message : 'Unknown error'}`, 'error');
    }
  };

  const handleSave = async () => {
    if (savingRef.current || !selectedUniverse || !selectedTheme) return;
    const source = viewMode === 'table'
      ? (draftSink.current.length > 0 ? draftSink.current : items)
      : items;
    const chapterId = selectedChapter || source.find(item => item.chapter)?.chapter || '';
    if (!chapterId && viewMode === 'detail') return;

    savingRef.current = true;
    setSaving(true);
    try {
      if (viewMode === 'detail' && selectedItemId) {
        const currentItem = source.find(item => item.id === selectedItemId);
        if (!currentItem) {
          showToast('Item nicht gefunden', 'error');
          return;
        }
        const itemChapter = currentItem.chapter || chapterId;
        const result = await jsonWriter.saveItem(selectedUniverse.id, selectedTheme.id, itemChapter, currentItem);
        if (result.success) {
          baselineRef.current.set(currentItem.id, currentItem);
          jsonLoader.invalidateChapterCache(selectedUniverse.id, selectedTheme.id, itemChapter);
          const chapterItems = source.filter(item => (item.chapter || chapterId) === itemChapter);
          if (chapterItems.length > 0) {
            jsonLoader.primeChapterCache(selectedUniverse.id, selectedTheme.id, itemChapter, chapterItems.map(forWordGame));
          }
          setHasUnsavedChanges(dirtyItemIds(baselineRef.current, source).length > 0);
          setDirtyIds(new Set(dirtyItemIds(baselineRef.current, source).map(i => i.id)));
          setSavedRevision(revision => revision + 1);
          showToast(`Item ${currentItem.id} gespeichert`, 'success');
        } else {
          showToast(`Speichern fehlgeschlagen: ${result.error || 'Unbekannter Fehler'}`, 'error');
        }
        return;
      }

      const dirty = dirtyItemIds(baselineRef.current, source);
      if (dirty.length === 0) {
        setHasUnsavedChanges(false);
        showToast('Keine geänderten Runden', 'info', 1600);
        return;
      }
      const errors = await saveItems(dirty, chapterId);
      if (errors.length === 0) {
        for (const item of dirty) baselineRef.current.set(item.id, item);
        const chapters = new Set(dirty.map(item => item.chapter || chapterId));
        for (const id of chapters) {
          jsonLoader.invalidateChapterCache(selectedUniverse.id, selectedTheme.id, id);
          const chapterItems = source.filter(item => (item.chapter || chapterId) === id);
          if (chapterItems.length > 0) {
            jsonLoader.primeChapterCache(selectedUniverse.id, selectedTheme.id, id, chapterItems.map(forWordGame));
          }
        }
        setItems(source.slice());
        setHasUnsavedChanges(false);
        setDirtyIds(new Set());
        setSavedRevision(revision => revision + 1);
        showToast(`${dirty.length} ${dirty.length === 1 ? 'Runde' : 'Runden'} gespeichert`, 'success');
      } else {
        const failed = new Set(errors.map(error => error.split(':')[0]));
        for (const item of dirty) {
          if (!failed.has(item.id)) baselineRef.current.set(item.id, item);
        }
        setHasUnsavedChanges(true);
        showToast(`Gespeichert ${dirty.length - errors.length}/${dirty.length}. ${errors.length} fehlgeschlagen.`, 'warning');
      }
    } catch (error) {
      console.error('Failed to save:', error);
      showToast(`Speichern fehlgeschlagen: ${error instanceof Error ? error.message : 'Unbekannter Fehler'}`, 'error');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const saveFromKeyboard = useEffectEvent(handleSave);

  const handleDiscard = () => {
    if (!selectedUniverse || !selectedTheme || !selectedChapter) return;

    showConfirm(
      'Alle ungespeicherten Änderungen in diesem Kapitel verwerfen?',
      () => {
        loadChapterData(selectedUniverse.id, selectedTheme.id, selectedChapter);
        setDirtyIds(new Set());
        showToast('Änderungen verworfen – aus Datenbank neu geladen', 'info');
      },
      'Verwerfen',
      'Abbrechen'
    );
  };

  const handleItemsChange = (updatedItems: Item[]) => {
    draftSink.current = updatedItems;
    setItems(updatedItems);
    syncDirtyState(updatedItems);
  };

  const openPlay = (targetItemId?: string) => {
    if (!selectedUniverse || !selectedTheme || !selectedChapter) return;
    const nextUrl = playSearch(selectedUniverse.id, selectedTheme.id, selectedChapter, targetItemId);
    if (hasUnsavedChanges) {
      showConfirm(
        'Es gibt ungespeicherte Änderungen. Die Vorschau lädt immer den gespeicherten Datenbank-Stand. Jetzt speichern und Vorschau starten?',
        () => {
          void (async () => {
            await handleSave();
            setPlayUrl(nextUrl);
            setPlayReloadKey(key => key + 1);
          })();
        },
        'Speichern & Spielen',
        'Abbrechen',
      );
      return;
    }
    setPlayUrl(nextUrl);
    setPlayReloadKey(key => key + 1);
  };

  const handlePlayChapter = () => openPlay();
  const handlePlayItem = () => {
    if (selectedItemId) openPlay(selectedItemId);
  };

  useEffect(() => {
    const onLeave = (event: BeforeUnloadEvent) => {
      if (!hasUnsavedChanges) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onLeave);
    return () => window.removeEventListener('beforeunload', onLeave);
  }, [hasUnsavedChanges]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void saveFromKeyboard();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen(open => !open);
        return;
      }
      if (event.key === 'Escape') setPlayUrl(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as { source?: string; type?: string; kind?: string; word?: string } | null;
      if (!data || data.source !== 'wordrush' || data.type !== 'hit') return;
      const kind: 'correct' | 'distractor' = data.kind === 'distractor' ? 'distractor' : 'correct';
      const pick = { word: data.word || '', kind };
      setHitFlash(pick);
      if (pick.word) setPickedHit(pick);
      window.setTimeout(() => setHitFlash(current => (current?.word === pick.word ? null : current)), 700);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  const paletteCommands: PaletteCommand[] = !paletteOpen ? [] : [
    { id: 'save', label: 'Speichern', hint: 'Strg+S', run: handleSave },
    { id: 'discard', label: 'Änderungen verwerfen', run: handleDiscard },
    { id: 'play-chapter', label: 'Kapitel spielen', run: handlePlayChapter },
    {
      id: 'recolor-roles',
      label: 'Farben: Correct auf Accent, Distraktoren daneben',
      run: () => {
        if (!selectedTheme) return;
        const roles = roleColors(selectedTheme.colorPrimary, selectedTheme.colorAccent);
        handleItemsChange(items.map(item => ({
          ...item,
          base: { ...item.base, visual: { ...item.base.visual, color: roles.base } },
          correct: item.correct.map(entry => ({ ...entry, visual: { ...entry.visual, color: roles.correct } })),
          distractors: item.distractors.map(entry => ({ ...entry, visual: { ...entry.visual, color: roles.distractor } })),
        })));
      },
    },
    ...(selectedItemId ? [{ id: 'play-item', label: `Runde spielen · ${selectedItemId}`, run: handlePlayItem }] : []),
    {
      id: 'parser',
      label: 'Text-Parser öffnen',
      run: () => window.dispatchEvent(new CustomEvent('editor-open-parser')),
    },
    ...universes.map(universe => ({
      id: `universe:${universe.id}`,
      label: universe.name || universe.id,
      hint: 'Universum',
      run: () => { void handleUniverseChange(universe.id); },
    })),
    ...(selectedUniverse?.themes ?? []).map(themeId => ({
      id: `theme:${themeId}`,
      label: themeId === selectedTheme?.id ? (selectedTheme.name || themeId) : themeId,
      hint: 'Thema',
      run: () => { void handleThemeChange(themeId); },
    })),
    ...Object.entries(selectedTheme?.chapters ?? {}).map(([chapterId, chapter]) => ({
      id: `chapter:${chapterId}`,
      label: chapter.title || chapterId,
      hint: 'Kapitel',
      run: () => { void handleChapterChange(chapterId); },
    })),
    ...items.map(item => ({
      id: `item:${item.id}`,
      label: `${item.id} · ${item.base.word || 'ohne Wort'}`,
      hint: 'Runde',
      run: () => handleItemSelect(item.id),
    })),
  ];

  if (loading) {
    return (
      <div className="editor-layout">
        <div style={{ 
          flex: 1, 
          display: 'flex', 
          flexDirection: 'column',
          alignItems: 'center', 
          justifyContent: 'center',
          gap: '1.5rem',
          padding: '2rem'
        }}>
          <div style={{ 
            fontSize: '1.2rem',
            color: 'rgba(255, 255, 255, 0.9)',
            fontWeight: 600
          }}>
            {loadingProgress?.message || 'Loading...'}
          </div>
          {loadingProgress && loadingProgress.total > 0 && (
            <>
              <div style={{ 
                width: '400px',
                maxWidth: '80vw',
                height: '8px',
                background: 'rgba(255, 255, 255, 0.1)',
                borderRadius: '4px',
                overflow: 'hidden'
              }}>
                <div style={{
                  width: `${(loadingProgress.current / loadingProgress.total) * 100}%`,
                  height: '100%',
                  background: 'linear-gradient(90deg, #2196F3, #64B5F6)',
                  transition: 'width 0.3s ease',
                  borderRadius: '4px'
                }} />
              </div>
              <div style={{
                fontSize: '0.95rem',
                color: 'rgba(255, 255, 255, 0.7)'
              }}>
                {loadingProgress.current} / {loadingProgress.total} items
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className={`editor-layout editor-layout--${colorSuit}${isEditorMobile && editorScrollChromeHidden ? ' editor-layout--mobile-chrome-hidden' : ''}`}
      style={{
        '--theme-primary': colorSuit === 'play'
          ? (selectedTheme?.colorPrimary || selectedUniverse?.colorPrimary || '#2196F3')
          : '#243044',
        '--theme-accent': colorSuit === 'play'
          ? (selectedTheme?.colorAccent || selectedUniverse?.colorAccent || '#64B5F6')
          : '#3d4f66',
        '--editor-sky-0': colorSuit === 'play'
          ? (selectedTheme?.chapters[selectedChapter]?.backgroundGradient?.[0] || selectedTheme?.backgroundGradient?.[0] || selectedUniverse?.backgroundGradient?.[0] || '#1a237e')
          : '#0e1422',
        '--editor-sky-1': colorSuit === 'play'
          ? (selectedTheme?.chapters[selectedChapter]?.backgroundGradient?.[1] || selectedTheme?.backgroundGradient?.[1] || selectedUniverse?.backgroundGradient?.[1] || '#0a0e1a')
          : '#0a0e1a',
      } as CSSProperties}
    >
      <div style={{ display: 'flex', flexDirection: 'column', height: '100vh' }}>
        <EditorHeader
          universe={selectedUniverse}
          theme={selectedTheme}
          chapter={selectedChapter}
          chapterColor={selectedTheme?.chapters[selectedChapter]?.backgroundGradient?.[0]}
          hasUnsavedChanges={hasUnsavedChanges}
          saving={saving}
          onSave={handleSave}
          onDiscard={handleDiscard}
          onPlayChapter={handlePlayChapter}
          onPlayItem={viewMode === 'detail' ? handlePlayItem : undefined}
          onBack={() => confirmIfUnsaved(() => navigate('/'))}
          onOpenEditor={() => confirmIfUnsaved(() => navigate('/editor'))}
          onOpenUniverse={() => {
            if (selectedUniverse) confirmIfUnsaved(() => navigate(`/editor/${selectedUniverse.id}`));
          }}
          onOpenTheme={() => {
            if (selectedUniverse && selectedTheme) {
              confirmIfUnsaved(() => navigate(`/editor/${selectedUniverse.id}/${selectedTheme.id}`));
            }
          }}
          onOpenChapter={handleBackToTable}
          onOpenPalette={() => setPaletteOpen(true)}
          validationOpen={validationOpen}
          onToggleValidation={() => setValidationOpen(open => !open)}
          validationSummary={validationSummary}
          colorSuit={colorSuit}
          onColorSuit={(suit) => {
            setColorSuit(suit);
            safeSetStorage('editorColorSuit', suit);
          }}
        />

        <div className="editor-body">
          <EditorSidebar
          universes={universes}
          universeThemes={universeThemes}
          selectedUniverse={selectedUniverse}
          selectedTheme={selectedTheme}
          selectedChapter={selectedChapter}
          items={items}
          onUniverseChange={handleUniverseChange}
          onThemeChange={handleThemeChange}
          onChapterChange={handleChapterChange}
          onSelectChapterInTheme={(themeId, chapterId) => {
            if (!selectedUniverse) return;
            confirmIfUnsaved(() => {
              setSelectedItemId(null);
              setViewMode('table');
              navigate(`/editor/${selectedUniverse.id}/${themeId}/${chapterId}`);
            });
          }}
          onItemSelect={handleItemSelect}
          onJumpToItem={(uId, tId, cId, targetItemId) => {
            confirmIfUnsaved(() => {
              setSelectedChapter(cId);
              setSelectedItemId(targetItemId);
              setViewMode('detail');
              navigate(`/editor/${uId}/${tId}/${cId}/${targetItemId}`);
            });
          }}
          onCreateUniverse={handleCreateUniverse}
          onCreateTheme={handleCreateTheme}
          onCreateChapter={handleCreateChapter}
          requestedCreate={requestedCreate}
          onClearRequestedCreate={() => setRequestedCreate(null)}
          onLoadAllThemeItems={(rows) => {
            const themeItems = rows.map(forWordEditor);
            baselineRef.current = new Map(themeItems.map(item => [item.id, item]));
            draftSink.current = themeItems;
            setItems(themeItems);
            setHasUnsavedChanges(false);
            setDirtyIds(new Set());
            setLoadRevision(revision => revision + 1);
            setSelectedChapter('');
            showToast(`📊 ${themeItems.length} Runden aus dem gesamten Thema geladen`, 'info', 2000);
          }}
        />

        <div className="editor-main">
          <div
            className={`editor-content${validationOpen && selectedChapter && items.length > 0 ? ' editor-content--with-validation' : ''}`}
            ref={editorContentRef}
            onScroll={handleEditorContentScroll}
          >
            {!selectedUniverse ? (
              <UniverseOverviewTable
                universes={universes}
                onSelectUniverse={handleUniverseChange}
                onCreateUniverse={() => setRequestedCreate('universe')}
              />
            ) : (
              <>
                {/* Metadata Editor — einklappbar auf Desktop & Mobil */}
                <button
                  type="button"
                  className="editor-metadata-collapse-toggle"
                  onClick={() => setMetadataEditorOpen((o) => !o)}
                  aria-expanded={metadataEditorOpen}
                >
                  <span className="editor-metadata-collapse-title">⚙️ Metadaten & Farben</span>
                  <span className="editor-metadata-collapse-summary">
                    {[selectedUniverse?.name, selectedTheme?.name || selectedTheme?.id, selectedChapter]
                      .filter(Boolean)
                      .join(' · ') || 'Universum, Thema, Kapitel'}
                  </span>
                  <span className="editor-metadata-collapse-chevron">{metadataEditorOpen ? '▲' : '▼'}</span>
                </button>
                {metadataEditorOpen && (
                <MetadataEditor
                  universe={selectedUniverse}
                  theme={selectedTheme}
                  chapter={selectedChapter}
                  chapterConfig={selectedTheme?.chapters[selectedChapter]}
                  objectColor={(items.find(item => item.id === selectedItemId) || items[0])?.base.visual.color}
                  onSaveUniverse={async (updated) => {
                    console.log('💾 [EditorLayout] Save Universe:', updated);
                    try {
                      setSaving(true);
                      const uuid = await jsonWriter.supabaseLoader.getUniverseUuid(updated.id);
                      if (!uuid) {
                        showToast('❌ Universum-UUID konnte nicht geladen werden', 'error');
                        return;
                      }
                      const result = await jsonWriter.saveUniverse(updated, uuid);
                      if (result.success) {
                        jsonLoader.invalidateUniverseCache(updated.id);
                        setSelectedUniverse(updated);
                        setUniverses(prev => prev.map(u => (u.id === updated.id ? updated : u)));
                        showToast('✅ Universum-Einstellungen gespeichert', 'success');
                      } else {
                        showToast(`❌ Universum konnte nicht gespeichert werden: ${result.error}`, 'error');
                      }
                    } catch (error) {
                      console.error('❌ Error saving universe:', error);
                      showToast('❌ Fehler beim Speichern des Universums', 'error');
                    } finally {
                      setSaving(false);
                    }
                  }}
                  onSaveTheme={async (updated) => {
                    console.log('💾 [EditorLayout] Save Theme:', updated);
                    try {
                      setSaving(true);
                      const uuid = await jsonWriter.supabaseLoader.getThemeUuid(updated.id);
                      if (!uuid) {
                        showToast('❌ Thema-UUID konnte nicht geladen werden', 'error');
                        return;
                      }
                      const result = await jsonWriter.saveTheme(updated, uuid);
                      if (result.success) {
                        if (selectedUniverse) {
                          jsonLoader.invalidateThemeCache(selectedUniverse.id, updated.id);
                        }
                        setSelectedTheme(updated);
                        showToast('✅ Thema-Einstellungen gespeichert', 'success');
                      } else {
                        showToast(`❌ Thema konnte nicht gespeichert werden: ${result.error}`, 'error');
                      }
                    } catch (error) {
                      console.error('❌ Error saving theme:', error);
                      showToast('❌ Fehler beim Speichern des Themas', 'error');
                    } finally {
                      setSaving(false);
                    }
                  }}
                  onSaveChapter={async (chapterId, config) => {
                    console.log('💾 [EditorLayout] Save Chapter:', chapterId, config);
                    try {
                      setSaving(true);
                      const uuid = await jsonWriter.supabaseLoader.getChapterUuid(chapterId);
                      if (!uuid) {
                        showToast('❌ Kapitel-UUID konnte nicht geladen werden', 'error');
                        return;
                      }
                      const result = await jsonWriter.saveChapterMetadata(chapterId, uuid, config);
                      if (result.success) {
                        if (selectedUniverse && selectedTheme) {
                          jsonLoader.invalidateThemeCache(selectedUniverse.id, selectedTheme.id);
                          setSelectedTheme(prev =>
                            prev
                              ? { ...prev, chapters: { ...prev.chapters, [chapterId]: { ...prev.chapters[chapterId], ...config } } }
                              : prev
                          );
                        }
                        showToast('✅ Kapitel-Einstellungen gespeichert', 'success');
                      } else {
                        showToast(`❌ Kapitel konnte nicht gespeichert werden: ${result.error}`, 'error');
                      }
                    } catch (error) {
                      console.error('❌ Error saving chapter:', error);
                      showToast('❌ Fehler beim Speichern des Kapitels', 'error');
                    } finally {
                      setSaving(false);
                    }
                  }}
                />
                )}

                {viewMode === 'detail' && items.length > 0 && (
                  <ChapterFilmstrip
                    items={items}
                    activeId={selectedItemId}
                    accent={selectedTheme?.chapters[selectedChapter]?.backgroundGradient?.[0] || selectedTheme?.colorPrimary || '#4a90e2'}
                    onSelect={handleItemSelect}
                  />
                )}

                {/* Items Editor - Show TableView when chapter is selected OR when items are loaded */}
                {(selectedChapter || items.length > 0) && selectedTheme && selectedUniverse ? (
                  viewMode === 'table' ? (
                    <TableView
                      items={items}
                      dirtyIds={dirtyIds}
                      onItemsChange={handleItemsChange}
                      onEditing={() => setHasUnsavedChanges(true)}
                      onPersisted={item => {
                        baselineRef.current.set(item.id, item);
                        if (selectedUniverse && selectedTheme) {
                          jsonLoader.invalidateChapterCache(selectedUniverse.id, selectedTheme.id, item.chapter || selectedChapter);
                        }
                        const source = draftSink.current.length > 0 ? draftSink.current : items;
                        syncDirtyState(source);
                      }}
                      loadRevision={loadRevision}
                      draftSink={draftSink}
                      onItemSelect={handleItemSelect}
                      chapterId={selectedChapter}
                      themeId={selectedTheme?.id}
                      universeId={selectedUniverse?.id}
                      theme={selectedTheme}
                    />
                  ) : (
                    <DetailView
                      key={selectedItemId ?? 'none'}
                      item={items.find(i => i.id === selectedItemId) || null}
                      allItems={items}
                      onItemChange={(updatedItem) => {
                        const updatedItems = items.map(i => i.id === updatedItem.id ? updatedItem : i);
                        handleItemsChange(updatedItems);
                      }}
                      onPersisted={(savedItem) => {
                        baselineRef.current.set(savedItem.id, savedItem);
                        if (selectedUniverse && selectedTheme) {
                          jsonLoader.invalidateChapterCache(selectedUniverse.id, selectedTheme.id, savedItem.chapter || selectedChapter);
                        }
                        const updatedItems = draftSink.current.map(i => i.id === savedItem.id ? savedItem : i);
                        draftSink.current = updatedItems;
                        setItems(updatedItems);
                        syncDirtyState(updatedItems);
                      }}
                      onBack={handleBackToTable}
                      universeId={selectedUniverse?.id}
                      theme={selectedTheme}
                      chapterId={selectedChapter}
                      universeThemeIds={selectedUniverse.themes}
                      loadRevision={loadRevision}
                      savedRevision={savedRevision}
                      hitFlash={hitFlash}
                    />
                  )
                ) : !selectedTheme ? (
                  <ThemeOverviewTable
                    universe={selectedUniverse}
                    themes={universeThemes}
                    loading={loadingUniverseThemes}
                    roundCountsByTheme={themeRoundCounts}
                    statsLoading={loadingThemeRoundCounts}
                    onSelectTheme={handleThemeChange}
                    onCreateTheme={() => setRequestedCreate('theme')}
                  />
                ) : (
                  <ChapterOverviewTable
                    theme={selectedTheme}
                    chapterItems={overviewThemeItems}
                    loading={loadingOverviewThemeItems}
                    onSelectChapter={handleChapterChange}
                    onCreateChapter={() => setRequestedCreate('chapter')}
                  />
                )}
              </>
            )}
          </div>
        </div>

          {validationOpen && selectedChapter && items.length > 0 && (
            <ValidationPanel
              items={items}
              onJumpToItem={handleItemSelect}
              onClose={() => setValidationOpen(false)}
            />
          )}
        </div>
      </div>
      {paletteOpen ? <CommandPalette commands={paletteCommands} onClose={() => setPaletteOpen(false)} /> : null}
      {playUrl ? (
        <PlayDock
          url={playUrl}
          reloadKey={playReloadKey}
          shifted={validationOpen && Boolean(selectedChapter) && items.length > 0}
          hit={hitFlash}
          onClose={() => setPlayUrl(null)}
          onReload={() => setPlayReloadKey(key => key + 1)}
          onSampleSky={pickedHit ? () => {
            const sky = selectedTheme?.chapters[selectedChapter]?.backgroundGradient?.[0]
              || selectedTheme?.backgroundGradient?.[0]
              || '#1a237e';
            if (viewMode === 'detail') {
              window.dispatchEvent(new CustomEvent('editor-paint-entry', {
                detail: { word: pickedHit.word, kind: pickedHit.kind, color: sky },
              }));
              return;
            }
            handleItemsChange(items.map(item => {
              const entries = pickedHit.kind === 'correct' ? item.correct : item.distractors;
              const index = entries.findIndex(entry => entry.entry.word === pickedHit.word);
              if (index < 0) return item;
              const path = pickedHit.kind === 'correct'
                ? `correct[${index}].visual.color`
                : `distractors[${index}].visual.color`;
              return setByPath(item, path, sky);
            }));
          } : undefined}
        />
      ) : null}
    </div>
  );
}

export function EditorLayout() {
  return <EditorLayoutContent />;
}

