import { useState, useMemo, useEffect, useEffectEvent, useRef } from 'react';
import type { Universe, Theme, Item, ChapterConfig } from '@/types/content.types';
import { AddNewDialog } from './AddNewDialog';
import { useToast } from '../Toast/ToastContainer';
import { SearchableDropdown } from './SearchableDropdown';
import { jsonLoader, type ChapterRef } from '@/infra/utils/JSONLoader';
import { useEditorMobile, useEditorMobileSectionInitiallyOpen } from '@/hooks/useEditorMobile';

type SearchScope = 'chapter' | 'theme' | 'universe';

interface EditorSidebarProps {
  universes: Universe[];
  universeThemes?: Theme[];
  selectedUniverse: Universe | null;
  selectedTheme: Theme | null;
  selectedChapter: string;
  items: Item[];
  onUniverseChange: (universeId: string) => void;
  onThemeChange: (themeId: string) => void;
  onChapterChange: (chapterId: string) => void;
  onSelectChapterInTheme?: (themeId: string, chapterId: string) => void;
  onItemSelect: (itemId: string) => void;
  onJumpToItem?: (universeId: string, themeId: string, chapterId: string, itemId: string) => void;
  onCreateUniverse: (data: Universe) => void;
  onCreateTheme: (data: Theme) => void;
  onCreateChapter: (data: ChapterConfig & { id: string }) => void;
  onLoadAllThemeItems?: (themeItems: Item[]) => void; // Callback to load all theme items into TableView
  requestedCreate?: 'universe' | 'theme' | 'chapter' | null;
  onClearRequestedCreate?: () => void;
}

export function EditorSidebar({
  universes,
  universeThemes = [],
  selectedUniverse,
  selectedTheme,
  selectedChapter,
  items,
  onUniverseChange,
  onThemeChange,
  onChapterChange,
  onSelectChapterInTheme,
  onItemSelect,
  onJumpToItem,
  onCreateUniverse,
  onCreateTheme,
  onCreateChapter,
  onLoadAllThemeItems,
  requestedCreate = null,
  onClearRequestedCreate,
}: EditorSidebarProps) {
  const { showToast } = useToast();
  const isMobileNav = useEditorMobile();
  const sectionInitiallyOpen = useEditorMobileSectionInitiallyOpen();
  const [navigationOpen, setNavigationOpen] = useState(sectionInitiallyOpen);
  const [statsOpen, setStatsOpen] = useState(sectionInitiallyOpen);

  useEffect(() => {
    setNavigationOpen(!isMobileNav);
    setStatsOpen(!isMobileNav);
  }, [isMobileNav]);

  const [showAddDialog, setShowAddDialog] = useState<'universe' | 'theme' | 'chapter' | null>(null);
  const [treeFilter, setTreeFilter] = useState('');
  const [expandedThemes, setExpandedThemes] = useState<Set<string>>(() => new Set());

  const activeAddDialog = showAddDialog ?? requestedCreate;
  const closeAddDialog = () => {
    setShowAddDialog(null);
    onClearRequestedCreate?.();
  };

  useEffect(() => {
    if (!selectedTheme?.id) return;
    setExpandedThemes((prev) => {
      if (prev.has(selectedTheme.id)) return prev;
      const next = new Set(prev);
      next.add(selectedTheme.id);
      return next;
    });
  }, [selectedTheme?.id]);

  useEffect(() => {
    setTreeFilter('');
  }, [selectedUniverse?.id]);

  // Default to 'chapter' so selecting a theme does not eagerly fetch every chapter
  const [searchScope, setSearchScope] = useState<SearchScope>('chapter');
  const [remoteScopedItems, setRemoteScopedItems] = useState<Item[]>([]);
  const [loadingItems, setLoadingItems] = useState(false);

  // Auto-load all theme items when checkbox is enabled
  const [autoLoadThemeItems, setAutoLoadThemeItems] = useState(false);
  const prevChapterBeforeAutoLoadRef = useRef<string>('');

  // Get themes from selected universe
  const themes = useMemo(() => {
    return selectedUniverse?.themes || [];
  }, [selectedUniverse]);

  // Get chapters from selected theme
  const chapters = useMemo(() => {
    if (!selectedTheme) return [];
    return Object.keys(selectedTheme.chapters);
  }, [selectedTheme]);

  const chapterScopedItems = useMemo(
    () => items.filter(item => item.chapter && item.theme),
    [items],
  );

  const scopedItems = searchScope === 'chapter' ? chapterScopedItems : remoteScopedItems;

  const notifyThemeItemsLoaded = useEffectEvent((validItems: Item[]) => {
    onLoadAllThemeItems?.(validItems);
    showToast(`✅ ${validItems.length} Runden aus dem Thema geladen`, 'success', 2000);
  });

  // Auto-load theme items when checkbox is enabled and theme changes
  useEffect(() => {
    if (!autoLoadThemeItems || !selectedTheme || !selectedUniverse || !onLoadAllThemeItems) {
      return;
    }

    let cancelled = false;
    setSearchScope('theme');
    setLoadingItems(true);

    void (async () => {
      try {
        const allItems = await jsonLoader.loadAllThemeItems(
          selectedUniverse.id,
          selectedTheme.id,
          Object.keys(selectedTheme.chapters),
        );
        if (cancelled) return;
        const validItems = allItems.filter(item => item.chapter && item.theme);
        setRemoteScopedItems(validItems);
        notifyThemeItemsLoaded(validItems);
      } catch (error) {
        if (cancelled) return;
        console.error('Failed to load all theme items:', error);
        showToast('❌ Themen-Runden konnten nicht geladen werden', 'error', 3000);
      } finally {
        if (!cancelled) setLoadingItems(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [autoLoadThemeItems, selectedTheme, selectedUniverse, onLoadAllThemeItems, showToast]);

  // Load items when search scope is 'theme' or 'universe'
  useEffect(() => {
    if (searchScope === 'chapter') {
      setLoadingItems(false);
      return;
    }
    if (!selectedUniverse || (searchScope === 'theme' && !selectedTheme)) {
      setRemoteScopedItems([]);
      setLoadingItems(false);
      return;
    }
    if (searchScope === 'theme' && autoLoadThemeItems) {
      // Already handled by the autoLoadThemeItems effect above
      return;
    }

    let cancelled = false;
    setLoadingItems(true);

    void (async () => {
      try {
        let allItems: Item[] = [];

        if (searchScope === 'theme' && selectedTheme) {
          allItems = await jsonLoader.loadAllThemeItems(
            selectedUniverse.id,
            selectedTheme.id,
            Object.keys(selectedTheme.chapters),
          );
        } else if (searchScope === 'universe') {
          const refs: ChapterRef[] = [];
          for (const themeId of selectedUniverse.themes) {
            const theme = await jsonLoader.loadTheme(selectedUniverse.id, themeId);
            if (cancelled) return;
            for (const chapterId of Object.keys(theme?.chapters ?? {})) refs.push({ themeId, chapterId });
          }
          allItems = await jsonLoader.loadChapters(selectedUniverse.id, refs);
        }

        if (cancelled) return;

        const validItems = allItems.filter(item => item.chapter && item.theme);
        setRemoteScopedItems(validItems);
      } catch (error) {
        if (cancelled) return;
        console.error('Failed to load scoped items:', error);
        showToast(`❌ Runden konnten nicht geladen werden (${searchScope})`, 'error', 3000);
        setRemoteScopedItems([]);
      } finally {
        if (!cancelled) setLoadingItems(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [searchScope, selectedUniverse, selectedTheme, autoLoadThemeItems, showToast]);

  // Handle item selection with direct URL navigation (no brittle setTimeout chain)
  const handleItemSelect = (compositeKey: string) => {
    const selectedItem = scopedItems.find(
      i => (i.roundUuid || `${i.theme}::${i.chapter}::${i.id}`) === compositeKey || i.id === compositeKey,
    );
    if (!selectedItem) {
      console.warn('⚠️ Item not found:', compositeKey);
      return;
    }

    if (!selectedItem.chapter) {
      showToast(`❌ Runde ${selectedItem.id} hat kein Kapitel`, 'error', 3000);
      return;
    }

    if (!selectedItem.theme) {
      showToast(`❌ Runde ${selectedItem.id} hat kein Thema`, 'error', 3000);
      return;
    }

    const needsThemeChange = selectedTheme?.id !== selectedItem.theme;
    const needsChapterChange = selectedChapter !== selectedItem.chapter;

    if ((needsThemeChange || needsChapterChange) && selectedUniverse && onJumpToItem) {
      onJumpToItem(selectedUniverse.id, selectedItem.theme, selectedItem.chapter, selectedItem.id);
      return;
    }

    if (needsThemeChange) {
      onThemeChange(selectedItem.theme);
    } else if (needsChapterChange) {
      onChapterChange(selectedItem.chapter);
    } else {
      onItemSelect(selectedItem.id);
    }
  };

  // Calculate stats
  const stats = useMemo(() => {
    const totalItems = items.length;
    const publishedItems = items.filter(i => i.published !== false).length;
    const unpublishedItems = totalItems - publishedItems;
    
    const levels = new Set(items.map(i => i.level));
    const levelCount = levels.size;

    return {
      totalItems,
      publishedItems,
      unpublishedItems,
      levelCount,
    };
  }, [items]);

  const navSummary = useMemo(() => {
    const parts: string[] = [];
    if (selectedUniverse) parts.push(selectedUniverse.name || selectedUniverse.id);
    if (selectedTheme) parts.push(selectedTheme.name || selectedTheme.id);
    if (selectedChapter) {
      parts.push(selectedTheme?.chapters[selectedChapter]?.title || selectedChapter);
    }
    return parts.length > 0 ? parts.join(' · ') : 'Zum Öffnen tippen';
  }, [selectedUniverse, selectedTheme, selectedChapter]);

  // Format item label with context
  const formatItemLabel = (item: Item): string => {
    const baseLabel = `${item.id} - ${item.base.word || '(ohne Wort)'}`;
    
    if (searchScope === 'chapter') {
      return baseLabel;
    } else if (searchScope === 'theme') {
      const chapterLabel = item.chapter || '(kein Kapitel)';
      return `${baseLabel} [${chapterLabel}]`;
    } else {
      const themeLabel = item.theme || '(kein Thema)';
      const chapterLabel = item.chapter || '(kein Kapitel)';
      return `${baseLabel} [${themeLabel} / ${chapterLabel}]`;
    }
  };

  const treeNodes = useMemo(() => {
    if (!selectedUniverse) return [];
    const byId = new Map(universeThemes.map((t) => [t.id, t]));
    if (selectedTheme) byId.set(selectedTheme.id, selectedTheme);

    const orderedIds = selectedUniverse.themes.length > 0
      ? selectedUniverse.themes
      : universeThemes.map((t) => t.id);

    const q = treeFilter.trim().toLowerCase();
    return orderedIds
      .map((themeId) => {
        const themeObj = byId.get(themeId);
        const name = themeObj?.name || themeId;
        const color = themeObj?.colorPrimary || selectedUniverse.colorPrimary || '#4a90e2';
        const icon = themeObj?.icon;
        const allChapters = themeObj
          ? Object.entries(themeObj.chapters).map(([id, cfg]) => ({
              id,
              title: cfg.title || id,
              color: cfg.backgroundGradient?.[0] || color,
            }))
          : [];

        if (!q) {
          return { themeId, name, color, icon, chapters: allChapters, forceOpen: false };
        }
        const themeMatches = name.toLowerCase().includes(q) || themeId.toLowerCase().includes(q);
        const matchedChapters = allChapters.filter(
          (c) => c.title.toLowerCase().includes(q) || c.id.toLowerCase().includes(q),
        );
        if (!themeMatches && matchedChapters.length === 0) return null;
        return {
          themeId,
          name,
          color,
          icon,
          chapters: themeMatches ? allChapters : matchedChapters,
          forceOpen: matchedChapters.length > 0,
        };
      })
      .filter((n): n is NonNullable<typeof n> => n !== null);
  }, [selectedUniverse, universeThemes, selectedTheme, treeFilter]);

  const toggleThemeExpanded = (themeId: string) => {
    setExpandedThemes((prev) => {
      const next = new Set(prev);
      if (next.has(themeId)) next.delete(themeId);
      else next.add(themeId);
      return next;
    });
  };

  const navigationBody = (
      <>
        <SearchableDropdown
          value={selectedUniverse?.id || ''}
          options={universes.map((u) => ({ value: u.id, label: u.name }))}
          onChange={(value) => value && onUniverseChange(value)}
          placeholder="Universum wählen..."
          searchPlaceholder="🔍 Universen suchen..."
          label="Universum"
          onAdd={() => setShowAddDialog('universe')}
        />

        {selectedUniverse && (
          <div style={{ marginBottom: '0.9rem' }}>
            <div className="editor-tree-header">
              <span className="editor-sidebar-label" style={{ marginBottom: 0 }}>
                Themen & Kapitel
              </span>
              <button
                type="button"
                className="editor-button small"
                onClick={() => setShowAddDialog('theme')}
                style={{ padding: '0.2rem 0.5rem', fontSize: '0.75rem' }}
                title="Neues Thema anlegen"
                aria-label="Neues Thema anlegen"
              >
                +
              </button>
            </div>

            {themes.length > 4 && (
              <input
                type="text"
                className="editor-tree-filter"
                value={treeFilter}
                onChange={(e) => setTreeFilter(e.target.value)}
                placeholder="🔍 Themen & Kapitel filtern..."
                aria-label="Themen und Kapitel im Baum filtern"
              />
            )}

            <ul className="editor-tree" role="tree" aria-label="Themen und Kapitel">
              {treeNodes.map((node) => {
                const isThemeActive = selectedTheme?.id === node.themeId;
                const isExpanded = node.forceOpen || expandedThemes.has(node.themeId);
                return (
                  <li key={node.themeId} role="treeitem" aria-expanded={isExpanded} aria-selected={isThemeActive && !selectedChapter}>
                    <div className={`editor-tree-theme-row${isThemeActive ? ' editor-tree-theme-row--active' : ''}`}>
                      <button
                        type="button"
                        className="editor-tree-chevron"
                        onClick={() => toggleThemeExpanded(node.themeId)}
                        aria-label={isExpanded ? `${node.name} einklappen` : `${node.name} ausklappen`}
                        title={isExpanded ? 'Einklappen' : 'Kapitel anzeigen'}
                      >
                        {isExpanded ? '▾' : '▸'}
                      </button>
                      <button
                        type="button"
                        className="editor-tree-node-btn"
                        onClick={() => {
                          setExpandedThemes((prev) => new Set(prev).add(node.themeId));
                          onThemeChange(node.themeId);
                        }}
                        title={`${node.name} (${node.themeId})`}
                      >
                        <span className="editor-tree-dot" style={{ background: node.color }} aria-hidden="true" />
                        <span className="editor-tree-label">{node.name}</span>
                        <span className="editor-tree-count">{node.chapters.length}</span>
                      </button>
                    </div>

                    {isExpanded && (
                      <ul className="editor-tree-children" role="group">
                        {node.chapters.map((ch) => {
                          const isChapterActive = isThemeActive && selectedChapter === ch.id;
                          return (
                            <li key={ch.id} role="treeitem" aria-selected={isChapterActive}>
                              <button
                                type="button"
                                className={`editor-tree-chapter-btn${isChapterActive ? ' editor-tree-chapter-btn--active' : ''}`}
                                onClick={() => {
                                  if (isThemeActive) {
                                    onChapterChange(ch.id);
                                  } else if (onSelectChapterInTheme) {
                                    onSelectChapterInTheme(node.themeId, ch.id);
                                  } else {
                                    onThemeChange(node.themeId);
                                  }
                                }}
                                title={`${ch.title} (${ch.id})`}
                              >
                                <span className="editor-tree-chapter-bar" style={{ background: ch.color }} aria-hidden="true" />
                                <span className="editor-tree-label">{ch.title}</span>
                              </button>
                            </li>
                          );
                        })}
                        {isThemeActive && (
                          <li>
                            <button
                              type="button"
                              className="editor-tree-add-chapter"
                              onClick={() => setShowAddDialog('chapter')}
                            >
                              + Neues Kapitel
                            </button>
                          </li>
                        )}
                      </ul>
                    )}
                  </li>
                );
              })}
              {treeNodes.length === 0 && (
                <li style={{ fontSize: '0.78rem', opacity: 0.55, padding: '0.5rem 0.4rem' }}>
                  Keine Treffer im Baum.
                </li>
              )}
            </ul>

            {selectedTheme && (
              <div
                style={{
                  marginTop: '0.55rem',
                  padding: '0.5rem',
                  background: 'rgba(255, 255, 255, 0.03)',
                  borderRadius: '6px',
                  border: '1px solid rgba(255, 255, 255, 0.1)',
                }}
              >
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    cursor: 'pointer',
                    fontSize: '0.82rem',
                    color: 'rgba(255, 255, 255, 0.82)',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={autoLoadThemeItems}
                    onChange={(e) => {
                      const isChecked = e.target.checked;
                      if (isChecked) {
                        prevChapterBeforeAutoLoadRef.current = selectedChapter;
                        setAutoLoadThemeItems(true);
                        setSearchScope('theme');
                      } else {
                        setAutoLoadThemeItems(false);
                        const prevChapter = prevChapterBeforeAutoLoadRef.current;
                        if (prevChapter) {
                          setSearchScope('chapter');
                          onChapterChange(prevChapter);
                        }
                      }
                    }}
                    style={{ marginRight: '0.5rem' }}
                  />
                  📥 Alle Themen-Runden laden
                </label>
                {autoLoadThemeItems && (
                  <div style={{ fontSize: '0.72rem', opacity: 0.72, marginTop: '0.35rem', lineHeight: 1.35 }}>
                    Themen-Gesamtansicht aktiv. Für „+ Neue Runde“, Validierung oder Spielvorschau ein einzelnes Kapitel wählen.
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {selectedUniverse && (
          <>
            <SearchableDropdown
              value=""
              options={scopedItems.map((item) => ({
                value: item.roundUuid || `${item.theme}::${item.chapter}::${item.id}`,
                label: formatItemLabel(item),
              }))}
              onChange={(value) => value && handleItemSelect(value)}
              placeholder={
                loadingItems
                  ? 'Lade Runden...'
                  : scopedItems.length === 0
                    ? 'Keine Runden gefunden...'
                    : 'Zu Runde springen...'
              }
              searchPlaceholder="🔍 Runden suchen..."
              label="Zu Runde springen"
              disabled={loadingItems || scopedItems.length === 0}
            />

            <div
              role="radiogroup"
              aria-label="Suchbereich"
              style={{
                marginTop: '0.5rem',
                padding: '0.5rem',
                background: 'rgba(255, 255, 255, 0.03)',
                borderRadius: '4px',
                border: '1px solid rgba(255, 255, 255, 0.1)',
              }}
            >
              <div
                style={{
                  fontSize: '0.75rem',
                  color: 'rgba(255, 255, 255, 0.5)',
                  marginBottom: '0.5rem',
                  fontWeight: 500,
                }}
              >
                Suchbereich:
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    cursor: selectedChapter ? 'pointer' : 'not-allowed',
                    fontSize: '0.875rem',
                    color: searchScope === 'chapter' ? '#4CAF50' : 'rgba(255, 255, 255, 0.7)',
                    opacity: selectedChapter ? 1 : 0.4,
                  }}
                >
                  <input
                    type="radio"
                    name="editor-search-scope"
                    value="chapter"
                    checked={searchScope === 'chapter'}
                    onChange={(e) => setSearchScope(e.target.value as SearchScope)}
                    disabled={!selectedChapter}
                    style={{ marginRight: '0.5rem' }}
                  />
                  🔹 Aktuelles Kapitel
                  {searchScope === 'chapter' && !loadingItems && ` (${scopedItems.length})`}
                </label>

                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    cursor: selectedTheme ? 'pointer' : 'not-allowed',
                    fontSize: '0.875rem',
                    color: searchScope === 'theme' ? '#4CAF50' : 'rgba(255, 255, 255, 0.7)',
                    opacity: selectedTheme ? 1 : 0.4,
                  }}
                >
                  <input
                    type="radio"
                    name="editor-search-scope"
                    value="theme"
                    checked={searchScope === 'theme'}
                    onChange={(e) => setSearchScope(e.target.value as SearchScope)}
                    disabled={!selectedTheme}
                    style={{ marginRight: '0.5rem' }}
                  />
                  🔸 Aktuelles Thema
                  {searchScope === 'theme' && !loadingItems && ` (${scopedItems.length})`}
                </label>

                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    cursor: selectedUniverse ? 'pointer' : 'not-allowed',
                    fontSize: '0.875rem',
                    color: searchScope === 'universe' ? '#4CAF50' : 'rgba(255, 255, 255, 0.7)',
                    opacity: selectedUniverse ? 1 : 0.4,
                  }}
                >
                  <input
                    type="radio"
                    name="editor-search-scope"
                    value="universe"
                    checked={searchScope === 'universe'}
                    onChange={(e) => setSearchScope(e.target.value as SearchScope)}
                    disabled={!selectedUniverse}
                    style={{ marginRight: '0.5rem' }}
                  />
                  🌌 Aktuelles Universum
                  {searchScope === 'universe' && !loadingItems && ` (${scopedItems.length})`}
                </label>
              </div>

              {loadingItems && (
                <div
                  style={{
                    marginTop: '0.5rem',
                    fontSize: '0.75rem',
                    color: '#4CAF50',
                    fontStyle: 'italic',
                  }}
                >
                  ⏳ Lade Runden...
                </div>
              )}
            </div>
          </>
        )}
      </>
  );

  return (
    <div
      className={`editor-sidebar${isMobileNav ? (navigationOpen ? ' editor-sidebar--mobile-nav-expanded' : ' editor-sidebar--mobile-nav-collapsed') : ''}`}
    >
      <div className="editor-sidebar-section editor-sidebar-nav-section">
        {isMobileNav ? (
          <>
            <button
              type="button"
              className="editor-nav-collapse-toggle"
              onClick={() => setNavigationOpen((o) => !o)}
              aria-expanded={navigationOpen}
            >
              <span className="editor-nav-collapse-title">Navigation</span>
              <span className="editor-nav-collapse-summary">{navSummary}</span>
              <span className="editor-nav-collapse-chevron">{navigationOpen ? '▲' : '▼'}</span>
            </button>
            {navigationOpen ? <div className="editor-nav-collapse-body">{navigationBody}</div> : null}
          </>
        ) : (
          <>
            <div className="editor-sidebar-title">Navigation</div>
            {navigationBody}
          </>
        )}
      </div>

      {/* Stats Section */}
      {selectedChapter && (
        <div className="editor-sidebar-section">
          {isMobileNav ? (
            <>
              <button
                type="button"
                className="editor-nav-collapse-toggle"
                onClick={() => setStatsOpen((o) => !o)}
                aria-expanded={statsOpen}
              >
                <span className="editor-nav-collapse-title">Kapitel-Statistik</span>
                <span className="editor-nav-collapse-summary">
                  {stats.totalItems} Runden · {stats.publishedItems} veröffentlicht
                </span>
                <span className="editor-nav-collapse-chevron">{statsOpen ? '▲' : '▼'}</span>
              </button>
              {statsOpen ? (
                <div className="editor-nav-collapse-body">
                  <div className="editor-stats">
                    <div className="editor-stat-item">
                      <span className="editor-stat-label">Runden gesamt</span>
                      <span className="editor-stat-value">{stats.totalItems}</span>
                    </div>
                    <div className="editor-stat-item">
                      <span className="editor-stat-label">Veröffentlicht</span>
                      <span className="editor-stat-value" style={{ color: '#4CAF50' }}>
                        {stats.publishedItems}
                      </span>
                    </div>
                    {stats.unpublishedItems > 0 && (
                      <div className="editor-stat-item">
                        <span className="editor-stat-label">Entwürfe</span>
                        <span className="editor-stat-value" style={{ color: '#FFC107' }}>
                          {stats.unpublishedItems}
                        </span>
                      </div>
                    )}
                    <div className="editor-stat-item">
                      <span className="editor-stat-label">Level</span>
                      <span className="editor-stat-value">{stats.levelCount}</span>
                    </div>
                  </div>
                </div>
              ) : null}
            </>
          ) : (
            <>
              <div className="editor-sidebar-title">Kapitel-Statistik</div>
              <div className="editor-stats">
                <div className="editor-stat-item">
                  <span className="editor-stat-label">Runden gesamt</span>
                  <span className="editor-stat-value">{stats.totalItems}</span>
                </div>
                <div className="editor-stat-item">
                  <span className="editor-stat-label">Veröffentlicht</span>
                  <span className="editor-stat-value" style={{ color: '#4CAF50' }}>
                    {stats.publishedItems}
                  </span>
                </div>
                {stats.unpublishedItems > 0 && (
                  <div className="editor-stat-item">
                    <span className="editor-stat-label">Entwürfe</span>
                    <span className="editor-stat-value" style={{ color: '#FFC107' }}>
                      {stats.unpublishedItems}
                    </span>
                  </div>
                )}
                <div className="editor-stat-item">
                  <span className="editor-stat-label">Level</span>
                  <span className="editor-stat-value">{stats.levelCount}</span>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* Add New Dialog */}
      {activeAddDialog && (
        <AddNewDialog
          type={activeAddDialog}
          universeId={selectedUniverse?.id}
          themeId={selectedTheme?.id}
          existingIds={
            activeAddDialog === 'universe'
              ? universes.map(u => u.id)
              : activeAddDialog === 'theme'
                ? themes
                : chapters
          }
          onAdd={(data) => {
            if (activeAddDialog === 'universe') {
              onCreateUniverse(data as Universe);
            } else if (activeAddDialog === 'theme') {
              onCreateTheme(data as Theme);
            } else if (activeAddDialog === 'chapter') {
              onCreateChapter(data as ChapterConfig & { id: string });
            }
            closeAddDialog();
          }}
          onCancel={closeAddDialog}
        />
      )}
    </div>
  );
}

