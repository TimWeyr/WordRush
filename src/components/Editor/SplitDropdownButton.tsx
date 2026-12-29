import { useState, useRef, useEffect, useId } from 'react';

interface SplitDropdownButtonProps {
  mainLabel: string;
  mainAction: () => void;
  options: Array<{ label: string; action: () => void; icon?: string }>;
  className?: string;
  style?: React.CSSProperties;
}

export function SplitDropdownButton({
  mainLabel,
  mainAction,
  options,
  className = '',
  style,
}: SplitDropdownButtonProps) {
  const menuId = useId();
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const handleMainClick = () => {
    mainAction();
    setIsOpen(false);
  };

  const handleOptionClick = (action: () => void) => {
    action();
    setIsOpen(false);
  };

  return (
    <div ref={dropdownRef} style={{ position: 'relative', display: 'inline-flex' }}>
      <div style={{ display: 'flex', gap: 0 }}>
        <button
          type="button"
          className={`editor-button small primary ${className}`}
          onClick={handleMainClick}
          style={{
            ...style,
            borderTopRightRadius: 0,
            borderBottomRightRadius: 0,
            borderRight: 'none',
          }}
        >
          {mainLabel}
        </button>

        <button
          type="button"
          className={`editor-button small primary ${className}`}
          onClick={() => setIsOpen(open => !open)}
          aria-expanded={isOpen}
          aria-haspopup="menu"
          aria-controls={isOpen ? menuId : undefined}
          aria-label="Weitere Optionen"
          style={{
            ...style,
            borderTopLeftRadius: 0,
            borderBottomLeftRadius: 0,
            padding: '0.3rem 0.5rem',
            minWidth: 'auto',
          }}
          title="Weitere Optionen"
        >
          ▼
        </button>
      </div>

      {isOpen && (
        <div
          id={menuId}
          role="menu"
          style={{
            position: 'absolute',
            top: '100%',
            right: 0,
            marginTop: '4px',
            background: 'linear-gradient(135deg, #1a1f35 0%, #0a0e1a 100%)',
            border: '1px solid rgba(255, 255, 255, 0.1)',
            borderRadius: '8px',
            boxShadow: '0 8px 32px rgba(0, 0, 0, 0.5)',
            zIndex: 1000,
            minWidth: '200px',
            overflow: 'hidden',
          }}
        >
          {options.map((option) => (
            <button
              key={option.label}
              type="button"
              role="menuitem"
              className="editor-button"
              onClick={() => handleOptionClick(option.action)}
              style={{
                width: '100%',
                padding: '0.75rem 1rem',
                textAlign: 'left',
                background: 'transparent',
                border: 'none',
                borderRadius: 0,
                color: 'rgba(255, 255, 255, 0.9)',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                fontSize: '0.875rem',
              }}
            >
              {option.icon && <span aria-hidden="true">{option.icon}</span>}
              <span>{option.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
