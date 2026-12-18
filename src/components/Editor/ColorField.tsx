import { colorInputValue } from './colorStudio';

interface ColorFieldProps {
  label: string;
  value: string;
  origin?: 'eigen' | 'Universum' | 'Thema';
  onChange: (value: string) => void;
  onReset?: () => void;
}

export function ColorField({ label, value, origin, onChange, onReset }: ColorFieldProps) {
  const picker = colorInputValue(value);
  return (
    <div className="editor-form-group editor-color-field">
      <div className="editor-color-field-label">
        <label className="editor-form-label">{label}</label>
        {origin && onReset ? (
          <button type="button" className={`editor-origin${origin === 'eigen' ? ' editor-origin--own' : ''}`} onClick={onReset}>
            {origin}
          </button>
        ) : null}
      </div>
      <div className="editor-color-field-row">
        <input
          type="color"
          value={picker}
          aria-label={label}
          onChange={event => onChange(event.target.value)}
        />
        <input
          type="text"
          className="editor-form-input"
          value={value}
          onChange={event => onChange(event.target.value)}
        />
      </div>
    </div>
  );
}
