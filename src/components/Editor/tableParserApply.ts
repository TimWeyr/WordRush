import type { Item, VisualConfig } from '@/types/content.types';
import { distributeCorrectAndDistractors } from '@/utils/spawnDistribution';
import type { ParsedItemData } from './textParser';

const VISUAL_VARIANTS = ['hexagon', 'star', 'bubble', 'spike', 'square', 'diamond'] as const;

export function newVisual(rand: () => number = Math.random): VisualConfig {
  return {
    color: '#' + Math.floor(rand() * 16777215).toString(16).padStart(6, '0'),
    variant: VISUAL_VARIANTS[Math.floor(rand() * VISUAL_VARIANTS.length)],
    fontSize: 0.9 + rand() * 0.3,
  };
}

export function newSpeed(kind: 'correct' | 'distractor', rand: () => number = Math.random): number {
  return kind === 'correct' ? 0.9 + rand() * 0.2 : 1.1 + rand() * 0.3;
}

export interface ApplyParsedWarning {
  severity: 'error' | 'warning';
  message: string;
}

export interface ApplyParsedResult {
  nextItems: Item[];
  itemsToSave: Item[];
  newItems: Item[];
  warnings: ApplyParsedWarning[];
  updateCount: number;
  createCount: number;
}

export interface ApplyParsedOptions {
  chapterId: string;
  themeId: string;
  rand?: () => number;
}

/**
 * Pure merge of parsed text-parser items into an existing chapter's item list.
 * - Updates existing items matched by `rid` (preserving visual/spawn settings of matched words).
 * - Creates new items with incremented chapter-prefixed IDs when `rid` is absent.
 */
export function applyParsedItems(
  currentItems: readonly Item[],
  parsedDataArray: readonly ParsedItemData[],
  options: ApplyParsedOptions,
): ApplyParsedResult {
  const { chapterId, themeId, rand = Math.random } = options;
  const existingById = new Map(currentItems.map((item) => [item.id, item]));
  const itemsToSave: Item[] = [];
  const warnings: ApplyParsedWarning[] = [];

  const randomSpawn = () => 0.1 + rand() * 0.8;

  let currentMaxId = currentItems.reduce((max, item) => {
    const match = item.id.match(/\d+$/);
    if (match) {
      const num = parseInt(match[0], 10);
      return Math.max(max, num);
    }
    return max;
  }, 0);

  for (const parsedData of parsedDataArray) {
    const targetChapterId = parsedData.cid || chapterId;
    const roundId = parsedData.rid;

    if (!targetChapterId || targetChapterId === 'null' || targetChapterId === 'UNKNOWN') {
      warnings.push({
        severity: 'error',
        message: `⚠️ Ungültige Kapitel-ID: „${targetChapterId}“. Bitte cid. angeben oder ein Kapitel wählen.`,
      });
      continue;
    }

    if (roundId) {
      const existingItem = existingById.get(roundId);
      if (!existingItem) {
        warnings.push({
          severity: 'warning',
          message: `⚠️ Runde ${roundId} nicht gefunden – Update übersprungen`,
        });
        continue;
      }

      const parsedCorrectByWord = new Map(parsedData.corrects.map((c) => [c.word, c]));
      const existingCorrectWords = new Set(existingItem.correct.map((e) => e.entry.word));

      const updatedCorrects = existingItem.correct.map((existing) => {
        const parsed = existing.entry.word ? parsedCorrectByWord.get(existing.entry.word) : undefined;
        if (!parsed) return existing;
        return {
          ...existing,
          context: parsed.context,
          collectionOrder: parsed.order,
          level: parsed.level,
        };
      });

      for (const c of parsedData.corrects) {
        if (!existingCorrectWords.has(c.word)) {
          updatedCorrects.push({
            entry: { word: c.word, type: 'word' as const },
            spawnPosition: randomSpawn(),
            spawnSpread: 0.05 + rand() * 0.05,
            speed: newSpeed('correct', rand),
            points: 10,
            pattern: 'single' as const,
            context: c.context,
            collectionOrder: c.order,
            level: c.level,
            visual: newVisual(rand),
          });
        }
      }

      const parsedDistractorByWord = new Map(parsedData.distractors.map((d) => [d.word, d]));
      const existingDistractorWords = new Set(existingItem.distractors.map((e) => e.entry.word));

      const updatedDistractors = existingItem.distractors.map((existing) => {
        const parsed = existing.entry.word ? parsedDistractorByWord.get(existing.entry.word) : undefined;
        if (!parsed) return existing;
        return {
          ...existing,
          redirect: parsed.redirect,
          context: parsed.context,
          level: parsed.level,
        };
      });

      for (const d of parsedData.distractors) {
        if (!existingDistractorWords.has(d.word)) {
          updatedDistractors.push({
            entry: { word: d.word, type: 'word' as const },
            spawnPosition: randomSpawn(),
            spawnSpread: 0.05 + rand() * 0.05,
            speed: newSpeed('distractor', rand),
            points: 10,
            damage: 1,
            redirect: d.redirect,
            context: d.context,
            level: d.level,
            visual: newVisual(rand),
          });
        }
      }

      const updatedItem: Item = {
        ...existingItem,
        chapter: targetChapterId,
        level: parsedData.level,
        game: parsedData.game ?? existingItem.game,
        base: {
          ...existingItem.base,
          context: parsedData.baseContext,
        },
        correct: updatedCorrects,
        distractors: updatedDistractors,
        meta: {
          ...existingItem.meta,
          source: parsedData.source ?? existingItem.meta.source,
          detail: parsedData.detail ?? existingItem.meta.detail,
          tags: parsedData.tags ?? existingItem.meta.tags,
        },
      };

      itemsToSave.push(updatedItem);
    } else {
      currentMaxId += 1;
      const newId = `${targetChapterId}_${String(currentMaxId).padStart(3, '0')}`;

      const correctWords = parsedData.corrects.map((c) => c.word);
      const distractorWords = parsedData.distractors.map((d) => d.word);
      const { corrects: correctDist, distractors: distractorDist } =
        distributeCorrectAndDistractors(correctWords, distractorWords);

      const correctEntries = parsedData.corrects.map((c, idx) => ({
        entry: { word: c.word, type: 'word' as const },
        spawnPosition: correctDist[idx]?.position ?? randomSpawn(),
        spawnSpread: correctDist[idx]?.spread ?? 0.05,
        speed: newSpeed('correct', rand),
        points: 10,
        pattern: 'single' as const,
        context: c.context,
        collectionOrder: c.order,
        level: c.level,
        visual: newVisual(rand),
      }));

      const distractors = parsedData.distractors.map((d, idx) => ({
        entry: { word: d.word, type: 'word' as const },
        spawnPosition: distractorDist[idx]?.position ?? randomSpawn(),
        spawnSpread: distractorDist[idx]?.spread ?? 0.05,
        speed: newSpeed('distractor', rand),
        points: 10,
        damage: 1,
        redirect: d.redirect,
        context: d.context,
        level: d.level,
        visual: newVisual(rand),
      }));

      const newItem: Item = {
        id: newId,
        theme: themeId,
        chapter: targetChapterId,
        level: parsedData.level,
        published: true,
        game: parsedData.game,
        base: {
          word: parsedData.base,
          type: 'word',
          context: parsedData.baseContext,
          visual: newVisual(rand),
        },
        correct: correctEntries,
        distractors,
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

      itemsToSave.push(newItem);
    }
  }

  const processedById = new Map(itemsToSave.map((item) => [item.id, item]));
  const updatedItems = currentItems.map((item) => processedById.get(item.id) || item);
  const newItems = itemsToSave.filter((item) => !existingById.has(item.id));
  const createCount = newItems.length;
  const updateCount = itemsToSave.length - createCount;

  return {
    nextItems: [...updatedItems, ...newItems],
    itemsToSave,
    newItems,
    warnings,
    updateCount,
    createCount,
  };
}
