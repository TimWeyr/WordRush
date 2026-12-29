import { plainContext } from '@/logic/flightFeedback';
import { useEffect, useRef, useState } from 'react';
import { perfect, status, type Track } from '@/logic/flightTrack';
import { Constellation } from './Constellation';
import type { SkyMoon } from '@/logic/wordColor';
import { Counter, Rail } from './FlightTrack';
import type { FlightAction } from '@/logic/ShooterEngine';
import { flightOutcome, type FlightRecord } from '@/logic/flightOutcome';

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

const signed = new Intl.NumberFormat('de-DE', { signDisplay: 'exceptZero' });
const sum = (list: readonly FlightAction[]) => list.reduce((n, a) => n + a.points, 0);

interface FlightReviewProps {
  track?: Track;
  actions: readonly FlightAction[];
  score: number;
  finished?: boolean;
  record?: FlightRecord;
  headline?: string;
  reward?: string;
  sky?: readonly SkyMoon[];
}

export function FlightReview({ actions, score, track, finished = true, record, headline, reward, sky = [] }: FlightReviewProps) {
  const [detail, setDetail] = useState(false);
  const outcome = flightOutcome(actions, finished);
  const [focus, setFocus] = useState(false);
  const [picked, setPicked] = useState<number>();
  const pending = useRef(0);
  const scroller = useRef<HTMLDivElement>(null);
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
    index, list, mistake: list.some(a => status(a.event) === 'error'),
    revisit: list.some(a => ['error', 'miss'].includes(status(a.event))),
  }));
  const shown = groups.filter(g => !focus || g.revisit);
  const first = shown.find(g => g.index === picked) ?? shown.find(g => g.mistake) ?? shown.find(g => g.revisit) ?? shown[0];
  const leg = track?.legs.find(l => l.index === first?.index);
  const done = track?.legs.filter(perfect).length ?? 0;
  const goal = track?.goal ?? track?.legs.reduce((sum, l) => sum + l.goal, 0);
  useEffect(() => {
    const area = scroller.current;
    const row = area?.querySelector('details[open]');
    if (area && row) area.scrollTop += row.getBoundingClientRect().top - area.getBoundingClientRect().top;
    return () => cancelAnimationFrame(pending.current);
  }, []);
  function select(index: number, decision?: number) {
    const group = groups.find(g => g.index === index);
    if (!group) return;
    if (focus && !group.revisit) setFocus(false);
    setDetail(true);
    setPicked(index);
    cancelAnimationFrame(pending.current);
    pending.current = requestAnimationFrame(() => {
      const area = scroller.current;
      const row = area?.querySelector<HTMLDetailsElement>('[data-round="' + index + '"]');
      if (!area || !row) return;
      row.open = true;
      const target = decision === undefined ? row :
        row.querySelector<HTMLElement>('[data-step="' + decision + '"]') ?? row;
      area.scrollTop += target.getBoundingClientRect().top - area.getBoundingClientRect().top;
      area.querySelector('.inspect')?.classList.remove('inspect');
      if (target !== row) target.classList.add('inspect');
    });
  }

  return <section className="flight-review" aria-label="Flugauswertung">
    {finished && <div className="fr-stars" role="img" aria-label={outcome.stars + ' von 3 Sternen'}>
      {[1, 2, 3].map(n => <svg key={n} className={n <= outcome.stars ? 'won' : undefined} viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 2.2l3 6.3 6.9.9-5 4.8 1.2 6.8-6.1-3.3L5.9 21l1.2-6.8-5-4.8 6.9-.9z"/></svg>)}
    </div>}
    <p className="fr-headline">{headline ?? outcome.headline}</p>
    <div className="fr-score"><Counter value={score} /> <small>Punkte</small></div>
    {track && goal !== undefined && <div className="fr-goal">
      {speed > 0 && <>{track.points.toLocaleString('de-DE')} Basispunkte </>}von {goal.toLocaleString('de-DE')}
      {track.goal === undefined && ' · bis hier'}
      {done > 0 && <strong> ✦ {done} perfekt</strong>}
    </div>}
    {reward && <p className="fr-record new">{reward}</p>}
    {record && (record.beaten
      ? <p className="fr-record new">Neuer persönlicher Rekord! <span>Bisher {record.previous?.toLocaleString('de-DE')}</span></p>
      : record.previous !== undefined && <p className="fr-record">Dein Rekord: {record.best.toLocaleString('de-DE')}</p>)}
    {!!groups.length && <p className="fr-words">
      <span className="ok">{outcome.perfect} {outcome.perfect === 1 ? 'Runde' : 'Runden'} fehlerfrei</span>
      {outcome.repeat > 0 && <span className="miss">{outcome.repeat} zum Wiederholen</span>}
    </p>}
    <Constellation moons={sky} />
    {track && leg && <div className="fr-rail">
      <Rail track={track} selected={leg.index} select={(i, step) => select(track.legs[i].index, step)} />
    </div>}
    {!!groups.length && <button className="fr-toggle" aria-expanded={detail} onClick={() => setDetail(!detail)}>
      {detail ? 'Details ausblenden' : 'Details ansehen'}</button>}
    <div className="fr-detail" hidden={!detail}>
    <Constellation moons={sky} inDetails />
    {track && leg && <div className="fr-rail">
      <div className="fr-zoom">
        <button aria-label="Vorige Runde" disabled={leg === track.legs[0]}
          onClick={() => select(leg.index - 1)}>‹</button>
        <span>R{leg.index + 1}</span>
        <div className="fr-marks" key={leg.index}>
          {leg.marks.map((mark, i) => <button key={i} className={mark}
            aria-label={first.list[i].word + ' · ' + labels[first.list[i].event]}
            title={first.list[i].word} onClick={() => select(leg.index, i)}>
            {mark === 'ok' ? '◆' : mark === 'error' ? '×' : '○'}
          </button>)}
        </div>
        <span>{leg.points} / {leg.goal}</span>
        <button aria-label="Nächste Runde" disabled={leg === track.legs[track.legs.length - 1]}
          onClick={() => select(leg.index + 1)}>›</button>
      </div>
    </div>}
    <div className="fr-parts">{parts.map(([name, value]) =>
      value !== 0 && <span key={name}>{name} <b className={value < 0 ? 'error' : 'ok'}>{signed.format(value)}</b></span>)}</div>
    <div className="fr-stats">
      <span className="ok">✓ {right} richtig</span>
      <span className="error">× {mistakes} falsch</span>
      <span className="miss">○ {misses} verpasst</span>
    </div>
    {!!groups.length && <div className="fr-tools">
      <strong>Rückblick · {shown.length} {shown.length === 1 ? 'Runde' : 'Runden'}</strong>
      {!!(mistakes + misses) && <button aria-pressed={focus} onClick={() => { setPicked(undefined); setFocus(!focus); }}>
        {focus ? 'Alle anzeigen' : 'Nur zum Üben'}</button>}
    </div>}
    <div ref={scroller} className="fr-scroll" key={String(focus)}>
      {shown.map(group => {
        const { list, index, mistake, revisit } = group;
        const solutions = list.filter(a => a.event.startsWith('correct'));
        return <details key={index} data-round={index} open={group === first}>
          <summary onClick={event => {
            if (group !== first) {
              event.preventDefault();
              select(index);
            }
          }}>
            <span className={mistake ? 'error' : revisit ? 'miss' : 'ok'}>{mistake ? '×' : revisit ? '○' : '✓'} {index + 1}</span>
            <strong>{list[0].base}{solutions.length > 0 && <span> → {solutions.map(a => a.word).join(', ')}</span>}</strong>
            <b>{signed.format(sum(list))}</b>
          </summary>
          {list.map((a, i) => <div className="fr-action" data-step={i} key={i}>
            <span>{a.word}{a.redirect && <em> → {plainContext(a.redirect)}</em>}</span>
            <small className={status(a.event)}>{labels[a.event]}</small>
            <b>{signed.format(a.points)}</b>
            {a.context && <p>{plainContext(a.context)}</p>}
          </div>)}
        </details>;
      })}
    </div>
    </div>
  </section>;
}
