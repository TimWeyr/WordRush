import type { Item } from '@/types/content.types';

export interface ValidationIssue {
  type: 'error' | 'warning';
  itemId: string;
  message: string;
}

export interface ItemValidationResult {
  issues: ValidationIssue[];
  hasErrors: boolean;
}

export interface ValidationSummary {
  issues: ValidationIssue[];
  validCount: number;
  errorCount: number;
  warningCount: number;
}

export const MAX_CONTEXT_LENGTH = 60;

const itemCache = new WeakMap<Item, ItemValidationResult>();

export function validateSingleItem(item: Item): ItemValidationResult {
  const cached = itemCache.get(item);
  if (cached) return cached;

  const issues: ValidationIssue[] = [];
  let hasErrors = false;
  const itemId = item.id || '(ohne ID)';

  if (!item.id || item.id.trim() === '') {
    issues.push({ type: 'error', itemId, message: 'Runden-ID fehlt' });
    hasErrors = true;
  }

  const baseWord = item.base?.word?.trim() ?? '';
  if (!baseWord) {
    issues.push({ type: 'error', itemId, message: 'Basiswort fehlt' });
    hasErrors = true;
  }

  const baseCtxLen = (item.base?.context ?? '').length;
  if (baseCtxLen > MAX_CONTEXT_LENGTH) {
    issues.push({
      type: 'warning',
      itemId,
      message: `Basis-Kontext zu lang (${baseCtxLen}/${MAX_CONTEXT_LENGTH} Zeichen)`,
    });
  }

  const corrects = item.correct ?? [];
  if (corrects.length === 0) {
    issues.push({ type: 'error', itemId, message: 'Keine richtige Antwort definiert' });
    hasErrors = true;
  }

  corrects.forEach((correct, index) => {
    const word = correct.entry?.word?.trim() ?? '';
    if (!word) {
      issues.push({ type: 'error', itemId, message: `Antwort #${index + 1}: Wort fehlt` });
      hasErrors = true;
    }
    const ctxLen = (correct.context ?? '').length;
    if (ctxLen > MAX_CONTEXT_LENGTH) {
      issues.push({
        type: 'warning',
        itemId,
        message: `Antwort #${index + 1}: Kontext zu lang (${ctxLen}/${MAX_CONTEXT_LENGTH} Zeichen)`,
      });
    }
  });

  const distractors = item.distractors ?? [];
  if (distractors.length < 2) {
    issues.push({
      type: 'warning',
      itemId,
      message: `Nur ${distractors.length} Ablenker (empfohlen: ≥ 2)`,
    });
  }

  distractors.forEach((distractor, index) => {
    const word = distractor.entry?.word?.trim() ?? '';
    if (!word) {
      issues.push({ type: 'error', itemId, message: `Ablenker #${index + 1}: Wort fehlt` });
      hasErrors = true;
    }
    const ctxLen = (distractor.context ?? '').length;
    if (ctxLen > MAX_CONTEXT_LENGTH) {
      issues.push({
        type: 'warning',
        itemId,
        message: `Ablenker #${index + 1}: Kontext zu lang (${ctxLen}/${MAX_CONTEXT_LENGTH} Zeichen)`,
      });
    }
  });

  const rawWords = [
    item.base?.word,
    ...corrects.map(c => c.entry?.word),
    ...distractors.map(d => d.entry?.word),
  ]
    .map(w => w?.trim() ?? '')
    .filter(Boolean);

  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const w of rawWords) {
    const lower = w.toLowerCase();
    if (seen.has(lower)) duplicates.add(w);
    else seen.add(lower);
  }
  if (duplicates.size > 0) {
    issues.push({
      type: 'warning',
      itemId,
      message: `Doppelte Wörter in der Runde: ${[...duplicates].join(', ')}`,
    });
  }

  if (!item.base?.visual?.color) {
    issues.push({ type: 'warning', itemId, message: 'Basis-Objekt ohne Farbe' });
  }

  const result: ItemValidationResult = { issues, hasErrors };
  itemCache.set(item, result);
  return result;
}

export function validateItems(items: readonly Item[]): ValidationSummary {
  const errorIssues: ValidationIssue[] = [];
  const warningIssues: ValidationIssue[] = [];
  let validCount = 0;

  const idCounts = new Map<string, number>();
  for (const item of items) {
    idCounts.set(item.id, (idCounts.get(item.id) ?? 0) + 1);
  }

  idCounts.forEach((count, id) => {
    if (count > 1) {
      errorIssues.push({
        type: 'error',
        itemId: id || '(ohne ID)',
        message: `Doppelte ID „${id || '(leer)'}“ (${count}× vorhanden)`,
      });
    }
  });

  for (const item of items) {
    const result = validateSingleItem(item);
    const hasDupId = (idCounts.get(item.id) ?? 0) > 1;
    for (const issue of result.issues) {
      if (issue.type === 'error') errorIssues.push(issue);
      else warningIssues.push(issue);
    }
    if (!result.hasErrors && !hasDupId) {
      validCount += 1;
    }
  }

  const issues = [...errorIssues, ...warningIssues];
  return {
    issues,
    validCount,
    errorCount: errorIssues.length,
    warningCount: warningIssues.length,
  };
}
