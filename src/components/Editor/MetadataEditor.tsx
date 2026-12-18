import { useState, useEffect } from 'react';
import type { Universe, Theme } from '@/types/content.types';
import { GradientPicker } from './GradientPicker';
import { ColorField } from './ColorField';
import { ColorChainBar, type ChainLevel } from './ColorChainBar';
import { paintPrimary, resolvedLaser, sameColor, sameGradient, LASER_FALLBACK } from './colorStudio';

interface MetadataEditorProps {
  universe: Universe | null;
  theme: Theme | null;
  chapter: string;
  chapterConfig: any;
  objectColor?: string;
  onSaveUniverse?: (universe: Universe) => void;
  onSaveTheme?: (theme: Theme) => void;
  onSaveChapter?: (chapterId: string, config: any) => void;
}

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
  const [activeSection, setActiveSection] = useState<'universe' | 'theme' | 'chapter' | null>(null);
  const [localUniverse, setLocalUniverse] = useState<Universe | null>(universe);
  const [localTheme, setLocalTheme] = useState<Theme | null>(theme);
  const [localChapterConfig, setLocalChapterConfig] = useState<any>(chapterConfig);

  // Sync local state when props change (e.g. different chapter/theme selected)
  useEffect(() => { setLocalUniverse(universe); }, [universe]);
  useEffect(() => { setLocalTheme(theme); }, [theme]);
  useEffect(() => { setLocalChapterConfig(chapterConfig); }, [chapterConfig]);

  if (!universe && !theme && !chapter) {
    return null;
  }

  const handleUniverseFieldChange = (field: string, value: string | number | undefined) => {
    if (!localUniverse) return;
    setLocalUniverse({
      ...localUniverse,
      [field]: value,
    } as Universe);
  };

  const handleUniversePrimary = (value: string) => {
    if (!localUniverse) return;
    setLocalUniverse(paintPrimary(localUniverse, value));
  };

  const handleThemeFieldChange = (field: string, value: string | number | undefined) => {
    if (!localTheme) return;
    setLocalTheme({
      ...localTheme,
      [field]: value,
    } as Theme);
  };

  const handleThemePrimary = (value: string) => {
    if (!localTheme) return;
    setLocalTheme(paintPrimary(localTheme, value, localUniverse));
  };

  const handleChapterFieldChange = (field: string, value: any) => {
    setLocalChapterConfig({
      ...localChapterConfig,
      [field]: value,
    });
  };

  return (
    <div style={{ marginBottom: '2rem' }}>
      <div style={{ 
        background: 'rgba(255, 255, 255, 0.05)', 
        borderRadius: '12px', 
        padding: '1.5rem',
        marginBottom: '1rem',
      }}>
        <div style={{ 
          fontSize: '1.2rem', 
          fontWeight: 600, 
          marginBottom: '1.5rem',
          color: 'white',
        }}>
          🌍 Metadata Editor
        </div>

        <ColorChainBar
          universe={localUniverse?.colorPrimary || universe?.colorPrimary}
          theme={localTheme?.colorPrimary || theme?.colorPrimary}
          chapter={localChapterConfig?.backgroundGradient?.[0] || theme?.backgroundGradient?.[0]}
          object={objectColor}
          skyWinner={localChapterConfig?.backgroundGradient?.[0] ? 'chapter' : theme ? 'theme' : 'universe'}
          onOpen={(level: ChainLevel) => {
            if (level === 'object') {
              window.dispatchEvent(new CustomEvent('editor-open-visual'));
              return;
            }
            setActiveSection(level);
          }}
        />

        {/* Toggle Buttons */}
        <div style={{ display: 'flex', gap: '0.75rem', marginBottom: '1.5rem' }}>
          {universe && (
            <button
              className={`editor-button ${activeSection === 'universe' ? 'primary' : ''}`}
              onClick={() => setActiveSection(activeSection === 'universe' ? null : 'universe')}
            >
              🌌 Universe Settings
            </button>
          )}
          {theme && (
            <button
              className={`editor-button ${activeSection === 'theme' ? 'primary' : ''}`}
              onClick={() => setActiveSection(activeSection === 'theme' ? null : 'theme')}
            >
              🪐 Theme Settings
            </button>
          )}
          {chapter && (
            <button
              className={`editor-button ${activeSection === 'chapter' ? 'primary' : ''}`}
              onClick={() => setActiveSection(activeSection === 'chapter' ? null : 'chapter')}
            >
              🌙 Chapter Settings
            </button>
          )}
        </div>

        {/* Universe Editor */}
        {activeSection === 'universe' && localUniverse && (
          <div style={{ 
            background: 'rgba(255, 255, 255, 0.05)', 
            borderRadius: '8px', 
            padding: '1.5rem',
            marginBottom: '1rem',
          }}>
            <h3 style={{ marginTop: 0, marginBottom: '1rem' }}>Universe: {localUniverse.name}</h3>
            
            <div className="editor-form-row">
              <div className="editor-form-group">
                <label className="editor-form-label">Name</label>
                <input
                  type="text"
                  className="editor-form-input"
                  value={localUniverse.name}
                  onChange={(e) => handleUniverseFieldChange('name', e.target.value)}
                />
              </div>
              <div className="editor-form-group">
                <label className="editor-form-label">Icon</label>
                <input
                  type="text"
                  className="editor-form-input"
                  value={localUniverse.icon}
                  onChange={(e) => handleUniverseFieldChange('icon', e.target.value)}
                  placeholder="🌌"
                />
              </div>
            </div>

            <div className="editor-form-group">
              <label className="editor-form-label">Description</label>
              <textarea
                className="editor-form-textarea"
                value={localUniverse.description}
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
              colors={localUniverse.backgroundGradient?.length ? localUniverse.backgroundGradient : ['#1a237e', '#283593']}
              onChange={colors => setLocalUniverse({ ...localUniverse, backgroundGradient: colors })}
              label="Himmel"
              laser={localUniverse.laserColor || LASER_FALLBACK}
              objectColor={objectColor}
            />

            <div className="editor-form-group">
              <label className="editor-form-label">Ship Skin (Optional)</label>
              <input
                type="text"
                className="editor-form-input"
                value={localUniverse.shipSkin || ''}
                onChange={(e) => handleUniverseFieldChange('shipSkin', e.target.value)}
                placeholder="default, medical_ship, etc."
              />
            </div>

            <div className="editor-form-group">
              <label className="editor-form-label">AI Model (Optional)</label>
              <select
                className="editor-form-select"
                value={localUniverse.aiModel || ''}
                onChange={(e) => handleUniverseFieldChange('aiModel', e.target.value)}
              >
                <option value="">No AI Model</option>
                <option value="gpt-4">GPT-4</option>
                <option value="gpt-3.5-turbo">GPT-3.5 Turbo</option>
                <option value="claude-sonnet">Claude Sonnet</option>
                <option value="claude-haiku">Claude Haiku</option>
              </select>
            </div>

            {onSaveUniverse && (
              <button
                className="editor-button primary"
                onClick={() => onSaveUniverse(localUniverse)}
                style={{ marginTop: '1rem' }}
              >
                💾 Save Universe Settings
              </button>
            )}
          </div>
        )}

        {/* Theme Editor */}
        {activeSection === 'theme' && localTheme && (
          <div style={{ 
            background: 'rgba(255, 255, 255, 0.05)', 
            borderRadius: '8px', 
            padding: '1.5rem',
            marginBottom: '1rem',
          }}>
            <h3 style={{ marginTop: 0, marginBottom: '1rem' }}>Theme: {localTheme.name}</h3>
            
            <div className="editor-form-row">
              <div className="editor-form-group">
                <label className="editor-form-label">Name</label>
                <input
                  type="text"
                  className="editor-form-input"
                  value={localTheme.name}
                  onChange={(e) => handleThemeFieldChange('name', e.target.value)}
                />
              </div>
              <div className="editor-form-group">
                <label className="editor-form-label">Icon</label>
                <input
                  type="text"
                  className="editor-form-input"
                  value={localTheme.icon}
                  onChange={(e) => handleThemeFieldChange('icon', e.target.value)}
                  placeholder="🪐"
                />
              </div>
            </div>

            <div className="editor-form-group">
              <label className="editor-form-label">Description</label>
              <textarea
                className="editor-form-textarea"
                value={localTheme.description}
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
              colors={localTheme.backgroundGradient?.length ? localTheme.backgroundGradient : ['#1a237e', '#283593']}
              onChange={colors => setLocalTheme({ ...localTheme, backgroundGradient: colors })}
              label="Himmel"
              laser={resolvedLaser(localTheme.laserColor, localUniverse?.laserColor)}
              objectColor={objectColor}
              origin={localUniverse && sameGradient(localTheme.backgroundGradient, localUniverse.backgroundGradient) ? 'Universum' : 'eigen'}
              onReset={localUniverse ? () => setLocalTheme({ ...localTheme, backgroundGradient: [...localUniverse.backgroundGradient] }) : undefined}
            />

            {onSaveTheme && (
              <button
                className="editor-button primary"
                onClick={() => onSaveTheme(localTheme)}
                style={{ marginTop: '1rem' }}
              >
                💾 Save Theme Settings
              </button>
            )}
          </div>
        )}

        {/* Chapter Editor */}
        {activeSection === 'chapter' && chapter && (
          <div style={{ 
            background: 'rgba(255, 255, 255, 0.05)', 
            borderRadius: '8px', 
            padding: '1.5rem',
            marginBottom: '1rem',
          }}>
            <h3 style={{ marginTop: 0, marginBottom: '1rem' }}>Chapter: {chapter}</h3>
            
            <div className="editor-form-group">
              <label className="editor-form-label">Title (Display Name)</label>
              <input
                type="text"
                className="editor-form-input"
                value={localChapterConfig?.title || ''}
                onChange={(e) => handleChapterFieldChange('title', e.target.value)}
                placeholder={chapter}
              />
              <span className="editor-form-hint">
                If empty, the chapter ID will be used as title
              </span>
            </div>

            <div className="editor-form-row">
              <div className="editor-form-group">
                <label className="editor-form-label">Chapter ID</label>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <div style={{
                    fontFamily: 'monospace',
                    fontSize: '0.85rem',
                    padding: '0.4rem 0.6rem',
                    background: 'rgba(255,255,255,0.04)',
                    border: '1px solid rgba(255,255,255,0.1)',
                    borderRadius: '4px',
                    color: 'rgba(255,255,255,0.5)',
                    userSelect: 'text',
                    flex: 1,
                  }}>
                    {chapter}
                  </div>
                  <button
                    onClick={() => navigator.clipboard.writeText(`cid. ${chapter}`)}
                    title={`Kopiere "cid. ${chapter}"`}
                    style={{
                      background: 'rgba(255,255,255,0.06)',
                      border: '1px solid rgba(255,255,255,0.12)',
                      borderRadius: '4px',
                      padding: '0.35rem 0.5rem',
                      cursor: 'pointer',
                      color: 'rgba(255,255,255,0.45)',
                      fontSize: '0.8rem',
                      lineHeight: 1,
                      flexShrink: 0,
                    }}
                    onMouseEnter={e => (e.currentTarget.style.color = 'rgba(255,255,255,0.9)')}
                    onMouseLeave={e => (e.currentTarget.style.color = 'rgba(255,255,255,0.45)')}
                  >
                    📋
                  </button>
                </div>
              </div>
              <div className="editor-form-group">
                <label className="editor-form-label">Spawn Rate</label>
                <input
                  type="number"
                  className="editor-form-input"
                  value={localChapterConfig?.spawnRate || 1.0}
                  onChange={(e) => handleChapterFieldChange('spawnRate', parseFloat(e.target.value))}
                  step="0.1"
                  min="0.1"
                  max="5"
                />
              </div>
              <div className="editor-form-group">
                <label className="editor-form-label">Wave Duration (ms)</label>
                <input
                  type="number"
                  className="editor-form-input"
                  value={localChapterConfig?.waveDuration || 30000}
                  onChange={(e) => handleChapterFieldChange('waveDuration', parseInt(e.target.value))}
                  step="1000"
                />
              </div>
            </div>

            <GradientPicker
              colors={localChapterConfig?.backgroundGradient || theme?.backgroundGradient || ['#1a237e', '#283593']}
              onChange={(colors) => handleChapterFieldChange('backgroundGradient', colors)}
              label="Himmel"
              laser={resolvedLaser(theme?.laserColor, universe?.laserColor)}
              objectColor={objectColor}
              origin={theme && sameGradient(localChapterConfig?.backgroundGradient, theme.backgroundGradient) ? 'Thema' : 'eigen'}
              onReset={theme ? () => handleChapterFieldChange('backgroundGradient', [...theme.backgroundGradient]) : undefined}
            />

            {onSaveChapter && (
              <button
                className="editor-button primary"
                onClick={() => onSaveChapter(chapter, localChapterConfig)}
                style={{ marginTop: '1rem' }}
              >
                💾 Save Chapter Settings
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

