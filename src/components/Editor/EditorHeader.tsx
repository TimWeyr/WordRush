import type { Universe, Theme } from '@/types/content.types';
import { contrastRatio } from './colorStudio';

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
  onOpenPalette?: () => void;
  validationOpen?: boolean;
  onToggleValidation?: () => void;
  validationSummary?: { errors: number; warnings: number };
  colorSuit: 'author' | 'play';
  onColorSuit: (suit: 'author' | 'play') => void;
}

function crumbTextColor(background?: string): string {
  if (!background) return '#ffffff';
  const white = contrastRatio('#ffffff', background) ?? 1;
  const dark = contrastRatio('#0a0e1a', background) ?? 1;
  return dark > white ? '#0a0e1a' : '#ffffff';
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
  onOpenPalette,
  validationOpen,
  onToggleValidation,
  validationSummary,
  colorSuit,
  onColorSuit,
}: EditorHeaderProps) {
  const chapterTitle = theme && chapter ? theme.chapters[chapter]?.title || chapter : chapter;
  const chapterBg = chapterColor || theme?.colorAccent;
  const hasErrors = (validationSummary?.errors ?? 0) > 0;
  const hasWarnings = (validationSummary?.warnings ?? 0) > 0;

  return (
    <header className="editor-header">
      <div className="editor-header-left">
        <button type="button" className="editor-header-back" onClick={onBack}>
          ← Zurück
        </button>

        <nav className="editor-breadcrumb" aria-label="Breadcrumb">
          <button type="button" className="editor-crumb" onClick={onOpenEditor}>
            WordRush Editor
          </button>
          {universe && (
            <>
              <span className="editor-breadcrumb-separator">›</span>
              <button
                type="button"
                className="editor-crumb"
                style={{ background: universe.colorPrimary, color: crumbTextColor(universe.colorPrimary) }}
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
                style={{ background: theme.colorPrimary, color: crumbTextColor(theme.colorPrimary) }}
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
                style={{ background: chapterBg, color: crumbTextColor(chapterBg) }}
                onClick={onOpenChapter}
                title="Zur Kapiteltabelle"
              >
                {chapterTitle}
              </button>
            </>
          )}
        </nav>
      </div>

      <div className="editor-header-right">
        {onOpenPalette && (
          <button
            type="button"
            className="editor-header-button"
            onClick={onOpenPalette}
            title="Befehlspalette öffnen (Strg+K)"
          >
            ⌘ Strg+K
          </button>
        )}

        {onToggleValidation && chapter && (
          <button
            type="button"
            className={`editor-header-button${validationOpen ? ' primary' : ''}`}
            onClick={onToggleValidation}
            aria-pressed={validationOpen}
            title="Validierungs-Panel ein-/ausblenden"
          >
            {hasErrors
              ? `❌ ${validationSummary?.errors}`
              : hasWarnings
                ? `⚠️ ${validationSummary?.warnings}`
                : '✅ Prüfen'}
          </button>
        )}

        <div className="editor-suit" role="group" aria-label="Farbanzug des Editors">
          <button
            type="button"
            aria-pressed={colorSuit === 'author'}
            title="Neutrales dunkles Autoren-Theme für ruhiges Arbeiten"
            className={colorSuit === 'author' ? 'editor-suit-btn editor-suit-btn--on' : 'editor-suit-btn'}
            onClick={() => onColorSuit('author')}
          >
            Autor
          </button>
          <button
            type="button"
            aria-pressed={colorSuit === 'play'}
            title="Vorschau mit Theme-Farben und Kapitel-Hintergrund"
            className={colorSuit === 'play' ? 'editor-suit-btn editor-suit-btn--on' : 'editor-suit-btn'}
            onClick={() => onColorSuit('play')}
          >
            Im Spiel
          </button>
        </div>

        {hasUnsavedChanges && (
          <button type="button" className="editor-header-button danger" onClick={onDiscard}>
            🗑️ Verwerfen
          </button>
        )}

        {chapter && (
          <>
            <button type="button" className="editor-header-button" onClick={onPlayChapter}>
              ▶️ Kapitel spielen
            </button>
            {onPlayItem && (
              <button type="button" className="editor-header-button" onClick={onPlayItem}>
                🎮 Runde spielen
              </button>
            )}
          </>
        )}

        <button
          type="button"
          className="editor-header-button primary"
          onClick={onSave}
          disabled={!hasUnsavedChanges || saving}
        >
          {saving ? '⏳ Speichert…' : hasUnsavedChanges ? '💾 Speichern' : '✅ Gespeichert'}
        </button>
      </div>
    </header>
  );
}
