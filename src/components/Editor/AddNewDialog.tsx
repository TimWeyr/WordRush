import { useEffect, useId, useState } from 'react';
import type { ChapterConfig, Theme, Universe } from '@/types/content.types';
import { colorInputValue } from './colorStudio';

export type AddNewPayload = Universe | Theme | (ChapterConfig & { id: string });

interface AddNewDialogProps {
  type: 'universe' | 'theme' | 'chapter';
  universeId?: string;
  themeId?: string;
  existingIds?: readonly string[];
  onAdd: (data: AddNewPayload) => void;
  onCancel: () => void;
}

interface FormState {
  id: string;
  name: string;
  description: string;
  icon: string;
  language: string;
  colorPrimary: string;
  colorAccent: string;
}

const HEX_RE = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
const ID_RE = /^[a-z][a-z0-9_-]*$/;

export function AddNewDialog({
  type,
  universeId,
  themeId,
  existingIds = [],
  onAdd,
  onCancel,
}: AddNewDialogProps) {
  const titleId = useId();
  const idFieldId = useId();
  const nameFieldId = useId();
  const descFieldId = useId();
  const iconFieldId = useId();
  const langFieldId = useId();
  const primaryFieldId = useId();
  const accentFieldId = useId();

  const [formData, setFormData] = useState<FormState>({
    id: '',
    name: '',
    description: '',
    icon: '',
    language: 'de',
    colorPrimary: '#2196F3',
    colorAccent: '#64B5F6',
  });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onCancel]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const id = formData.id.trim().toLowerCase();
    const name = formData.name.trim();
    const description = formData.description.trim();

    if (!id || !ID_RE.test(id)) {
      setError('ID muss mit einem Kleinbuchstaben beginnen und darf nur a–z, 0–9, - und _ enthalten.');
      return;
    }
    if (existingIds.includes(id)) {
      setError(`Die ID „${id}“ existiert bereits. Bitte eine eindeutige ID wählen.`);
      return;
    }
    if (!name) {
      setError('Bitte einen Namen eingeben.');
      return;
    }
    if (!HEX_RE.test(formData.colorPrimary) || !HEX_RE.test(formData.colorAccent)) {
      setError('Primary- und Accent-Farbe müssen gültige Hex-Farben sein (z. B. #2196F3).');
      return;
    }

    setError(null);
    const primary = colorInputValue(formData.colorPrimary, '#2196f3');
    const accent = colorInputValue(formData.colorAccent, '#64b5f6');

    if (type === 'universe') {
      const universe: Universe = {
        id,
        name,
        description,
        colorPrimary: primary,
        colorAccent: accent,
        backgroundGradient: [primary, accent],
        icon: formData.icon.trim() || '🌌',
        available: true,
        language: formData.language || 'de',
        themes: [],
        meta: {
          author: 'Editor',
          version: '1.0',
          created: new Date().toISOString(),
        },
      };
      onAdd(universe);
    } else if (type === 'theme') {
      const theme: Theme = {
        id,
        name,
        description,
        colorPrimary: primary,
        colorAccent: accent,
        backgroundGradient: [primary, accent],
        icon: formData.icon.trim() || '🪐',
        available: true,
        language: formData.language || 'de',
        chapters: {},
        meta: {
          author: 'Editor',
          version: '1.0',
          created: new Date().toISOString(),
        },
      };
      onAdd(theme);
    } else {
      const chapter: ChapterConfig & { id: string } = {
        id,
        title: name,
        backgroundGradient: [primary, accent],
        spawnRate: 1.0,
        waveDuration: 30000,
      };
      onAdd(chapter);
    }
  };

  const getTitle = () => {
    switch (type) {
      case 'universe': return '🌌 Neues Universum anlegen';
      case 'theme': return '🪐 Neues Thema anlegen';
      case 'chapter': return '🌙 Neues Kapitel anlegen';
    }
  };

  const contextSubtitle =
    type === 'theme' && universeId
      ? `In Universum: ${universeId}`
      : type === 'chapter' && universeId && themeId
        ? `In ${universeId} › ${themeId}`
        : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0, 0, 0, 0.8)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 10000,
      }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        style={{
          background: 'linear-gradient(135deg, #1a1f35 0%, #0a0e1a 100%)',
          borderRadius: '16px',
          padding: '2rem',
          maxWidth: '600px',
          width: '90%',
          maxHeight: '90vh',
          overflowY: 'auto',
          boxShadow: '0 8px 32px rgba(0, 0, 0, 0.5)',
          border: '1px solid rgba(255, 255, 255, 0.1)',
        }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1.25rem' }}>
          <div>
            <h2 id={titleId} style={{ margin: 0, color: 'white' }}>
              {getTitle()}
            </h2>
            {contextSubtitle && (
              <div style={{ fontSize: '0.82rem', color: 'rgba(255,255,255,0.6)', marginTop: '0.25rem' }}>
                {contextSubtitle}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Dialog schließen"
            style={{
              background: 'transparent',
              border: 'none',
              color: 'rgba(255,255,255,0.7)',
              fontSize: '1.4rem',
              cursor: 'pointer',
              padding: '0.2rem 0.5rem',
            }}
          >
            ×
          </button>
        </div>

        {error && (
          <div
            role="alert"
            style={{
              background: 'rgba(244, 67, 54, 0.14)',
              border: '1px solid rgba(244, 67, 54, 0.4)',
              color: '#ff8a80',
              borderRadius: '8px',
              padding: '0.65rem 0.85rem',
              marginBottom: '1rem',
              fontSize: '0.88rem',
            }}
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="editor-form-group">
            <label htmlFor={idFieldId} className="editor-form-label">ID *</label>
            <input
              id={idFieldId}
              type="text"
              className="editor-form-input"
              value={formData.id}
              autoFocus
              onChange={(e) => {
                setError(null);
                setFormData({ ...formData, id: e.target.value.toLowerCase() });
              }}
              placeholder="z. B. psychiatrie, business-english, kapitel_01"
              required
            />
            <span className="editor-form-hint">
              Beginnt mit Kleinbuchstaben; nur a–z, 0–9, Bindestrich (-) und Unterstrich (_). Wird in URLs verwendet.
            </span>
          </div>

          <div className="editor-form-group">
            <label htmlFor={nameFieldId} className="editor-form-label">Name *</label>
            <input
              id={nameFieldId}
              type="text"
              className="editor-form-input"
              value={formData.name}
              onChange={(e) => {
                setError(null);
                setFormData({ ...formData, name: e.target.value });
              }}
              placeholder={type === 'chapter' ? 'z. B. Depression (F32)' : 'z. B. Psychiatrie'}
              required
            />
          </div>

          {type !== 'chapter' && (
            <>
              <div className="editor-form-group">
                <label htmlFor={descFieldId} className="editor-form-label">Beschreibung</label>
                <textarea
                  id={descFieldId}
                  className="editor-form-textarea"
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  placeholder="Kurze Beschreibung..."
                  rows={3}
                />
              </div>

              <div className="editor-form-row">
                <div className="editor-form-group">
                  <label htmlFor={iconFieldId} className="editor-form-label">Icon (Emoji)</label>
                  <input
                    id={iconFieldId}
                    type="text"
                    className="editor-form-input"
                    value={formData.icon}
                    onChange={(e) => setFormData({ ...formData, icon: e.target.value })}
                    placeholder={type === 'universe' ? '🌌' : '🪐'}
                    maxLength={12}
                  />
                </div>
                <div className="editor-form-group">
                  <label htmlFor={langFieldId} className="editor-form-label">Sprache</label>
                  <select
                    id={langFieldId}
                    className="editor-form-select"
                    value={formData.language}
                    onChange={(e) => setFormData({ ...formData, language: e.target.value })}
                  >
                    <option value="de">Deutsch (de)</option>
                    <option value="en">Englisch (en)</option>
                    <option value="es">Spanisch (es)</option>
                    <option value="fr">Französisch (fr)</option>
                  </select>
                </div>
              </div>
            </>
          )}

          <div className="editor-form-row">
            <div className="editor-form-group">
              <label htmlFor={primaryFieldId} className="editor-form-label">Primary-Farbe</label>
              <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                <input
                  type="color"
                  aria-label="Primary-Farbe auswählen"
                  value={colorInputValue(formData.colorPrimary, '#2196f3')}
                  onChange={(e) => setFormData({ ...formData, colorPrimary: e.target.value })}
                  style={{ width: '50px', height: '40px', cursor: 'pointer', borderRadius: '6px' }}
                />
                <input
                  id={primaryFieldId}
                  type="text"
                  className="editor-form-input"
                  value={formData.colorPrimary}
                  onChange={(e) => setFormData({ ...formData, colorPrimary: e.target.value })}
                />
              </div>
            </div>
            <div className="editor-form-group">
              <label htmlFor={accentFieldId} className="editor-form-label">Accent-Farbe</label>
              <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                <input
                  type="color"
                  aria-label="Accent-Farbe auswählen"
                  value={colorInputValue(formData.colorAccent, '#64b5f6')}
                  onChange={(e) => setFormData({ ...formData, colorAccent: e.target.value })}
                  style={{ width: '50px', height: '40px', cursor: 'pointer', borderRadius: '6px' }}
                />
                <input
                  id={accentFieldId}
                  type="text"
                  className="editor-form-input"
                  value={formData.colorAccent}
                  onChange={(e) => setFormData({ ...formData, colorAccent: e.target.value })}
                />
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '1rem', marginTop: '2rem' }}>
            <button
              type="submit"
              className="editor-button primary"
              style={{ flex: 1 }}
            >
              ✅ {type === 'universe' ? 'Universum' : type === 'theme' ? 'Thema' : 'Kapitel'} anlegen
            </button>
            <button
              type="button"
              className="editor-button"
              onClick={onCancel}
              style={{ flex: 1 }}
            >
              Abbrechen
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
