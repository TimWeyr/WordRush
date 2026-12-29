import { useMemo, useState } from 'react';
import type { Item } from '@/types/content.types';

interface ValidationIssue {
  type: 'error' | 'warning';
  itemId: string;
  message: string;
}

interface ItemValidationResult {
  issues: ValidationIssue[];
  hasErrors: boolean;
}

interface ValidationPanelProps {
  items: Item[];
  onJumpToItem: (itemId: string) => void;
  onClose?: () => void;
}

const MAX_CONTEXT_LENGTH = 60;
const itemCache = new WeakMap<Item, ItemValidationResult>();

function validateSingleItem(item: Item): ItemValidationResult {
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

  // Duplicate words within item (trimmed, case-insensitive)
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

export function ValidationPanel({ items, onJumpToItem, onClose }: ValidationPanelProps) {
  const [filter, setFilter] = useState<'all' | 'error' | 'warning'>('all');
  const [showAll, setShowAll] = useState(false);

  const validation = useMemo(() => {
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
          itemId: id,
          message: `Doppelte ID „${id}“ (${count}× vorhanden)`,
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

    // Always list errors before warnings so critical problems are never buried
    const issues = [...errorIssues, ...warningIssues];
    return {
      issues,
      validCount,
      errorCount: errorIssues.length,
      warningCount: warningIssues.length,
    };
  }, [items]);

  const filteredIssues = useMemo(() => {
    if (filter === 'all') return validation.issues;
    return validation.issues.filter(i => i.type === filter);
  }, [validation.issues, filter]);

  const visibleIssues = showAll ? filteredIssues : filteredIssues.slice(0, 20);

  return (
    <aside className="editor-validation-panel" aria-label="Validierung">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
        <h3 className="editor-validation-title" style={{ margin: 0 }}>
          ✅ Validierung
        </h3>
        {onClose && (
          <button
            type="button"
            className="editor-button small"
            onClick={onClose}
            aria-label="Validierung schließen"
            title="Panel schließen"
            style={{ padding: '0.2rem 0.5rem' }}
          >
            ×
          </button>
        )}
      </div>

      <div className="editor-validation-summary">
        <div className="editor-validation-stat">
          <span style={{ color: '#4CAF50' }}>✅ Fehlerfrei</span>
          <span style={{ fontWeight: 600 }}>{validation.validCount}</span>
        </div>
        {validation.errorCount > 0 && (
          <div className="editor-validation-stat">
            <span style={{ color: '#f44336' }}>❌ Fehler</span>
            <span style={{ fontWeight: 600 }}>{validation.errorCount}</span>
          </div>
        )}
        {validation.warningCount > 0 && (
          <div className="editor-validation-stat">
            <span style={{ color: '#FFC107' }}>⚠️ Warnungen</span>
            <span style={{ fontWeight: 600 }}>{validation.warningCount}</span>
          </div>
        )}
      </div>

      {validation.issues.length > 0 && (
        <>
          <div style={{ display: 'flex', gap: '0.35rem', marginTop: '0.75rem' }}>
            <button
              type="button"
              className={`editor-button small ${filter === 'all' ? 'primary' : ''}`}
              onClick={() => setFilter('all')}
              style={{ flex: 1, fontSize: '0.75rem', padding: '0.25rem 0.4rem' }}
            >
              Alle ({validation.issues.length})
            </button>
            <button
              type="button"
              className={`editor-button small ${filter === 'error' ? 'primary' : ''}`}
              onClick={() => setFilter('error')}
              style={{ flex: 1, fontSize: '0.75rem', padding: '0.25rem 0.4rem' }}
            >
              Fehler ({validation.errorCount})
            </button>
            <button
              type="button"
              className={`editor-button small ${filter === 'warning' ? 'primary' : ''}`}
              onClick={() => setFilter('warning')}
              style={{ flex: 1, fontSize: '0.75rem', padding: '0.25rem 0.4rem' }}
            >
              Warn. ({validation.warningCount})
            </button>
          </div>

          <hr style={{
            border: 'none',
            borderTop: '1px solid rgba(255, 255, 255, 0.1)',
            margin: '0.75rem 0',
          }} />

          <div className="editor-validation-issues">
            {visibleIssues.map((issue, index) => (
              <div key={`${issue.type}-${issue.itemId}-${issue.message}-${index}`} className={`editor-validation-issue ${issue.type}`}>
                <div style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: '0.4rem',
                }}>
                  <strong>{issue.itemId}</strong>
                  <button
                    type="button"
                    className="editor-button small"
                    aria-label={`Zu Runde ${issue.itemId} springen`}
                    onClick={() => onJumpToItem(issue.itemId)}
                    style={{ padding: '0.25rem 0.5rem', fontSize: '0.75rem' }}
                  >
                    Öffnen
                  </button>
                </div>
                <div style={{ fontSize: '0.8rem', opacity: 0.9 }}>
                  {issue.type === 'error' ? '❌ ' : '⚠️ '}
                  {issue.message}
                </div>
              </div>
            ))}

            {filteredIssues.length > 20 && (
              <button
                type="button"
                className="editor-button small"
                onClick={() => setShowAll(prev => !prev)}
                style={{ width: '100%', marginTop: '0.5rem' }}
              >
                {showAll ? 'Weniger anzeigen' : `Alle ${filteredIssues.length} Meldungen anzeigen`}
              </button>
            )}
          </div>
        </>
      )}

      {validation.issues.length === 0 && (
        <div style={{
          textAlign: 'center',
          padding: '2rem 1rem',
          color: '#4CAF50',
        }}>
          <div style={{ fontSize: '2rem', marginBottom: '0.5rem' }}>🎉</div>
          <div style={{ fontSize: '0.9rem', fontWeight: 600 }}>
            Alle Runden gültig!
          </div>
          <div style={{ fontSize: '0.8rem', opacity: 0.8, marginTop: '0.25rem' }}>
            Keine Fehler oder Warnungen gefunden.
          </div>
        </div>
      )}
    </aside>
  );
}
