import { getLoadout, getMerits, saveLoadout, type Loadout } from '@/infra/providers/hangar';
import { useRewards } from '@/infra/providers/rewardStore';
import { syncRewards } from '@/infra/providers/rewardSync';
import { isUnlocked, LASERS, needText, shipPath, SHIPS } from '@/logic/hangar';
import css from './Hangar.module.css';

/** Ships and lasers earned by missions. A tap applies from the next flight on. */
export function Hangar({ player }: { player?: string }) {
  useRewards();
  const loadout = getLoadout(player);
  const merits = getMerits(player);
  const choose = (next: Loadout) => {
    saveLoadout(player, next);
    void syncRewards(player);
  };

  return <div className="settings-content">
    <div className="settings-group">
      <label>Raumschiff</label>
      <div className={css.grid} role="group" aria-label="Raumschiff">
        <button type="button" aria-pressed={!loadout.ship} onClick={() => choose({ ...loadout, ship: undefined })}>
          <span className={css.planet} aria-hidden="true"/>Je nach Planet
        </button>
        {SHIPS.map(ship => {
          const open = isUnlocked(ship, merits);
          return <button key={ship.id} type="button" disabled={!open} aria-pressed={loadout.ship === ship.id}
            onClick={() => choose({ ...loadout, ship: ship.id })}>
            <img src={shipPath(ship.id)} alt="" width="52" height="52"/>{ship.name}
            {!open && <small>{needText(ship, merits)}</small>}
          </button>;
        })}
      </div>
    </div>
    <div className="settings-group">
      <label>Laser</label>
      <div className={css.grid} role="group" aria-label="Laser">
        <button type="button" aria-pressed={!loadout.laser} onClick={() => choose({ ...loadout, laser: undefined })}>
          <span className={css.beam} aria-hidden="true"/>Je nach Planet
        </button>
        {LASERS.map(laser => {
          const open = isUnlocked(laser, merits);
          return <button key={laser.id} type="button" disabled={!open} aria-pressed={loadout.laser === laser.id}
            onClick={() => choose({ ...loadout, laser: laser.id })}>
            <span className={css.beam} style={{ background: laser.color }} aria-hidden="true"/>{laser.name}
            {!open && <small>{needText(laser, merits)}</small>}
          </button>;
        })}
      </div>
    </div>
    <small>Deine Auswahl gilt ab dem nächsten Flug und ändert nur das Aussehen.</small>
  </div>;
}
