import type { Theme } from '@/types/content.types';
import { SearchableDropdown } from './SearchableDropdown';

interface ThemeChoice {
  id: string;
  name: string;
}

interface DetailMoveCopySectionProps {
  open: boolean;
  onToggle: () => void;
  universeId?: string;
  theme?: Theme | null;
  chapterId?: string;
  currentChapterTitle: string;
  themeChoices: ThemeChoice[];
  moveTargetTheme: string;
  moveTargetThemeObj: Theme | null;
  moveTargetChapter: string;
  moveAvailableChapters: string[];
  moveInProgress: boolean;
  getMoveChapterTitle: (chapterId: string) => string;
  onTargetThemeChange: (themeId: string) => void;
  onTargetChapterChange: (chapterId: string) => void;
  onCancel: () => void;
  onMove: () => void;
  onCopy: () => void;
}

export function DetailMoveCopySection({
  open,
  onToggle,
  universeId,
  theme,
  chapterId,
  currentChapterTitle,
  themeChoices,
  moveTargetTheme,
  moveTargetThemeObj,
  moveTargetChapter,
  moveAvailableChapters,
  moveInProgress,
  getMoveChapterTitle,
  onTargetThemeChange,
  onTargetChapterChange,
  onCancel,
  onMove,
  onCopy,
}: DetailMoveCopySectionProps) {
  return (
    <div className="editor-detail-section" style={{ padding: '1rem' }}>
      <button
        type="button"
        className="editor-detail-mobile-collapse-toggle"
        onClick={onToggle}
        aria-expanded={open}
      >
        <span className="editor-detail-mobile-collapse-title">🔀 Runde verschieben / kopieren</span>
        <span className="editor-detail-mobile-collapse-summary">
          {[theme?.name || theme?.id, currentChapterTitle].filter(Boolean).join(' · ')}
        </span>
        <span className="editor-detail-mobile-collapse-chevron">{open ? '▲' : '▼'}</span>
      </button>
      {open && (
        <div
          style={{
            padding: '1rem',
            background: 'rgba(255, 255, 255, 0.03)',
            borderRadius: '8px',
            border: '1px solid rgba(255, 255, 255, 0.1)',
          }}
        >
          <p
            style={{
              fontSize: '0.9rem',
              color: 'rgba(255, 255, 255, 0.7)',
              marginBottom: '1rem',
            }}
          >
            Aktueller Ort: <strong>{theme?.name || theme?.id || '?'}</strong> → <strong>{currentChapterTitle}</strong>
          </p>

          {universeId && (
            <div className="editor-move-target-row" style={{ marginBottom: '1rem' }}>
              <div style={{ flex: 1 }}>
                <SearchableDropdown
                  value={moveTargetTheme}
                  options={themeChoices.map((choice) => ({ value: choice.id, label: choice.name }))}
                  onChange={onTargetThemeChange}
                  placeholder="Ziel-Thema wählen..."
                  searchPlaceholder="🔍 Themen suchen..."
                  label="Ziel-Thema"
                />
              </div>
              {moveTargetThemeObj && (
                <div style={{ flex: 1 }}>
                  <SearchableDropdown
                    value={moveTargetChapter}
                    options={moveAvailableChapters.map((c) => ({
                      value: c,
                      label: getMoveChapterTitle(c),
                    }))}
                    onChange={onTargetChapterChange}
                    placeholder="Ziel-Kapitel wählen..."
                    searchPlaceholder="🔍 Kapitel suchen..."
                    label="Ziel-Kapitel"
                  />
                </div>
              )}
            </div>
          )}

          {moveTargetChapter && moveTargetThemeObj && (
            moveTargetTheme !== theme?.id || moveTargetChapter !== chapterId ? (
              <div className="editor-move-target-row" style={{ gap: '0.75rem', marginTop: '1rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="editor-button"
                  onClick={onCancel}
                  disabled={moveInProgress}
                  style={{ flex: '0 0 auto' }}
                >
                  Abbrechen
                </button>
                <button
                  type="button"
                  className="editor-button primary"
                  onClick={onMove}
                  disabled={moveInProgress}
                  style={{ flex: 1 }}
                >
                  {moveInProgress ? '⏳ Verschiebe…' : '🔀 Verschieben'}
                </button>
                <button
                  type="button"
                  className="editor-button"
                  onClick={onCopy}
                  disabled={moveInProgress}
                  style={{
                    flex: 1,
                    background: 'rgba(76, 175, 80, 0.2)',
                    borderColor: 'rgba(76, 175, 80, 0.5)',
                  }}
                >
                  {moveInProgress ? '⏳ Kopiere…' : '📋 Kopieren'}
                </button>
              </div>
            ) : (
              <p
                style={{
                  fontSize: '0.9rem',
                  color: 'rgba(255, 165, 0, 0.8)',
                  fontStyle: 'italic',
                  marginTop: '1rem',
                }}
              >
                ⚠️ Bitte ein anderes Ziel-Kapitel zum Verschieben oder Kopieren auswählen
              </p>
            )
          )}
        </div>
      )}
    </div>
  );
}
