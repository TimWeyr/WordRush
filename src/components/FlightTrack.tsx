import { memo, useEffect, useRef, useState } from 'react';
import { perfect, segment, type Leg, type Track } from '@/logic/flightTrack';

const n = new Intl.NumberFormat('de-DE');

export function Counter({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const start = Number(node.dataset.value ?? 0);
    function write(v: number) {
      if (!node) return;
      node.dataset.value = String(v);
      node.textContent = n.format(v);
    }
    if (start === value || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      write(value);
      return;
    }
    const since = performance.now();
    let frame: number;
    function tick(now: number) {
      const t = Math.min(1, Math.max(0, (now - since) / 250));
      write(Math.round(value + (start - value) * Math.pow(1 - t, 3)));
      if (t < 1) frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <span aria-label={String(value)} ref={ref}>0</span>;
}

const Section = memo(function Section({ leg }: { leg?: Leg }) {
  const issue = leg?.marks.includes('error') ? 'error' : leg?.marks.includes('miss') ? 'miss' : undefined;
  return <i data-issue={leg?.done ? issue : undefined} style={leg && { background: segment(leg) }}
    className={leg ? perfect(leg) ? 'complete' : leg.done ? '' : 'playing' : ''} />;
});

export function Rail({ track, selected, select }: {
  track: Track; selected?: number; select?: (index: number, decision?: number) => void;
}) {
  const { count, legs } = track;
  const active = selected === undefined ? -1 : legs.findIndex(l => l.index === selected);
  const x = (i: number) => (i + .5) * 100 / count + '%';
  function pick(input: HTMLInputElement, clientX: number) {
    const rect = input.parentElement!.getBoundingClientRect();
    const progress = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)) * count;
    const i = Math.min(legs.length - 1, Math.floor(progress));
    const leg = legs[i];
    if (!leg) return;
    const step = rect.width / count < 10
      ? (leg.marks.includes('error') ? leg.marks.indexOf('error') : leg.marks.indexOf('miss'))
      : Math.floor((progress - i) * leg.count);
    select?.(i, step >= 0 && step < leg.marks.length ? step : undefined);
  }
  return <div className={'route-rail' + (count > 65 ? ' dense' : '')} aria-hidden={!select}>
    {Array.from({ length: count }, (_, i) => <Section key={i} leg={legs[i]} />)}
    {select && active >= 0 && <>
      <b style={{ left: x(active) }} />
      <input type="range" min={0} max={count - 1} step={1} value={active}
        aria-label="Runde im Flug auswählen" aria-valuetext={'Runde ' + (selected! + 1)}
        onPointerDown={event => {
          event.preventDefault();
          event.currentTarget.focus({ preventScroll: true });
          event.currentTarget.setPointerCapture?.(event.pointerId);
          pick(event.currentTarget, event.clientX);
        }}
        onPointerMove={event => {
          if (event.currentTarget.hasPointerCapture?.(event.pointerId)) pick(event.currentTarget, event.clientX);
        }}
        onChange={event => select(Math.min(legs.length - 1, Number(event.currentTarget.value)))} />
    </>}
  </div>;
}

export function LiveTrack({ track }: { track: Track }) {
  const current = track.legs[track.legs.length - 1];
  const previous = track.legs[track.legs.length - 2];
  const [expired, setExpired] = useState(-1);
  useEffect(() => {
    if (!previous) return;
    const timer = setTimeout(() => setExpired(previous.index), 1100);
    return () => clearTimeout(timer);
  }, [previous]);
  if (!current) return null;
  const closing = previous && !current.marks.length && previous.index !== expired;
  const leg = closing ? previous : current;
  const full = perfect(leg);
  return <div className="live-track">
    <div key={leg.index} className={'leg-readout' + (full ? ' full' : '')}>
      <strong>{full ? '✦ ' : ''}R{leg.index + 1}</strong>
      <div className={'leg-dots' + (leg.count > 10 ? ' many' : '')} aria-hidden="true">
        {Array.from({ length: leg.count }, (_, i) => {
          const mark = leg.marks[i];
          return <i key={i} className={mark}>{mark === 'ok' ? '◆' : mark === 'error' ? '×' : mark ? '○' : ''}</i>;
        })}
      </div>
      <b><Counter value={leg.points} /> <em>/ {n.format(leg.goal)}</em></b>
      {leg.speed > 0 && <small>+{leg.speed} Tempo</small>}
    </div>
    <Rail track={track} />
  </div>;
}
