import { Counter, LiveTrack } from './FlightTrack';
import type { HudSnapshot } from '@/logic/GameSession';
import type { GameMode } from '@/types/game.types';

interface FlightProps {
  hud: HudSnapshot;
  mode: GameMode;
  location: string;
}

export function FlightHud({ hud, mode, location }: FlightProps) {
  const ratio = hud.health / Math.max(1, hud.maxHealth);
  const energy = ratio <= 0.25 ? '#ff817e' : ratio <= 0.5 ? '#ffc579' : '#62f0d7';
  const round = hud.currentItemIndex + 1;
  const goal = hud.track?.goal;
  return (
    <header className="flight-hud">
      <div className={'flight-instruments' + (hud.healthBlink ? ' damage' : '')}>
        <div className="flight-meter" style={{ color: energy }} aria-label={`Energie ${hud.health} von ${hud.maxHealth}`}>
          <svg width="16" height="16" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
            <path d="M12 1 3.5 11h5L7 19l9.5-11H11z"/>
          </svg>
          <div className="meter-cells">
            {Array.from({ length: hud.maxHealth }, (_, i) => <i key={i} className={i < hud.health ? 'on' : ''}/>)}
          </div>
          <b>{hud.health}</b>
        </div>
        <div className={'flight-meter charge' + (hud.shielded ? ' armed' : '')}
          aria-label={hud.shielded ? 'Schild aktiv' : `Schildladung ${hud.streak} von 5`}>
          <svg width="16" height="16" viewBox="0 0 20 20" fill={hud.shielded ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
            <path d="m10 2 7 2v5q0 5-7 9-7-4-7-9V4z"/>
          </svg>
          <div className="meter-cells">
            {[0, 1, 2, 3, 4].map(i => <i key={i} className={hud.shielded || i < hud.streak ? 'on' : ''}/>)}
          </div>
          <b>{hud.shielded ? '✓' : hud.streak}</b>
        </div>
      </div>
      <div className="flight-route">
        <span>{location}</span>
        <strong><small>Runde </small>{round}<em> / {hud.itemCount}</em></strong>
      </div>
      <div className="flight-score">
        <span className="mode-label">{{ lernmodus: 'Lernen', shooter: 'Shooter', duell: 'Duell' }[mode]}</span>
        <strong aria-label={`${hud.score} Punkte`} className={hud.scoreAnimation}><Counter value={hud.score} /></strong>
        {goal !== undefined && <small className="flight-target" title="Punkte ohne Tempozuschlag">{hud.track?.points.toLocaleString('de-DE')} / {goal.toLocaleString('de-DE')}</small>}
      </div>
      {hud.track && <LiveTrack track={hud.track} />}
    </header>
  );
}
