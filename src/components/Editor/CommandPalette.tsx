import { useEffect, useId, useMemo, useRef, useState } from 'react';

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
  const dialogRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  const allMatches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return commands;
    return commands.filter(
      command =>
        command.label.toLowerCase().includes(needle)
        || (command.hint ? command.hint.toLowerCase().includes(needle) : false),
    );
  }, [commands, query]);

  const matches = useMemo(() => allMatches.slice(0, 12), [allMatches]);

  useEffect(() => {
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    inputRef.current?.focus();
    return () => {
      previouslyFocused?.focus();
    };
  }, []);

  useEffect(() => {
    setCursor(0);
  }, [query, matches.length]);

  const run = (command: PaletteCommand | undefined) => {
    if (!command) return;
    command.run();
    onClose();
  };

  return (
    <div className="editor-palette-backdrop" data-editor-palette onMouseDown={onClose}>
      <div
        ref={dialogRef}
        className="editor-palette"
        role="dialog"
        aria-modal="true"
        aria-label="Befehlspalette"
        onMouseDown={event => event.stopPropagation()}
        onKeyDown={event => {
          if (event.key !== 'Tab') return;
          const focusables = dialogRef.current?.querySelectorAll<HTMLElement>(
            'input, button:not([disabled]), [tabindex]:not([tabindex="-1"])',
          );
          if (!focusables || focusables.length === 0) return;
          const first = focusables[0];
          const last = focusables[focusables.length - 1];
          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
          }
        }}
      >
        <input
          ref={inputRef}
          className="editor-palette-input"
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={matches[cursor] ? `${listId}-opt-${cursor}` : undefined}
          aria-label="Befehl oder Runde suchen"
          placeholder="Springen oder Befehl…  Strg+K"
          value={query}
          onChange={event => setQuery(event.target.value)}
          onKeyDown={event => {
            if (event.key === 'Escape') {
              event.preventDefault();
              event.stopPropagation();
              onClose();
            } else if (event.key === 'ArrowDown') {
              event.preventDefault();
              setCursor(index => (matches.length === 0 ? 0 : Math.min(matches.length - 1, index + 1)));
            } else if (event.key === 'ArrowUp') {
              event.preventDefault();
              setCursor(index => Math.max(0, index - 1));
            } else if (event.key === 'Enter') {
              event.preventDefault();
              run(matches[cursor]);
            }
          }}
        />
        <ul id={listId} className="editor-palette-list" role="listbox">
          {matches.map((command, index) => (
            <li id={`${listId}-opt-${index}`} key={command.id} role="option" aria-selected={index === cursor}>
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
          {allMatches.length > matches.length ? (
            <li className="editor-palette-empty" style={{ padding: '0.4rem 0.9rem', fontSize: '0.75rem' }}>
              Zeige {matches.length} von {allMatches.length} Treffern – weiter tippen zum Filtern
            </li>
          ) : null}
        </ul>
      </div>
    </div>
  );
}
