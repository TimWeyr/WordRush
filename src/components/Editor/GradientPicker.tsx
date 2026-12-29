import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { ContrastMeter } from './ContrastMeter';
import { LASER_FALLBACK, colorInputValue } from './colorStudio';

interface GradientPickerProps {
  colors: string[];
  onChange: (colors: string[]) => void;
  label?: string;
  laser?: string;
  objectColor?: string;
  origin?: 'eigen' | 'Universum' | 'Thema';
  onReset?: () => void;
}

const PRESET_COLORS = [
  '#1a237e', '#283593', '#3f51b5', '#5c6bc0', '#7986cb',
  '#0d47a1', '#1976d2', '#2196f3', '#42a5f5', '#64b5f6',
  '#006064', '#00838f', '#00acc1', '#26c6da', '#4dd0e1',
  '#1b5e20', '#388e3c', '#4caf50', '#66bb6a', '#81c784',
  '#f57f17', '#f9a825', '#fbc02d', '#fff176', '#fff59d',
  '#e65100', '#f57c00', '#ff9800', '#ffa726', '#ffb74d',
  '#b71c1c', '#c62828', '#f44336', '#e57373', '#ef5350',
  '#4a148c', '#6a1b9a', '#8e24aa', '#ab47bc', '#ba68c8',
  '#212121', '#424242', '#616161', '#757575', '#9e9e9e',
];

const HEX_COLOR_RE = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

function previewSky(colors: string[]) {
  const root = document.querySelector('.editor-layout');
  if (!(root instanceof HTMLElement) || !root.classList.contains('editor-layout--play')) return;
  root.style.setProperty('--editor-sky-0', colors[0] || '#1a237e');
  root.style.setProperty('--editor-sky-1', colors[1] || colors[0] || '#0a0e1a');
}

export function GradientPicker({ colors, onChange, label, laser, objectColor, origin, onReset }: GradientPickerProps) {
  const [localColors, setLocalColors] = useState<string[]>(colors.length >= 2 ? colors : ['#1a237e', '#283593']);
  const [activeStop, setActiveStop] = useState(0);
  const [refuse, setRefuse] = useState(false);
  const [beam, setBeam] = useState(false);
  const stripRef = useRef<HTMLDivElement>(null);
  const dragIndex = useRef<number | null>(null);
  const refuseTimerRef = useRef<number | null>(null);
  const laserSeen = useRef(laser);

  useEffect(() => {
    const safe = colors.length >= 2 ? colors : [colors[0] || '#1a237e', colors[1] || colors[0] || '#283593'];
    setLocalColors(current => (current.join('|') === safe.join('|') ? current : safe));
  }, [colors]);

  useEffect(() => {
    return () => {
      if (refuseTimerRef.current !== null) window.clearTimeout(refuseTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (laserSeen.current && laser && laserSeen.current !== laser) {
      setBeam(true);
      const timer = window.setTimeout(() => setBeam(false), 700);
      laserSeen.current = laser;
      return () => window.clearTimeout(timer);
    }
    laserSeen.current = laser;
  }, [laser]);

  const safeActiveStop = Math.min(activeStop, Math.max(0, localColors.length - 1));

  const publish = (next: string[]) => {
    setLocalColors(next);
    onChange(next);
    previewSky(next);
  };

  const applyColorToStop = (index: number, color: string) => {
    const next = localColors.slice();
    next[index] = color;
    publish(next);
  };

  const removeStop = (index: number) => {
    if (localColors.length <= 2) {
      setRefuse(true);
      if (refuseTimerRef.current !== null) window.clearTimeout(refuseTimerRef.current);
      refuseTimerRef.current = window.setTimeout(() => {
        setRefuse(false);
        refuseTimerRef.current = null;
      }, 400);
      return;
    }
    const next = localColors.filter((_, stop) => stop !== index);
    setActiveStop(Math.min(safeActiveStop, next.length - 1));
    publish(next);
  };

  const moveStop = (from: number, to: number) => {
    if (from === to || to < 0 || to >= localColors.length) return;
    const next = localColors.slice();
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    publish(next);
    setActiveStop(to);
    dragIndex.current = to;
  };

  const indexFromEvent = (clientY: number): number => {
    const strip = stripRef.current;
    if (!strip || localColors.length === 0) return 0;
    const rect = strip.getBoundingClientRect();
    if (rect.height <= 0) return 0;
    const ratio = Math.min(1, Math.max(0, (clientY - rect.top) / rect.height));
    return Math.min(localColors.length - 1, Math.round(ratio * (localColors.length - 1)));
  };

  const gradientColors = localColors.length >= 2 ? localColors : [localColors[0] || '#1a237e', '#283593'];
  const gradient = `linear-gradient(to bottom, ${gradientColors.join(', ')})`;

  return (
    <div className="editor-sky">
      <div className="editor-color-field-label">
        {label ? <div className="editor-sky-label">{label}</div> : <span />}
        {origin === 'eigen' && onReset ? (
          <button
            type="button"
            className="editor-origin editor-origin--own"
            onClick={onReset}
            title="Auf geerbten Verlauf zurücksetzen"
          >
            ↺ eigen
          </button>
        ) : origin ? (
          <span className="editor-origin" title={`Geerbt von ${origin}`}>
            {origin}
          </span>
        ) : null}
      </div>
      <div className={`editor-sky-parallax${beam ? ' editor-sky-parallax--beam' : ''}`} style={{ '--beam': laser || LASER_FALLBACK } as CSSProperties}>
        <div className="editor-sky-parallax-back" style={{ background: localColors[1] || localColors[0] }} />
        <div className="editor-sky-parallax-front" style={{ background: localColors[0] || '#1a237e' }} />
        <span className="editor-sky-tag editor-sky-tag--back">Parallax</span>
        <span className="editor-sky-tag">Spielfläche</span>
      </div>
      <div className="editor-sky-row">
        <div
          ref={stripRef}
          className={`editor-sky-strip${refuse ? ' editor-sky-strip--refuse' : ''}`}
          style={{ background: gradient }}
          onDragOver={event => event.preventDefault()}
          onDrop={event => {
            event.preventDefault();
            const preset = event.dataTransfer.getData('text/plain').trim();
            const target = indexFromEvent(event.clientY);
            if (HEX_COLOR_RE.test(preset)) {
              setActiveStop(target);
              applyColorToStop(target, preset);
              dragIndex.current = null;
              return;
            }
            const from = dragIndex.current;
            dragIndex.current = null;
            if (from !== null) moveStop(from, target);
          }}
        >
          {localColors.map((color, index) => (
            <button
              key={`stop-${index}`}
              type="button"
              className="editor-sky-stop"
              style={{
                top: `${((index + 0.5) / localColors.length) * 100}%`,
                background: color,
                outline: index === safeActiveStop ? '2px solid #ffffff' : undefined,
                outlineOffset: index === safeActiveStop ? '2px' : undefined,
              }}
              draggable
              aria-label={`Farbstopp ${index + 1} (${color}) – Pfeiltasten zum Verschieben, Entf zum Entfernen`}
              aria-pressed={index === safeActiveStop}
              onClick={() => setActiveStop(index)}
              onKeyDown={(event) => {
                if (event.key === 'ArrowUp') {
                  event.preventDefault();
                  moveStop(index, index - 1);
                } else if (event.key === 'ArrowDown') {
                  event.preventDefault();
                  moveStop(index, index + 1);
                } else if (event.key === 'Delete' || event.key === 'Backspace') {
                  event.preventDefault();
                  removeStop(index);
                }
              }}
              onDragStart={event => {
                dragIndex.current = index;
                event.dataTransfer.setData('text/plain', `stop:${index}`);
                event.dataTransfer.effectAllowed = 'move';
              }}
              onDragEnd={() => {
                dragIndex.current = null;
              }}
              onDoubleClick={() => removeStop(index)}
            />
          ))}
        </div>
        <div className="editor-sky-presets">
          {PRESET_COLORS.map(preset => (
            <button
              key={preset}
              type="button"
              className="editor-sky-preset"
              style={{ background: preset }}
              draggable
              title={`${preset} auf Stopp ${safeActiveStop + 1} anwenden`}
              aria-label={`${preset} auf Stopp ${safeActiveStop + 1} anwenden`}
              onClick={() => applyColorToStop(safeActiveStop, preset)}
              onDragStart={event => {
                event.dataTransfer.setData('text/plain', preset);
                event.dataTransfer.effectAllowed = 'copy';
                dragIndex.current = null;
              }}
            />
          ))}
        </div>
      </div>
      <div className="editor-sky-drop" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
          <span>Stopp {safeActiveStop + 1}:</span>
          <input
            type="color"
            aria-label={`Farbe für Stopp ${safeActiveStop + 1}`}
            value={colorInputValue(localColors[safeActiveStop], '#1a237e')}
            onChange={(e) => applyColorToStop(safeActiveStop, e.target.value)}
            style={{ width: '28px', height: '24px', padding: 0, cursor: 'pointer' }}
          />
          <input
            type="text"
            className="editor-form-input"
            aria-label={`Hex-Wert für Stopp ${safeActiveStop + 1}`}
            value={localColors[safeActiveStop] || ''}
            onChange={(e) => applyColorToStop(safeActiveStop, e.target.value)}
            style={{ width: '82px', padding: '0.2rem 0.4rem', fontSize: '0.78rem', fontFamily: 'monospace' }}
          />
          {localColors.length > 2 && (
            <button
              type="button"
              className="editor-button small danger"
              onClick={() => removeStop(safeActiveStop)}
              title={`Stopp ${safeActiveStop + 1} entfernen`}
              style={{ padding: '0.2rem 0.45rem' }}
            >
              ×
            </button>
          )}
        </span>
        <span style={{ opacity: 0.7 }}>Stopp wählen & Tupfer klicken oder ziehen.</span>
        <button
          type="button"
          className="editor-button small"
          onClick={() => {
            const next = [...localColors, localColors[localColors.length - 1] || '#2196F3'];
            setActiveStop(next.length - 1);
            publish(next);
          }}
        >
          + Stopp
        </button>
      </div>
      <ContrastMeter sky={localColors[0] || '#1a237e'} laser={laser || LASER_FALLBACK} objectColor={objectColor} />
    </div>
  );
}
