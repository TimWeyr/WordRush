import { useEffect, useEffectEvent, useRef } from 'react';
import type { Item } from '@/types/content.types';
import { useToast } from '../Toast/ToastContainer';
import { isUrlOpenable, joinMetaSourcePipe, openUrlFromSource } from './editorSources';

export interface MobileFieldModalState {
  kind: 'correct' | 'distractor';
  index: number;
  draft: string;
}

export interface AbbrModalState {
  path: string;
  refKey: string;
  term: string;
  start: number;
  end: number;
  expansion: string;
}

interface DetailModalsProps {
  localItem: Item;
  metaSourcesModal: string[] | null;
  setMetaSourcesModal: React.Dispatch<React.SetStateAction<string[] | null>>;
  mobileSourceModal: MobileFieldModalState | null;
  setMobileSourceModal: React.Dispatch<React.SetStateAction<MobileFieldModalState | null>>;
  mobileDetailsModal: MobileFieldModalState | null;
  setMobileDetailsModal: React.Dispatch<React.SetStateAction<MobileFieldModalState | null>>;
  abbrModal: AbbrModalState | null;
  setAbbrModal: React.Dispatch<React.SetStateAction<AbbrModalState | null>>;
  onFieldChange: (path: string, value: unknown) => void;
  onConfirmAbbr: (modal: AbbrModalState) => void;
  onPasteMetaLines: (setLines: (lines: string[]) => void) => void;
  onPasteDraft: (setDraft: (text: string) => void) => void;
}

const MOBILE_DETAIL_BUTTONS: ReadonlyArray<{ label: string; title: string; open: string; close: string }> = [
  { label: 'B', title: 'Fett (*…*)', open: '*', close: '*' },
  { label: 'I', title: 'Kursiv (_…_)', open: '_', close: '_' },
  { label: '{ }', title: 'Highlight ({…})', open: '{', close: '}' },
  { label: '==', title: 'Markieren (==…==)', open: '==', close: '==' },
  { label: '[ ]', title: 'Klammer-Chip ([…])', open: '[', close: ']' },
  { label: '*+', title: 'Positiv (*+…*+)', open: '*+', close: '*+' },
  { label: '*-', title: 'Negativ (*-…*-)', open: '*-', close: '*-' },
];

export function DetailModals({
  localItem,
  metaSourcesModal,
  setMetaSourcesModal,
  mobileSourceModal,
  setMobileSourceModal,
  mobileDetailsModal,
  setMobileDetailsModal,
  abbrModal,
  setAbbrModal,
  onFieldChange,
  onConfirmAbbr,
  onPasteMetaLines,
  onPasteDraft,
}: DetailModalsProps) {
  const { showConfirm } = useToast();
  const detailsTextareaRef = useRef<HTMLTextAreaElement>(null);

  const metaDirty =
    metaSourcesModal !== null &&
    joinMetaSourcePipe(metaSourcesModal) !== (localItem.meta.source || '');

  const sourceOriginal = mobileSourceModal
    ? mobileSourceModal.kind === 'correct'
      ? localItem.correct[mobileSourceModal.index]?.source || ''
      : localItem.distractors[mobileSourceModal.index]?.source || ''
    : '';
  const sourceDirty = mobileSourceModal !== null && mobileSourceModal.draft !== sourceOriginal;

  const detailsOriginal = mobileDetailsModal
    ? mobileDetailsModal.kind === 'correct'
      ? localItem.correct[mobileDetailsModal.index]?.details || ''
      : localItem.distractors[mobileDetailsModal.index]?.details || ''
    : '';
  const detailsDirty = mobileDetailsModal !== null && mobileDetailsModal.draft !== detailsOriginal;

  const closeWithGuard = (dirty: boolean, onClose: () => void) => {
    if (!dirty) {
      onClose();
      return;
    }
    showConfirm('Ungespeicherte Änderungen im Dialog verwerfen?', onClose, 'Verwerfen', 'Weiter bearbeiten');
  };

  const anyModalOpen =
    metaSourcesModal !== null ||
    mobileSourceModal !== null ||
    mobileDetailsModal !== null ||
    abbrModal !== null;

  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    if (abbrModal) {
      setAbbrModal(null);
    } else if (mobileDetailsModal) {
      closeWithGuard(detailsDirty, () => setMobileDetailsModal(null));
    } else if (mobileSourceModal) {
      closeWithGuard(sourceDirty, () => setMobileSourceModal(null));
    } else if (metaSourcesModal) {
      closeWithGuard(metaDirty, () => setMetaSourcesModal(null));
    }
  });

  useEffect(() => {
    if (!anyModalOpen) return;
    const listener = (event: KeyboardEvent) => onKeyDown(event);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, [anyModalOpen]);

  const applyMobileWrap = (open: string, close: string) => {
    if (!mobileDetailsModal) return;
    const el = detailsTextareaRef.current;
    const val = mobileDetailsModal.draft;
    const start = el?.selectionStart ?? val.length;
    const end = el?.selectionEnd ?? val.length;
    const selected = val.slice(start, end);
    const next = val.slice(0, start) + open + selected + close + val.slice(end);
    setMobileDetailsModal((m) => (m ? { ...m, draft: next } : null));
    requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      const cursorStart = start + open.length;
      const cursorEnd = cursorStart + selected.length;
      el.setSelectionRange(cursorStart, cursorEnd);
    });
  };

  return (
    <>
      {/* Meta: mehrere Quellen (| getrennt) */}
      {metaSourcesModal && (
        <div
          className="editor-modal-overlay editor-modal-overlay--tall"
          role="dialog"
          aria-modal="true"
          aria-labelledby="editor-meta-sources-modal-title"
          onClick={() => closeWithGuard(metaDirty, () => setMetaSourcesModal(null))}
        >
          <div className="editor-modal-panel editor-modal-panel--tall" onClick={(e) => e.stopPropagation()}>
            <h3 id="editor-meta-sources-modal-title" className="editor-modal-title">
              Quellen (Meta)
            </h3>
            <p className="editor-form-hint" style={{ marginBottom: '0.75rem', opacity: 0.85 }}>
              Ein Eintrag pro Zeile (URL oder Freitext). Beim Übernehmen werden leere Zeilen entfernt; Trennzeichen ist{' '}
              <code style={{ opacity: 0.95 }}>|</code>.
            </p>
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '0.5rem',
                maxHeight: 'min(60vh, 520px)',
                overflowY: 'auto',
                marginBottom: '0.5rem',
              }}
            >
              {metaSourcesModal.map((line, i) => (
                <div key={i} style={{ display: 'flex', gap: '0.35rem', alignItems: 'center', flexWrap: 'wrap' }}>
                  <input
                    type="text"
                    className="editor-form-input"
                    value={line}
                    onChange={(e) => {
                      const next = [...metaSourcesModal];
                      next[i] = e.target.value;
                      setMetaSourcesModal(next);
                    }}
                    placeholder="URL oder Quellenangabe"
                    aria-label={`Quelle Zeile ${i + 1}`}
                    style={{ flex: '1 1 160px', minWidth: 0 }}
                  />
                  {isUrlOpenable(line) && (
                    <button type="button" className="editor-button small" onClick={() => openUrlFromSource(line)}>
                      URL öffnen
                    </button>
                  )}
                  {metaSourcesModal.length > 1 && (
                    <button
                      type="button"
                      className="editor-button small"
                      title="Zeile entfernen"
                      aria-label={`Zeile ${i + 1} entfernen`}
                      onClick={() => {
                        const next = metaSourcesModal.filter((_, j) => j !== i);
                        setMetaSourcesModal(next.length ? next : ['']);
                      }}
                    >
                      ×
                    </button>
                  )}
                </div>
              ))}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.75rem' }}>
              <button
                type="button"
                className="editor-button small"
                onClick={() => setMetaSourcesModal((m) => (m ? [...m, ''] : null))}
              >
                + Zeile
              </button>
              <button
                type="button"
                className="editor-button small"
                onClick={() => onPasteMetaLines((lines) => setMetaSourcesModal(lines))}
              >
                Aus Zwischenablage
              </button>
            </div>
            <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="editor-button"
                onClick={() => closeWithGuard(metaDirty, () => setMetaSourcesModal(null))}
              >
                Abbrechen
              </button>
              <button
                type="button"
                className="editor-button primary"
                disabled={!metaDirty}
                onClick={() => {
                  onFieldChange('meta.source', joinMetaSourcePipe(metaSourcesModal));
                  setMetaSourcesModal(null);
                }}
              >
                Übernehmen
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile: Source (URL / Quelle) */}
      {mobileSourceModal && (
        <div
          className="editor-modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="editor-source-modal-title"
          onClick={() => closeWithGuard(sourceDirty, () => setMobileSourceModal(null))}
        >
          <div className="editor-modal-panel" onClick={(e) => e.stopPropagation()}>
            <h3 id="editor-source-modal-title" className="editor-modal-title">
              Quelle (Source)
            </h3>
            <input
              type="text"
              className="editor-form-input"
              value={mobileSourceModal.draft}
              onChange={(e) =>
                setMobileSourceModal((m) => (m ? { ...m, draft: e.target.value } : null))
              }
              style={{ width: '100%', marginBottom: '0.75rem' }}
              placeholder="URL oder Quellenangabe"
              aria-label="Quelle"
              autoFocus
            />
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.75rem' }}>
              <button
                type="button"
                className="editor-button small"
                onClick={() =>
                  onPasteDraft((t) =>
                    setMobileSourceModal((m) => (m ? { ...m, draft: t } : null))
                  )
                }
              >
                Aus Zwischenablage
              </button>
              {isUrlOpenable(mobileSourceModal.draft) && (
                <button
                  type="button"
                  className="editor-button small"
                  onClick={() => openUrlFromSource(mobileSourceModal.draft)}
                >
                  URL öffnen
                </button>
              )}
            </div>
            <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="editor-button"
                onClick={() => closeWithGuard(sourceDirty, () => setMobileSourceModal(null))}
              >
                Abbrechen
              </button>
              <button
                type="button"
                className="editor-button primary"
                disabled={!sourceDirty}
                onClick={() => {
                  const p =
                    mobileSourceModal.kind === 'correct'
                      ? `correct[${mobileSourceModal.index}].source`
                      : `distractors[${mobileSourceModal.index}].source`;
                  onFieldChange(p, mobileSourceModal.draft);
                  setMobileSourceModal(null);
                }}
              >
                Übernehmen
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile: Details (langer Text + Formatierungsleiste) */}
      {mobileDetailsModal && (
        <div
          className="editor-modal-overlay editor-modal-overlay--tall"
          role="dialog"
          aria-modal="true"
          aria-labelledby="editor-details-modal-title"
          onClick={() => closeWithGuard(detailsDirty, () => setMobileDetailsModal(null))}
        >
          <div className="editor-modal-panel editor-modal-panel--tall" onClick={(e) => e.stopPropagation()}>
            <h3 id="editor-details-modal-title" className="editor-modal-title">
              Details
            </h3>
            <div
              role="toolbar"
              aria-label="Textformatierung"
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: '0.3rem',
                marginBottom: '0.5rem',
              }}
            >
              {MOBILE_DETAIL_BUTTONS.map((btn) => (
                <button
                  key={btn.label}
                  type="button"
                  className="editor-button small"
                  title={btn.title}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => applyMobileWrap(btn.open, btn.close)}
                  style={{ padding: '0.25rem 0.5rem', fontSize: '0.75rem', fontFamily: 'monospace' }}
                >
                  {btn.label}
                </button>
              ))}
            </div>
            <textarea
              ref={detailsTextareaRef}
              className="editor-form-textarea"
              value={mobileDetailsModal.draft}
              onChange={(e) =>
                setMobileDetailsModal((m) => (m ? { ...m, draft: e.target.value } : null))
              }
              placeholder="Details (optional)"
              aria-label="Details"
              style={{ width: '100%', minHeight: '62vh', boxSizing: 'border-box' }}
              autoFocus
            />
            <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end', marginTop: '0.75rem' }}>
              <button
                type="button"
                className="editor-button"
                onClick={() => closeWithGuard(detailsDirty, () => setMobileDetailsModal(null))}
              >
                Abbrechen
              </button>
              <button
                type="button"
                className="editor-button primary"
                disabled={!detailsDirty}
                onClick={() => {
                  const p =
                    mobileDetailsModal.kind === 'correct'
                      ? `correct[${mobileDetailsModal.index}].details`
                      : `distractors[${mobileDetailsModal.index}].details`;
                  onFieldChange(p, mobileDetailsModal.draft);
                  setMobileDetailsModal(null);
                }}
              >
                Übernehmen
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Abkürzung / Tooltip (ersetzt window.prompt) */}
      {abbrModal && (
        <div
          className="editor-modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="editor-abbr-modal-title"
          onClick={() => setAbbrModal(null)}
        >
          <div className="editor-modal-panel" onClick={(e) => e.stopPropagation()}>
            <h3 id="editor-abbr-modal-title" className="editor-modal-title">
              Abkürzung / Tooltip
            </h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onConfirmAbbr(abbrModal);
                setAbbrModal(null);
              }}
            >
              <p className="editor-form-hint" style={{ marginBottom: '0.6rem', opacity: 0.85 }}>
                Begriff: <strong>{abbrModal.term}</strong>
              </p>
              <input
                type="text"
                className="editor-form-input"
                value={abbrModal.expansion}
                onChange={(e) =>
                  setAbbrModal((m) => (m ? { ...m, expansion: e.target.value } : null))
                }
                placeholder="Langform / Erklärung (Tooltip)"
                aria-label="Langform oder Erklärung"
                style={{ width: '100%', marginBottom: '0.75rem' }}
                autoFocus
              />
              <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
                <button type="button" className="editor-button" onClick={() => setAbbrModal(null)}>
                  Abbrechen
                </button>
                <button type="submit" className="editor-button primary">
                  Einfügen
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
