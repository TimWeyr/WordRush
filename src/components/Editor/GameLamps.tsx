import { useState } from 'react';

interface GameLampsProps {
  value: 'sw' | 's' | 'w';
  onChange: (value: 'sw' | 's' | 'w') => void;
}

/** Two lamps. Both on is `sw`, one lamp is `s` or `w`. Both off is refused. */
export function GameLamps({ value, onChange }: GameLampsProps) {
  const [refuse, setRefuse] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const streets = value === 'sw' || value === 's';
  const rush = value === 'sw' || value === 'w';

  const toggle = (which: 's' | 'w') => {
    const nextStreets = which === 's' ? !streets : streets;
    const nextRush = which === 'w' ? !rush : rush;
    if (!nextStreets && !nextRush) {
      setRefuse(false);
      window.requestAnimationFrame(() => setRefuse(true));
      setStatusMessage('Mindestens ein Spiel muss aktiv bleiben.');
      return;
    }
    setStatusMessage('');
    onChange(nextStreets && nextRush ? 'sw' : nextStreets ? 's' : 'w');
  };

  return (
    <div
      className={`editor-lamps${refuse ? ' editor-lamps--refuse' : ''}`}
      role="group"
      aria-label="Welche Spiele diese Runde nutzen"
      onAnimationEnd={() => setRefuse(false)}
    >
      <button
        type="button"
        className={`editor-lamp${streets ? ' editor-lamp--on editor-lamp--streets' : ''}`}
        aria-pressed={streets}
        onClick={() => toggle('s')}
      >
        <span className="editor-lamp-bulb" aria-hidden="true" />
        StreetSmarts
      </button>
      <button
        type="button"
        className={`editor-lamp${rush ? ' editor-lamp--on editor-lamp--rush' : ''}`}
        aria-pressed={rush}
        onClick={() => toggle('w')}
      >
        <span className="editor-lamp-bulb" aria-hidden="true" />
        WordRush
      </button>
      {statusMessage ? (
        <span role="status" aria-live="polite" style={{ fontSize: '0.75rem', color: '#ffe082', alignSelf: 'center' }}>
          {statusMessage}
        </span>
      ) : null}
    </div>
  );
}
