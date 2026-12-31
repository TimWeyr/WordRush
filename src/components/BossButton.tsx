import { useState } from 'react';
import { useAuth } from '@/infra/auth/AuthContext';
import { useRewards } from '@/infra/providers/rewardStore';
import { hasBossWin } from '@/infra/providers/bossWins';
import { BOSS_UNLOCK, bossRounds } from '@/logic/missions';
import type { Counts } from '@/logic/orbitProgress';
import type { Item, Theme, Universe } from '@/types/content.types';
import type { StartTraining } from './TrainingButton';
import { GameStartScreen } from './GameStartScreen';
import css from './TrainingButton.module.css';

interface BossButtonProps {
  universe: Universe;
  theme: Theme;
  items: readonly Item[];
  counts?: Counts;
  hidden: boolean;
  settingsVersion: number;
  onSettings: () => void;
  onStart?: StartTraining;
}

export function BossButton({ universe, theme, items, counts, hidden, settingsVersion, onSettings, onStart }: BossButtonProps) {
  const { user } = useAuth();
  useRewards();
  const [fight, setFight] = useState<Item[]>();
  if (!onStart || hidden || !counts?.seen || !counts.total) return null;
  const locked = counts.seen / counts.total < BOSS_UNLOCK;
  const won = hasBossWin(user?.id, universe.id, theme.id);
  const open = () => setFight(bossRounds(items.filter(item =>
    item.published !== false && (item.correct.length || item.distractors.length) && (user || item.freeTier))));

  return <>
    <div className={css.place + ' ' + css.above}>
      <button className={css.button + ' ' + css.boss} disabled={locked} onClick={open}>
        {locked ? `Endgegner ab ${BOSS_UNLOCK * 100} % gespielt` : won ? 'Endgegner · besiegt' : 'Endgegner'}
      </button>
    </div>
    {fight && <GameStartScreen key={settingsVersion} name={'Endgegner: ' + theme.name} itemCount={fight.length}
      colorPrimary={theme.colorPrimary} colorAccent={theme.colorAccent} fixedOrder noDuel
      details={<ul className={css.reasons}>
        <li>Runden aus allen Monden dieses Planeten</li>
        <li>Jede richtige Entscheidung trifft den Endgegner</li>
        <li>Mit 80 % richtigen Entscheidungen besiegst du ihn</li>
      </ul>}
      onCancel={() => setFight(undefined)} onOpenSettings={onSettings}
      onConfirm={mode => onStart(universe, fight, mode, 'boss')}/>}
  </>;
}
