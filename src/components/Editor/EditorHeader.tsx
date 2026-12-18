import type { Universe, Theme } from '@/types/content.types';

interface EditorHeaderProps {
  universe: Universe | null;
  theme: Theme | null;
  chapter: string;
  chapterColor?: string;
  hasUnsavedChanges: boolean;
  saving: boolean;
  onSave: () => void;
  onDiscard: () => void;
  onPlayChapter: () => void;
  onPlayItem?: () => void;
  onBack: () => void;
  onOpenEditor: () => void;
  onOpenUniverse: () => void;
  onOpenTheme: () => void;
  onOpenChapter: () => void;
  colorSuit: 'author' | 'play';
  onColorSuit: (suit: 'author' | 'play') => void;
}

export function EditorHeader({
  universe,
  theme,
  chapter,
  chapterColor,
  hasUnsavedChanges,
  saving,
  onSave,
  onDiscard,
  onPlayChapter,
  onPlayItem,
  onBack,
  onOpenEditor,
  onOpenUniverse,
  onOpenTheme,
  onOpenChapter,
  colorSuit,
  onColorSuit,
}: EditorHeaderProps) {
  const chapterTitle = theme && chapter ? theme.chapters[chapter]?.title || chapter : chapter;
  return (
    <div className="editor-header">
      <div className="editor-header-left">
        <button className="editor-header-back" onClick={onBack}>
          ← Back
        </button>
        
        <div className="editor-breadcrumb">
          <button type="button" className="editor-crumb" onClick={onOpenEditor}>
            WordRush Editor
          </button>
          {universe && (
            <>
              <span className="editor-breadcrumb-separator">›</span>
              <button
                type="button"
                className="editor-crumb"
                style={{ background: universe.colorPrimary }}
                onClick={onOpenUniverse}
              >
                {universe.name}
              </button>
            </>
          )}
          {theme && (
            <>
              <span className="editor-breadcrumb-separator">›</span>
              <button
                type="button"
                className="editor-crumb"
                style={{ background: theme.colorPrimary }}
                onClick={onOpenTheme}
              >
                {theme.name}
              </button>
            </>
          )}
          {chapter && (
            <>
              <span className="editor-breadcrumb-separator">›</span>
              <button
                type="button"
                className="editor-crumb"
                style={{ background: chapterColor || theme?.colorAccent }}
                onClick={onOpenChapter}
              >
                {chapterTitle}
              </button>
            </>
          )}
        </div>
      </div>

      <div className="editor-header-right">
        <div className="editor-suit" role="group" aria-label="Farbanzug des Editors">
          <button type="button" className={colorSuit === 'author' ? 'editor-suit-btn editor-suit-btn--on' : 'editor-suit-btn'} onClick={() => onColorSuit('author')}>Autor</button>
          <button type="button" className={colorSuit === 'play' ? 'editor-suit-btn editor-suit-btn--on' : 'editor-suit-btn'} onClick={() => onColorSuit('play')}>Im Spiel</button>
        </div>
        {hasUnsavedChanges && (
          <button className="editor-header-button danger" onClick={onDiscard}>
            🗑️ Discard Changes
          </button>
        )}

        {chapter && (
          <>
            <button className="editor-header-button" onClick={onPlayChapter}>
              ▶️ Play Chapter
            </button>
            {onPlayItem && (
              <button className="editor-header-button" onClick={onPlayItem}>
                🎮 Play Item
              </button>
            )}
          </>
        )}

        <button 
          className="editor-header-button primary" 
          onClick={onSave}
          disabled={!hasUnsavedChanges || saving}
        >
          {saving ? '💾 Saving...' : hasUnsavedChanges ? '💾 Save Changes' : '✅ Saved'}
        </button>
      </div>
    </div>
  );
}

