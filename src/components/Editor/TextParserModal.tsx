import { useState, useEffect, useEffectEvent, useMemo, useRef } from 'react';
import { useToast } from '../Toast/ToastContainer';
import type { Item } from '@/types/content.types';
import { itemToText, parseText, type ParsedItemData, type ValidationError } from './textParser';

export type { ParsedItemData };

interface TextParserModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (parsedData: ParsedItemData[]) => void | Promise<void>; // Array von Items!
  chapterId: string;
  initialItem?: Item; // Optional: For editing existing item
  initialChapterId?: string; // Optional: Explicit chapter ID for initialItem (if item.chapter is null)
}

interface CursorInfo {
  lineType: string;
  fieldIndex: number;
  format: string;
  fieldNames: string[];
  hasTooManyFields: boolean;
  actualPipeCount: number;
}

export function TextParserModal({ isOpen, onClose, onSave, chapterId, initialItem, initialChapterId }: TextParserModalProps) {
  const { showToast, showConfirm } = useToast();
  const [text, setText] = useState('');
  const [errors, setErrors] = useState<ValidationError[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [cursorInfo, setCursorInfo] = useState<CursorInfo | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const initialTextRef = useRef('');
  const backdropMouseDownRef = useRef(false);
  const savingRef = useRef(false);

  // Focus textarea when modal opens and initialize cursor info
  useEffect(() => {
    if (isOpen && textareaRef.current) {
      textareaRef.current.focus();
      const info = getCursorInfo(textareaRef.current);
      setCursorInfo(info);
    }
  }, [isOpen]);

  // Load initial item if provided (for editing) and reset transient state
  useEffect(() => {
    if (isOpen && initialItem) {
      const effectiveChapterId = initialChapterId || chapterId;
      const textContent = itemToText(initialItem, effectiveChapterId);
      initialTextRef.current = textContent;
      setText(textContent);
      setErrors([]);
    } else if (isOpen && !initialItem) {
      initialTextRef.current = '';
      setText('');
      setErrors([]);
    }
  }, [isOpen, initialItem, initialChapterId, chapterId]);

  // Update cursor info when text changes (especially when text becomes empty)
  useEffect(() => {
    if (textareaRef.current) {
      const info = getCursorInfo(textareaRef.current);
      setCursorInfo(info);
    }
  }, [text]);

  const parsedResult = useMemo(() => (text.trim().length > 0 ? parseText(text) : { data: null, errors: [] }), [text]);

  // Live silent inline error sync once user has typed (no toast spam)
  useEffect(() => {
    if (!isOpen) return;
    if (text.trim().length === 0) {
      setErrors([]);
      return;
    }
    const timer = window.setTimeout(() => {
      setErrors(parsedResult.errors);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [isOpen, text, parsedResult]);

  const requestClose = () => {
    if (savingRef.current) return;
    if (text !== initialTextRef.current && text.trim().length > 0) {
      showConfirm(
        'Ungesicherte Eingaben im Text-Parser verwerfen?',
        () => onClose(),
        'Verwerfen',
        'Weiter bearbeiten'
      );
      return;
    }
    onClose();
  };

  const onEscapeKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      requestClose();
    }
  });

  useEffect(() => {
    if (!isOpen) return;
    window.addEventListener('keydown', onEscapeKey);
    return () => window.removeEventListener('keydown', onEscapeKey);
  }, [isOpen]);

  // Helper: Get current line and cursor position info
  const getCursorInfo = (textarea: HTMLTextAreaElement): CursorInfo | null => {
    const cursorPos = textarea.selectionStart;
    const textBeforeCursor = textarea.value.substring(0, cursorPos);
    const lines = textBeforeCursor.split('\n');
    const currentLine = lines[lines.length - 1];
    const textInLineBeforeCursor = currentLine;
    
    // Count pipes before cursor in current line
    const pipesBeforeCursor = (textInLineBeforeCursor.match(/\|/g) || []).length;
    
    // Detect line type
    const trimmedLine = currentLine.trim().toLowerCase();
    let lineType: string | null = null;
    let format = '';
    let fieldNames: string[] = [];
    
    if (trimmedLine.startsWith('cid.')) {
      lineType = 'cid';
      format = 'cid. chapter_id';
      fieldNames = ['chapter_id'];
    } else if (trimmedLine.startsWith('rid.')) {
      lineType = 'rid';
      format = 'rid. round_id';
      fieldNames = ['round_id'];
    } else if (trimmedLine.startsWith('b.')) {
      lineType = 'base';
      format = 'b. Basewort | base context';
      fieldNames = ['Basewort', 'base context'];
    } else if (trimmedLine.startsWith('c.')) {
      lineType = 'correct';
      format = 'c. word | context | order | level';
      fieldNames = ['word', 'context', 'order', 'level'];
    } else if (trimmedLine.startsWith('d.')) {
      lineType = 'distractor';
      format = 'd. word | redirect | context | level';
      fieldNames = ['word', 'redirect', 'context', 'level'];
    } else if (trimmedLine.startsWith('s.')) {
      lineType = 'source';
      format = 's. source | detail';
      fieldNames = ['source', 'detail'];
    } else if (trimmedLine.startsWith('t.')) {
      lineType = 'tags';
      format = 't. tag | tag | tag | ...';
      fieldNames = ['tag']; // Special handling for tags
    } else if (trimmedLine.startsWith('g.')) {
      lineType = 'game';
      format = 'g. sw|s|w';
      fieldNames = ['game'];
    } else if (trimmedLine.startsWith('l.')) {
      lineType = 'level';
      format = 'l. level';
      fieldNames = ['level'];
    } else if (trimmedLine.startsWith('#')) {
      lineType = 'comment';
      format = '# comment';
      fieldNames = [];
    }
    
    if (lineType === 'comment') {
      return { 
        lineType: 'comment',
        fieldIndex: 0,
        format: '# comment',
        fieldNames: [],
        hasTooManyFields: false,
        actualPipeCount: 0
      };
    } else if (lineType) {
      // For tags, fieldIndex is based on pipe count (any position is valid)
      if (lineType === 'tags') {
        return { 
          lineType, 
          fieldIndex: pipesBeforeCursor, 
          format, 
          fieldNames,
          hasTooManyFields: false, // Tags can have unlimited fields
          actualPipeCount: pipesBeforeCursor
        };
      }
      
      // For other types, field index: 0 = first field (in prefix), 1 = after first pipe, etc.
      // Check if there are too many pipes
      const expectedPipeCount = fieldNames.length - 1; // e.g., 2 pipes for 3 fields
      const hasTooManyFields = pipesBeforeCursor > expectedPipeCount;
      const fieldIndex = Math.min(pipesBeforeCursor, fieldNames.length - 1);
      
      return { 
        lineType, 
        fieldIndex, 
        format, 
        fieldNames,
        hasTooManyFields,
        actualPipeCount: pipesBeforeCursor
      };
    }
    
    // No specific line type detected - return null to show summary
    return null;
  };

  // Handler für Cursor-Änderungen
  const handleCursorChange = (e: React.ChangeEvent<HTMLTextAreaElement> | React.KeyboardEvent<HTMLTextAreaElement> | React.MouseEvent<HTMLTextAreaElement>) => {
    const textarea = e.currentTarget;
    if (!textarea) return;
    const info = getCursorInfo(textarea);
    setCursorInfo(info);
  };

  const handleValidate = () => {
    const result = parseText(text);
    setErrors(result.errors);

    if (result.errors.length === 0 && result.data) {
      const itemCount = result.data.length;
      showToast(`✅ Text is valid! Ready to save ${itemCount} item${itemCount > 1 ? 's' : ''}.`, 'success', 3000);
    } else {
      const errorMessages = result.errors
        .map(e => (e.line > 0 ? `Line ${e.line}: ${e.message}` : e.message))
        .join('\n');
      showToast(`❌ Validation failed:\n${errorMessages}`, 'error', 5000);
    }
  };

  const handleSave = async () => {
    if (savingRef.current) return;
    const result = parseText(text);
    setErrors(result.errors);

    if (result.errors.length > 0) {
      const errorMessages = result.errors
        .map(e => (e.line > 0 ? `Line ${e.line}: ${e.message}` : e.message))
        .join('\n');
      showToast(`❌ Cannot save: Validation errors:\n${errorMessages}`, 'error', 5000);
      return;
    }

    if (!result.data) {
      showToast('❌ No data to save', 'error');
      return;
    }

    savingRef.current = true;
    setIsSaving(true);
    try {
      await onSave(result.data);
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Tab') {
      const info = getCursorInfo(e.currentTarget);
      if (!info || info.lineType === 'comment' || info.lineType === 'tags') return;
      if (info.hasTooManyFields || info.actualPipeCount >= info.fieldNames.length - 1) {
        if (info.hasTooManyFields) e.preventDefault();
        return;
      }
      e.preventDefault();
      const textarea = e.currentTarget;
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      const insert = ' | ';
      const next = text.slice(0, start) + insert + text.slice(end);
      setText(next);
      window.requestAnimationFrame(() => {
        if (!textareaRef.current) return;
        textareaRef.current.selectionStart = start + insert.length;
        textareaRef.current.selectionEnd = start + insert.length;
        setCursorInfo(getCursorInfo(textareaRef.current));
      });
    }
  };

  // Render Format Hint
  const renderFormatHint = () => {
    // Always show hint - if no cursorInfo, show summary
    if (!cursorInfo) {
      return (
        <div
          style={{
            background: 'rgba(0, 0, 0, 0.5)',
            border: '1px solid rgba(255, 255, 255, 0.2)',
            borderRadius: '8px',
            padding: '0.75rem 1rem',
            marginBottom: '1rem',
            fontSize: '0.85rem',
            fontFamily: 'monospace',
            color: 'rgba(255, 255, 255, 0.9)',
          }}
        >
          <span style={{ opacity: 0.7 }}>Optionen: </span>
          <span style={{ color: 'rgba(255, 255, 255, 0.6)' }}>cid.</span> chapter
          <span style={{ color: 'rgba(255, 255, 255, 0.4)', margin: '0 0.5rem' }}>|</span>
          <span style={{ color: 'rgba(255, 255, 255, 0.6)' }}>rid.</span> round
          <span style={{ color: 'rgba(255, 255, 255, 0.4)', margin: '0 0.5rem' }}>|</span>
          <span style={{ color: 'rgba(255, 255, 255, 0.6)' }}>b.</span> basis
          <span style={{ color: 'rgba(255, 255, 255, 0.4)', margin: '0 0.5rem' }}>|</span>
          <span style={{ color: 'rgba(255, 255, 255, 0.6)' }}>c.</span> correct
          <span style={{ color: 'rgba(255, 255, 255, 0.4)', margin: '0 0.5rem' }}>|</span>
          <span style={{ color: 'rgba(255, 255, 255, 0.6)' }}>d.</span> distractor
          <span style={{ color: 'rgba(255, 255, 255, 0.4)', margin: '0 0.5rem' }}>|</span>
          <span style={{ color: 'rgba(255, 255, 255, 0.6)' }}>s.</span> source
          <span style={{ color: 'rgba(255, 255, 255, 0.4)', margin: '0 0.5rem' }}>|</span>
          <span style={{ color: 'rgba(255, 255, 255, 0.6)' }}>t.</span> tags
          <span style={{ color: 'rgba(255, 255, 255, 0.4)', margin: '0 0.5rem' }}>|</span>
          <span style={{ color: 'rgba(255, 255, 255, 0.6)' }}>g.</span> game
          <span style={{ color: 'rgba(255, 255, 255, 0.4)', margin: '0 0.5rem' }}>|</span>
          <span style={{ color: 'rgba(255, 255, 255, 0.6)' }}>l.</span> level
          <span style={{ color: 'rgba(255, 255, 255, 0.4)', margin: '0 0.5rem' }}>|</span>
          <span style={{ color: 'rgba(255, 255, 255, 0.6)' }}>#</span> comment
          <span style={{ color: 'rgba(255, 255, 255, 0.4)', margin: '0 0.5rem' }}>|</span>
          <span style={{ color: 'rgba(255, 255, 255, 0.4)' }}>/n</span> <span style={{ color: 'rgba(255, 255, 255, 0.35)', fontSize: '0.75rem' }}>Zeilenumbruch in context</span>
        </div>
      );
    }
    
    const { format, fieldIndex, lineType, hasTooManyFields, fieldNames } = cursorInfo;
    
    // Special handling for comments
    if (lineType === 'comment') {
      return (
        <div
          style={{
            background: 'rgba(0, 0, 0, 0.5)',
            border: '1px solid rgba(255, 255, 255, 0.2)',
            borderRadius: '8px',
            padding: '0.75rem 1rem',
            marginBottom: '1rem',
            fontSize: '0.85rem',
            fontFamily: 'monospace',
            color: 'rgba(255, 255, 255, 0.9)',
          }}
        >
          <div> Format: 
            <span style={{ color: 'rgba(255, 255, 255, 0.6)' }}># </span>
            <span style={{ color: 'rgba(255, 255, 255, 0.7)', fontStyle: 'italic' }}>Kommentar, wird nicht verarbeitet</span>
          </div>
 
        </div>
      );
    }
    
    // Special handling for tags
    if (lineType === 'tags') {
      return (
        <div
          style={{
            background: 'rgba(0, 0, 0, 0.5)',
            border: '1px solid rgba(255, 255, 255, 0.2)',
            borderRadius: '8px',
            padding: '0.75rem 1rem',
            marginBottom: '1rem',
            fontSize: '0.85rem',
            fontFamily: 'monospace',
            color: 'rgba(255, 255, 255, 0.9)',
          }}
        >
      
          <div> Format: 
            <span style={{ color: 'rgba(255, 255, 255, 0.6)' }}>t. </span>
            <span
              style={{
                textDecoration: 'underline',
                textDecorationColor: '#4CAF50',
                textDecorationThickness: '2px',
                color: '#4CAF50',
                fontWeight: 600,
              }}
            >
              tag
            </span>
            <span style={{ color: 'rgba(255, 255, 255, 0.4)' }}> | </span>
            <span style={{ color: 'rgba(255, 255, 255, 0.9)' }}>tag</span>
            <span style={{ color: 'rgba(255, 255, 255, 0.4)' }}> | </span>
            <span style={{ color: 'rgba(255, 255, 255, 0.9)' }}>tag</span>
            <span style={{ color: 'rgba(255, 255, 255, 0.6)' }}> | ...</span>
          </div>

        </div>
      );
    }
    
    // For other line types
    const parts = format.split('|');
    const prefixWithFirstField = parts[0].trim(); // "d. word" etc.
    
    // Extract prefix (e.g., "d.") and first field (e.g., "word")
    const prefixMatch = prefixWithFirstField.match(/^([a-z]\.)\s*(.+)$/i);
    const prefix = prefixMatch ? prefixMatch[1] : prefixWithFirstField.split(' ')[0];
    const firstField = prefixMatch ? prefixMatch[2] : (prefixWithFirstField.includes(' ') ? prefixWithFirstField.split(' ').slice(1).join(' ') : '');
    
    const fields = parts.slice(1).map(p => p.trim()); // ["redirect", "context"]
    
    // Check if we're in an extra field beyond expected
    const expectedFieldCount = fieldNames.length;
    const isInExtraField = fieldIndex >= expectedFieldCount;
    
    return (
      <div
        style={{
          background: 'rgba(0, 0, 0, 0.5)',
          border: hasTooManyFields ? '1px solid rgba(255, 152, 0, 0.5)' : '1px solid rgba(255, 255, 255, 0.2)',
          animation: hasTooManyFields ? 'editor-shake 0.35s ease' : undefined,
          borderRadius: '8px',
          padding: '0.75rem 1rem',
          marginBottom: '1rem',
          fontSize: '0.85rem',
          fontFamily: 'monospace',
          color: 'rgba(255, 255, 255, 0.9)',
        }}
      >
        <div> Format: 
          <span style={{ color: 'rgba(255, 255, 255, 0.6)' }}>{prefix} </span>
          {/* First field */}
          <span
            style={{
              textDecoration: fieldIndex === 0 ? 'underline' : 'none',
              textDecorationColor: fieldIndex === 0 ? '#4CAF50' : 'transparent',
              textDecorationThickness: fieldIndex === 0 ? '2px' : '0',
              color: fieldIndex === 0 ? '#4CAF50' : 'rgba(255, 255, 255, 0.9)',
              fontWeight: fieldIndex === 0 ? 600 : 400,
            }}
          >
            {firstField}
          </span>
          {/* Other fields */}
          {fields.map((field, index) => {
            const actualIndex = index + 1; // +1 because first field is index 0
            const isActive = actualIndex === fieldIndex;
            const isExtra = actualIndex >= expectedFieldCount;
            return (
              <span key={index}>
                <span style={{ color: 'rgba(255, 255, 255, 0.4)' }}> | </span>
                <span
                  style={{
                    textDecoration: isActive ? 'underline' : 'none',
                    textDecorationColor: isActive ? (isExtra ? '#FF9800' : '#4CAF50') : 'transparent',
                    textDecorationThickness: isActive ? '2px' : '0',
                    color: isActive 
                      ? (isExtra ? '#FF9800' : '#4CAF50')
                      : (isExtra ? 'rgba(255, 152, 0, 0.7)' : 'rgba(255, 255, 255, 0.9)'),
                    fontWeight: isActive ? 600 : 400,
                  }}
                >
                  {field}
                </span>
              </span>
            );
          })}
          {/* Show extra fields if too many pipes */}
          {hasTooManyFields && (
            <>
              <span style={{ color: 'rgba(255, 255, 255, 0.4)' }}> | </span>
              <span
                style={{
                  textDecoration: isInExtraField ? 'underline' : 'none',
                  textDecorationColor: isInExtraField ? '#FF9800' : 'transparent',
                  textDecorationThickness: isInExtraField ? '2px' : '0',
                  color: '#FF9800',
                  fontWeight: isInExtraField ? 600 : 400,
                }}
              >
                ⚠ extra
              </span>
            </>
          )}
        </div>
        {hasTooManyFields && (
          <div style={{ marginTop: '0.5rem', fontSize: '0.75rem', color: '#FF9800' }}>
            ⚠ Nur {expectedFieldCount} Feld{expectedFieldCount > 1 ? 'er' : ''} erwartet: {fieldNames.join(', ')}. Zusätzliche Felder werden ignoriert.
          </div>
        )}
        {!hasTooManyFields && fieldIndex < fieldNames.length - 1 && (
          <div className="editor-ghost-chip">Tab · {fieldNames[fieldIndex + 1]}</div>
        )}
      </div>
    );
  };

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={initialItem ? 'Item bearbeiten (Text-Parser)' : 'Neue Items erstellen (Text-Parser)'}
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        background: 'rgba(0, 0, 0, 0.8)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 10000,
      }}
      onMouseDown={(e) => {
        backdropMouseDownRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (backdropMouseDownRef.current && e.target === e.currentTarget) {
          requestClose();
        }
        backdropMouseDownRef.current = false;
      }}
    >
      <div
        style={{
          background: 'linear-gradient(135deg, #1a1f35 0%, #0a0e1a 100%)',
          borderRadius: '16px',
          padding: '2rem',
          width: 'min(1100px, 94vw)',
          maxWidth: '1100px',
          height: '90vh',
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: '0 8px 32px rgba(0, 0, 0, 0.5)',
          border: '1px solid rgba(255, 255, 255, 0.1)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
          <h2 style={{ margin: 0, color: 'white', fontSize: '1.5rem' }}>
            {initialItem ? `Item bearbeiten: ${initialItem.id} (Text-Parser)` : 'Neue Items erstellen (Text-Parser)'}
          </h2>
          <button
            type="button"
            onClick={requestClose}
            disabled={isSaving}
            style={{
              background: 'transparent',
              border: 'none',
              color: 'rgba(255, 255, 255, 0.7)',
              fontSize: '1.5rem',
              cursor: isSaving ? 'not-allowed' : 'pointer',
              padding: '0.5rem',
              lineHeight: 1,
            }}
            title="Schließen"
          >
            ×
          </button>
        </div>

        {/* Format Hint */}
        {renderFormatHint()}
        <small style={{ padding: '4px 12px' }}>
          Fokus in Base, Lösung oder Ablenker · <code>{'I <u>was waiting</u> for you.'}</code>
        </small>

        {/* Textarea */}
        <div className="editor-parser-split">
        <textarea
          ref={textareaRef}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            handleCursorChange(e);
          }}
          onKeyDown={handleKeyDown}
          onKeyUp={handleCursorChange}
          onMouseUp={handleCursorChange}
          onClick={handleCursorChange}
          placeholder={`# Neues Item erstellen:
b. Basewort | base context
c. correct1 | context1 | 0 | 1
c. correct2 | context2 | 1 | 2
d. distractor1 | redirect1 | context1 | 1
s. source | detail
t. tag1 | tag2 | tag3
l. 1

# Bestehendes Item bearbeiten:
cid. F32_Depression
rid. F32_001
b. Basewort | updated context
c. correct1 | updated context | 0 | 2
# Kommentare werden ignoriert
b. Basewort 2
c. correct1 | context1 | 0
d. distractor1 | redirect1 | context1
t. tag1 | tag2
l. 2`}
          style={{
            flex: 1,
            minHeight: '400px',
            fontFamily: 'monospace',
            fontSize: '0.9rem',
            padding: '1rem',
            background: 'rgba(0, 0, 0, 0.3)',
            border: '1px solid rgba(255, 255, 255, 0.1)',
            borderRadius: '8px',
            color: 'rgba(255, 255, 255, 0.9)',
            resize: 'vertical',
            marginBottom: '1rem',
          }}
        />
        <aside className="editor-parser-preview" aria-label="Runde aus dem Text">
          {(() => {
            const rounds = parsedResult.data ?? [];
            if (rounds.length === 0) return <p className="editor-parser-empty">Die Runde setzt sich hier zusammen.</p>;
            return (
              <>
                {rounds.length > 3 ? (
                  <p className="editor-parser-empty" style={{ marginBottom: '0.5rem' }}>
                    Vorschau: 3 von {rounds.length} Runden
                  </p>
                ) : null}
                {rounds.slice(0, 3).map((round, index) => (
                  <article key={`${round.rid || round.base}-${index}`} className="editor-parser-card">
                    <header>{round.rid || `Runde ${index + 1}`} · {round.base || '—'}</header>
                    {round.baseContext ? <p>{round.baseContext}</p> : null}
                    <ul>
                      {round.corrects.map((correct, correctIndex) => (
                        <li key={`c-${correctIndex}`} className="editor-parser-correct">{correct.word || '—'}</li>
                      ))}
                      {round.distractors.map((distractor, distractorIndex) => (
                        <li key={`d-${distractorIndex}`} className="editor-parser-distractor">{distractor.word || '—'}</li>
                      ))}
                    </ul>
                  </article>
                ))}
              </>
            );
          })()}
        </aside>
        </div>

        {/* Error Display */}
        {errors.length > 0 && (
          <div
            style={{
              background: 'rgba(244, 67, 54, 0.1)',
              border: '1px solid rgba(244, 67, 54, 0.3)',
              borderRadius: '8px',
              padding: '1rem',
              marginBottom: '1rem',
              maxHeight: '150px',
              overflowY: 'auto',
            }}
          >
            <div style={{ color: '#f44336', fontWeight: 600, marginBottom: '0.5rem' }}>
              Validation Errors:
            </div>
            {errors.map((error, index) => (
              <div key={index} style={{ color: '#f44336', fontSize: '0.875rem', marginBottom: '0.25rem' }}>
                {error.line > 0 ? `Line ${error.line}: ` : ''}{error.message}
              </div>
            ))}
          </div>
        )}

        {/* Buttons */}
        <div style={{ display: 'flex', gap: '1rem', justifyContent: 'flex-end' }}>
          <button
            type="button"
            className="editor-button"
            onClick={handleValidate}
            disabled={isSaving}
            style={{ padding: '0.75rem 1.5rem' }}
          >
            🔍 Prüfen
          </button>
          <button
            type="button"
            className="editor-button primary"
            onClick={() => { void handleSave(); }}
            disabled={isSaving}
            style={{ padding: '0.75rem 1.5rem' }}
          >
            {isSaving ? '⏳ Speichert…' : '💾 Speichern'}
          </button>
        </div>
      </div>
    </div>
  );
}

