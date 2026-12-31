import { placeStars, type SkyMoon } from '@/logic/wordColor';
import css from './Constellation.module.css';

const SHOWN = 6;
const count = (n: number, one: string, many: string) => n + ' ' + (n === 1 ? one : many);

function MoonSky({ moon, wide }: { moon: SkyMoon; wide: boolean }) {
  const width = wide ? 320 : 120, height = wide ? 96 : 72;
  const fresh = new Set(moon.fresh);
  const dot = Math.max(1.3, Math.min(3.4, 13 / Math.sqrt(moon.stars.length)));
  const points = placeStars(moon.stars).map(p => ({ ...p,
    x: width / 2 + p.x * (width / 2 - 14), y: height / 2 + p.y * (height / 2 - 9) }));
  return <figure>
    <svg viewBox={'0 0 ' + width + ' ' + height} role="img" aria-label={moon.name + ': ' +
      count(moon.stars.length, 'Stern', 'Sterne') + ', davon ' + moon.fresh.length + ' neu'}>
      {points.map((p, i) => p.to !== undefined && <line key={i} x1={p.x} y1={p.y} x2={points[p.to].x} y2={points[p.to].y}
        stroke={moon.stars[i][1]}/>)}
      {moon.stars.map(([word, color], i) => <g key={word} className={fresh.has(word) ? css.fresh : css.known}
        style={{ transformOrigin: points[i].x + 'px ' + points[i].y + 'px' }}>
        <title>{word}</title>
        {fresh.has(word) && <circle cx={points[i].x} cy={points[i].y} r={dot * 2.6} fill={color} opacity=".28"/>}
        <circle cx={points[i].x} cy={points[i].y} r={dot} fill={color}/>
      </g>)}
    </svg>
    <figcaption>{moon.name}</figcaption>
  </figure>;
}

/**
 * Every collected solution is a star in its color, grouped by moon.
 * Short screens only show the one inside the details, so the buttons stay in view.
 */
export function Constellation({ moons, inDetails }: { moons: readonly SkyMoon[]; inDetails?: boolean }) {
  if (!moons.length) return null;
  const total = moons.reduce((n, m) => n + m.stars.length, 0);
  const fresh = moons.reduce((n, m) => n + m.fresh.length, 0);
  const hidden = moons.length - SHOWN;
  return <section className={css.sky + ' ' + (inDetails ? css.short : css.tall)} aria-label="Dein Sternbild">
    <p><strong>Dein Sternbild</strong> {count(total, 'Stern', 'Sterne')}{fresh > 0 && <b> · {fresh} neu</b>}</p>
    <div className={css.moons}>
      {moons.slice(0, SHOWN).map(moon => <MoonSky key={moon.id} moon={moon} wide={moons.length === 1}/>)}
    </div>
    {hidden > 0 && <p>und {count(hidden, 'weiterer Mond', 'weitere Monde')}</p>}
  </section>;
}
