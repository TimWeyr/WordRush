import { sizeSurface } from '@/core/canvasSurface';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { paintSpace, reducedMotion } from '@/effects/DeepSpace';
import { paintWorld } from '@/effects/Worlds';
import { useOrbitProgress } from '@/infra/providers/useOrbitProgress';
import { jsonLoader } from '@/infra/utils/JSONLoader';
import { empty, progressAt, progressText, type Counts, type Status, type Summary } from '@/logic/orbitProgress';
import type { Theme, Universe } from '@/types/content.types';
import type { GameMode } from '@/types/game.types';
import { GameStartScreen } from '../GameStartScreen';
import { SwipeBack } from './SwipeBack';
import { ViewSwitch } from './ViewSwitch';
import css from './OrbitStats.module.css';

export type Launch = (world: Universe, planet: Theme, moon: string, mode: GameMode, round?: string, level?: number) => void;
export type Origins = Map<string, {x: number; y: number; radius: number}>;

function Space({world}: {world: Universe}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const draw = () => {
      if (!canvas.clientWidth || !canvas.clientHeight) return;
      sizeSurface(canvas, canvas.clientWidth, canvas.clientHeight);
      paintSpace(canvas.getContext('2d')!, world.id, '#7753b9');
    };
    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    draw();
    return () => observer.disconnect();
  }, [world]);
  return <canvas aria-hidden ref={ref} className={css.sky}/>;
}

function Body({id, color, moon, origin, leaving}: {
  id: string; color: string; moon: boolean; origin?: {x:number; y:number; radius:number}; leaving: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext('2d')!;
    sizeSurface(canvas, 240, 180);
    ctx.clearRect(0,0,240,180);
    paintWorld(ctx,120,90,moon ? 70 : 76,id,color,moon);
    if (reducedMotion()) return;
    const rect = canvas.getBoundingClientRect();
    const x = origin ? origin.x - rect.left - rect.width / 2 : -34;
    const y = origin ? origin.y - rect.top - rect.height / 2 : -10;
    const scale = origin ? Math.min(3, origin.radius / (rect.width * .3)) : .65;
    const animation = canvas.animate([
      {transform: `translate(${x}px,${y}px) scale(${scale})`, opacity: origin ? .95 : 0},
      {transform:'none',opacity:1},
    ],{ duration:leaving ? 420 : 620, direction:leaving ? 'reverse' : 'normal',
      easing:'cubic-bezier(.22,.7,.25,1)', fill:'both' });
    return () => animation.cancel();
  }, [id, color, moon, origin, leaving]);
  return <canvas aria-hidden ref={ref} className={css.body} width={240} height={180}/>;
}

// Unbend one continuous arc. Only runs during the switch, never while playing.
function Track({counts, leaving}: {counts: Counts; leaving: boolean}) {
  const ref = useRef<SVGPathElement>(null);
  useLayoutEffect(() => {
    if (reducedMotion()) return;
    const path = ref.current!;
    const svg = path.ownerSVGElement!;
    const bounds = svg.getBoundingClientRect();
    if (bounds.top > window.innerHeight + 50 || bounds.bottom < -50) return;
    const width = svg.clientWidth;
    const start = performance.now();
    let frame = 0;
    function draw(now: number) {
      const t = Math.min(1, Math.max(0, (now-start)/(leaving ? 410 : 600)));
      const mix = leaving ? 1-t*t : 1-(1-t)**3;
      let d = '';
      for (let i=0; i<=48; i++) {
        const f = i/48;
        const a = f * Math.PI * 2;
        const x = mix*f*width + (1-mix)*(-50+35*Math.cos(a));
        const y = (1-mix)*35*Math.sin(a);
        d += (i ? 'L' : 'M') + x + ' ' + y;
      }
      path.setAttribute('d', d);
      if (t<1) frame = requestAnimationFrame(draw);
      else if (!leaving) path.style.opacity = '0';
    }
    path.style.opacity = '1';
    draw(start);
    return () => cancelAnimationFrame(frame);
  }, [leaving]);
  const pct = (n: number) => 100*n/Math.max(1,counts.total)+'%';
  return <span className={css.track}>
    <svg aria-hidden><path ref={ref} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg>
    <span className={css.rail}>
      <span className={css.seen} style={{width:pct(counts.seen)}}/>
      <span className={css.lit} data-on={counts.secure>0} style={{width:pct(counts.secure)}}/>
      {!!counts.practice && <span className={css.review} style={{width:pct(counts.practice), left:pct(counts.seen-counts.practice)}}/>}
    </span>
  </span>;
}

interface Props {
  world: Universe; initial?: Theme; origins: Origins;
  onClose: () => void; onStart: Launch; settings: () => void; settingsVersion: number;
}
interface Selection { planet?: Theme; moon?: string; level?: number }
interface Entry {
  key: string; label: string; color: string; counts: Counts;
  next?: Selection; round?: Summary;
}
interface Start {
  name: string; planet: Theme; chapter: string; round?: Summary; level?: number; rows: Summary[];
}
const statusNames = ['Neu','Gespielt','Sicher','Üben'];

function AnswerList({universe, start, answers}: { universe: string; start: Start; answers: Map<string, Status> }) {
  const [words, setWords] = useState<{id: string; label: string}[]>();
  useEffect(() => {
    let active = true;
    void jsonLoader.loadChapter(universe,start.planet.id,start.chapter).then(items => {
      const item = items.find(i => i.roundUuid ? i.roundUuid===start.round?.[2] : i.id===start.round?.[8]);
      if (active) setWords(item ? [...item.correct,...item.distractors].map((a,i) =>
        ({id:a.uuid ?? String(i),label:a.entry.word || 'Bild'})) : []);
    }).catch(() => { if (active) setWords([]); });
    return () => { active=false; };
  },[universe,start]);
  return <details className={css.words}>
    <summary>Aktueller Lernstand je Begriff</summary>
    {!words ? 'Lädt …' : !words.length ? 'Keine Details verfügbar' : words.map(word => {
      const state = answers.get(word.id) ?? 0;
      return <div key={word.id}><span>{word.label}</span><b data-state={state}>{statusNames[state]}</b></div>;
    })}
  </details>;
}

export function OrbitStats({world, initial, origins, onClose, onStart, settings, settingsVersion}: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const scrollPositions = useRef(new Map<string, number>());
  const [leaving, setLeaving] = useState(false);
  const [themes,setThemes] = useState<Theme[]>();
  const [failed,setFailed] = useState(false);
  const [request,setRequest] = useState(0);
  const [path,setPath] = useState<Selection>({planet:initial});
  const { planet,moon,level } = path;
  const [launch,setLaunch] = useState<Start>();
  const [day,setDay] = useState(0);
  const [playing,setPlaying] = useState(false);
  const [help,setHelp] = useState(false);
  const { data, progress: today, error, player, retry } = useOrbitProgress(world.id, undefined, true);
  const progress = useMemo(() => data && day!==0 ? progressAt(data,day) : today,[data,day,today]);
  useLayoutEffect(() => {
    const dlg = ref.current!;
    dlg.showModal();
    return () => dlg.close();
  },[]);
  useEffect(() => {
    if (!leaving) return;
    const timer = setTimeout(onClose, reducedMotion() ? 0 : 430);
    return () => clearTimeout(timer);
  },[leaving,onClose]);
  useEffect(() => {
    let active = true;
    void jsonLoader.loadGalaxyView(world.id).then(result => {
      if (!active) return;
      if (!result.ok) return setFailed(true);
      setThemes([...result.data.themes].sort((a,b) => a.name.localeCompare(b.name,'de',{numeric:true})));
    }).catch(() => { if (active) setFailed(true); });
    return () => { active=false; };
  },[world,request]);
  useEffect(() => {
    if (!playing || leaving) return;
    if (day>=0) { setPlaying(false); return; }
    const timer = setTimeout(() => setDay(d => Math.min(d+1,0)), 310);
    return () => clearTimeout(timer);
  },[playing,day,leaving]);
  useEffect(() => {
    if (!launch) return;
    const focus = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLButtonElement>('.launch-button.cancel')?.focus({preventScroll:true});
    return () => focus?.focus({preventScroll:true});
  },[launch]);

  const entries: Entry[] = [];
  const rows = data?.rows.filter(r => planet?.id === r[0] && (!moon || r[1]===moon) && (level===undefined || r[3]===level)) ?? [];
  const chapter = moon && planet?.chapters[moon];
  const moonLabel = chapter && chapter.title || moon;
  const color = planet?.colorPrimary ?? '#95e3ff';
  if (themes && progress) {
    if (!planet) {
      for (const t of themes) entries.push({key:t.id,label:t.name,color:t.colorPrimary,
        counts:progress.planets.get(t.id) ?? empty(),next:{planet:t}});
    } else if (!moon) {
      for (const [id,ch] of Object.entries(planet.chapters)) {
        entries.push({key:id,label:ch.title || id,color,counts:progress.moons.get(planet.id+'/'+id) ?? empty(),
          next:{planet,moon:id}});
      }
    } else if (level===undefined) {
      for (const n of [...new Set(rows.map(r => r[3]!))].sort((a,b) => a-b)) {
        entries.push({key:String(n),label:'Level '+n,color,counts:progress.rings.get(planet.id+'/'+moon+'/'+n)!,
          next:{planet,moon,level:n}});
      }
    } else {
      for (const row of rows) entries.push({key:row[2]!,label:row[9]!,color,
        counts:progress.rounds.get(row[2]!)!,round:row});
    }
  }

  const listKey = JSON.stringify([planet?.id,moon,level]);
  useLayoutEffect(() => {
    list.current?.scrollTo(0,scrollPositions.current.get(listKey) ?? 0);
  },[listKey]);
  function go(next: Selection) {
    scrollPositions.current.set(listKey,list.current?.scrollTop ?? 0);
    setPath(next);
    setHelp(false);
  }
  function back() {
    if (launch) setLaunch(undefined);
    else if (level!==undefined) go({planet,moon});
    else if (moon) go({planet});
    else if (planet) go({});
    else setLeaving(true);
  }
  function prepare(round?: Summary) {
    if (!planet || !moon) return;
    setPlaying(false);
    setLaunch({name: round?.[9] ?? (moonLabel + (level!==undefined ? ' · Level '+level : '')),
      planet,chapter:moon,round,level,rows:round ? [round] : rows});
  }
  const date = data ? new Date(data.today+'T12:00:00Z') : new Date();
  date.setUTCDate(date.getUTCDate()+day);
  const dateLabel = day===0 ? 'Heute' : date.toLocaleDateString('de-DE',{day:'numeric',month:'short',timeZone:'UTC'});
  const selected = planet ? (moon ? (level!==undefined ? progress?.rings.get(planet.id+'/'+moon+'/'+level)
    : progress?.moons.get(planet.id+'/'+moon)) : progress?.planets.get(planet.id)) : undefined;
  const total = selected ?? entries.reduce((a,{counts:b}) => ({
    total:a.total+b.total,seen:a.seen+b.seen,secure:a.secure+b.secure,practice:a.practice+b.practice,
  }),empty());
  return <dialog ref={ref} aria-label="Lernfortschritt" className={css.panel} data-leaving={leaving}
    onCancel={e => {e.preventDefault();back();}}>
    <Space world={world}/>
    <div className={css.frame} inert={!!launch}>
      <header className={css.header}>
        <button className={css.icon} onClick={back} aria-label="Zurück">‹</button>
        <span>{world.name}</span>
        <button className={css.icon} onClick={() => {setPlaying(false); settings();}} aria-label="Einstellungen">
          <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden>
            <path d="M3 6h4m4 0h10M3 12h10m4 0h4M3 18h5m4 0h9"/>
            <circle cx="9" cy="6" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="10" cy="18" r="2"/>
          </svg>
        </button>
      </header>
      <div className={css.heading}>
        <h1>Lernfortschritt</h1>
        <ViewSwitch stats toggle={() => setLeaving(true)}/>
      </div>
      {planet && <nav className={css.crumbs} aria-label="Pfad">
        <button onClick={() => go({})}>Alle</button> ›
        <button onClick={() => go({planet})}>{planet.name}</button>
        {moon && <> › <button onClick={() => go({planet,moon})}>{moonLabel}</button></>}
        {level!==undefined && <span>› L{level}</span>}
      </nav>}
      {progress && <div className={css.legend}>
        <button aria-expanded={help} onClick={() => {setHelp(!help);list.current?.scrollTo(0,0);}}>
          <span>{total.seen}/{total.total} gespielt</span><strong>{total.secure} sicher</strong>
          <b>{total.practice} üben</b><i>i</i>
        </button>
        {moon && !!rows.length && <button className={css.play} aria-label={level ? 'Level spielen' : 'Mond spielen'} onClick={() => prepare()}>
          {level ? 'Level' : 'Mond'} spielen</button>}
      </div>}
      <div ref={list} className={css.list} key={listKey}>
        {help && <p className={css.note}>Der helle Balken zeigt sichere Begriffe, der blasse Teil die übrigen gespielten.
          Gold markiert die zuletzt falsch zugeordneten Begriffe. Zwei richtige Entscheidungen in Folge im Shooter machen
          einen Begriff sicher. Lernmodus und verpasste Objekte zählen nur als gespielt. Der Verlauf bezieht sich auf den heutigen Inhalt.</p>}
        {error || failed ? <p className={css.note} role="alert">Der Lernstand konnte nicht geladen werden.{' '}
          <button onClick={() => {setFailed(false);setRequest(r=>r+1);retry();}}>Erneut versuchen</button></p>
          : !data || !themes ? <p role="status" className={css.note}>Lernstand wird geladen …</p>
          : !entries.length ? <p className={css.note}>Hier gibt es noch keine spielbaren Runden.</p> : null}
        {entries.map(e => <button key={e.key} className={css.row} style={{'--tint':e.color} as CSSProperties}
          disabled={!e.counts.total} onClick={() => e.next ? go(e.next) : prepare(e.round)}
          aria-label={e.label+' · '+progressText(e.counts)}>
          {!moon ? <Body id={e.key} color={e.color} moon={!!planet} leaving={leaving}
            origin={(!planet || planet.id===initial?.id) ? origins.get(e.key) : undefined}/>
          : <span aria-hidden className={css.token}>{level ? '✦' : e.key}</span>}
          <span className={css.data}>
            <span className={css.name}>{e.label}</span>
            <Track counts={e.counts} leaving={leaving}/>
            <span className={css.caption}>{e.counts.total ? <>{e.counts.seen}/{e.counts.total} gespielt
              <strong>{e.counts.secure} sicher</strong>{!!e.counts.practice && <b>{e.counts.practice} üben</b>}</> : player ? 'Keine Runden' : 'Keine freien Runden'}</span>
          </span>
          <span className={css.arrow} aria-hidden>{e.next ? '›' : '▷'}</span>
        </button>)}
      </div>
      <footer className={css.footer}>
        {!player ? <span>Gast · freie Runden in diesem Tab. Mit Anmeldung siehst du den 30-Tage-Verlauf.</span> : <>
          <span>Vor 30 Tagen</span>
          <input aria-label="Zeitverlauf" aria-valuetext={dateLabel} type="range" min={-30} max={0} step={1} value={day}
            disabled={!data} onChange={e => {setPlaying(false);setDay(Number(e.target.value));}}/>
          <output>{dateLabel}</output>
          <button className={css.icon} aria-label={playing ? 'Zeitraffer anhalten' : 'Zeitraffer starten'} disabled={!data}
            onClick={() => {if (!playing && day===0) setDay(-30);setPlaying(!playing);}}>
            <svg width="23" height="23" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
              <path d={playing ? 'M5 4h5v16H5zM14 4h5v16h-5z' : 'M5 3L22 12L5 21Z'}/>
            </svg>
          </button>
        </>}
      </footer>
    </div>
    {launch && <GameStartScreen key={settingsVersion} name={launch.name} universeId={world.id} itemCount={launch.rows.length}
      colorPrimary={launch.planet.colorPrimary} colorAccent={launch.planet.colorAccent}
      onCancel={() => setLaunch(undefined)} onOpenSettings={settings}
      onConfirm={mode => onStart(world,launch.planet,launch.chapter,mode,launch.round?.[8], launch.round ? undefined : launch.level)}
      details={launch.round && today ? <AnswerList universe={world.id} start={launch} answers={today.answers}/> : undefined}/>}
    {!leaving && <SwipeBack key={launch ? 'launch' : listKey} dialog={ref} onBack={back}/>}
  </dialog>;
}
