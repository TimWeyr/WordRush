import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { ContrastMeter } from './ContrastMeter';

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

function previewSky(colors: string[]) {
  const root = document.querySelector('.editor-layout');
  if (!(root instanceof HTMLElement) || !root.classList.contains('editor-layout--play')) return;
  root.style.setProperty('--editor-sky-0', colors[0] || '#1a237e');
  root.style.setProperty('--editor-sky-1', colors[1] || colors[0] || '#0a0e1a');
}

export function GradientPicker({ colors, onChange, label, laser, objectColor, origin, onReset }: GradientPickerProps) {
  const [localColors, setLocalColors] = useState<string[]>(colors);
  const [refuse, setRefuse] = useState(false);
  const [beam, setBeam] = useState(false);
  const stripRef = useRef<HTMLDivElement>(null);
  const dragIndex = useRef<number | null>(null);
  const laserSeen = useRef(laser);

  useEffect(() => {
    setLocalColors(current => (current.join('|') === colors.join('|') ? current : colors));
  }, [colors]);

  useEffect(() => {
    if (laserSeen.current && laser && laserSeen.current !== laser) {
      setBeam(true);
      const timer = window.setTimeout(() => setBeam(false), 700);
      laserSeen.current = laser;
      return () => window.clearTimeout(timer);
    }
    laserSeen.current = laser;
  }, [laser]);

  const publish = (next: string[]) => {
    setLocalColors(next);
    onChange(next);
    previewSky(next);
  };

  const moveStop = (from: number, to: number) => {
    if (from === to || to < 0 || to >= localColors.length) return;
    const next = localColors.slice();
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    publish(next);
    dragIndex.current = to;
  };

  const indexFromEvent = (clientY: number): number => {
    const strip = stripRef.current;
    if (!strip || localColors.length === 0) return 0;
    const rect = strip.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientY - rect.top) / rect.height));
    return Math.min(localColors.length - 1, Math.round(ratio * (localColors.length - 1)));
  };

  const gradient = `linear-gradient(to bottom, ${localColors.join(', ')})`;

  return (
    <div className="editor-sky">
      <div className="editor-color-field-label">
        {label ? <div className="editor-sky-label">{label}</div> : <span />}
        {origin && onReset ? (
          <button type="button" className={`editor-origin${origin === 'eigen' ? ' editor-origin--own' : ''}`} onClick={onReset}>
            {origin}
          </button>
        ) : null}
      </div>
      <div className={`editor-sky-parallax${beam ? ' editor-sky-parallax--beam' : ''}`} style={{ '--beam': laser || '#4a90e2' } as CSSProperties}>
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
            const preset = event.dataTransfer.getData('text/plain');
            const target = indexFromEvent(event.clientY);
            if (preset.startsWith('#')) {
              const next = localColors.slice();
              next[target] = preset;
              publish(next);
              return;
            }
            const from = dragIndex.current;
            dragIndex.current = null;
            if (from !== null) moveStop(from, target);
          }}
        >
          {localColors.map((color, index) => (
            <button
              key={`${color}-${index}`}
              type="button"
              className="editor-sky-stop"
              style={{ top: `${((index + 0.5) / localColors.length) * 100}%`, background: color }}
              draggable
              aria-label={`Farbstopp ${index + 1}`}
              onDragStart={event => {
                dragIndex.current = index;
                event.dataTransfer.setData('text/plain', `stop:${index}`);
                event.dataTransfer.effectAllowed = 'move';
              }}
              onDoubleClick={() => {
                if (localColors.length <= 2) {
                  setRefuse(true);
                  window.setTimeout(() => setRefuse(false), 400);
                  return;
                }
                publish(localColors.filter((_, stop) => stop !== index));
              }}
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
              title={preset}
              aria-label={preset}
              onDragStart={event => {
                event.dataTransfer.setData('text/plain', preset);
                event.dataTransfer.effectAllowed = 'copy';
                dragIndex.current = null;
              }}
            />
          ))}
        </div>
      </div>
      <div className="editor-sky-drop">
        Tupfer auf einen Stopp ziehen. Doppelklick entfernt einen Stopp, zwei bleiben immer.
        <button
          type="button"
          className="editor-button small"
          onClick={() => publish([...localColors, localColors[localColors.length - 1] || '#2196F3'])}
        >
          + Stopp
        </button>
      </div>
      <ContrastMeter sky={localColors[0] || '#1a237e'} laser={laser || '#4a90e2'} objectColor={objectColor} />
    </div>
  );
}
