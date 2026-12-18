interface PlayDockProps {
  url: string;
  hit: { word: string; kind: 'correct' | 'distractor' } | null;
  onClose: () => void;
  onSampleSky?: () => void;
}

export function PlayDock({ url, hit, onClose, onSampleSky }: PlayDockProps) {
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
        {onSampleSky ? (
          <button type="button" className="editor-play-sample" onClick={onSampleSky}>
            Himmel → Farbe
          </button>
        ) : null}
        <button type="button" className="editor-play-dock-close" onClick={onClose} aria-label="Vorschau schließen">
          ×
        </button>
      </div>
      <iframe title="WordRush Vorschau" src={url} className="editor-play-frame" />
    </aside>
  );
}
