import { useState, useRef, useEffect, useId, useMemo } from 'react';
import './SearchableDropdown.css';

interface SearchableDropdownProps {
  value: string;
  options: Array<{ value: string; label: string }>;
  onChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  label?: string;
  onAdd?: () => void;
  onLoadAll?: () => void;
  showLoadAll?: boolean;
  disabled?: boolean;
}

const MAX_RENDERED_OPTIONS = 100;

export function SearchableDropdown({
  value,
  options,
  onChange,
  placeholder = 'Auswählen...',
  searchPlaceholder = 'Suchen...',
  label,
  onAdd,
  onLoadAll,
  showLoadAll = false,
  disabled = false,
}: SearchableDropdownProps) {
  const triggerId = useId();
  const listboxId = useId();
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const effectiveOpen = isOpen && !disabled;

  const filteredOptions = useMemo(() => {
    if (!search.trim()) return options;
    const needle = search.trim().toLowerCase();
    return options.filter(
      opt => opt.label.toLowerCase().includes(needle) || opt.value.toLowerCase().includes(needle),
    );
  }, [options, search]);

  const visibleOptions = useMemo(
    () => filteredOptions.slice(0, MAX_RENDERED_OPTIONS),
    [filteredOptions],
  );

  const selectedOption = options.find(opt => opt.value === value);
  const displayValue = selectedOption?.label || placeholder;

  useEffect(() => {
    if (!effectiveOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
        setSearch('');
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [effectiveOpen]);

  const closeMenu = (restoreFocus = false) => {
    setIsOpen(false);
    setSearch('');
    if (restoreFocus) triggerRef.current?.focus();
  };

  const handleSelect = (optValue: string) => {
    onChange(optValue);
    closeMenu(true);
  };

  const safeActiveIndex = visibleOptions.length === 0 ? 0 : Math.min(activeIndex, visibleOptions.length - 1);

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeMenu(true);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (visibleOptions.length > 0) {
        setActiveIndex(prev => Math.min(visibleOptions.length - 1, prev + 1));
      }
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex(prev => Math.max(0, prev - 1));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const target = visibleOptions[safeActiveIndex];
      if (target) handleSelect(target.value);
    }
  };

  return (
    <div className="searchable-dropdown" ref={dropdownRef}>
      {label && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem', gap: '0.5rem' }}>
          <label htmlFor={triggerId} className="editor-sidebar-label">{label}</label>
          <div style={{ display: 'flex', gap: '0.25rem' }}>
            {showLoadAll && onLoadAll && value && (
              <button
                type="button"
                className="editor-button small primary"
                onClick={onLoadAll}
                style={{ padding: '0.25rem 0.5rem', fontSize: '0.7rem' }}
                title={`Alle Runden für ${label} laden`}
                aria-label={`Alle Runden für ${label} laden`}
              >
                📥
              </button>
            )}
            {onAdd && (
              <button
                type="button"
                className="editor-button small"
                onClick={onAdd}
                style={{ padding: '0.25rem 0.5rem', fontSize: '0.75rem' }}
                title={`Neu anlegen (${label})`}
                aria-label={`Neu anlegen (${label})`}
              >
                +
              </button>
            )}
          </div>
        </div>
      )}

      {/* Dropdown Trigger */}
      <button
        id={triggerId}
        ref={triggerRef}
        className={`searchable-dropdown-button ${effectiveOpen ? 'open' : ''}`}
        onClick={() => {
          if (disabled) return;
          setIsOpen(prev => {
            if (!prev) setActiveIndex(0);
            return !prev;
          });
        }}
        onKeyDown={event => {
          if (!effectiveOpen && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
            event.preventDefault();
            if (!disabled) {
              setActiveIndex(0);
              setIsOpen(true);
            }
          }
        }}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={effectiveOpen}
        aria-controls={effectiveOpen ? listboxId : undefined}
        style={{ opacity: disabled ? 0.5 : 1, cursor: disabled ? 'not-allowed' : 'pointer' }}
      >
        <span className={selectedOption ? '' : 'placeholder'}>{displayValue}</span>
        <span className="dropdown-arrow" aria-hidden="true">▼</span>
      </button>

      {/* Dropdown Menu */}
      {effectiveOpen && (
        <div className="searchable-dropdown-menu" onKeyDown={handleKeyDown}>
          <div className="searchable-dropdown-search">
            <input
              type="text"
              className="searchable-dropdown-input"
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setActiveIndex(0);
              }}
              autoFocus
              onClick={(e) => e.stopPropagation()}
            />
          </div>

          <div id={listboxId} role="listbox" className="searchable-dropdown-options">
            {visibleOptions.length > 0 ? (
              <>
                {visibleOptions.map((option, index) => (
                  <button
                    key={option.value}
                    type="button"
                    role="option"
                    aria-selected={option.value === value}
                    className={`searchable-dropdown-option ${option.value === value ? 'selected' : ''}`}
                    style={{
                      width: '100%',
                      border: 'none',
                      textAlign: 'left',
                      font: 'inherit',
                      background:
                        index === safeActiveIndex
                          ? 'rgba(33, 150, 243, 0.25)'
                          : undefined,
                    }}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => handleSelect(option.value)}
                  >
                    <span>{option.label}</span>
                    {option.value === value && <span className="check-icon" aria-hidden="true">✓</span>}
                  </button>
                ))}
                {filteredOptions.length > visibleOptions.length && (
                  <div className="searchable-dropdown-empty" style={{ fontSize: '0.75rem' }}>
                    Zeige {visibleOptions.length} von {filteredOptions.length} – weiter tippen zum Filtern
                  </div>
                )}
              </>
            ) : (
              <div className="searchable-dropdown-empty">
                Keine Ergebnisse
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
