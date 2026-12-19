import { plainContext } from '@/logic/flightFeedback';
import { useState } from 'react';
import type { FlightAction } from '@/logic/ShooterEngine';

const labels = {
  correct_collected: 'Eingesammelt',
  correct_shot: 'Lösung abgeschossen',
  correct_reached_base: 'Lösung verpasst',
  distractor_shot: 'Abgewehrt',
  distractor_hit_ship: 'Schiff getroffen',
  distractor_hit_shield: 'Vom Schild abgefangen',
  distractor_hit_base: 'Basis getroffen',
  distractor_reached_base: 'Durchgelassen',
  order: 'Bonus',
};

function status(event: FlightAction['event']) {
  if (event === 'order') return 'bonus';
  if (event === 'correct_collected' || event === 'distractor_shot') return 'ok';
  if (event === 'correct_shot' || event === 'distractor_hit_ship') return 'error';
  return 'miss';
}

const signed = new Intl.NumberFormat('de-DE', { signDisplay: 'exceptZero' });
const sum = (list: readonly FlightAction[]) => list.reduce((n, a) => n + a.points, 0);

export function FlightReview({ actions, score }: { actions: readonly FlightAction[]; score: number }) {
  const [focus, setFocus] = useState(false);
  const rounds = new Map<number, FlightAction[]>();
  let right = 0, mistakes = 0, misses = 0;
  for (const action of actions) {
    const group = rounds.get(action.round) ?? [];
    group.push(action);
    rounds.set(action.round, group);
    switch (status(action.event)) {
      case 'ok': right++; break;
      case 'error': mistakes++; break;
      case 'miss': misses++; break;
    }
  }
  const collected = sum(actions.filter(a => a.event === 'correct_collected'));
  const defended = sum(actions.filter(a => a.event === 'distractor_shot'));
  const speed = actions.reduce((n, a) => n + (a.speedBonus ?? 0), 0);
  const order = sum(actions.filter(a => a.event === 'order'));
  const deductions = sum(actions.filter(a => a.points < 0));
  const parts = [['Gesammelt', collected - speed], ['Abwehr', defended], ['Tempo', speed],
    ['Reihenfolge', order], ['Abzüge', deductions]] as const;
  const groups = [...rounds.entries()].map(([index, list]) => ({
    index, list, revisit: list.some(a => ['error', 'miss'].includes(status(a.event))),
  }));
  const shown = groups.filter(g => !focus || g.revisit);
  const first = shown.find(g => g.revisit) ?? shown[0];

  return <section className="flight-review" aria-label="Flugauswertung">
    <div className="fr-score">{score.toLocaleString('de-DE')} <small>Punkte</small></div>
    <div className="fr-parts">{parts.map(([name, value]) =>
      value !== 0 && <span key={name}>{name} <b className={value < 0 ? 'error' : 'ok'}>{signed.format(value)}</b></span>)}</div>
    <div className="fr-stats">
      <span className="ok">✓ {right} richtig</span>
      <span className="error">× {mistakes} falsch</span>
      <span className="miss">○ {misses} verpasst</span>
    </div>
    {!!groups.length && <div className="fr-tools">
      <strong>Rückblick · {shown.length} {shown.length === 1 ? 'Runde' : 'Runden'}</strong>
      {!!(mistakes + misses) && <button aria-pressed={focus} onClick={() => setFocus(!focus)}>
        {focus ? 'Alle anzeigen' : 'Nur zum Üben'}</button>}
    </div>}
    <div className="fr-scroll" key={String(focus)}>
      {shown.map(group => {
        const { list, index, revisit } = group;
        const solutions = list.filter(a => a.event.startsWith('correct'));
        return <details key={index} open={group === first}>
          <summary>
            <span className={revisit ? 'miss' : 'ok'}>{revisit ? '◇' : '✓'}</span>
            <strong>{list[0].base}{solutions.length > 0 && <span> → {solutions.map(a => a.word).join(', ')}</span>}</strong>
            <b>{signed.format(sum(list))}</b>
          </summary>
          {list.map((a, i) => <div className="fr-action" key={i}>
            <span>{a.word}{a.redirect && <em> → {plainContext(a.redirect)}</em>}</span>
            <small className={status(a.event)}>{labels[a.event]}</small>
            <b>{signed.format(a.points)}</b>
            {a.context && <p>{plainContext(a.context)}</p>}
          </div>)}
        </details>;
      })}
    </div>
  </section>;
}
