import { useEffect, useRef, useState } from 'react';
import type { CorrectEntry, DistractorEntry } from '@/types/content.types';
import { SpawnStage } from './SpawnStage';

interface SpawnConfigProps {
  config: CorrectEntry | DistractorEntry;
  onChange: (config: CorrectEntry | DistractorEntry) => void;
  label?: string;
}

const BEHAVIORS: Array<{ id: string; label: string }> = [
  { id: 'linear_inward', label: 'Gerade (einwärts)' },
  { id: 'seek_center', label: 'Zielsuchend' },
  { id: 'wave', label: 'Welle' },
  { id: 'zigzag', label: 'Zickzack' },
  { id: 'spiral', label: 'Spirale' },
  { id: 'bounce', label: 'Abprallen' },
];

export function SpawnConfig({ config, onChange, label }: SpawnConfigProps) {
  const [live, setLive] = useState(false);
  const previewTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!live) return;
    const stop = () => setLive(false);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
    window.addEventListener('blur', stop);
    return () => {
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
      window.removeEventListener('blur', stop);
    };
  }, [live]);

  useEffect(() => {
    return () => {
      if (previewTimerRef.current !== null) window.clearTimeout(previewTimerRef.current);
    };
  }, []);

  const flashPreview = () => {
    setLive(true);
    if (previewTimerRef.current !== null) window.clearTimeout(previewTimerRef.current);
    previewTimerRef.current = window.setTimeout(() => {
      setLive(false);
      previewTimerRef.current = null;
    }, 1600);
  };

  const handleFloatChange = (field: 'spawnPosition' | 'spawnSpread' | 'speed', raw: string, min: number, max: number) => {
    const parsed = Number.parseFloat(raw);
    if (!Number.isFinite(parsed)) return;
    onChange({ ...config, [field]: Math.min(max, Math.max(min, parsed)) } as CorrectEntry | DistractorEntry);
  };

  const handleIntChange = (field: 'points' | 'spawnDelay' | 'hp' | 'damage', raw: string, min: number, max: number) => {
    const parsed = Number.parseInt(raw, 10);
    if (!Number.isFinite(parsed)) return;
    onChange({ ...config, [field]: Math.min(max, Math.max(min, parsed)) } as CorrectEntry | DistractorEntry);
  };

  const handleBehaviorChange = (value: string) => {
    onChange({ ...config, behavior: value } as CorrectEntry | DistractorEntry);
    flashPreview();
  };

  return (
    <div style={{
      background: 'rgba(255, 255, 255, 0.05)',
      borderRadius: '8px',
      padding: '0.75rem',
      marginBottom: '0.75rem',
    }}>
      {label && (
        <div style={{ fontSize: '0.9rem', fontWeight: 600, marginBottom: '0.75rem', opacity: 0.85 }}>
          {label}
        </div>
      )}

      <SpawnStage
        spawnPosition={config.spawnPosition}
        spawnSpread={config.spawnSpread}
        speed={config.speed}
        behavior={config.behavior || 'linear_inward'}
        live={live}
      />

      {/* Row 1: Position, Spread, Speed */}
      <div
        style={{ display: 'flex', gap: '0.75rem', marginBottom: '0.75rem', flexWrap: 'wrap' }}
        onPointerDown={event => {
          const target = event.target;
          if (target instanceof HTMLInputElement && target.type === 'range') setLive(true);
        }}
      >
        <label style={{ flex: '1 1 120px', display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
          <span style={{ fontSize: '0.75rem', opacity: 0.78 }}>📍 Position X: {(config.spawnPosition * 100).toFixed(0)}%</span>
          <input
            type="range"
            min="0"
            max="1"
            step="0.05"
            aria-label="Spawn-Position X"
            value={config.spawnPosition}
            onChange={(e) => handleFloatChange('spawnPosition', e.target.value, 0, 1)}
            style={{ width: '100%' }}
          />
        </label>

        <label style={{ flex: '1 1 120px', display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
          <span style={{ fontSize: '0.75rem', opacity: 0.78 }}>📊 Streuung: {(config.spawnSpread * 100).toFixed(0)}%</span>
          <input
            type="range"
            min="0"
            max="0.3"
            step="0.01"
            aria-label="Spawn-Streuung"
            value={config.spawnSpread}
            onChange={(e) => handleFloatChange('spawnSpread', e.target.value, 0, 0.3)}
            style={{ width: '100%' }}
          />
        </label>

        <label style={{ flex: '1 1 120px', display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
          <span style={{ fontSize: '0.75rem', opacity: 0.78 }}>🚀 Tempo: {config.speed.toFixed(1)}×</span>
          <input
            type="range"
            min="0.5"
            max="2.5"
            step="0.1"
            aria-label="Geschwindigkeit"
            value={config.speed}
            onChange={(e) => handleFloatChange('speed', e.target.value, 0.5, 2.5)}
            style={{ width: '100%' }}
          />
        </label>
      </div>

      {/* Row 2: Movement, Points, HP/Damage */}
      <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'flex-end', flexWrap: 'wrap' }}>
        <label style={{ flex: '1 1 140px', display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
          <span style={{ fontSize: '0.72rem', opacity: 0.72 }}>Bewegung</span>
          <select
            className="editor-form-select"
            aria-label="Bewegungsmuster"
            value={config.behavior || 'linear_inward'}
            onChange={(e) => handleBehaviorChange(e.target.value)}
            style={{ padding: '0.4rem', fontSize: '0.85rem', width: '100%' }}
          >
            {BEHAVIORS.map(behavior => (
              <option key={behavior.id} value={behavior.id}>
                {behavior.label}
              </option>
            ))}
          </select>
        </label>

        <label style={{ flex: '1 1 85px', display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
          <span style={{ fontSize: '0.72rem', opacity: 0.72 }}>Punkte</span>
          <input
            type="number"
            className="editor-form-input"
            value={Number.isFinite(config.points) ? config.points : 0}
            onChange={(e) => handleIntChange('points', e.target.value, -500, 1000)}
            min={-500}
            max={1000}
            step={5}
            style={{ padding: '0.4rem', fontSize: '0.85rem', width: '100%' }}
          />
        </label>

        <label style={{ flex: '1 1 85px', display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
          <span style={{ fontSize: '0.72rem', opacity: 0.72 }}>Delay (ms)</span>
          <input
            type="number"
            className="editor-form-input"
            value={config.spawnDelay ?? ''}
            placeholder="0"
            onChange={(e) => {
              if (e.target.value === '') {
                onChange({ ...config, spawnDelay: undefined } as CorrectEntry | DistractorEntry);
                return;
              }
              handleIntChange('spawnDelay', e.target.value, 0, 30000);
            }}
            min={0}
            max={30000}
            step={250}
            style={{ padding: '0.4rem', fontSize: '0.85rem', width: '100%' }}
          />
        </label>

        {config.hp !== undefined && (
          <label style={{ flex: '1 1 70px', display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
            <span style={{ fontSize: '0.72rem', opacity: 0.72 }}>Treffer (HP)</span>
            <input
              type="number"
              className="editor-form-input"
              value={Number.isFinite(config.hp) ? config.hp : 1}
              onChange={(e) => handleIntChange('hp', e.target.value, 1, 10)}
              min={1}
              max={10}
              style={{ padding: '0.4rem', fontSize: '0.85rem', width: '100%' }}
            />
          </label>
        )}

        {'damage' in config && (
          <label style={{ flex: '1 1 80px', display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
            <span style={{ fontSize: '0.72rem', opacity: 0.72 }}>Schaden</span>
            <input
              type="number"
              className="editor-form-input"
              value={Number.isFinite(config.damage) ? config.damage : 1}
              onChange={(e) => handleIntChange('damage', e.target.value, 0, 100)}
              min={0}
              max={100}
              step={1}
              style={{ padding: '0.4rem', fontSize: '0.85rem', width: '100%' }}
            />
          </label>
        )}
      </div>
    </div>
  );
}
