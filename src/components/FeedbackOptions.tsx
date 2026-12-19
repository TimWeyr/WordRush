import { useState } from 'react';
import type { GameplaySettings } from '@/types/progress.types';
import './FeedbackOptions.css';

interface Props {
  settings: GameplaySettings;
  onChange: (settings: GameplaySettings) => void;
}

const switches = [
  ['showCorrectShot', 'Lösung abgeschossen'],
  ['showDistractorCollision', 'Ablenker berührt oder durchgelassen'],
  ['showCorrectCollect', 'Lösung eingesammelt'],
  ['showDistractorShot', 'Ablenker abgewehrt'],
] as const;
const modes = { flow: 'Im Flug', slow: 'Zeitlupe', pause: 'Lesepause' };
const scopes = { errors: 'Nur Fehler', all: 'Fehler und Erfolge', custom: 'Individuell', off: 'Aus' };

function scopeOf(s: GameplaySettings) {
  if (!s.showFeedback || !switches.some(([key]) => s[key])) return 'off';
  if (s.showCorrectShot && s.showDistractorCollision) {
    if (s.showCorrectCollect && s.showDistractorShot) return 'all';
    if (!s.showCorrectCollect && !s.showDistractorShot) return 'errors';
  }
  return 'custom';
}

export function FeedbackOptions({ settings, onChange }: Props) {
  const [editing, setEditing] = useState(false);
  const scope = scopeOf(settings);
  const mode = settings.feedbackMode ?? 'slow';
  const update = (patch: Partial<GameplaySettings>) => onChange({ ...settings, ...patch });
  function choose(value: string) {
    setEditing(value === 'custom');
    if (value === 'custom') return;
    if (value === 'off') return update({ showFeedback: false });
    update({showFeedback: true, showCorrectShot: true, showDistractorCollision: true,
      showCorrectCollect: value === 'all', showDistractorShot: value === 'all'});
  }
  return <details className="feedback-options" onToggle={e => {
    if (!e.currentTarget.open) setEditing(false);
  }}>
    <summary><strong>Hinweise</strong><span>{scope === 'off' ? 'Aus' :
      (scope === 'all' ? 'Alle' : scopes[scope]) + ' · ' + modes[mode]}</span></summary>
    <div className="feedback-config">
      <label>Anzeigen
        <select value={editing ? 'custom' : scope} onChange={e => choose(e.target.value)}>
          {Object.entries(scopes).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
        </select>
      </label>
      {(editing || scope === 'custom') && switches.map(([key, label]) =>
        <label key={key}><input type="checkbox" checked={settings.showFeedback && settings[key]}
          onChange={e => {
            setEditing(true);
            const patch: Partial<GameplaySettings> = {showFeedback: true};
            if (!settings.showFeedback) for (const [k] of switches) patch[k] = false;
            patch[key] = e.target.checked;
            update(patch);
          }} />{label}</label>)}
      {scope !== 'off' && <>
        <div className="feedback-modes" role="group" aria-label="Spieltempo bei Hinweisen">
          {(['flow', 'slow', 'pause'] as const).map(key =>
            <button type="button" key={key} aria-pressed={mode === key}
              onClick={() => update({ feedbackMode: key })}>{modes[key]}</button>)}
        </div>
        <p>{mode === 'pause' ? 'Jeder Hinweis hält das Spiel an, bis du weiterfliegst.' :
          (mode === 'slow' ? 'Bei Fehlern sinkt kurz das Tempo. ' : 'Das Spiel läuft weiter. ') +
          'Tippe auf einen Hinweis für die Erklärung.'}</p>
      </>}
      {scope === 'off' && <p>Der Rückblick am Flugende bleibt verfügbar.</p>}
    </div>
  </details>;
}
