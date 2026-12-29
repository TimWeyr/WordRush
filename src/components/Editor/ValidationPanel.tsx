import { useMemo, useState } from 'react';
import type { Item } from '@/types/content.types';
import { validateItems } from './editorValidation';

interface ValidationPanelProps {
  items: Item[];
  onJumpToItem: (itemId: string) => void;
  onClose?: () => void;
}

export function ValidationPanel({ items, onJumpToItem, onClose }: ValidationPanelProps) {
  const [filter, setFilter] = useState<'all' | 'error' | 'warning'>('all');
  const [showAll, setShowAll] = useState(false);

  const validation = useMemo(() => validateItems(items), [items]);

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
