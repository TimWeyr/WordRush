import css from './OrbitStats.module.css';

export function ViewSwitch({stats, toggle}: {stats?: boolean; toggle: () => void}) {
  return <div className={css.switcher} role="group" aria-label="Ansicht">
    <button aria-pressed={!stats} onClick={stats ? toggle : undefined}>Karte</button>
    <button aria-pressed={!!stats} onClick={!stats ? toggle : undefined}>Statistik</button>
  </div>;
}
