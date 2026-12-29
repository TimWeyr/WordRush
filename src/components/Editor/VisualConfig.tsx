import { useState, useRef, useEffect, useCallback } from 'react';
import type { VisualConfig as VisualConfigType } from '@/types/content.types';
import { feedbackColor } from '@/core/feedbackPaint';
import { colorInputValue, contrastRatio } from './colorStudio';

interface VisualConfigProps {
  config: VisualConfigType;
  onChange: (config: VisualConfigType) => void;
  label?: string;
  showPreview?: boolean;
  palette?: string[];
  sky?: string;
  role?: 'base' | 'correct' | 'distractor';
  word?: string;
  warm?: boolean;
  picked?: boolean;
}

const SHAPE_VARIANTS = [
  { id: 'hexagon', label: '⬡ Hexagon' },
  { id: 'star', label: '⭐ Stern' },
  { id: 'bubble', label: '○ Kreis' },
  { id: 'spike', label: '▲ Dreieck' },
  { id: 'square', label: '■ Quadrat' },
  { id: 'diamond', label: '◆ Raute' },
];

const THEME_COLORS = [
  '#2196F3',
  '#4CAF50',
  '#f44336',
  '#FFC107',
  '#9C27B0',
  '#00BCD4',
  '#FF5722',
  '#795548',
];

function drawHexagon(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 3) * i;
    const px = x + size * Math.cos(angle);
    const py = y + size * Math.sin(angle);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

function drawStar(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  ctx.beginPath();
  for (let i = 0; i < 5; i++) {
    const angle = (Math.PI * 2 * i) / 5 - Math.PI / 2;
    const px = x + size * Math.cos(angle);
    const py = y + size * Math.sin(angle);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);

    const innerAngle = angle + Math.PI / 5;
    const innerPx = x + size * 0.5 * Math.cos(innerAngle);
    const innerPy = y + size * 0.5 * Math.sin(innerAngle);
    ctx.lineTo(innerPx, innerPy);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

function drawTriangle(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  ctx.beginPath();
  ctx.moveTo(x, y - size);
  ctx.lineTo(x + size, y + size);
  ctx.lineTo(x - size, y + size);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

function drawDiamond(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  ctx.beginPath();
  ctx.moveTo(x, y - size);
  ctx.lineTo(x + size, y);
  ctx.lineTo(x, y + size);
  ctx.lineTo(x - size, y);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

export function VisualConfig({
  config,
  onChange,
  label,
  showPreview = true,
  palette,
  sky,
  role = 'base',
  word,
  warm = false,
  picked = false,
}: VisualConfigProps) {
  const [showColorPicker, setShowColorPicker] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pickerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showColorPicker) return;
    const onPointerDown = (event: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(event.target as Node)) {
        setShowColorPicker(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setShowColorPicker(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [showColorPicker]);

  const drawPreview = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const centerX = canvas.width / 2;
    const centerY = canvas.height / 2;
    const size = 40;
    const fillColor = config.color || '#2196F3';

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Draw shape with glow applied BEFORE stroking/filling and cleanly restored
    ctx.save();
    ctx.fillStyle = fillColor;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
    ctx.lineWidth = 2;
    if (config.glow) {
      ctx.shadowBlur = 20;
      ctx.shadowColor = fillColor;
    }

    switch (config.variant) {
      case 'hexagon':
        drawHexagon(ctx, centerX, centerY, size);
        break;
      case 'star':
        drawStar(ctx, centerX, centerY, size);
        break;
      case 'bubble':
        ctx.beginPath();
        ctx.arc(centerX, centerY, size, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        break;
      case 'spike':
        drawTriangle(ctx, centerX, centerY, size);
        break;
      case 'square':
        ctx.fillRect(centerX - size, centerY - size, size * 2, size * 2);
        ctx.strokeRect(centerX - size, centerY - size, size * 2, size * 2);
        break;
      case 'diamond':
        drawDiamond(ctx, centerX, centerY, size);
        break;
      default:
        ctx.beginPath();
        ctx.arc(centerX, centerY, size, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
    }
    ctx.restore();

    if (config.pulsate) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(centerX, centerY, size + 10, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Draw actual word (clipped to canvas width)
    const previewText = (word || 'Wort').replace(/<\/?u>/g, '');
    ctx.save();
    ctx.fillStyle = 'white';
    ctx.font = `${14 * (config.fontSize || 1)}px Arial`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(previewText, centerX, centerY, canvas.width - 16);
    ctx.restore();
  }, [config, word]);

  useEffect(() => {
    if (showPreview && canvasRef.current) {
      drawPreview();
    }
  }, [drawPreview, showPreview]);

  const swatches = palette && palette.length > 0 ? palette : THEME_COLORS;
  const paintResult = role === 'distractor' ? 'incorrect' : 'correct';
  const learningBody = feedbackColor({ result: paintResult, surface: 'body', mode: 'lernmodus', contentColor: config.color });
  const shooterBody = role === 'base'
    ? (config.color || '#2196F3')
    : feedbackColor({ result: paintResult, surface: 'body', mode: 'shooter', contentColor: config.color });
  const skyContrast = sky ? contrastRatio(config.color || '#2196F3', sky) : null;

  const handleChange = <K extends keyof VisualConfigType>(field: K, value: VisualConfigType[K]) => {
    onChange({ ...config, [field]: value });
  };

  return (
    <div style={{
      background: 'rgba(255, 255, 255, 0.05)',
      borderRadius: '8px',
      padding: '0.75rem',
      marginBottom: '0.75rem',
    }}>
      {label && (
        <div style={{
          fontSize: '0.9rem',
          fontWeight: 600,
          marginBottom: '0.75rem',
          opacity: 0.85,
        }}>
          {label}
        </div>
      )}

      <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', alignItems: 'flex-start', position: 'relative' }}>
        <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flex: '1 1 auto', flexWrap: 'wrap' }}>
          {/* Color Picker Button */}
          <div ref={pickerRef} style={{ position: 'relative' }}>
            <button
              type="button"
              className={`${picked ? 'editor-color-picked' : ''}${warm && role === 'correct' ? ' editor-warm-dot' : ''}`}
              style={{
                width: '50px',
                height: '50px',
                borderRadius: '8px',
                background: config.color || '#2196F3',
                border: '2px solid rgba(255, 255, 255, 0.4)',
                cursor: 'pointer',
                flexShrink: 0,
                padding: 0,
              }}
              onClick={() => setShowColorPicker(open => !open)}
              title="Farbe wählen"
              aria-label="Objektfarbe wählen"
              aria-expanded={showColorPicker}
            />

            {showColorPicker && (
              <div style={{
                position: 'absolute',
                top: '55px',
                left: 0,
                zIndex: 1000,
                background: 'rgba(26, 31, 53, 0.98)',
                borderRadius: '8px',
                padding: '1rem',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                boxShadow: '0 4px 12px rgba(0, 0, 0, 0.5)',
                minWidth: '200px',
              }}>
                <div style={{ fontSize: '0.85rem', marginBottom: '0.5rem', opacity: 0.7 }}>{palette ? 'Thema' : 'Palette'}</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.5rem', marginBottom: '1rem' }}>
                  {swatches.map((color, index) => (
                    <button
                      key={`${color}-${index}`}
                      type="button"
                      aria-label={`Farbe ${color}`}
                      style={{
                        width: '40px',
                        height: '40px',
                        borderRadius: '6px',
                        background: color,
                        cursor: 'pointer',
                        padding: 0,
                        border: config.color === color ? '3px solid white' : '1px solid rgba(255, 255, 255, 0.2)',
                      }}
                      onClick={() => {
                        handleChange('color', color);
                        setShowColorPicker(false);
                      }}
                    />
                  ))}
                </div>
                <div style={{ fontSize: '0.85rem', marginBottom: '0.5rem', opacity: 0.7 }}>Eigene Farbe</div>
                <input
                  type="color"
                  aria-label="Eigene Objektfarbe"
                  value={colorInputValue(config.color, '#2196f3')}
                  onChange={(e) => handleChange('color', e.target.value)}
                  style={{ width: '100%', height: '40px', cursor: 'pointer', borderRadius: '4px', border: '1px solid rgba(255,255,255,0.2)' }}
                />
              </div>
            )}
          </div>

          {/* Shape Variants */}
          <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
            {SHAPE_VARIANTS.map(variant => (
              <button
                key={variant.id}
                type="button"
                aria-pressed={config.variant === variant.id}
                className={`editor-button small ${config.variant === variant.id ? 'primary' : ''}`}
                onClick={() => handleChange('variant', variant.id)}
                style={{
                  padding: '0.45rem 0.55rem',
                  fontSize: '0.85rem',
                  minWidth: '42px',
                }}
                title={variant.label}
              >
                {variant.label.split(' ')[0]}
              </button>
            ))}
          </div>

          {/* Effects with visible labels */}
          <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.35rem',
                cursor: 'pointer',
                padding: '0.25rem 0.45rem',
                borderRadius: '4px',
              }}
              title="Pulsieren: Sanftes Atmen des Objekts"
            >
              <input
                type="checkbox"
                checked={config.pulsate || false}
                onChange={(e) => handleChange('pulsate', e.target.checked)}
                style={{ width: '16px', height: '16px', cursor: 'pointer' }}
              />
              <span style={{ fontSize: '0.82rem' }}>💫 Puls</span>
            </label>
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.35rem',
                cursor: 'pointer',
                padding: '0.25rem 0.45rem',
                borderRadius: '4px',
              }}
              title="Wackeln: Vibrations-Effekt"
            >
              <input
                type="checkbox"
                checked={config.shake || false}
                onChange={(e) => handleChange('shake', e.target.checked)}
                style={{ width: '16px', height: '16px', cursor: 'pointer' }}
              />
              <span style={{ fontSize: '0.82rem' }}>📳 Wackeln</span>
            </label>
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.35rem',
                cursor: 'pointer',
                padding: '0.25rem 0.45rem',
                borderRadius: '4px',
              }}
              title="Leuchten: Glüh-Schatten um das Objekt"
            >
              <input
                type="checkbox"
                checked={config.glow || false}
                onChange={(e) => handleChange('glow', e.target.checked)}
                style={{ width: '16px', height: '16px', cursor: 'pointer' }}
              />
              <span style={{ fontSize: '0.82rem' }}>✨ Glow</span>
            </label>
          </div>

          {/* Font Size Slider with live readout */}
          <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: '175px' }}>
            <span style={{ fontSize: '0.75rem', opacity: 0.78, whiteSpace: 'nowrap' }}>
              Schrift: {(config.fontSize || 1.0).toFixed(1)}×
            </span>
            <input
              type="range"
              min="0.8"
              max="1.5"
              step="0.1"
              value={config.fontSize || 1.0}
              onChange={(e) => handleChange('fontSize', parseFloat(e.target.value))}
              style={{ flex: 1 }}
            />
          </label>
        </div>

        {/* Live Preview */}
        {showPreview && (
          <canvas
            ref={canvasRef}
            width={150}
            height={150}
            aria-label="Objektvorschau"
            style={{
              border: '1px solid rgba(255, 255, 255, 0.1)',
              borderRadius: '6px',
              background: 'rgba(0, 0, 0, 0.3)',
              flexShrink: 0,
            }}
          />
        )}
      </div>
      {sky ? (
        <div className="editor-dual-paint">
          <PaintFace
            label="Lernmodus"
            body={learningBody}
            sky={sky}
            word={word || 'Wort'}
            note={role === 'base' ? undefined : 'Objektfarbe wird hier nicht gezeichnet'}
            stored={config.color}
          />
          <PaintFace
            label="Shooter"
            body={shooterBody}
            sky={sky}
            word={word || 'Wort'}
            warn={warm && role === 'correct'}
            contrast={skyContrast}
          />
        </div>
      ) : null}
    </div>
  );
}

function PaintFace({
  label,
  body,
  sky,
  word,
  note,
  stored,
  warn = false,
  contrast,
}: {
  label: string;
  body: string;
  sky: string;
  word: string;
  note?: string;
  stored?: string;
  warn?: boolean;
  contrast?: number | null;
}) {
  return (
    <div className="editor-paint-face" style={{ background: sky }}>
      <div className="editor-paint-face-label">{label}</div>
      <div className="editor-paint-orb" style={{ background: body }}>
        {stored && stored.toLowerCase() !== body.toLowerCase() ? <span style={{ background: stored }} /> : null}
        {word}
      </div>
      {note ? <div className="editor-paint-note">{note}</div> : null}
      {warn ? <div className="editor-paint-note editor-paint-note--warn">Wärmer als ein Distraktor</div> : null}
      {contrast != null && contrast < 3 ? (
        <div className="editor-paint-note editor-paint-note--warn">Wenig Kontrast ({contrast.toFixed(1)}:1, Ziel ≥ 3.0:1)</div>
      ) : null}
    </div>
  );
}
