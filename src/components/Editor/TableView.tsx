import React, { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, useMemo } from 'react';
import type { Item, Theme } from '@/types/content.types';
import { jsonWriter } from '@/infra/utils/JSONWriter';
import { useToast } from '../Toast/ToastContainer';
import { SplitDropdownButton } from './SplitDropdownButton';
import { TextParserModal, type ParsedItemData } from './TextParserModal';
import { distributeCorrectAndDistractors } from '@/utils/spawnDistribution';
import { setByPath } from './setByPath';
import { estimateRoundHeight, prefixHeights, visibleRange } from './editorVirtual';
import { rgbOf } from './colorStudio';
import { safeGetStorage, safeSetStorage } from './editorStorage';

const COLLATOR = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

interface TableViewProps {
  items: Item[];
  dirtyIds?: Set<string>;
  onItemsChange: (items: Item[]) => void;
  onEditing?: () => void;
  onPersisted?: (item: Item) => void;
  loadRevision?: number;
  draftSink?: { current: Item[] };
  onItemSelect: (itemId: string) => void;
  chapterId?: string;
  themeId?: string;
  universeId?: string;
  theme?: Theme | null;
}

const MAX_CONTEXT_LENGTH = 60;

const STREETSMARTS_APP_ORIGIN = 'https://streetsmarts.vercel.app';

function streetSmartsItemUrl(itemId: string): string {
  return `${STREETSMARTS_APP_ORIGIN}/?entry=${encodeURIComponent(itemId)}`;
}

// Shared by the new-item action and the text parser. Existing entries keep their visuals.
function newVisual() {
  const variants = ['hexagon', 'star', 'bubble', 'spike', 'square', 'diamond'] as const;
  return {
    color: '#' + Math.floor(Math.random() * 16777215).toString(16).padStart(6, '0'),
    variant: variants[Math.floor(Math.random() * variants.length)],
    fontSize: 0.9 + Math.random() * 0.3,
  };
}

function newSpeed(kind: 'correct' | 'distractor'): number {
  return kind === 'correct' ? 0.9 + Math.random() * 0.2 : 1.1 + Math.random() * 0.3;
}

export function TableView({
  items: loadedItems,
  dirtyIds,
  onItemsChange,
  onEditing,
  onPersisted,
  loadRevision = 0,
  draftSink,
  onItemSelect,
  chapterId,
  themeId,
  universeId,
  theme,
}: TableViewProps) {
  const { showToast, showConfirm } = useToast();
  const [items, setItems] = useState(loadedItems);
  const itemsRef = useRef(loadedItems);
  const lastCommittedRef = useRef(loadedItems);
  const dirtyDraftRef = useRef(false);
  const parserSavingRef = useRef(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const scrollRafRef = useRef(0);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewport, setViewport] = useState(640);
  const [laserId, setLaserId] = useState<string | null>(null);
  const laserRef = useRef<string | null>(null);
  const [undoEntry, setUndoEntry] = useState<{ items: Item[]; label: string } | null>(null);
  const seenRevision = useRef(loadRevision);

  const commitNow = (next: Item[]) => {
    itemsRef.current = next;
    lastCommittedRef.current = next;
    dirtyDraftRef.current = false;
    if (draftSink) draftSink.current = next;
    setItems(next);
    onItemsChange(next);
  };
  const commitEdit = (next: Item[]) => {
    itemsRef.current = next;
    dirtyDraftRef.current = true;
    if (draftSink) draftSink.current = next;
    setItems(next);
    setUndoEntry(null);
    onEditing?.();
  };
  const flushDraft = () => {
    if (!dirtyDraftRef.current) return;
    dirtyDraftRef.current = false;
    lastCommittedRef.current = itemsRef.current;
    onItemsChange(itemsRef.current);
  };
  const selectItem = (itemId: string) => {
    flushDraft();
    onItemSelect(itemId);
  };

  useLayoutEffect(() => {
    const reloaded = seenRevision.current !== loadRevision;
    seenRevision.current = loadRevision;
    if (reloaded) {
      itemsRef.current = loadedItems;
      lastCommittedRef.current = loadedItems;
      dirtyDraftRef.current = false;
      setItems(loadedItems);
      setSelectedItems(new Set());
      setUndoEntry(null);
      setLaserId(null);
      laserRef.current = null;
      setEditingItem(undefined);
      setShowTextParserModal(false);
      setScrollTop(0);
      if (scrollRef.current) scrollRef.current.scrollTop = 0;
    } else if (loadedItems !== lastCommittedRef.current) {
      itemsRef.current = loadedItems;
      lastCommittedRef.current = loadedItems;
      dirtyDraftRef.current = false;
      setItems(loadedItems);
    }
    if (draftSink) draftSink.current = itemsRef.current;
  }, [loadedItems, loadRevision, draftSink]);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(searchQuery), 150);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);
  const [sortBy, setSortBy] = useState<'id' | 'level' | 'word'>(() => {
    const saved = safeGetStorage('tableViewSortBy');
    return saved === 'id' || saved === 'level' || saved === 'word' ? saved : 'id';
  });
  const [selectedItems, setSelectedItems] = useState<Set<string>>(new Set());
  const [savingItems, setSavingItems] = useState<Set<string>>(new Set());
  const [deletingItems, setDeletingItems] = useState<Set<string>>(new Set());
  
  // View mode: 'compact' (all entries in one row) or 'expanded' (one entry per row)
  const [viewMode, setViewMode] = useState<'compact' | 'expanded'>(() => {
    const saved = safeGetStorage('tableViewMode');
    return (saved === 'expanded' || saved === 'compact') ? saved : 'compact';
  });

  // Save view mode to localStorage when it changes
  const handleViewModeToggle = () => {
    const newMode = viewMode === 'compact' ? 'expanded' : 'compact';
    setViewMode(newMode);
    safeSetStorage('tableViewMode', newMode);
  };

  // Precompute chapter color/title lookup once per theme instead of 3x per visible row
  const chapterInfoMap = useMemo(() => {
    const map = new Map<string, { color: string; name: string; id: string }>();
    if (!theme) return map;
    for (const [id, chapterConfig] of Object.entries(theme.chapters)) {
      const bgColor = chapterConfig.backgroundGradient?.[0] || '#2196F3';
      let rgbaColor = 'rgba(33, 150, 243, 0.08)';
      const rgb = rgbOf(bgColor);
      if (rgb) {
        rgbaColor = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.08)`;
      } else if (bgColor.startsWith('rgb')) {
        const nums = bgColor.match(/\d+/g);
        if (nums && nums.length >= 3) {
          rgbaColor = `rgba(${nums[0]}, ${nums[1]}, ${nums[2]}, 0.08)`;
        }
      }
      map.set(id, {
        color: rgbaColor,
        name: chapterConfig.title || id,
        id,
      });
    }
    return map;
  }, [theme]);

  const getChapterInfo = (item: Item): { color: string; name: string; id: string } => {
    if (!item.chapter) {
      return { color: 'rgba(33, 150, 243, 0.03)', name: 'Unbekanntes Kapitel', id: 'unknown' };
    }
    return chapterInfoMap.get(item.chapter) ?? {
      color: 'rgba(33, 150, 243, 0.03)',
      name: item.chapter,
      id: item.chapter,
    };
  };
  const [showTextParserModal, setShowTextParserModal] = useState(false);
  const [editingItem, setEditingItem] = useState<Item | undefined>(undefined); // For editing existing item in text parser

  // Filter and sort items
  const filteredItems = useMemo(() => {
    let filtered = items;
    
    // Apply search filter
    if (debouncedQuery) {
      const query = debouncedQuery.toLowerCase();
      filtered = items.filter(item => 
        item.id.toLowerCase().includes(query) ||
        item.base.word?.toLowerCase().includes(query) ||
        item.base.context?.toLowerCase().includes(query) ||
        item.correct.some(c => c.entry.word?.toLowerCase().includes(query) || (c.context ?? '').toLowerCase().includes(query)) ||
        item.distractors.some(d =>
          d.entry.word?.toLowerCase().includes(query)
          || (d.context ?? '').toLowerCase().includes(query)
          || (d.redirect ?? '').toLowerCase().includes(query)
        )
      );
    }
    
    // Apply sorting using hoisted Intl.Collator
    const sorted = [...filtered].sort((a, b) => {
      switch (sortBy) {
        case 'id':
          return COLLATOR.compare(a.id, b.id);
        case 'level':
          return a.level - b.level || COLLATOR.compare(a.id, b.id);
        case 'word':
          return COLLATOR.compare(a.base.word || '', b.base.word || '') || COLLATOR.compare(a.id, b.id);
        default:
          return 0;
      }
    });
    
    return sorted;
  }, [items, debouncedQuery, sortBy]);

  useEffect(() => {
    setScrollTop(0);
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [debouncedQuery, sortBy, viewMode]);

  useEffect(() => {
    return () => cancelAnimationFrame(scrollRafRef.current);
  }, []);

  const allVisibleSelected = filteredItems.length > 0 && filteredItems.every(i => selectedItems.has(i.id));

  const handleCellChange = (itemId: string, path: string, value: unknown) => {
    const updatedItems = items.map(item => {
      if (item.id !== itemId) return item;
      return setByPath(item, path, value);
    });
    commitEdit(updatedItems);
  };

  const handleToggleSelect = (itemId: string) => {
    const newSelected = new Set(selectedItems);
    if (newSelected.has(itemId)) {
      newSelected.delete(itemId);
    } else {
      newSelected.add(itemId);
    }
    setSelectedItems(newSelected);
  };

  const handleSelectAll = () => {
    if (allVisibleSelected) {
      setSelectedItems(prev => {
        const next = new Set(prev);
        filteredItems.forEach(i => next.delete(i.id));
        return next;
      });
    } else {
      setSelectedItems(prev => {
        const next = new Set(prev);
        filteredItems.forEach(i => next.add(i.id));
        return next;
      });
    }
  };

  const remember = (label: string) => {
    setUndoEntry({ items: itemsRef.current.slice(), label });
  };

  const undoBulk = () => {
    if (!undoEntry) return;
    commitNow(undoEntry.items);
    setUndoEntry(null);
  };

  const handleBulkLevelChange = (delta: number) => {
    if (selectedItems.size === 0) return;

    const updatedItems = items.map(item => {
      if (!selectedItems.has(item.id)) return item;
      return {
        ...item,
        level: Math.max(1, Math.min(10, item.level + delta)),
      };
    });

    remember(`${selectedItems.size} Runden · Level ${delta > 0 ? '+' : ''}${delta}`);
    commitNow(updatedItems);
  };

  const handleBulkPublishSet = (published: boolean) => {
    if (selectedItems.size === 0) return;

    const updatedItems = items.map(item => {
      if (!selectedItems.has(item.id)) return item;
      return {
        ...item,
        published,
      };
    });

    remember(published ? `${selectedItems.size} veröffentlicht` : `${selectedItems.size} auf Entwurf`);
    commitNow(updatedItems);
  };

  const handleBulkDelete = () => {
    if (selectedItems.size === 0 || deletingItems.size > 0) return;

    const itemsToDelete = itemsRef.current.filter(item => selectedItems.has(item.id));
    if (itemsToDelete.length === 0) {
      setSelectedItems(new Set());
      return;
    }
    const roundCount = itemsToDelete.length;
    const entryCount = itemsToDelete.reduce(
      (sum, item) => sum + 1 + item.correct.length + item.distractors.length,
      0
    );

    showConfirm(
      `Delete ${roundCount} round(s)?\n\nThis will permanently delete:\n• ${roundCount} round(s)\n• ${entryCount} item entries in total\n\nContinue?`,
      async () => {
        const idsToDelete = itemsToDelete.map(item => item.id);
        setDeletingItems(prev => {
          const next = new Set(prev);
          idsToDelete.forEach(id => next.add(id));
          return next;
        });

        let successCount = 0;
        let failId: string | null = null;
        let failError: string | null = null;

        try {
          for (const id of idsToDelete) {
            const result = await jsonWriter.deleteItem(id);
            if (result.success) {
              successCount++;
            } else {
              failId = id;
              failError = result.error ?? 'Unknown error';
              break;
            }
          }
        } finally {
          setDeletingItems(prev => {
            const next = new Set(prev);
            idsToDelete.forEach(id => next.delete(id));
            return next;
          });
        }

        const deletedSet = new Set(idsToDelete.slice(0, successCount));
        if (deletedSet.size > 0) {
          const updatedItems = itemsRef.current.filter(item => !deletedSet.has(item.id));
          setUndoEntry(null);
          commitNow(updatedItems);
          setSelectedItems(prev => {
            const next = new Set(prev);
            deletedSet.forEach(id => next.delete(id));
            return next;
          });
        }

        if (failId) {
          showToast(`❌ Failed to delete ${failId}: ${failError}`, 'error');
        } else {
          showToast(`🗑️ ${roundCount} round(s) deleted`, 'success', 2000);
        }
      },
      'Delete',
      'Cancel'
    );
  };

  const handleRedistributeSpawns = () => {
    if (selectedItems.size === 0) return;

    const updatedItems = items.map(item => {
      if (!selectedItems.has(item.id)) return item;

      // Extract words from corrects and distractors
      const correctWords = item.correct.map(c => c.entry.word || '');
      const distractorWords = item.distractors.map(d => d.entry.word || '');

      // Calculate smart distribution
      const { corrects: correctDist, distractors: distractorDist } = 
        distributeCorrectAndDistractors(correctWords, distractorWords);

      // Apply distribution to item
      return {
        ...item,
        correct: item.correct.map((c, idx) => ({
          ...c,
          spawnPosition: correctDist[idx]?.position ?? c.spawnPosition,
          spawnSpread: correctDist[idx]?.spread ?? c.spawnSpread,
        })),
        distractors: item.distractors.map((d, idx) => ({
          ...d,
          spawnPosition: distractorDist[idx]?.position ?? d.spawnPosition,
          spawnSpread: distractorDist[idx]?.spread ?? d.spawnSpread,
        })),
      };
    });

    remember(`${selectedItems.size} Runden · Spawns verteilt`);
    commitNow(updatedItems);
    showToast(`✨ Spawn-Positionen für ${selectedItems.size} Runde(n) verteilt`, 'success', 3000);
  };

  // 💾 Save single item
  const handleSaveItem = async (item: Item) => {
    const targetChapter = chapterId || item.chapter;
    if (!universeId || !themeId || !targetChapter) {
      showToast('❌ Missing universe/theme/chapter ID', 'error');
      return;
    }

    setSavingItems(prev => new Set(prev).add(item.id));
    
    try {
      const result = await jsonWriter.saveItem(universeId, themeId, targetChapter, item);
      
      if (result.success) {
        flushDraft();
        onPersisted?.(item);
        showToast(`💾 Item ${item.id} saved!`, 'success', 2000);
      } else {
        console.error(`❌ [TableView] Failed to save ${item.id}:`, result.error);
        showToast(`❌ Failed to save ${item.id}: ${result.error}`, 'error');
      }
    } catch (error) {
      console.error(`❌ [TableView] Exception saving ${item.id}:`, error);
      showToast(`❌ Error saving ${item.id}`, 'error');
    } finally {
      setSavingItems(prev => {
        const next = new Set(prev);
        next.delete(item.id);
        return next;
      });
    }
  };

  // 🗑️ Delete single item
  const handleDeleteItem = async (item: Item) => {
    const entryCount = 1 + item.correct.length + item.distractors.length;
    showConfirm(
      `Delete round "${item.id}"?\n\nThis will permanently delete:\n• 1 round\n• ${entryCount} item entries (base + correct + distractors)\n\nBase: ${item.base.word || '(no word)'}\nContinue?`,
      async () => {
        setDeletingItems(prev => new Set(prev).add(item.id));
        
        try {
          const result = await jsonWriter.deleteItem(item.id);
          
          if (result.success) {
            // Remove from local state using latest ref
            const updatedItems = itemsRef.current.filter(i => i.id !== item.id);
            setUndoEntry(null);
            commitNow(updatedItems);
            setSelectedItems(prev => {
              if (!prev.has(item.id)) return prev;
              const next = new Set(prev);
              next.delete(item.id);
              return next;
            });
            showToast(`🗑️ Item ${item.id} deleted`, 'success', 2000);
          } else {
            showToast(`❌ Failed to delete ${item.id}: ${result.error}`, 'error');
          }
        } catch (error) {
          showToast(`❌ Error deleting ${item.id}`, 'error');
          console.error('Delete error:', error);
        } finally {
          setDeletingItems(prev => {
            const next = new Set(prev);
            next.delete(item.id);
            return next;
          });
        }
      },
      'Delete',
      'Cancel'
    );
  };

  const handleAddNewItem = () => {
    if (!chapterId || !themeId) {
      showToast('Bitte zuerst ein Kapitel auswählen', 'error');
      return;
    }

    // Generate new ID - SOLUTION 2: Use full chapter ID for uniqueness
    const maxId = items.reduce((max, item) => {
      // Extract number from end of ID (works with both old format "F40_001" and new format "F40.00_001")
      const match = item.id.match(/\d+$/);
      if (match) {
        const num = parseInt(match[0]);
        return Math.max(max, num);
      }
      return max;
    }, 0);

    // SOLUTION 2 Option A: Use full chapter ID (e.g., "F40.00_001" instead of "F40_001")
    const newId = `${chapterId}_${String(maxId + 1).padStart(3, '0')}`;

    const newItem: Item = {
      id: newId,
      theme: themeId,
      chapter: chapterId,
      level: 1,
      published: true,
      base: {
        word: '',
        type: 'word',
        visual: newVisual(),
      },
      correct: [{
        entry: {
          word: '',
          type: 'word',
        },
        spawnPosition: 0.35, // Left of center for single correct
        spawnSpread: 0.08,
        speed: newSpeed('correct'), // 0.9 to 1.1
        points: 10,
        pattern: 'single',
        context: '',
        visual: newVisual(),
      }],
      distractors: [{
        entry: {
          word: '',
          type: 'word',
        },
        spawnPosition: 0.65, // Right of center for single distractor
        spawnSpread: 0.08,
        speed: newSpeed('distractor'), // 1.1 to 1.4
        points: 10,
        damage: 1,
        redirect: '',
        context: '',
        visual: newVisual(),
      }],
      meta: {
        source: '',
        tags: [],
        related: [],
        difficultyScaling: {
          speedMultiplierPerReplay: 0.1,
          colorContrastFade: false,
        },
      },
    };

    const updatedItems = [...items, newItem];
    commitNow(updatedItems);
    
    // Stay in table view and scroll to new item
    setTimeout(() => {
      const newItemElement = document.querySelector(`[data-item-id="${newId}"]`);
      if (newItemElement) {
        newItemElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 100);
    
    showToast(`✅ New item ${newId} created with randomized configs`, 'success', 3000);
  };

  const handleSaveParsedItem = async (parsedDataArray: ParsedItemData[]) => {
    if (parserSavingRef.current) return;
    if (!chapterId || !themeId) {
      showToast('Cannot create items: Chapter or Theme not selected', 'error');
      return;
    }

    const currentItems = itemsRef.current;
    const existingById = new Map(currentItems.map(item => [item.id, item]));
    const itemsToProcess: Item[] = [];
    const idsToProcess: string[] = [];
    
    const randomSpawn = () => 0.1 + Math.random() * 0.8;

    // Extract max ID from items (for new items)
    let currentMaxId = currentItems.reduce((max, item) => {
      const match = item.id.match(/\d+$/);
      if (match) {
        const num = parseInt(match[0], 10);
        return Math.max(max, num);
      }
      return max;
    }, 0);

    // Process each parsed item
    for (const parsedData of parsedDataArray) {
      const targetChapterId = parsedData.cid || chapterId; // Use cid if provided, else current chapter
      const roundId = parsedData.rid; // Round ID for updates
      
      // Validate targetChapterId
      if (!targetChapterId || targetChapterId === 'null' || targetChapterId === 'UNKNOWN') {
        showToast(`⚠️ Invalid chapter ID: "${targetChapterId}". Please specify cid. or select a chapter.`, 'error', 4000);
        continue;
      }
      
      // Check if this is an UPDATE (rid provided) or CREATE (no rid)
      if (roundId) {
        // UPDATE EXISTING ITEM
        const existingItem = existingById.get(roundId);
        
        if (!existingItem) {
          showToast(`⚠️ Item ${roundId} not found, skipping update`, 'warning', 3000);
          continue;
        }
        
        // Update only editable fields, preserve visual/spawn configs
        const updatedCorrects = existingItem.correct.map((existing) => {
          const parsed = parsedData.corrects.find(c => c.word === existing.entry.word);
          if (parsed) {
            // Match by word: update context, order, level
            return {
              ...existing,
              context: parsed.context,
              collectionOrder: parsed.order,
              level: parsed.level
            };
          }
          // No match: keep existing
          return existing;
        });
        
        // Add new correct entries that don't exist yet
        parsedData.corrects.forEach(c => {
          const exists = existingItem.correct.some(e => e.entry.word === c.word);
          if (!exists) {
            updatedCorrects.push({
              entry: { word: c.word, type: 'word' as const },
              spawnPosition: randomSpawn(),
              spawnSpread: 0.05 + Math.random() * 0.05,
              speed: newSpeed('correct'),
              points: 10,
              pattern: 'single' as const,
              context: c.context,
              collectionOrder: c.order,
              level: c.level,
              visual: newVisual(),
            });
          }
        });
        
        const updatedDistractors = existingItem.distractors.map((existing) => {
          const parsed = parsedData.distractors.find(d => d.word === existing.entry.word);
          if (parsed) {
            // Match by word: update redirect, context, level
            return {
              ...existing,
              redirect: parsed.redirect,
              context: parsed.context,
              level: parsed.level
            };
          }
          // No match: keep existing
          return existing;
        });
        
        // Add new distractor entries that don't exist yet
        parsedData.distractors.forEach(d => {
          const exists = existingItem.distractors.some(e => e.entry.word === d.word);
          if (!exists) {
            updatedDistractors.push({
              entry: { word: d.word, type: 'word' as const },
              spawnPosition: randomSpawn(),
              spawnSpread: 0.05 + Math.random() * 0.05,
              speed: newSpeed('distractor'),
              points: 10,
              damage: 1,
              redirect: d.redirect,
              context: d.context,
              level: d.level,
              visual: newVisual(),
            });
          }
        });
        
        const updatedItem: Item = {
          ...existingItem,
          chapter: targetChapterId, // Allow cross-chapter updates
          level: parsedData.level,
          game: parsedData.game ?? existingItem.game, // g. missing = keep existing
          base: {
            ...existingItem.base,
            context: parsedData.baseContext // Only context can change, not word
          },
          correct: updatedCorrects,
          distractors: updatedDistractors,
          meta: {
            ...existingItem.meta,
            source: parsedData.source ?? existingItem.meta.source, // s. missing = keep existing
            detail: parsedData.detail ?? existingItem.meta.detail,
            tags: parsedData.tags ?? existingItem.meta.tags // t. overrides all tags
          }
        };
        
        itemsToProcess.push(updatedItem);
        idsToProcess.push(roundId);
      } else {
        // CREATE NEW ITEM
        currentMaxId++;
        const newId = `${targetChapterId}_${String(currentMaxId).padStart(3, '0')}`;

        // Smart spawn distribution based on word lengths and count
        const correctWords = parsedData.corrects.map(c => c.word);
        const distractorWords = parsedData.distractors.map(d => d.word);
        const { corrects: correctDist, distractors: distractorDist } = 
          distributeCorrectAndDistractors(correctWords, distractorWords);

        const correctEntries = parsedData.corrects.map((c, idx) => ({
          entry: { word: c.word, type: 'word' as const },
          spawnPosition: correctDist[idx]?.position ?? randomSpawn(),
          spawnSpread: correctDist[idx]?.spread ?? 0.05,
          speed: newSpeed('correct'),
          points: 10,
          pattern: 'single' as const,
          context: c.context,
          collectionOrder: c.order,
          level: c.level,
          visual: newVisual(),
        }));

        const distractors = parsedData.distractors.map((d, idx) => ({
          entry: { word: d.word, type: 'word' as const },
          spawnPosition: distractorDist[idx]?.position ?? randomSpawn(),
          spawnSpread: distractorDist[idx]?.spread ?? 0.05,
          speed: newSpeed('distractor'),
          points: 10,
          damage: 1,
          redirect: d.redirect,
          context: d.context,
          level: d.level,
          visual: newVisual(),
        }));

        const newItem: Item = {
          id: newId,
          theme: themeId,
          chapter: targetChapterId,
          level: parsedData.level,
          published: true,
          game: parsedData.game, // undefined = default 'sw' (both games)
          base: {
            word: parsedData.base,
            type: 'word',
            context: parsedData.baseContext,
            visual: newVisual(),
          },
          correct: correctEntries,
          distractors: distractors,
          meta: {
            source: parsedData.source || '',
            detail: parsedData.detail,
            tags: parsedData.tags || [],
            related: [],
            difficultyScaling: {
              speedMultiplierPerReplay: 0.1,
              colorContrastFade: false,
            },
          },
        };

        itemsToProcess.push(newItem);
        idsToProcess.push(newId);
      }
    }

    if (itemsToProcess.length === 0) {
      return;
    }

    const processedById = new Map(itemsToProcess.map(item => [item.id, item]));
    const updatedItems = currentItems.map(item => processedById.get(item.id) || item);
    const newItems = itemsToProcess.filter(item => !existingById.has(item.id));
    const updateCount = itemsToProcess.length - newItems.length;
    const createCount = newItems.length;

    setUndoEntry(null);
    commitNow([...updatedItems, ...newItems]);

    parserSavingRef.current = true;
    try {
      setSavingItems(prev => {
        const next = new Set(prev);
        idsToProcess.forEach(id => next.add(id));
        return next;
      });

      // Bounded 4-worker pool to avoid flooding Supabase on large parser batches
      const results: Array<{ success: boolean; error?: string }> = new Array(itemsToProcess.length);
      let cursor = 0;
      const workerCount = Math.min(4, itemsToProcess.length);
      await Promise.all(
        Array.from({ length: workerCount }, async () => {
          while (cursor < itemsToProcess.length) {
            const idx = cursor;
            cursor += 1;
            const target = itemsToProcess[idx];
            results[idx] = await jsonWriter.saveItem(universeId || '', themeId, target.chapter, target);
          }
        }),
      );

      let failedCount = 0;
      results.forEach((result, idx) => {
        if (result.success) {
          onPersisted?.(itemsToProcess[idx]);
        } else {
          failedCount += 1;
        }
      });

      if (failedCount === 0) {
        const message = [
          updateCount > 0 ? `${updateCount} updated` : '',
          createCount > 0 ? `${createCount} created` : ''
        ].filter(Boolean).join(', ');
        showToast(`✅ ${message} successfully!`, 'success', 3000);
        setShowTextParserModal(false);
        setEditingItem(undefined);

        const targetItemId = (newItems[newItems.length - 1] ?? itemsToProcess[itemsToProcess.length - 1])?.id;
        if (targetItemId) {
          setTimeout(() => {
            const escaped = typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
              ? CSS.escape(targetItemId)
              : targetItemId.replace(/"/g, '\\"');
            const lastItemElement = document.querySelector(`[data-item-id="${escaped}"]`);
            if (lastItemElement) {
              lastItemElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
          }, 100);
        }
      } else {
        showToast(
          `⚠️ ${failedCount} of ${itemsToProcess.length} item${itemsToProcess.length > 1 ? 's' : ''} failed to save`,
          'error'
        );
      }
    } catch (error) {
      console.error('Failed to save parsed items:', error);
      showToast(`❌ Failed to save items: ${error instanceof Error ? error.message : 'Unknown error'}`, 'error');
    } finally {
      parserSavingRef.current = false;
      setSavingItems(prev => {
        const next = new Set(prev);
        idsToProcess.forEach(id => next.delete(id));
        return next;
      });
    }
  };

  const handleQuickClone = (item: Item) => {
    const currentItems = itemsRef.current;
    // Generate new ID using full chapter ID to prevent cross-chapter collisions
    const maxId = currentItems.reduce((max, i) => {
      const match = i.id.match(/\d+$/);
      if (match) {
        const num = parseInt(match[0], 10);
        return Math.max(max, num);
      }
      return max;
    }, 0);

    const chapterPrefix = item.chapter || chapterId || 'ITEM';
    const newId = `${chapterPrefix}_${String(maxId + 1).padStart(3, '0')}`;

    // Deep clone and strip DB UUIDs/timestamps so saving creates a new round instead of overwriting the original
    const baseClone = structuredClone(item);
    delete baseClone.roundUuid;
    delete baseClone.loadedUpdatedAt;
    delete baseClone.base.uuid;

    const clonedItem: Item = {
      ...baseClone,
      id: newId,
      published: true,
      correct: baseClone.correct.map(({ uuid: _uuid, ...c }) => ({
        ...c,
        spawnPosition: 0.2 + Math.random() * 0.6,
        spawnSpread: 0.03 + Math.random() * 0.07,
        speed: 0.8 + Math.random() * 0.5,
      })),
      distractors: baseClone.distractors.map(({ uuid: _uuid, ...d }) => ({
        ...d,
        spawnPosition: 0.2 + Math.random() * 0.6,
        spawnSpread: 0.03 + Math.random() * 0.07,
        speed: 1.0 + Math.random() * 0.6,
      })),
    };

    const updatedItems = [...currentItems, clonedItem];
    setUndoEntry(null);
    commitNow(updatedItems);
    onItemSelect(newId); // Jump to detail view
  };

  const handleAddCorrectEntry = (itemId: string) => {
    const updatedItems = items.map(item => {
      if (item.id !== itemId) return item;

      const newCorrect = {
        entry: {
          word: '',
          type: 'word' as const,
        },
        spawnPosition: 0.5,
        spawnSpread: 0.05,
        speed: 1.0,
        points: 10,
        pattern: 'single' as const,
        context: '',
        visual: {
          color: '#4CAF50',
          variant: 'hexagon' as const,
          fontSize: 1.0,
        },
      };

      return {
        ...item,
        correct: [...item.correct, newCorrect],
      };
    });

    commitNow(updatedItems);
  };

  const handleAddDistractorEntry = (itemId: string) => {
    const updatedItems = items.map(item => {
      if (item.id !== itemId) return item;

      const newDistractor = {
        entry: {
          word: '',
          type: 'word' as const,
        },
        spawnPosition: 0.5,
        spawnSpread: 0.05,
        speed: 1.2,
        points: 10,
        damage: 1,
        redirect: '',
        context: '',
        visual: {
          color: '#f44336',
          variant: 'spike' as const,
          fontSize: 1.0,
        },
      };

      return {
        ...item,
        distractors: [...item.distractors, newDistractor],
      };
    });

    commitNow(updatedItems);
  };

  const renderTextInput = (
    item: Item,
    path: string,
    value: string,
    maxLength: number = MAX_CONTEXT_LENGTH
  ) => {
    const isWarning = value.length > maxLength;
    return (
      <div className="editor-table-cell">
        <input
          type="text"
          className={`editor-table-input ${isWarning ? 'warning' : ''}`}
          value={value}
          onChange={(e) => handleCellChange(item.id, path, e.target.value)}
          size={1}
          style={{ width: '100%' }}
        />
        {value.length > 0 && (
          <span className={`editor-char-counter ${isWarning ? 'warning' : ''}`}>
            {value.length}/{maxLength}
          </span>
        )}
      </div>
    );
  };

  const heights = useMemo(
    () => filteredItems.map((item, index) => estimateRoundHeight(item.correct.length, item.distractors.length, viewMode, index > 0)),
    [filteredItems, viewMode],
  );
  const metrics = useMemo(() => prefixHeights(heights), [heights]);
  const windowed = visibleRange(metrics.starts, metrics.total, scrollTop, viewport, 360);
  const visibleItems = filteredItems.slice(windowed.start, windowed.end);
  const tableColCount = viewMode === 'compact' ? 10 : 7;
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const measure = () => setViewport(el.clientHeight || 640);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const openParser = () => setShowTextParserModal(true);
    window.addEventListener('editor-open-parser', openParser);
    return () => window.removeEventListener('editor-open-parser', openParser);
  }, []);

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    // Enter may have closed the command palette before the event reaches window.
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    if (showTextParserModal) return;
    if (document.querySelector('[data-editor-palette], [role="dialog"], [aria-modal="true"], .confirm-dialog-overlay, .modal-overlay')) return;
    const active = document.activeElement;
    if (active instanceof HTMLElement) {
      if (active.closest('input, textarea, select, button, a, [contenteditable="true"]')) return;
      if (active !== document.body && scrollRef.current && !scrollRef.current.contains(active)) return;
    }
    const list = filteredItems;
    if (list.length === 0) return;
    const key = event.key.toLowerCase();
    const navigates = key === 'j' || key === 'k' || key === 'arrowdown' || key === 'arrowup';
    const acts = key === 'enter' || key === ' ' || key === 'p' || (key >= '1' && key <= '9');
    if (!navigates && !acts) return;
    event.preventDefault();
    let index = list.findIndex(item => item.id === laserRef.current);
    if (index < 0) {
      index = 0;
    } else {
      if (key === 'j' || key === 'arrowdown') index = Math.min(list.length - 1, index + 1);
      if (key === 'k' || key === 'arrowup') index = Math.max(0, index - 1);
    }
    const item = list[index];
    if (!item) return;
    laserRef.current = item.id;
    setLaserId(item.id);

    const top = metrics.starts[index] ?? 0;
    const el = scrollRef.current;
    if (el && (top < el.scrollTop || top > el.scrollTop + el.clientHeight - 80)) {
      el.scrollTop = Math.max(0, top - 48);
    }
    if (key === 'enter') selectItem(item.id);
    if (key === ' ') handleToggleSelect(item.id);
    if (key === 'p' || (key >= '1' && key <= '9')) {
      remember(key === 'p' ? `${item.id} · Status umgeschaltet` : `${item.id} · Level ${key}`);
      commitNow(itemsRef.current.map(entry => {
        if (entry.id !== item.id) return entry;
        return key === 'p'
          ? { ...entry, published: entry.published === false }
          : { ...entry, level: Number(key) };
      }));
    }
  });

  useEffect(() => {
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="editor-table-container">
      <div className="editor-table-header">
        <div className="editor-table-controls" style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
          <input
            type="text"
            className="editor-table-search"
            placeholder="🔍 Runden suchen..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          
          <select
            className="editor-table-sort"
            value={sortBy}
            onChange={(e) => {
              const next = e.target.value as 'id' | 'level' | 'word';
              setSortBy(next);
              safeSetStorage('tableViewSortBy', next);
            }}
            style={{
              padding: '8px 12px',
              borderRadius: '4px',
              border: '1px solid var(--border-color)',
              backgroundColor: 'var(--bg-secondary)',
              color: 'var(--text-primary)',
              fontSize: '14px',
              cursor: 'pointer',
            }}
          >
            <option value="id">Sortieren: ID</option>
            <option value="level">Sortieren: Level</option>
            <option value="word">Sortieren: Wort</option>
          </select>

          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              cursor: 'pointer',
              padding: '8px 12px',
              borderRadius: '4px',
              border: '1px solid var(--border-color)',
              backgroundColor: 'var(--bg-secondary)',
              fontSize: '13px',
              userSelect: 'none',
            }}
            title={viewMode === 'compact' ? 'Zur erweiterten Ansicht wechseln (ein Eintrag pro Zeile)' : 'Zur Kompaktansicht wechseln (alle Einträge in 3 Zeilen)'}
          >
            <span>{viewMode === 'compact' ? '📋 Kompakt' : '📑 Erweitert'}</span>
            <input
              type="checkbox"
              checked={viewMode === 'expanded'}
              onChange={handleViewModeToggle}
              style={{
                width: '36px',
                height: '18px',
                cursor: 'pointer',
                accentColor: 'var(--accent-color, #2196F3)',
              }}
            />
          </label>
          <span
            className="editor-key-hint"
            title="Tastenkürzel bei markierter Zeile: J/K bewegen · Enter öffnen · Leertaste auswählen · 1–9 Level · P Status"
          >
            J/K · Enter · Space · 1–9 · P
          </span>
        </div>

        <div className="editor-table-actions">
          <SplitDropdownButton
            mainLabel="+ Neue Runde"
            mainAction={handleAddNewItem}
            options={[
              {
                label: 'Text-Parser',
                icon: '📝',
                action: () => setShowTextParserModal(true),
              },
            ]}
            className="small primary"
          />
        </div>
      </div>

      {/* Text Parser Modal */}
      {chapterId && (
        <TextParserModal
          isOpen={showTextParserModal}
          onClose={() => {
            setShowTextParserModal(false);
            setEditingItem(undefined);
          }}
          onSave={handleSaveParsedItem}
          chapterId={chapterId}
          initialItem={editingItem}
          initialChapterId={chapterId}
        />
      )}

      <div
        ref={scrollRef}
        className="editor-table-scroll"
        tabIndex={0}
        onScroll={event => {
          const nextTop = event.currentTarget.scrollTop;
          if (scrollRafRef.current) return;
          scrollRafRef.current = requestAnimationFrame(() => {
            scrollRafRef.current = 0;
            setScrollTop(nextTop);
          });
        }}
        onMouseDown={event => {
          const row = (event.target as HTMLElement).closest('tr[data-item-id]');
          if (row instanceof HTMLElement && row.dataset.itemId) {
            laserRef.current = row.dataset.itemId;
            setLaserId(row.dataset.itemId);
          }
          if (event.target instanceof HTMLElement && event.target.closest('input, textarea, select, button, a')) return;
          scrollRef.current?.focus();
        }}
        onBlur={event => {
          const next = event.relatedTarget;
          if (next instanceof Node && event.currentTarget.contains(next)) return;
          flushDraft();
        }}
      >
        <table 
          className={`editor-table ${viewMode === 'compact' ? 'editor-table-3line' : 'editor-table-expanded'}`} 
          style={{ 
            width: '100%', 
            tableLayout: viewMode === 'expanded' ? 'fixed' : 'auto'
          }}>
          <thead>
            {viewMode === 'compact' ? (
              <>
                <tr>
                  {/* Actions first! */}
                  <th rowSpan={3} style={{ 
                    width: '90px', 
                    borderRight: '2px solid rgba(255, 255, 255, 0.2)' 
                  }}>Actions</th>
                  
                  {/* Checkbox */}
                  <th rowSpan={3} style={{ 
                    width: '30px', 
                    padding: '0.5rem 0.3rem',
                    background: 'rgba(33, 150, 243, 0.08)',
                    borderRight: '1px solid rgba(255, 255, 255, 0.1)',
                    verticalAlign: 'top'
                  }}>
                    <input
                      type="checkbox"
                      checked={allVisibleSelected}
                      onChange={handleSelectAll}
                      style={{ 
                        width: '18px', 
                        height: '18px',
                        cursor: 'pointer'
                      }}
                      title="Alle sichtbaren auswählen"
                    />
                  </th>
                  
                  {/* Combined ID / Level / Published */}
                  <th rowSpan={3} style={{ 
                    width: '110px', 
                    fontSize: '0.7rem',
                    fontFamily: 'monospace',
                    background: 'rgba(33, 150, 243, 0.05)',
                    borderRight: '2px solid rgba(255, 255, 255, 0.15)',
                    verticalAlign: 'top',
                    padding: '0.5rem 0.3rem'
                  }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', alignItems: 'center' }}>
                      <div>🏷️ ID</div>
                      <div>📊 Level</div>
                      <div>✓ Pub</div>
                    </div>
                  </th>
                  
                  <th colSpan={7} style={{ background: 'rgba(100, 100, 255, 0.12)', borderBottom: '2px solid rgba(255, 255, 255, 0.2)' }}>
                    🎯 Base
                  </th>
                </tr>
                <tr>
                  <th style={{ width: '35px' }} title="Color">🎨</th>
                  <th style={{ minWidth: '120px', maxWidth: '200px' }}>Word</th>
                  <th style={{ minWidth: '150px', maxWidth: '250px' }}>Context</th>
                  <th style={{ width: '30px' }} title="Variant">✦</th>
                  <th style={{ width: '30px' }} title="Font Size">A</th>
                  <th style={{ width: '30px' }} title="Glow">✨</th>
                  <th style={{ width: '30px' }} title="Pulsate">💓</th>
                </tr>
                <tr>
                  <th colSpan={7} style={{ background: 'rgba(76, 175, 80, 0.15)', padding: '0.3rem', fontSize: '0.8rem' }}>
                    ✅ Correct Entries
                  </th>
                </tr>
              </>
            ) : (
              <>
                <tr>
                  <th style={{ width: '100px', borderRight: '2px solid rgba(255, 255, 255, 0.2)' }}>Actions</th>
                  <th style={{ width: '40px', padding: '0.5rem 0.3rem', background: 'rgba(33, 150, 243, 0.08)', borderRight: '1px solid rgba(255, 255, 255, 0.1)' }}>
                    <input
                      type="checkbox"
                      checked={allVisibleSelected}
                      onChange={handleSelectAll}
                      style={{ width: '18px', height: '18px', cursor: 'pointer' }}
                      title="Alle sichtbaren auswählen"
                    />
                  </th>
                  <th style={{ width: '120px', fontSize: '0.7rem', fontFamily: 'monospace', background: 'rgba(33, 150, 243, 0.05)', borderRight: '2px solid rgba(255, 255, 255, 0.15)', padding: '0.5rem 0.3rem' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', alignItems: 'center' }}>
                      <div>🏷️ ID</div>
                      <div>📊 Level</div>
                      <div>✓ Pub</div>
                    </div>
                  </th>
                  <th style={{ width: '50px', background: 'rgba(100, 100, 255, 0.12)' }} title="Color">🎨</th>
                  <th style={{ width: '100px', background: 'rgba(100, 100, 255, 0.12)' }}>Type</th>
                  <th style={{ width: '250px', background: 'rgba(100, 100, 255, 0.12)' }}>Word</th>
                  <th style={{ width: '800px', background: 'rgba(100, 100, 255, 0.12)' }}>Context / Redirect</th>
                </tr>
              </>
            )}
          </thead>
          <tbody>
            {windowed.topPad > 0 ? (
              <tr>
                <td colSpan={tableColCount} style={{ height: windowed.topPad, padding: 0, border: 'none' }} />
              </tr>
            ) : null}
            {visibleItems.map((item, offset) => {
              const itemIndex = windowed.start + offset;
              const broken = !item.base.word || item.correct.length === 0 || item.correct.some(entry => !entry.entry.word);
              const laser = item.id === laserId ? '1' : undefined;
              const health = broken ? 'bad' : 'ok';
              const isDirtyRow = dirtyIds?.has(item.id) ?? false;
              return (
              <React.Fragment key={item.id}>
                {/* Spacing row between rounds */}
                {itemIndex > 0 && (
                  <tr style={{ height: '12px', background: 'transparent' }}>
                    <td colSpan={tableColCount} style={{ padding: 0, border: 'none', background: 'transparent' }}></td>
                  </tr>
                )}
                
                {viewMode === 'compact' ? (
                  // COMPACT VIEW: 3-line layout (original)
                  <>
                    {/* Line 1: Base Entry Row */}
                    <tr key={`${item.id}-base`} className="editor-table-3line-row" data-item-id={item.id} data-laser={laser} data-health={health} data-dirty={isDirtyRow ? '1' : undefined}>
                      {/* Actions Column - FIRST! */}
                      <td rowSpan={3} style={{ verticalAlign: 'middle', borderRight: '2px solid rgba(255,255,255,0.2)', padding: '0.3rem' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                          <button
                            className="editor-button small"
                            onClick={() => handleSaveItem(item)}
                            disabled={savingItems.has(item.id) || deletingItems.has(item.id)}
                            style={{ 
                              padding: '0.3rem 0.4rem', 
                              fontSize: '0.7rem',
                              width: '100%',
                              background: (savingItems.has(item.id) || deletingItems.has(item.id)) ? 'rgba(100, 100, 100, 0.5)' : 'rgba(33, 150, 243, 0.3)',
                              cursor: (savingItems.has(item.id) || deletingItems.has(item.id)) ? 'not-allowed' : 'pointer'
                            }}
                            title="Save this item to database"
                          >
                            {savingItems.has(item.id) ? '⏳' : '💾'}
                          </button>
                          <button
                            className="editor-button small danger"
                            onClick={() => handleDeleteItem(item)}
                            disabled={deletingItems.has(item.id) || savingItems.has(item.id)}
                            style={{ 
                              padding: '0.3rem 0.4rem', 
                              fontSize: '0.7rem',
                              width: '100%',
                              cursor: (deletingItems.has(item.id) || savingItems.has(item.id)) ? 'not-allowed' : 'pointer'
                            }}
                            title="Delete this item from database"
                          >
                            {deletingItems.has(item.id) ? '⏳' : '🗑️'}
                          </button>
                          <button
                            className="editor-button small primary"
                            onClick={() => selectItem(item.id)}
                            style={{ padding: '0.3rem 0.4rem', fontSize: '0.7rem', width: '100%' }}
                            title="Edit item in detail view"
                          >
                            ✏️
                          </button>
                          <button
                            className="editor-button small"
                            onClick={() => {
                              setEditingItem(item);
                              setShowTextParserModal(true);
                            }}
                            style={{ padding: '0.3rem 0.4rem', fontSize: '0.7rem', width: '100%' }}
                            title="Edit in text parser"
                          >
                            📝
                          </button>
                          <button
                            className="editor-button small"
                            onClick={() => handleQuickClone(item)}
                            style={{ padding: '0.3rem 0.4rem', fontSize: '0.7rem', width: '100%' }}
                            title="Clone with random spawn"
                          >
                            📋
                          </button>
                          <a
                            href={streetSmartsItemUrl(item.id)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="editor-button small"
                            style={{
                              padding: '0.3rem 0.4rem',
                              fontSize: '0.7rem',
                              width: '100%',
                              textAlign: 'center',
                              textDecoration: 'none',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              boxSizing: 'border-box',
                            }}
                            title="Open in StreetSmarts (?entry= deep link)"
                          >
                            🌐
                          </a>
                        </div>
                      </td>
                      
                      {/* Checkbox */}
                      <td rowSpan={3} style={{ 
                        verticalAlign: 'middle', 
                        borderRight: '1px solid rgba(255,255,255,0.1)', 
                        padding: '0.5rem 0.3rem',
                        background: getChapterInfo(item).color,
                        textAlign: 'center'
                      }}>
                        <input
                          type="checkbox"
                          checked={selectedItems.has(item.id)}
                          onChange={() => handleToggleSelect(item.id)}
                          style={{ 
                            width: '18px', 
                            height: '18px',
                            cursor: 'pointer'
                          }}
                          title={`Chapter: ${getChapterInfo(item).name}\nID: ${getChapterInfo(item).id}\n\nSelect ${item.id}`}
                        />
                      </td>
                      
                      {/* Combined ID / Level / Published / Game */}
                      <td rowSpan={3} style={{ 
                        fontFamily: 'monospace', 
                        fontSize: '0.7rem', 
                        verticalAlign: 'middle', 
                        borderRight: '2px solid rgba(255,255,255,0.15)', 
                        padding: '0.4rem 0.3rem',
                        background: 'rgba(33, 150, 243, 0.02)',
                        color: 'rgba(255, 255, 255, 0.9)'
                      }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', alignItems: 'center' }}>
                          <div style={{ fontWeight: 500, fontSize: '0.75rem' }}>{item.id}</div>
                          <select
                            className="editor-table-input"
                            value={item.level}
                            onChange={(e) => handleCellChange(item.id, 'level', parseInt(e.target.value))}
                            style={{ 
                              padding: '0.2rem', 
                              width: '50px', 
                              fontSize: '0.7rem',
                              textAlign: 'center',
                              fontWeight: 600
                            }}
                          >
                            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(level => (
                              <option key={level} value={level}> {level}</option>
                            ))}
                          </select>
                          <input
                            type="checkbox"
                            checked={item.published !== false}
                            onChange={(e) => handleCellChange(item.id, 'published', e.target.checked)}
                            style={{ 
                              width: '16px', 
                              height: '16px',
                              cursor: 'pointer'
                            }}
                            title={item.published !== false ? 'Published' : 'Unpublished'}
                          />
                          <div
                            className="editor-game-toggle editor-game-toggle--compact"
                            title="Game: sw=both, s=StreetSmarts only, w=WordRush only"
                            role="group"
                            aria-label="Which games use this item"
                          >
                            {(['sw', 's', 'w'] as const).map((val) => {
                              const current = item.game ?? 'sw';
                              const active = current === val;
                              const labels: Record<string, string> = { sw: 'S+W', s: 'S', w: 'W' };
                              const t =
                                val === 'sw' ? 'Both games' : val === 's' ? 'StreetSmarts only' : 'WordRush only';
                              return (
                                <button
                                  key={val}
                                  type="button"
                                  className={`editor-game-toggle__btn editor-game-toggle__btn--${val}${active ? ' editor-game-toggle__btn--active' : ''}`}
                                  title={t}
                                  aria-pressed={active}
                                  onClick={() => handleCellChange(item.id, 'game', val)}
                                >
                                  {labels[val]}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </td>
                      <td style={{ background: 'rgba(100, 100, 255, 0.08)', textAlign: 'center', padding: '0.3rem' }}>
                        <input
                          type="color"
                          value={item.base.visual.color}
                          onChange={(e) => handleCellChange(item.id, 'base.visual.color', e.target.value)}
                          style={{ 
                            width: '28px', 
                            height: '28px', 
                            border: '2px solid rgba(255,255,255,0.3)', 
                            borderRadius: '6px',
                            cursor: 'pointer',
                            padding: 0
                          }}
                          title={item.base.visual.color}
                        />
                      </td>
                      <td style={{ background: 'rgba(100, 100, 255, 0.08)', maxWidth: '180px' }}>
                        {renderTextInput(item, 'base.word', item.base.word || '', 25)}
                      </td>
                      <td style={{ background: 'rgba(100, 100, 255, 0.08)', maxWidth: '200px' }}>
                        {renderTextInput(item, 'base.context', item.base.context || '', 30)}
                      </td>
                      <td style={{ background: 'rgba(100, 100, 255, 0.08)', textAlign: 'center', fontSize: '0.85rem', padding: '0.3rem' }}>
                        {item.base.visual.variant === 'hexagon' && '⬡'}
                        {item.base.visual.variant === 'star' && '★'}
                        {item.base.visual.variant === 'bubble' && '○'}
                        {item.base.visual.variant === 'spike' && '✦'}
                        {item.base.visual.variant === 'square' && '■'}
                        {item.base.visual.variant === 'diamond' && '◆'}
                      </td>
                      <td style={{ background: 'rgba(100, 100, 255, 0.08)', textAlign: 'center', fontSize: '0.7rem', padding: '0.3rem' }}>
                        {(item.base.visual.fontSize || 1.0).toFixed(1)}
                      </td>
                      <td style={{ background: 'rgba(100, 100, 255, 0.08)', textAlign: 'center', padding: '0.3rem' }}>
                        {item.base.visual.glow ? '✨' : ''}
                      </td>
                      <td style={{ background: 'rgba(100, 100, 255, 0.08)', textAlign: 'center', padding: '0.3rem' }}>
                        {item.base.visual.pulsate ? '💓' : ''}
                      </td>
                    </tr>

                    {/* Line 2: Correct Entries Row */}
                    <tr key={`${item.id}-correct`} className="editor-table-3line-row" data-item-id={item.id} style={{ borderTop: '1px solid rgba(255, 255, 255, 0.05)' }}>
                      <td colSpan={7} style={{ background: 'rgba(76, 175, 80, 0.15)', padding: '0.5rem' }}>
                        <div className="editor-entry-container">
                          {item.correct.map((correct, index) => (
                            <div key={index} className="editor-entry-item">
                              <input
                                type="color"
                                value={correct.visual.color}
                                onChange={(e) => handleCellChange(item.id, `correct[${index}].visual.color`, e.target.value)}
                                style={{ 
                                  width: '24px', 
                                  height: '24px', 
                                  border: '2px solid rgba(76, 175, 80, 0.5)', 
                                  borderRadius: '4px',
                                  cursor: 'pointer',
                                  padding: 0,
                                  flexShrink: 0
                                }}
                                title={correct.visual.color}
                              />
                              <span style={{ fontSize: '0.75rem', fontWeight: 600, opacity: 0.7, flexShrink: 0 }}>
                                #{index + 1}
                              </span>
                              {renderTextInput(item, `correct[${index}].entry.word`, correct.entry.word || '', 20)}
                              <span style={{ fontSize: '0.7rem', opacity: 0.5, flexShrink: 0 }}>→</span>
                              {renderTextInput(item, `correct[${index}].context`, correct.context || '', 35)}
                            </div>
                          ))}
                          <button
                            className="editor-button small"
                            onClick={() => handleAddCorrectEntry(item.id)}
                            style={{ padding: '0.3rem 0.6rem', fontSize: '0.75rem', flexShrink: 0 }}
                            title="Add correct entry"
                          >
                            + ✅
                          </button>
                        </div>
                      </td>
                    </tr>

                    {/* Line 3: Distractor Entries Row */}
                    <tr key={`${item.id}-distractor`} className="editor-table-3line-row" data-item-id={item.id} style={{ borderTop: '1px solid rgba(255, 255, 255, 0.05)', borderBottom: '2px solid rgba(255, 255, 255, 0.15)' }}>
                      <td colSpan={7} style={{ background: 'rgba(244, 67, 54, 0.12)', padding: '0.5rem' }}>
                        <div className="editor-entry-container">
                          {item.distractors.map((distractor, index) => (
                            <div key={index} className="editor-entry-item">
                              <input
                                type="color"
                                value={distractor.visual.color}
                                onChange={(e) => handleCellChange(item.id, `distractors[${index}].visual.color`, e.target.value)}
                                style={{ 
                                  width: '24px', 
                                  height: '24px', 
                                  border: '2px solid rgba(244, 67, 54, 0.5)', 
                                  borderRadius: '4px',
                                  cursor: 'pointer',
                                  padding: 0,
                                  flexShrink: 0
                                }}
                                title={distractor.visual.color}
                              />
                              <span style={{ fontSize: '0.75rem', fontWeight: 600, opacity: 0.7, flexShrink: 0 }}>
                                #{index + 1}
                              </span>
                              {renderTextInput(item, `distractors[${index}].entry.word`, distractor.entry.word || '', 20)}
                              <span style={{ fontSize: '0.7rem', opacity: 0.5, flexShrink: 0 }}>↪</span>
                              {renderTextInput(item, `distractors[${index}].redirect`, distractor.redirect || '', 18)}
                              <span style={{ fontSize: '0.7rem', opacity: 0.5, flexShrink: 0 }}>→</span>
                              {renderTextInput(item, `distractors[${index}].context`, distractor.context || '', 35)}
                            </div>
                          ))}
                          <button
                            className="editor-button small"
                            onClick={() => handleAddDistractorEntry(item.id)}
                            style={{ padding: '0.3rem 0.6rem', fontSize: '0.75rem', flexShrink: 0 }}
                            title="Add distractor entry"
                          >
                            + ❌
                          </button>
                        </div>
                      </td>
                    </tr>
                  </>
                ) : (
                  // EXPANDED VIEW: One row per correct/distractor entry
                  <>
                    {/* Base row (always first) */}
                    <tr key={`${item.id}-base`} className="editor-table-3line-row" data-item-id={item.id} data-laser={laser} data-health={health} data-dirty={isDirtyRow ? '1' : undefined}>
                      <td rowSpan={3 + item.correct.length + item.distractors.length} style={{ verticalAlign: 'top', borderRight: '2px solid rgba(255,255,255,0.2)', padding: '0.3rem' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                          <button
                            className="editor-button small"
                            onClick={() => handleSaveItem(item)}
                            disabled={savingItems.has(item.id) || deletingItems.has(item.id)}
                            style={{ 
                              padding: '0.3rem 0.4rem', 
                              fontSize: '0.7rem',
                              width: '100%',
                              background: (savingItems.has(item.id) || deletingItems.has(item.id)) ? 'rgba(100, 100, 100, 0.5)' : 'rgba(33, 150, 243, 0.3)',
                              cursor: (savingItems.has(item.id) || deletingItems.has(item.id)) ? 'not-allowed' : 'pointer'
                            }}
                            title="Save this item to database"
                          >
                            {savingItems.has(item.id) ? '⏳' : '💾'}
                          </button>
                          <button
                            className="editor-button small danger"
                            onClick={() => handleDeleteItem(item)}
                            disabled={deletingItems.has(item.id) || savingItems.has(item.id)}
                            style={{ 
                              padding: '0.3rem 0.4rem', 
                              fontSize: '0.7rem',
                              width: '100%',
                              cursor: (deletingItems.has(item.id) || savingItems.has(item.id)) ? 'not-allowed' : 'pointer'
                            }}
                            title="Delete this item from database"
                          >
                            {deletingItems.has(item.id) ? '⏳' : '🗑️'}
                          </button>
                          <button
                            className="editor-button small primary"
                            onClick={() => selectItem(item.id)}
                            style={{ padding: '0.3rem 0.4rem', fontSize: '0.7rem', width: '100%' }}
                            title="Edit item in detail view"
                          >
                            ✏️
                          </button>
                          <button
                            className="editor-button small"
                            onClick={() => {
                              setEditingItem(item);
                              setShowTextParserModal(true);
                            }}
                            style={{ padding: '0.3rem 0.4rem', fontSize: '0.7rem', width: '100%' }}
                            title="Edit in text parser"
                          >
                            📝
                          </button>
                          <button
                            className="editor-button small"
                            onClick={() => handleQuickClone(item)}
                            style={{ padding: '0.3rem 0.4rem', fontSize: '0.7rem', width: '100%' }}
                            title="Clone with random spawn"
                          >
                            📋
                          </button>
                          <a
                            href={streetSmartsItemUrl(item.id)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="editor-button small"
                            style={{
                              padding: '0.3rem 0.4rem',
                              fontSize: '0.7rem',
                              width: '100%',
                              textAlign: 'center',
                              textDecoration: 'none',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              boxSizing: 'border-box',
                            }}
                            title="Open in StreetSmarts (?entry= deep link)"
                          >
                            🌐
                          </a>
                        </div>
                      </td>
                      <td rowSpan={3 + item.correct.length + item.distractors.length} style={{ 
                        verticalAlign: 'top', 
                        borderRight: '1px solid rgba(255,255,255,0.1)', 
                        padding: '0.5rem 0.3rem',
                        background: getChapterInfo(item).color,
                        textAlign: 'center'
                      }}>
                        <input
                          type="checkbox"
                          checked={selectedItems.has(item.id)}
                          onChange={() => handleToggleSelect(item.id)}
                          style={{ 
                            width: '18px', 
                            height: '18px',
                            cursor: 'pointer'
                          }}
                          title={`Chapter: ${getChapterInfo(item).name}\nID: ${getChapterInfo(item).id}\n\nSelect ${item.id}`}
                        />
                      </td>
                      <td rowSpan={3 + item.correct.length + item.distractors.length} style={{ 
                        fontFamily: 'monospace', 
                        fontSize: '0.7rem', 
                        verticalAlign: 'top', 
                        borderRight: '2px solid rgba(255,255,255,0.15)', 
                        padding: '0.4rem 0.3rem',
                        background: 'rgba(33, 150, 243, 0.02)',
                        color: 'rgba(255, 255, 255, 0.9)'
                      }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', alignItems: 'center' }}>
                          <div style={{ fontWeight: 500, fontSize: '0.75rem' }}>{item.id}</div>
                          <select
                            className="editor-table-input"
                            value={item.level}
                            onChange={(e) => handleCellChange(item.id, 'level', parseInt(e.target.value))}
                            style={{ 
                              padding: '0.2rem', 
                              width: '50px', 
                              fontSize: '0.7rem',
                              textAlign: 'center',
                              fontWeight: 600
                            }}
                          >
                            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(level => (
                              <option key={level} value={level}> {level}</option>
                            ))}
                          </select>
                          <input
                            type="checkbox"
                            checked={item.published !== false}
                            onChange={(e) => handleCellChange(item.id, 'published', e.target.checked)}
                            style={{ 
                              width: '16px', 
                              height: '16px',
                              cursor: 'pointer'
                            }}
                            title={item.published !== false ? 'Published' : 'Unpublished'}
                          />
                          <div
                            className="editor-game-toggle editor-game-toggle--compact"
                            title="Game: sw=both, s=StreetSmarts only, w=WordRush only"
                            role="group"
                            aria-label="Which games use this item"
                          >
                            {(['sw', 's', 'w'] as const).map((val) => {
                              const current = item.game ?? 'sw';
                              const active = current === val;
                              const labels: Record<string, string> = { sw: 'S+W', s: 'S', w: 'W' };
                              const t =
                                val === 'sw' ? 'Both games' : val === 's' ? 'StreetSmarts only' : 'WordRush only';
                              return (
                                <button
                                  key={val}
                                  type="button"
                                  className={`editor-game-toggle__btn editor-game-toggle__btn--${val}${active ? ' editor-game-toggle__btn--active' : ''}`}
                                  title={t}
                                  aria-pressed={active}
                                  onClick={() => handleCellChange(item.id, 'game', val)}
                                >
                                  {labels[val]}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </td>
                      {/* Base entry cells */}
                      <td style={{ background: 'rgba(100, 100, 255, 0.08)', textAlign: 'center', padding: '0.5rem' }}>
                        <input
                          type="color"
                          value={item.base.visual.color}
                          onChange={(e) => handleCellChange(item.id, 'base.visual.color', e.target.value)}
                          style={{ 
                            width: '32px', 
                            height: '32px', 
                            border: '2px solid rgba(255,255,255,0.3)', 
                            borderRadius: '6px',
                            cursor: 'pointer',
                            padding: 0
                          }}
                          title={item.base.visual.color}
                        />
                      </td>
                      <td style={{ background: 'rgba(100, 100, 255, 0.08)', fontWeight: 600, padding: '0.5rem', fontSize: '0.9rem' }}>
                        🎯 Base
                      </td>
                      <td style={{ background: 'rgba(100, 100, 255, 0.08)', padding: '0.5rem' }}>
                        {renderTextInput(item, 'base.word', item.base.word || '', 50)}
                      </td>
                      <td style={{ background: 'rgba(100, 100, 255, 0.08)', padding: '0.5rem' }}>
                        {renderTextInput(item, 'base.context', item.base.context || '', 120)}
                      </td>
                    </tr>
                    
                    {/* Correct entries (one row each) */}
                    {item.correct.map((correct, index) => (
                      <tr key={`${item.id}-correct-${index}`} style={{ borderTop: '1px solid rgba(255, 255, 255, 0.05)' }}>
                        <td style={{ background: 'rgba(76, 175, 80, 0.15)', textAlign: 'center', padding: '0.5rem' }}>
                          <input
                            type="color"
                            value={correct.visual.color}
                            onChange={(e) => handleCellChange(item.id, `correct[${index}].visual.color`, e.target.value)}
                            style={{ 
                              width: '32px', 
                              height: '32px', 
                              border: '2px solid rgba(76, 175, 80, 0.5)', 
                              borderRadius: '4px',
                              cursor: 'pointer',
                              padding: 0
                            }}
                            title={correct.visual.color}
                          />
                        </td>
                        <td style={{ background: 'rgba(76, 175, 80, 0.15)', fontWeight: 600, fontSize: '0.9rem', padding: '0.5rem' }}>
                          ✅ C{index + 1}
                        </td>
                        <td style={{ background: 'rgba(76, 175, 80, 0.15)', padding: '0.5rem' }}>
                          {renderTextInput(item, `correct[${index}].entry.word`, correct.entry.word || '', 50)}
                        </td>
                        <td style={{ background: 'rgba(76, 175, 80, 0.15)', padding: '0.5rem' }}>
                          {renderTextInput(item, `correct[${index}].context`, correct.context || '', 120)}
                        </td>
                      </tr>
                    ))}
                    
                    {/* Add correct button row */}
                    <tr style={{ borderTop: '1px solid rgba(255, 255, 255, 0.05)' }}>
                      <td colSpan={4} style={{ background: 'rgba(76, 175, 80, 0.08)', padding: '0.3rem', textAlign: 'center' }}>
                        <button
                          className="editor-button small"
                          onClick={() => handleAddCorrectEntry(item.id)}
                          style={{ padding: '0.3rem 0.8rem', fontSize: '0.8rem' }}
                          title="Add correct entry"
                        >
                          + ✅ Add Correct
                        </button>
                      </td>
                    </tr>
                    
                    {/* Distractor entries (one row each) */}
                    {item.distractors.map((distractor, index) => (
                      <tr key={`${item.id}-distractor-${index}`} style={{ borderTop: '1px solid rgba(255, 255, 255, 0.05)' }}>
                        <td style={{ background: 'rgba(244, 67, 54, 0.12)', textAlign: 'center', padding: '0.5rem' }}>
                          <input
                            type="color"
                            value={distractor.visual.color}
                            onChange={(e) => handleCellChange(item.id, `distractors[${index}].visual.color`, e.target.value)}
                            style={{ 
                              width: '32px', 
                              height: '32px', 
                              border: '2px solid rgba(244, 67, 54, 0.5)', 
                              borderRadius: '4px',
                              cursor: 'pointer',
                              padding: 0
                            }}
                            title={distractor.visual.color}
                          />
                        </td>
                        <td style={{ background: 'rgba(244, 67, 54, 0.12)', fontWeight: 600, fontSize: '0.9rem', padding: '0.5rem' }}>
                          ❌ D{index + 1}
                        </td>
                        <td style={{ background: 'rgba(244, 67, 54, 0.12)', padding: '0.5rem' }}>
                          {renderTextInput(item, `distractors[${index}].entry.word`, distractor.entry.word || '', 50)}
                        </td>
                        <td style={{ background: 'rgba(244, 67, 54, 0.12)', padding: '0.5rem' }}>
                          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'stretch', width: '100%' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', width: '180px', flexShrink: 0 }}>
                              <span style={{ fontSize: '0.8rem', opacity: 0.7, flexShrink: 0 }}>↪</span>
                              <div style={{ flex: '1 1 0%', minWidth: 0 }}>
                                {renderTextInput(item, `distractors[${index}].redirect`, distractor.redirect || '', 40)}
                              </div>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', flex: '1 1 0%', minWidth: 0 }}>
                              <span style={{ fontSize: '0.8rem', opacity: 0.7, flexShrink: 0 }}>→</span>
                              <div style={{ flex: '1 1 0%', minWidth: 0 }}>
                                {renderTextInput(item, `distractors[${index}].context`, distractor.context || '', 120)}
                              </div>
                            </div>
                          </div>
                        </td>
                      </tr>
                    ))}
                    
                    {/* Add distractor button row */}
                    <tr style={{ borderTop: '1px solid rgba(255, 255, 255, 0.05)', borderBottom: '2px solid rgba(255, 255, 255, 0.15)' }}>
                      <td colSpan={4} style={{ background: 'rgba(244, 67, 54, 0.08)', padding: '0.3rem', textAlign: 'center' }}>
                        <button
                          className="editor-button small"
                          onClick={() => handleAddDistractorEntry(item.id)}
                          style={{ padding: '0.3rem 0.8rem', fontSize: '0.8rem' }}
                          title="Add distractor entry"
                        >
                          + ❌ Add Distractor
                        </button>
                      </td>
                    </tr>
                  </>
                )}
              </React.Fragment>
              );
            })}
            {windowed.bottomPad > 0 ? (
              <tr>
                <td colSpan={tableColCount} style={{ height: windowed.bottomPad, padding: 0, border: 'none' }} />
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      {(selectedItems.size > 0 || undoEntry) && (
        <div className="editor-selection-dock">
          {selectedItems.size > 0 && (
            <>
              <strong>{selectedItems.size} ausgewählt</strong>
              <button type="button" className="editor-button small" onClick={() => handleBulkLevelChange(-1)}>Level −1</button>
              <button type="button" className="editor-button small" onClick={() => handleBulkLevelChange(1)}>Level +1</button>
              <button type="button" className="editor-button small" onClick={() => handleBulkPublishSet(true)}>Veröffentlichen</button>
              <button type="button" className="editor-button small" onClick={() => handleBulkPublishSet(false)}>Entwurf</button>
              <button type="button" className="editor-button small" onClick={handleRedistributeSpawns}>Spawns</button>
              <button type="button" className="editor-button small danger" onClick={handleBulkDelete} disabled={deletingItems.size > 0}>Löschen</button>
              <button
                type="button"
                className="editor-button small"
                onClick={() => setSelectedItems(new Set())}
                title="Auswahl aufheben"
                aria-label="Auswahl aufheben"
              >
                ×
              </button>
            </>
          )}
          {undoEntry ? (
            <button type="button" className="editor-undo-chip" onClick={undoBulk}>
              ↺ {undoEntry.label} · Rückgängig
            </button>
          ) : null}
        </div>
      )}

      {filteredItems.length === 0 && (
        <div style={{ 
          padding: '4rem', 
          textAlign: 'center', 
          color: 'rgba(255, 255, 255, 0.5)' 
        }}>
          {debouncedQuery ? 'Keine Runden passen zur Suche.' : 'Noch keine Runden in diesem Kapitel.'}
        </div>
      )}
    </div>
  );
}

