import { useId } from 'react';
import { colorInputValue } from './colorStudio';

interface ColorFieldProps {
  label: string;
  value: string;
  origin?: 'eigen' | 'Universum' | 'Thema';
  onChange: (value: string) => void;
  onReset?: () => void;
}

export function ColorField({ label, value, origin, onChange, onReset }: ColorFieldProps) {
  const inputId = useId();
  const picker = colorInputValue(value);
  const canReset = Boolean(onReset && origin === 'eigen');

  return (
    <div className="editor-form-group editor-color-field">
      <div className="editor-color-field-label">
        <label htmlFor={inputId} className="editor-form-label">{label}</label>
        {origin ? (
          canReset ? (
            <button
              type="button"
              className="editor-origin editor-origin--own"
              onClick={onReset}
              title="Auf geerbte Farbe zurücksetzen"
              aria-label={`${label} auf geerbte Farbe zurücksetzen`}
            >
              ↺ {origin}
            </button>
          ) : (
            <span className="editor-origin" title={`Geerbt von ${origin}`}>
              {origin}
            </span>
          )
        ) : null}
      </div>
      <div className="editor-color-field-row">
        <input
          type="color"
          value={picker}
          aria-label={`${label} (Farbwähler)`}
          onChange={event => onChange(event.target.value)}
        />
        <input
          id={inputId}
          type="text"
          className="editor-form-input"
          value={value}
          onChange={event => onChange(event.target.value)}
        />
      </div>
    </div>
  );
}
