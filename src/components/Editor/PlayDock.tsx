import { useEffect, useEffectEvent, useRef } from 'react';

interface PlayDockProps {
  url: string;
  reloadKey?: number;
  shifted?: boolean;
  hit: { word: string; kind: 'correct' | 'distractor' } | null;
  onClose: () => void;
  onReload?: () => void;
  onSampleSky?: () => void;
}

export function PlayDock({ url, reloadKey = 0, shifted = false, hit, onClose, onReload, onSampleSky }: PlayDockProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null);

  const handleClose = useEffectEvent(() => {
    onClose();
  });

  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    let detachKey: (() => void) | null = null;

    const attach = () => {
      detachKey?.();
      detachKey = null;
      try {
        const win = iframe.contentWindow;
        if (!win) return;
        const onKey = (event: KeyboardEvent) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            handleClose();
          }
        };
        win.addEventListener('keydown', onKey);
        detachKey = () => {
          try {
            win.removeEventListener('keydown', onKey);
          } catch {
            /* ignore unloaded iframe */
          }
        };
      } catch {
        /* cross-origin safety fallback */
      }
    };

    iframe.addEventListener('load', attach);
    attach();

    return () => {
      iframe.removeEventListener('load', attach);
      detachKey?.();
    };
  }, [reloadKey, url]);

  return (
    <aside className={`editor-play-dock${shifted ? ' editor-play-dock--shifted' : ''}`} aria-label="Spielvorschau">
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
      <iframe
        ref={iframeRef}
        key={reloadKey}
        title="WordRush Vorschau"
        src={url}
        className="editor-play-frame"
      />
    </aside>
  );
}
