import { useState, useEffect } from 'react';
import type { Universe, Theme, ChapterConfig } from '@/types/content.types';
import { GradientPicker } from './GradientPicker';
import { ColorField } from './ColorField';
import { ColorChainBar, type ChainLevel } from './ColorChainBar';
import { paintPrimary, resolvedLaser, sameColor, sameGradient, LASER_FALLBACK } from './colorStudio';
import { useToast } from '../Toast/ToastContainer';

interface MetadataEditorProps {
  universe: Universe | null;
  theme: Theme | null;
  chapter: string;
  chapterConfig?: ChapterConfig;
  objectColor?: string;
  onSaveUniverse?: (universe: Universe) => void;
  onSaveTheme?: (theme: Theme) => void;
  onSaveChapter?: (chapterId: string, config: ChapterConfig) => void;
}

const DEFAULT_GRADIENT = ['#1a237e', '#283593'];

export function MetadataEditor({
  universe,
  theme,
  chapter,
  chapterConfig,
  objectColor,
  onSaveUniverse,
  onSaveTheme,
  onSaveChapter,
}: MetadataEditorProps) {
  const { showToast } = useToast();
  const [activeSection, setActiveSection] = useState<'universe' | 'theme' | 'chapter' | null>(null);
  const [localUniverse, setLocalUniverse] = useState<Universe | null>(universe);
  const [localTheme, setLocalTheme] = useState<Theme | null>(theme);
  const [localChapterConfig, setLocalChapterConfig] = useState<ChapterConfig | undefined>(chapterConfig);
  const [prevUniverseBeforePaint, setPrevUniverseBeforePaint] = useState<Universe | null>(null);
  const [prevThemeBeforePaint, setPrevThemeBeforePaint] = useState<Theme | null>(null);

  useEffect(() => {
    setLocalUniverse(universe);
    setPrevUniverseBeforePaint(null);
  }, [universe]);
  useEffect(() => {
    setLocalTheme(theme);
    setPrevThemeBeforePaint(null);
    if (!theme) setActiveSection(prev => (prev === 'theme' || prev === 'chapter' ? null : prev));
  }, [theme]);
  useEffect(() => {
    setLocalChapterConfig(chapterConfig);
    if (!chapter) setActiveSection(prev => (prev === 'chapter' ? null : prev));
  }, [chapter, chapterConfig]);

  if (!universe && !theme && !chapter) {
    return null;
  }

  const universeDirty = Boolean(localUniverse && universe && JSON.stringify(localUniverse) !== JSON.stringify(universe));
  const themeDirty = Boolean(localTheme && theme && JSON.stringify(localTheme) !== JSON.stringify(theme));
  const chapterDirty = Boolean(
    localChapterConfig && JSON.stringify(localChapterConfig) !== JSON.stringify(chapterConfig),
  );

  const handleUniverseFieldChange = <K extends keyof Universe>(field: K, value: Universe[K]) => {
    if (!localUniverse) return;
    setLocalUniverse({
      ...localUniverse,
      [field]: value,
    });
  };

  const handleUniversePrimary = (value: string) => {
    if (!localUniverse) return;
    setPrevUniverseBeforePaint((prev) => prev ?? localUniverse);
    setLocalUniverse(paintPrimary(localUniverse, value));
  };

  const handleThemeFieldChange = <K extends keyof Theme>(field: K, value: Theme[K]) => {
    if (!localTheme) return;
    setLocalTheme({
      ...localTheme,
      [field]: value,
    });
  };

  const handleThemePrimary = (value: string) => {
    if (!localTheme) return;
    setPrevThemeBeforePaint((prev) => prev ?? localTheme);
    setLocalTheme(paintPrimary(localTheme, value, localUniverse));
  };

  const handleChapterFieldChange = <K extends keyof ChapterConfig>(field: K, value: ChapterConfig[K]) => {
    const base: ChapterConfig = localChapterConfig ?? {
      backgroundGradient: localTheme?.backgroundGradient?.length ? [...localTheme.backgroundGradient] : [...DEFAULT_GRADIENT],
      spawnRate: 1.0,
      waveDuration: 30000,
    };
    setLocalChapterConfig({
      ...base,
      [field]: value,
    });
  };

  const copyChapterId = async () => {
    const payload = `cid. ${chapter}`;
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(payload);
      showToast(`📋 "${payload}" kopiert`, 'info', 1800);
    } catch {
      showToast('Kopieren in Zwischenablage fehlgeschlagen', 'error', 2500);
    }
  };

  const skyWinner: ChainLevel =
    chapter && localChapterConfig?.backgroundGradient?.[0]
      ? 'chapter'
      : localTheme?.backgroundGradient?.[0]
        ? 'theme'
        : 'universe';

  return (
    <div style={{ marginBottom: '1.25rem' }}>
      <div style={{
        background: 'rgba(255, 255, 255, 0.05)',
        borderRadius: '12px',
        padding: '1.25rem',
        marginBottom: '0.75rem',
      }}>
        <ColorChainBar
          universe={localUniverse?.colorPrimary || universe?.colorPrimary}
          theme={localTheme?.colorPrimary || theme?.colorPrimary}
          chapter={chapter ? (localChapterConfig?.backgroundGradient?.[0] || localTheme?.backgroundGradient?.[0]) : undefined}
          object={objectColor}
          skyWinner={skyWinner}
          onOpen={(level: ChainLevel) => {
            if (level === 'object') {
              window.dispatchEvent(new CustomEvent('editor-open-visual'));
              return;
            }
            setActiveSection(level);
          }}
        />

        {/* Toggle Buttons */}
        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', marginBottom: activeSection ? '1.25rem' : '0' }}>
          {universe && (
            <button
              type="button"
              className={`editor-button ${activeSection === 'universe' ? 'primary' : ''}`}
              onClick={() => setActiveSection(activeSection === 'universe' ? null : 'universe')}
            >
              🌌 Universum-Einstellungen{universeDirty ? ' ●' : ''}
            </button>
          )}
          {theme && (
            <button
              type="button"
              className={`editor-button ${activeSection === 'theme' ? 'primary' : ''}`}
              onClick={() => setActiveSection(activeSection === 'theme' ? null : 'theme')}
            >
              🪐 Thema-Einstellungen{themeDirty ? ' ●' : ''}
            </button>
          )}
          {chapter && (
            <button
              type="button"
              className={`editor-button ${activeSection === 'chapter' ? 'primary' : ''}`}
              onClick={() => setActiveSection(activeSection === 'chapter' ? null : 'chapter')}
            >
              🌙 Kapitel-Einstellungen{chapterDirty ? ' ●' : ''}
            </button>
          )}
        </div>

        {/* Universe Editor */}
        {activeSection === 'universe' && localUniverse && (
          <div style={{
            background: 'rgba(255, 255, 255, 0.05)',
            borderRadius: '8px',
            padding: '1.25rem',
            marginBottom: '0.5rem',
          }}>
            <h3 style={{ marginTop: 0, marginBottom: '1rem' }}>Universum: {localUniverse.name}</h3>

            <div className="editor-form-row">
              <div className="editor-form-group">
                <label className="editor-form-label">Name</label>
                <input
                  type="text"
                  className="editor-form-input"
                  value={localUniverse.name ?? ''}
                  onChange={(e) => handleUniverseFieldChange('name', e.target.value)}
                />
              </div>
              <div className="editor-form-group">
                <label className="editor-form-label">Icon</label>
                <input
                  type="text"
                  className="editor-form-input"
                  value={localUniverse.icon ?? ''}
                  onChange={(e) => handleUniverseFieldChange('icon', e.target.value)}
                  placeholder="🌌"
                />
              </div>
            </div>

            <div className="editor-form-group">
              <label className="editor-form-label">Beschreibung</label>
              <textarea
                className="editor-form-textarea"
                value={localUniverse.description ?? ''}
                onChange={(e) => handleUniverseFieldChange('description', e.target.value)}
                rows={3}
              />
            </div>

            <div className="editor-form-row">
              <ColorField label="Primary" value={localUniverse.colorPrimary} onChange={handleUniversePrimary} />
              <ColorField
                label="Accent"
                value={localUniverse.colorAccent}
                origin="eigen"
                onChange={value => handleUniverseFieldChange('colorAccent', value)}
              />
              <ColorField
                label="Laser"
                value={localUniverse.laserColor || LASER_FALLBACK}
                origin={localUniverse.laserColor ? 'eigen' : undefined}
                onChange={value => handleUniverseFieldChange('laserColor', value)}
                onReset={localUniverse.laserColor ? () => handleUniverseFieldChange('laserColor', undefined) : undefined}
              />
            </div>
            <GradientPicker
              colors={localUniverse.backgroundGradient?.length ? localUniverse.backgroundGradient : DEFAULT_GRADIENT}
              onChange={colors => setLocalUniverse({ ...localUniverse, backgroundGradient: colors })}
              label="Himmel"
              laser={localUniverse.laserColor || LASER_FALLBACK}
              objectColor={objectColor}
            />

            <div className="editor-form-group">
              <label className="editor-form-label">Schiff-Skin (optional)</label>
              <input
                type="text"
                className="editor-form-input"
                value={localUniverse.shipSkin || ''}
                onChange={(e) => handleUniverseFieldChange('shipSkin', e.target.value || undefined)}
                placeholder="default, medical_ship, etc."
              />
            </div>

            <div className="editor-form-group">
              <label className="editor-form-label">KI-Modell (optional)</label>
              <select
                className="editor-form-select"
                value={localUniverse.aiModel || ''}
                onChange={(e) => handleUniverseFieldChange('aiModel', e.target.value || undefined)}
              >
                <option value="">Kein KI-Modell</option>
                <option value="gpt-4">GPT-4</option>
                <option value="gpt-3.5-turbo">GPT-3.5 Turbo</option>
                <option value="claude-sonnet">Claude Sonnet</option>
                <option value="claude-haiku">Claude Haiku</option>
              </select>
            </div>

            {onSaveUniverse && (
              <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', marginTop: '1rem' }}>
                <button
                  type="button"
                  className="editor-button primary"
                  disabled={!universeDirty}
                  onClick={() => onSaveUniverse(localUniverse)}
                >
                  {universeDirty ? '💾 Universum speichern' : '✅ Universum aktuell'}
                </button>
                {prevUniverseBeforePaint && (
                  <button
                    type="button"
                    className="editor-button small"
                    onClick={() => {
                      setLocalUniverse(prevUniverseBeforePaint);
                      setPrevUniverseBeforePaint(null);
                    }}
                    title="Auto-Harmonisierung rückgängig machen"
                  >
                    ↺ Farben zurücksetzen
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* Theme Editor */}
        {activeSection === 'theme' && localTheme && (
          <div style={{
            background: 'rgba(255, 255, 255, 0.05)',
            borderRadius: '8px',
            padding: '1.25rem',
            marginBottom: '0.5rem',
          }}>
            <h3 style={{ marginTop: 0, marginBottom: '1rem' }}>Thema: {localTheme.name}</h3>

            <div className="editor-form-row">
              <div className="editor-form-group">
                <label className="editor-form-label">Name</label>
                <input
                  type="text"
                  className="editor-form-input"
                  value={localTheme.name ?? ''}
                  onChange={(e) => handleThemeFieldChange('name', e.target.value)}
                />
              </div>
              <div className="editor-form-group">
                <label className="editor-form-label">Icon</label>
                <input
                  type="text"
                  className="editor-form-input"
                  value={localTheme.icon ?? ''}
                  onChange={(e) => handleThemeFieldChange('icon', e.target.value)}
                  placeholder="🪐"
                />
              </div>
            </div>

            <div className="editor-form-group">
              <label className="editor-form-label">Beschreibung</label>
              <textarea
                className="editor-form-textarea"
                value={localTheme.description ?? ''}
                onChange={(e) => handleThemeFieldChange('description', e.target.value)}
                rows={3}
              />
            </div>

            <div className="editor-form-row">
              <ColorField
                label="Primary"
                value={localTheme.colorPrimary}
                origin={localUniverse && sameColor(localTheme.colorPrimary, localUniverse.colorPrimary) ? 'Universum' : 'eigen'}
                onChange={handleThemePrimary}
                onReset={localUniverse ? () => handleThemePrimary(localUniverse.colorPrimary) : undefined}
              />
              <ColorField
                label="Accent"
                value={localTheme.colorAccent}
                origin={localUniverse && sameColor(localTheme.colorAccent, localUniverse.colorAccent) ? 'Universum' : 'eigen'}
                onChange={value => handleThemeFieldChange('colorAccent', value)}
                onReset={localUniverse ? () => handleThemeFieldChange('colorAccent', localUniverse.colorAccent) : undefined}
              />
              <ColorField
                label="Laser"
                value={resolvedLaser(localTheme.laserColor, localUniverse?.laserColor)}
                origin={localTheme.laserColor ? 'eigen' : 'Universum'}
                onChange={value => handleThemeFieldChange('laserColor', value)}
                onReset={() => handleThemeFieldChange('laserColor', undefined)}
              />
            </div>
            <GradientPicker
              colors={localTheme.backgroundGradient?.length ? localTheme.backgroundGradient : DEFAULT_GRADIENT}
              onChange={colors => setLocalTheme({ ...localTheme, backgroundGradient: colors })}
              label="Himmel"
              laser={resolvedLaser(localTheme.laserColor, localUniverse?.laserColor)}
              objectColor={objectColor}
              origin={localUniverse && sameGradient(localTheme.backgroundGradient, localUniverse.backgroundGradient) ? 'Universum' : 'eigen'}
              onReset={localUniverse ? () => setLocalTheme({ ...localTheme, backgroundGradient: [...(localUniverse.backgroundGradient ?? DEFAULT_GRADIENT)] }) : undefined}
            />

            {onSaveTheme && (
              <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', marginTop: '1rem' }}>
                <button
                  type="button"
                  className="editor-button primary"
                  disabled={!themeDirty}
                  onClick={() => onSaveTheme(localTheme)}
                >
                  {themeDirty ? '💾 Thema speichern' : '✅ Thema aktuell'}
                </button>
                {prevThemeBeforePaint && (
                  <button
                    type="button"
                    className="editor-button small"
                    onClick={() => {
                      setLocalTheme(prevThemeBeforePaint);
                      setPrevThemeBeforePaint(null);
                    }}
                    title="Auto-Harmonisierung rückgängig machen"
                  >
                    ↺ Farben zurücksetzen
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* Chapter Editor */}
        {activeSection === 'chapter' && chapter && (
          <div style={{
            background: 'rgba(255, 255, 255, 0.05)',
            borderRadius: '8px',
            padding: '1.25rem',
            marginBottom: '0.5rem',
          }}>
            <h3 style={{ marginTop: 0, marginBottom: '1rem' }}>Kapitel: {chapter}</h3>

            <div className="editor-form-group">
              <label className="editor-form-label">Titel (Anzeigename)</label>
              <input
                type="text"
                className="editor-form-input"
                value={localChapterConfig?.title || ''}
                onChange={(e) => handleChapterFieldChange('title', e.target.value)}
                placeholder={chapter}
              />
              <span className="editor-form-hint">
                Wenn leer, wird die Kapitel-ID als Titel verwendet.
              </span>
            </div>

            <div className="editor-form-row">
              <div className="editor-form-group">
                <label className="editor-form-label">Kapitel-ID</label>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <div style={{
                    fontFamily: 'monospace',
                    fontSize: '0.85rem',
                    padding: '0.4rem 0.6rem',
                    background: 'rgba(255,255,255,0.04)',
                    border: '1px solid rgba(255,255,255,0.1)',
                    borderRadius: '4px',
                    color: 'rgba(255,255,255,0.65)',
                    userSelect: 'text',
                    flex: 1,
                  }}>
                    {chapter}
                  </div>
                  <button
                    type="button"
                    onClick={() => { void copyChapterId(); }}
                    title={`Kopiere "cid. ${chapter}"`}
                    aria-label={`Kapitel-ID ${chapter} kopieren`}
                    style={{
                      background: 'rgba(255,255,255,0.06)',
                      border: '1px solid rgba(255,255,255,0.12)',
                      borderRadius: '4px',
                      padding: '0.35rem 0.5rem',
                      cursor: 'pointer',
                      color: 'rgba(255,255,255,0.75)',
                      fontSize: '0.8rem',
                      lineHeight: 1,
                      flexShrink: 0,
                    }}
                  >
                    📋
                  </button>
                </div>
              </div>
              <div className="editor-form-group">
                <label className="editor-form-label">Spawn-Rate (Objekte/s)</label>
                <input
                  type="number"
                  className="editor-form-input"
                  value={localChapterConfig?.spawnRate ?? 1.0}
                  onChange={(e) => {
                    const parsed = Number.parseFloat(e.target.value);
                    if (Number.isFinite(parsed)) handleChapterFieldChange('spawnRate', parsed);
                  }}
                  step="0.1"
                  min="0.1"
                  max="5"
                />
              </div>
              <div className="editor-form-group">
                <label className="editor-form-label">Wellendauer (ms)</label>
                <input
                  type="number"
                  className="editor-form-input"
                  value={localChapterConfig?.waveDuration ?? 30000}
                  onChange={(e) => {
                    const parsed = Number.parseInt(e.target.value, 10);
                    if (Number.isFinite(parsed)) handleChapterFieldChange('waveDuration', parsed);
                  }}
                  step="1000"
                />
              </div>
            </div>

            <GradientPicker
              colors={localChapterConfig?.backgroundGradient?.length ? localChapterConfig.backgroundGradient : (localTheme?.backgroundGradient?.length ? localTheme.backgroundGradient : DEFAULT_GRADIENT)}
              onChange={(colors) => handleChapterFieldChange('backgroundGradient', colors)}
              label="Himmel"
              laser={resolvedLaser(localTheme?.laserColor, localUniverse?.laserColor)}
              objectColor={objectColor}
              origin={localTheme && sameGradient(localChapterConfig?.backgroundGradient, localTheme.backgroundGradient) ? 'Thema' : 'eigen'}
              onReset={localTheme ? () => handleChapterFieldChange('backgroundGradient', [...(localTheme.backgroundGradient ?? DEFAULT_GRADIENT)]) : undefined}
            />

            {onSaveChapter && localChapterConfig && (
              <button
                type="button"
                className="editor-button primary"
                disabled={!chapterDirty}
                onClick={() => onSaveChapter(chapter, localChapterConfig)}
                style={{ marginTop: '1rem' }}
              >
                {chapterDirty ? '💾 Kapitel speichern' : '✅ Kapitel aktuell'}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
