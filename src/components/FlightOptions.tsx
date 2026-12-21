import { flightLevel } from '@/config/gameplayPresets';
import type { GameMode } from '@/types/game.types';
import type { GameplaySettings } from '@/types/progress.types';
import './FlightOptions.css';

interface Props {
  settings: GameplaySettings;
  mode?: GameMode;
  onChange: (settings: GameplaySettings) => void;
}

export function FlightOptions({ settings, mode, onChange }: Props) {
  const modes: GameMode[] = mode ? [mode] : ['lernmodus', 'shooter'];
  const zen = settings.preset === 'zen';
  function change(key: GameMode, value?: number) {
    const flightIntensity = { ...settings.flightIntensity };
    if (value === undefined) delete flightIntensity[key];
    else flightIntensity[key] = value;
    onChange({ ...settings, flightIntensity });
  }
  return <section className="flight-options" aria-label="Fluganimationen">
    <strong>Fluganimationen</strong>
    {zen ? <small>Im Zen-Modus bleibt der Hintergrund ruhig.</small> : <>
      {!mode && <small>Sternenstaub, Parallaxe und Triebwerk pro Modus einstellen.</small>}
      {modes.map(key => {
        const value = flightLevel(settings, key);
        const label = key === 'lernmodus' ? 'Lernmodus' : 'Shooter';
        return <div key={key} className="flight-level">
          <span>{label}</span>
          <input type="range" min="0" max="10" value={value}
            aria-label={'Fluganimationen ' + label} aria-valuetext={value ? value + ' von 10' : 'Aus'}
            onChange={e => change(key, Number(e.currentTarget.value))} />
          <output>{value || 'Aus'}</output>
        </div>;
      })}
      <small className="motion-note">„Bewegung reduzieren“ ist aktiv. Die Fluganimationen bleiben aus.</small>
      {modes.some(key => settings.flightIntensity?.[key] !== undefined) &&
        <button type="button" className="flight-reset" onClick={() => {
          if (mode) change(mode);
          else onChange({ ...settings, flightIntensity: {} });
        }}>Standard wiederherstellen</button>}
    </>}
  </section>;
}
