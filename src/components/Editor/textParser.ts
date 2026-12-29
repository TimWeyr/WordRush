import type { Item } from '@/types/content.types';

export interface ParsedItemData {
  cid?: string; // Chapter ID (from cid. line) - enables cross-chapter updates
  rid?: string; // Round ID (from rid. line) - identifies existing item to update
  base: string;
  baseContext?: string; // Optional context for base word (after pipe in b. line)
  corrects: Array<{ word: string; context: string; order: number; level?: number }>;
  distractors: Array<{ word: string; redirect: string; context: string; level?: number }>;
  level: number; // Round-level difficulty (1-10)
  game?: 'sw' | 's' | 'w'; // Which game(s) use this round (from g. line)
  source?: string; // Optional source (from s. line)
  detail?: string; // Optional detail (from s. line)
  tags?: string[]; // Optional tags (from t. line, pipe-separated)
}

export interface ValidationError {
  line: number;
  message: string;
}

/** Encode newlines in context fields for the text parser format */
export const encodeNl = (text: string): string => text.replace(/\r\n/g, '\n').replace(/\n/g, '/n');

/** Decode /n escape sequences back to real newlines */
export const decodeNl = (text: string): string => text.replace(/\/n/g, '\n');

/**
 * Convert Item to text format (reverse transformation)
 * For editing existing items in text parser
 */
export function itemToText(item: Item, chapterId?: string): string {
  const lines: string[] = [];

  const effectiveChapterId = chapterId || item.chapter || 'UNKNOWN';
  lines.push(`cid. ${effectiveChapterId}`);
  lines.push(`rid. ${item.id}`);
  lines.push('');

  if (item.base.context) {
    lines.push(`b. ${item.base.word} | ${encodeNl(item.base.context)}`);
  } else {
    lines.push(`b. ${item.base.word}`);
  }

  item.correct.forEach(correct => {
    const word = correct.entry.word || '';
    const context = encodeNl(correct.context || '');
    const order = correct.collectionOrder ?? 0;
    const level = correct.level ?? 1;
    lines.push(`c. ${word} | ${context} | ${order} | ${level}`);
  });

  item.distractors.forEach(distractor => {
    const word = distractor.entry.word || '';
    const redirect = distractor.redirect || '';
    const context = encodeNl(distractor.context || '');
    const level = distractor.level ?? 1;
    lines.push(`d. ${word} | ${redirect} | ${context} | ${level}`);
  });

  if (item.meta.source || item.meta.detail) {
    const source = item.meta.source || '';
    const detail = encodeNl(item.meta.detail || '');
    if (detail) {
      lines.push(`s. ${source} | ${detail}`);
    } else if (source) {
      lines.push(`s. ${source}`);
    }
  }

  if (item.meta.tags && item.meta.tags.length > 0) {
    lines.push(`t. ${item.meta.tags.join(' | ')}`);
  }

  if (item.game && item.game !== 'sw') {
    lines.push(`g. ${item.game}`);
  }

  lines.push(`l. ${item.level}`);

  return lines.join('\n');
}

function isItemComplete(item: Partial<ParsedItemData> | null): item is ParsedItemData {
  if (!item) return false;
  if (typeof item.base !== 'string' || item.base.length === 0) return false;
  if (!Array.isArray(item.corrects) || item.corrects.length === 0) return false;
  return true;
}

function completeItem(item: Partial<ParsedItemData>, defaultLevel: number): ParsedItemData {
  return {
    cid: item.cid,
    rid: item.rid,
    base: item.base!,
    baseContext: item.baseContext,
    corrects: item.corrects!,
    distractors: item.distractors || [],
    level: item.level || defaultLevel,
    game: item.game,
    source: item.source,
    detail: item.detail,
    tags: item.tags || [],
  };
}

/**
 * Parse text into structured items (multi-item support).
 * Keeps pending cid./rid. isolated per item so IDs never leak across items.
 */
export function parseText(inputText: string): { data: ParsedItemData[] | null; errors: ValidationError[] } {
  const numberedLines = inputText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((raw, idx) => ({ line: raw.trim(), lineNum: idx + 1 }))
    .filter(({ line }) => line.length > 0 && !line.startsWith('#'));

  const parseErrors: ValidationError[] = [];
  const items: ParsedItemData[] = [];
  let currentItem: Partial<ParsedItemData> | null = null;
  let currentItemStartLine = 0;
  let pendingCid: string | undefined;
  let pendingRid: string | undefined;
  let currentLevel = 1;

  const finalizeCurrentItem = () => {
    if (!currentItem) return;
    if (isItemComplete(currentItem)) {
      items.push(completeItem(currentItem, currentLevel));
    } else {
      const missing: string[] = [];
      if (typeof currentItem.base !== 'string' || currentItem.base.length === 0) missing.push('base');
      if (!Array.isArray(currentItem.corrects) || currentItem.corrects.length === 0) missing.push('corrects');
      parseErrors.push({
        line: currentItemStartLine,
        message: `Incomplete item: missing ${missing.join(', ')}`,
      });
    }
    currentItem = null;
    currentItemStartLine = 0;
  };

  for (const { line, lineNum } of numberedLines) {
    const lowerLine = line.toLowerCase();

    if (lowerLine.startsWith('cid.')) {
      const content = line.substring(4).trim();
      if (content.length === 0) {
        parseErrors.push({ line: lineNum, message: 'Chapter ID (cid.) cannot be empty' });
      } else if (
        currentItem &&
        currentItem.cid === undefined &&
        (currentItem.corrects?.length ?? 0) === 0 &&
        (currentItem.distractors?.length ?? 0) === 0
      ) {
        currentItem.cid = content;
      } else {
        if (currentItem) finalizeCurrentItem();
        pendingCid = content;
      }
    } else if (lowerLine.startsWith('rid.')) {
      const content = line.substring(4).trim();
      if (content.length === 0) {
        parseErrors.push({ line: lineNum, message: 'Round ID (rid.) cannot be empty' });
      } else if (
        currentItem &&
        currentItem.rid === undefined &&
        (currentItem.corrects?.length ?? 0) === 0 &&
        (currentItem.distractors?.length ?? 0) === 0
      ) {
        currentItem.rid = content;
      } else {
        if (currentItem) finalizeCurrentItem();
        pendingRid = content;
      }
    } else if (lowerLine.startsWith('b.')) {
      finalizeCurrentItem();

      const content = line.substring(2).trim();
      const parts = content.split('|').map(p => p.trim());
      const baseWord = parts[0] || '';
      const baseContext = parts[1] ? decodeNl(parts[1]) : undefined;

      const cid = pendingCid;
      const rid = pendingRid;
      pendingCid = undefined;
      pendingRid = undefined;

      if (baseWord.length === 0) {
        parseErrors.push({ line: lineNum, message: 'Base word cannot be empty' });
        currentItem = null;
      } else {
        currentItemStartLine = lineNum;
        currentItem = {
          cid,
          rid,
          base: baseWord,
          baseContext,
          corrects: [],
          distractors: [],
          level: currentLevel,
        };
      }
    } else if (lowerLine.startsWith('c.')) {
      if (!currentItem || !currentItem.base) {
        parseErrors.push({ line: lineNum, message: 'Correct entry must come after a base word (b.)' });
        continue;
      }

      const content = line.substring(2).trim();
      const parts = content.split('|').map(p => p.trim());
      const word = parts[0] || '';
      const context = decodeNl(parts[1] || '');
      const orderStr = parts[2] || '0';
      const levelStr = parts[3] || '1';
      const order = parseInt(orderStr, 10);
      const level = parseInt(levelStr, 10);

      if (isNaN(order)) {
        parseErrors.push({ line: lineNum, message: `Invalid order number: ${orderStr}` });
      } else if (isNaN(level) || level < 1 || level > 10) {
        parseErrors.push({ line: lineNum, message: `Invalid level: ${levelStr} (must be 1-10)` });
      } else if (word.length === 0) {
        parseErrors.push({ line: lineNum, message: 'Correct word cannot be empty' });
      } else {
        currentItem.corrects!.push({ word, context, order, level });
      }
    } else if (lowerLine.startsWith('d.')) {
      if (!currentItem || !currentItem.base) {
        parseErrors.push({ line: lineNum, message: 'Distractor entry must come after a base word (b.)' });
        continue;
      }

      const content = line.substring(2).trim();
      const parts = content.split('|').map(p => p.trim());
      const word = parts[0] || '';
      const redirect = parts[1] || '';
      const context = decodeNl(parts[2] || '');
      const levelStr = parts[3] || '1';
      const level = parseInt(levelStr, 10);

      if (isNaN(level) || level < 1 || level > 10) {
        parseErrors.push({ line: lineNum, message: `Invalid level: ${levelStr} (must be 1-10)` });
      } else if (word.length === 0) {
        parseErrors.push({ line: lineNum, message: 'Distractor word cannot be empty' });
      } else {
        currentItem.distractors!.push({ word, redirect, context, level });
      }
    } else if (lowerLine.startsWith('s.')) {
      if (!currentItem || !currentItem.base) {
        parseErrors.push({ line: lineNum, message: 'Source entry must come after a base word (b.)' });
        continue;
      }

      const content = line.substring(2).trim();
      const parts = content.split('|').map(p => p.trim());
      const source = parts[0] || '';
      const detail = decodeNl(parts.slice(1).join(' | ').trim());

      if (source.length === 0 && detail.length === 0) {
        parseErrors.push({ line: lineNum, message: 'Source or detail cannot both be empty' });
      } else {
        currentItem.source = source || undefined;
        currentItem.detail = detail || undefined;
      }
    } else if (lowerLine.startsWith('t.')) {
      if (!currentItem || !currentItem.base) {
        parseErrors.push({ line: lineNum, message: 'Tags entry must come after a base word (b.)' });
        continue;
      }

      const content = line.substring(2).trim();
      if (content.length === 0) {
        parseErrors.push({ line: lineNum, message: 'Tags entry cannot be empty' });
      } else {
        const tags = content.split('|').map(t => t.trim()).filter(t => t.length > 0);
        if (tags.length === 0) {
          parseErrors.push({ line: lineNum, message: 'At least one tag is required' });
        } else {
          currentItem.tags = tags;
        }
      }
    } else if (lowerLine.startsWith('g.')) {
      if (!currentItem || !currentItem.base) {
        parseErrors.push({ line: lineNum, message: 'Game entry (g.) must come after a base word (b.)' });
        continue;
      }
      const content = line.substring(2).trim().toLowerCase();
      const validValues = ['sw', 'ws', 's', 'w'];
      if (!validValues.includes(content)) {
        parseErrors.push({ line: lineNum, message: `Invalid game value: "${content}" (must be sw, s, or w)` });
      } else {
        currentItem.game = (content === 'ws' ? 'sw' : content) as 'sw' | 's' | 'w';
      }
    } else if (lowerLine.startsWith('l.')) {
      const levelStr = line.substring(2).trim();
      const parsedLevel = parseInt(levelStr, 10);

      if (isNaN(parsedLevel) || parsedLevel < 1 || parsedLevel > 10) {
        parseErrors.push({ line: lineNum, message: `Invalid level: ${levelStr} (must be 1-10)` });
      } else {
        currentLevel = parsedLevel;
        if (currentItem) {
          currentItem.level = parsedLevel;
        }
      }
    } else {
      parseErrors.push({ line: lineNum, message: `Unknown line format: ${line}` });
    }
  }

  finalizeCurrentItem();

  if (pendingCid !== undefined || pendingRid !== undefined) {
    parseErrors.push({ line: 0, message: 'Dangling cid./rid. without a following base word (b.)' });
  }

  if (items.length === 0 && parseErrors.length === 0) {
    parseErrors.push({ line: 0, message: 'At least one item (b. line) is required' });
  }

  if (parseErrors.length > 0) {
    return { data: null, errors: parseErrors };
  }

  return { data: items, errors: [] };
}
