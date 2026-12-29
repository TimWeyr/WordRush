import { useId } from 'react';
import type { RelatedHit } from '@/infra/editor/searchRelated';
import { SearchableDropdown } from './SearchableDropdown';

interface DetailRelatedSectionProps {
  open: boolean;
  onToggle: () => void;
  universeId?: string;
  themeChoices: Array<{ id: string; name: string }>;
  selectedFilterTheme: string;
  selectedFilterChapter: string;
  chapterOptions: Array<{ id: string; title: string }>;
  relatedSearch: string;
  relatedLoading: boolean;
  relatedHits: RelatedHit[];
  selectedRelatedIds: string[];
  onFilterThemeChange: (themeId: string) => void;
  onFilterChapterChange: (chapterId: string) => void;
  onRelatedSearchChange: (value: string) => void;
  onToggleRelated: (relatedId: string) => void;
}

export function DetailRelatedSection({
  open,
  onToggle,
  universeId,
  themeChoices,
  selectedFilterTheme,
  selectedFilterChapter,
  chapterOptions,
  relatedSearch,
  relatedLoading,
  relatedHits,
  selectedRelatedIds,
  onFilterThemeChange,
  onFilterChapterChange,
  onRelatedSearchChange,
  onToggleRelated,
}: DetailRelatedSectionProps) {
  const searchInputId = useId();

  return (
    <div className="editor-detail-section" style={{ padding: '1rem' }}>
      <button
        type="button"
        className="editor-detail-mobile-collapse-toggle"
        onClick={onToggle}
        aria-expanded={open}
      >
        <span className="editor-detail-mobile-collapse-title">🔗 Verwandte Runden</span>
        <span className="editor-detail-mobile-collapse-summary">
          {selectedRelatedIds.length} verknüpft
        </span>
        <span className="editor-detail-mobile-collapse-chevron">{open ? '▲' : '▼'}</span>
      </button>

      {open && (
        <>
          {universeId && (
            <div className="editor-move-target-row" style={{ marginBottom: '1rem' }}>
              <div style={{ flex: 1 }}>
                <SearchableDropdown
                  value={selectedFilterTheme}
                  options={themeChoices.map((choice) => ({ value: choice.id, label: choice.name }))}
                  onChange={onFilterThemeChange}
                  placeholder="Thema wählen..."
                  searchPlaceholder="🔍 Themen suchen..."
                  label="Nach Thema filtern"
                />
              </div>
              {selectedFilterTheme && (
                <div style={{ flex: 1 }}>
                  <SearchableDropdown
                    value={selectedFilterChapter}
                    options={chapterOptions.map((option) => ({
                      value: option.id,
                      label: option.title,
                    }))}
                    onChange={onFilterChapterChange}
                    placeholder="Alle Kapitel..."
                    searchPlaceholder="🔍 Kapitel suchen..."
                    label="Nach Kapitel filtern"
                  />
                </div>
              )}
            </div>
          )}

          <div className="editor-form-group">
            <label htmlFor={searchInputId} className="editor-form-label">
              Runden suchen
            </label>
            <input
              id={searchInputId}
              type="text"
              className="editor-form-input"
              placeholder="Suchbegriff eingeben..."
              value={relatedSearch}
              onChange={(e) => onRelatedSearchChange(e.target.value)}
            />
          </div>

          <div
            style={{
              maxHeight: '300px',
              overflowY: 'auto',
              background: 'rgba(255, 255, 255, 0.05)',
              borderRadius: '8px',
              padding: '1rem',
            }}
          >
            {relatedLoading ? <div className="editor-related-status">Suche…</div> : null}
            {relatedHits.map((relatedItem) => {
              const isSelected = selectedRelatedIds.includes(relatedItem.id);
              return (
                <label
                  key={relatedItem.id}
                  className={`editor-related-row${isSelected ? ' editor-related-row--selected' : ''}`}
                >
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => onToggleRelated(relatedItem.id)}
                    style={{ width: '18px', height: '18px' }}
                  />
                  <span style={{ fontFamily: 'monospace', opacity: 0.7, fontSize: '0.85rem' }}>
                    {relatedItem.id}
                  </span>
                  <span style={{ flex: 1 }}>{relatedItem.word || '(ohne Wort)'}</span>
                  <span style={{ opacity: 0.5, fontSize: '0.85rem' }}>Level {relatedItem.level}</span>
                </label>
              );
            })}
          </div>

          <div style={{ marginTop: '1rem' }}>
            <strong>Verknüpft ({selectedRelatedIds.length}):</strong>
            {selectedRelatedIds.length > 0 ? (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginTop: '0.5rem' }}>
                {selectedRelatedIds.map((relatedId) => (
                  <span
                    key={relatedId}
                    style={{
                      background: 'rgba(33, 150, 243, 0.3)',
                      padding: '0.4rem 0.8rem',
                      borderRadius: '6px',
                      fontSize: '0.85rem',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.5rem',
                    }}
                  >
                    {relatedId}
                    <button
                      type="button"
                      onClick={() => onToggleRelated(relatedId)}
                      aria-label={`Verknüpfung ${relatedId} entfernen`}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: 'white',
                        cursor: 'pointer',
                        padding: 0,
                        fontSize: '1rem',
                      }}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            ) : (
              <p style={{ opacity: 0.5, marginTop: '0.5rem' }}>Keine verwandten Runden verknüpft</p>
            )}
          </div>
        </>
      )}
    </div>
  );
}
