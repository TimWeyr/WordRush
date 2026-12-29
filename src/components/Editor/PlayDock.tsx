interface PlayDockProps {
  url: string;
  reloadKey?: number;
  hit: { word: string; kind: 'correct' | 'distractor' } | null;
  onClose: () => void;
  onReload?: () => void;
  onSampleSky?: () => void;
}

export function PlayDock({ url, reloadKey = 0, hit, onClose, onReload, onSampleSky }: PlayDockProps) {
  return (
    <aside className="editor-play-dock" aria-label="Spielvorschau">
      <div className="editor-play-dock-bar">
        <span>Vorschau</span>
        {hit ? (
          <span className={`editor-play-hit editor-play-hit--${hit.kind}`}>
            {hit.kind === 'correct' ? 'Treffer' : 'Distraktor'} · {hit.word || '—'}
          </span>
        ) : (
          <span className="editor-play-hit">Esc schließt</span>
        )}
        {onReload ? (
          <button
            type="button"
            className="editor-play-sample"
            onClick={onReload}
            title="Vorschau neu laden (nach dem Speichern)"
          >
            ↻ Neu laden
          </button>
        ) : null}
        {onSampleSky ? (
          <button
            type="button"
            className="editor-play-sample"
            onClick={onSampleSky}
            title="Setzt die Objektfarbe des zuletzt getroffenen Worts auf die Himmelfarbe"
          >
            Himmel → Farbe
          </button>
        ) : null}
        <button type="button" className="editor-play-dock-close" onClick={onClose} aria-label="Vorschau schließen">
          ×
        </button>
      </div>
      <iframe key={reloadKey} title="WordRush Vorschau" src={url} className="editor-play-frame" />
    </aside>
  );
}
