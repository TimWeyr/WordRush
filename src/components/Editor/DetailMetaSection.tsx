import { useEffect, useId, useMemo, useRef, useState } from 'react';

interface DetailMetaSectionProps {
  open: boolean;
  onToggle: () => void;
  metaSourceCount: number;
  tags: string[];
  detail: string;
  allThemeTags: string[];
  onOpenMetaSources: () => void;
  onTagsChange: (nextTags: string[]) => void;
  onDetailChange: (nextDetail: string) => void;
}

export function DetailMetaSection({
  open,
  onToggle,
  metaSourceCount,
  tags,
  detail,
  allThemeTags,
  onOpenMetaSources,
  onTagsChange,
  onDetailChange,
}: DetailMetaSectionProps) {
  const [tagInput, setTagInput] = useState('');
  const [showTagSuggestions, setShowTagSuggestions] = useState(false);
  const tagInputRef = useRef<HTMLInputElement>(null);
  const tagSuggestionsRef = useRef<HTMLDivElement>(null);
  const tagFieldId = useId();
  const detailFieldId = useId();

  const filteredTagSuggestions = useMemo(() => {
    const trimmed = tagInput.trim().toLowerCase();
    if (!trimmed) {
      return allThemeTags.filter((t) => !tags.includes(t)).slice(0, 10);
    }
    return allThemeTags
      .filter((tag) => tag.toLowerCase().includes(trimmed) && !tags.includes(tag))
      .slice(0, 10);
  }, [tagInput, allThemeTags, tags]);

  // Attach global click-outside listener ONLY while suggestions are open
  useEffect(() => {
    if (!showTagSuggestions) return;
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        tagInputRef.current &&
        !tagInputRef.current.contains(target) &&
        tagSuggestionsRef.current &&
        !tagSuggestionsRef.current.contains(target)
      ) {
        setShowTagSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showTagSuggestions]);

  const handleAddTag = (raw: string) => {
    const trimmedTag = raw.trim();
    if (!trimmedTag || tags.includes(trimmedTag)) return;
    onTagsChange([...tags, trimmedTag]);
    setTagInput('');
    setShowTagSuggestions(false);
  };

  const handleRemoveTag = (tagToRemove: string) => {
    onTagsChange(tags.filter((tag) => tag !== tagToRemove));
  };

  return (
    <div className="editor-detail-section" style={{ padding: '1rem' }}>
      <button
        type="button"
        className="editor-detail-mobile-collapse-toggle"
        onClick={onToggle}
        aria-expanded={open}
      >
        <span className="editor-detail-mobile-collapse-title">📝 Meta-Informationen</span>
        <span className="editor-detail-mobile-collapse-summary">
          {[
            tags.length ? `${tags.length} Tags` : null,
            metaSourceCount > 0 ? `${metaSourceCount} Quelle${metaSourceCount === 1 ? '' : 'n'}` : null,
          ]
            .filter(Boolean)
            .join(' · ') || 'Quelle, Tags, Detail'}
        </span>
        <span className="editor-detail-mobile-collapse-chevron">{open ? '▲' : '▼'}</span>
      </button>

      {open && (
        <>
          <div className="editor-form-row">
            <div className="editor-form-group">
              <span className="editor-form-label">Quellen</span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
                <button
                  type="button"
                  className={`editor-button small ${metaSourceCount > 0 ? 'primary' : ''}`}
                  onClick={onOpenMetaSources}
                >
                  Quellen{metaSourceCount > 0 ? ` (${metaSourceCount})` : ''}
                </button>
                <span className="editor-form-hint" style={{ opacity: 0.72, margin: 0 }}>
                  Mehrere Einträge, gespeichert mit | getrennt
                </span>
              </div>
            </div>

            <div className="editor-form-group" style={{ position: 'relative' }}>
              <label htmlFor={tagFieldId} className="editor-form-label">
                Tags
              </label>
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: '0.4rem',
                  padding: '0.4rem 0.5rem',
                  background: 'rgba(255, 255, 255, 0.03)',
                  borderRadius: '4px',
                  border: '1px solid rgba(255, 255, 255, 0.08)',
                  minHeight: '40px',
                  alignItems: 'center',
                }}
              >
                {tags.map((tag) => (
                  <span
                    key={tag}
                    style={{
                      background: 'rgba(255, 255, 255, 0.08)',
                      padding: '0.25rem 0.5rem',
                      borderRadius: '3px',
                      fontSize: '0.85rem',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.35rem',
                      color: 'rgba(255, 255, 255, 0.9)',
                    }}
                  >
                    {tag}
                    <button
                      type="button"
                      className="editor-tag-remove"
                      onClick={() => handleRemoveTag(tag)}
                      title={`Tag „${tag}“ entfernen`}
                      aria-label={`Tag „${tag}“ entfernen`}
                    >
                      ×
                    </button>
                  </span>
                ))}
                <input
                  id={tagFieldId}
                  ref={tagInputRef}
                  type="text"
                  className="editor-form-input"
                  value={tagInput}
                  onChange={(e) => {
                    setTagInput(e.target.value);
                    setShowTagSuggestions(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && tagInput.trim()) {
                      e.preventDefault();
                      handleAddTag(tagInput);
                    } else if (e.key === 'Escape') {
                      setShowTagSuggestions(false);
                    }
                  }}
                  onFocus={() => setShowTagSuggestions(true)}
                  placeholder={tags.length > 0 ? 'Tag hinzufügen...' : 'Tippen für neue Tags...'}
                  style={{
                    border: 'none',
                    background: 'transparent',
                    flex: 1,
                    minWidth: '120px',
                    outline: 'none',
                    color: 'white',
                    fontSize: '0.9rem',
                    padding: '0.2rem 0',
                  }}
                />
              </div>

              {showTagSuggestions && filteredTagSuggestions.length > 0 && (
                <div
                  ref={tagSuggestionsRef}
                  role="listbox"
                  aria-label="Tag-Vorschläge"
                  style={{
                    position: 'absolute',
                    top: '100%',
                    left: 0,
                    right: 0,
                    marginTop: '0.2rem',
                    background: 'rgba(15, 15, 20, 0.98)',
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                    borderRadius: '4px',
                    padding: '0.25rem',
                    zIndex: 1000,
                    maxHeight: '180px',
                    overflowY: 'auto',
                    backdropFilter: 'blur(8px)',
                  }}
                >
                  {filteredTagSuggestions.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      className="editor-tag-suggestion"
                      onClick={() => handleAddTag(tag)}
                    >
                      {tag}
                    </button>
                  ))}
                </div>
              )}

              {tagInput.trim() &&
                !allThemeTags.some((t) => t.toLowerCase() === tagInput.toLowerCase().trim()) && (
                  <div
                    style={{
                      marginTop: '0.4rem',
                      fontSize: '0.8rem',
                      opacity: 0.65,
                      color: 'rgba(255, 255, 255, 0.65)',
                    }}
                  >
                    Enter drücken, um „{tagInput.trim()}“ als neuen Tag anzulegen
                  </div>
                )}
            </div>
          </div>

          <div className="editor-form-row" style={{ marginTop: '1rem' }}>
            <div className="editor-form-group" style={{ flex: 1 }}>
              <label htmlFor={detailFieldId} className="editor-form-label">
                Detail
              </label>
              <textarea
                id={detailFieldId}
                className="editor-form-textarea"
                value={detail}
                onChange={(e) => onDetailChange(e.target.value)}
                placeholder="Zusätzliche Detail-Informationen"
                rows={4}
                style={{
                  resize: 'vertical',
                  minHeight: '100px',
                  fontSize: '0.95rem',
                }}
              />
            </div>
          </div>
        </>
      )}
    </div>
  );
}
