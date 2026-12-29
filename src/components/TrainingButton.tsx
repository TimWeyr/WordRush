import { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/infra/auth/AuthContext';
import { prepareTraining } from '@/infra/providers/trainingMission';
import { useRewards } from '@/infra/providers/rewardStore';
import { getDaily } from '@/infra/providers/dailyMissions';
import type { MissionKind } from '@/navigation/playLocation';
import type { Progress } from '@/logic/orbitProgress';
import type { TrainingMission } from '@/logic/trainingMission';
import type { Item, Theme, Universe } from '@/types/content.types';
import type { GameMode } from '@/types/game.types';
import { GameStartScreen } from './GameStartScreen';
import css from './TrainingButton.module.css';

export type StartTraining = (universe: Universe, items: Item[], mode: GameMode, kind?: MissionKind) => void;

interface TrainingButtonProps {
  universe: Universe;
  /** Without a planet the mission mixes the whole universe. */
  theme?: Theme;
  progress?: Progress;
  /** The mission for today: also for beginners, and once a day. */
  daily?: boolean;
  hidden: boolean;
  settingsVersion: number;
  onSettings: () => void;
  onStart?: StartTraining;
}

const rounds = (n: number) => n + (n === 1 ? ' Runde' : ' Runden');

/** Opens a mission made of the rounds this player got wrong or has not seen for a while. */
export function TrainingButton({ universe, theme, progress, daily, hidden, settingsVersion, onSettings, onStart }: TrainingButtonProps) {
  const { user } = useAuth();
  useRewards();
  const [mission, setMission] = useState<TrainingMission>();
  const [state, setState] = useState<'idle' | 'loading' | 'empty' | 'error'>('idle');
  const request = useRef(0);
  useEffect(() => () => { request.current++; }, []);
  let seen = 0, practice = 0;
  for (const [id, count] of progress?.planets ?? []) {
    if (theme && id !== theme.id) continue;
    seen += count.seen;
    practice += count.practice;
  }
  if (!onStart || hidden || !(seen || (daily && progress))) return null;
  const today = daily ? getDaily(user?.id) : undefined;
  const name = daily ? 'Deine Mission für heute' : 'Training';

  const open = async () => {
    const current = ++request.current;
    setState('loading');
    try {
      const next = await prepareTraining(universe.id, user?.id, theme?.id, daily);
      if (current !== request.current) return;
      setMission(next.items.length ? next : undefined);
      setState(next.items.length ? 'idle' : 'empty');
    } catch (error) {
      if (current !== request.current) return;
      console.error('Failed to prepare training:', error);
      setState('error');
    }
  };

  const look = theme ?? universe;
  return <>
    <div className={daily ? css.place + ' ' + css.above : css.place}>
      <button className={daily ? css.button + ' ' + css.daily : css.button} disabled={state === 'loading' || today?.done}
        onClick={() => { void open(); }}>
        {state === 'loading' ? 'Mission wird geplant …' : today?.done ? 'Heute geschafft ✓' : name}
        {!!today && today.series > 1 && state !== 'loading' && <small>Serie {today.series}</small>}
        {!daily && practice > 0 && state !== 'loading' && <span aria-label={practice + ' zum Üben'}>{practice}</span>}
      </button>
      {state === 'empty' && <p role="status">Gerade ist nichts fällig. Zeit für eine neue Runde!</p>}
      {state === 'error' && <p role="alert">Die Mission konnte nicht geladen werden. Versuche es noch einmal.</p>}
    </div>
    {mission && <GameStartScreen key={settingsVersion} name={daily ? name : 'Trainingsmission'} itemCount={mission.items.length}
      colorPrimary={look.colorPrimary} colorAccent={look.colorAccent} fixedOrder
      details={<ul className={css.reasons}>
        {mission.mistakes > 0 && <li>{rounds(mission.mistakes)} mit offenen Fehlern</li>}
        {mission.partners > 0 && <li>{rounds(mission.partners)} mit Wörtern, die du verwechselt hast</li>}
        {mission.refresh > 0 && <li>{rounds(mission.refresh)} zum Auffrischen</li>}
        {mission.fresh > 0 && <li>{mission.fresh} {mission.fresh === 1 ? 'neue Runde' : 'neue Runden'}</li>}
      </ul>}
      onCancel={() => setMission(undefined)} onOpenSettings={onSettings}
      onConfirm={mode => onStart(universe, mission.items, mode, daily ? 'daily' : undefined)}/>}
  </>;
}
