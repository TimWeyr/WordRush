import { useEffect, useMemo, useRef, useState } from 'react';

export interface PaletteCommand {
  id: string;
  label: string;
  hint?: string;
  run: () => void;
}

interface CommandPaletteProps {
  commands: PaletteCommand[];
  onClose: () => void;
}

export function CommandPalette({ commands, onClose }: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return commands.slice(0, 12);
    return commands.filter(command => command.label.toLowerCase().includes(needle)).slice(0, 12);
  }, [commands, query]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    setCursor(0);
  }, [query]);

  const run = (command: PaletteCommand | undefined) => {
    if (!command) return;
    command.run();
    onClose();
  };

  return (
    <div className="editor-palette-backdrop" data-editor-palette onMouseDown={onClose}>
      <div
        className="editor-palette"
        role="dialog"
        aria-label="Befehlspalette"
        onMouseDown={event => event.stopPropagation()}
      >
        <input
          ref={inputRef}
          className="editor-palette-input"
          placeholder="Springen oder Befehl…  Strg+K"
          value={query}
          onChange={event => setQuery(event.target.value)}
          onKeyDown={event => {
            if (event.key === 'Escape') {
              event.preventDefault();
              onClose();
            } else if (event.key === 'ArrowDown') {
              event.preventDefault();
              setCursor(index => Math.min(matches.length - 1, index + 1));
            } else if (event.key === 'ArrowUp') {
              event.preventDefault();
              setCursor(index => Math.max(0, index - 1));
            } else if (event.key === 'Enter') {
              event.preventDefault();
              run(matches[cursor]);
            }
          }}
        />
        <ul className="editor-palette-list">
          {matches.map((command, index) => (
            <li key={command.id}>
              <button
                type="button"
                className={`editor-palette-item${index === cursor ? ' editor-palette-item--active' : ''}`}
                onMouseEnter={() => setCursor(index)}
                onClick={() => run(command)}
              >
                <span>{command.label}</span>
                {command.hint ? <span className="editor-palette-hint">{command.hint}</span> : null}
              </button>
            </li>
          ))}
          {matches.length === 0 ? <li className="editor-palette-empty">Nichts gefunden</li> : null}
        </ul>
      </div>
    </div>
  );
}
