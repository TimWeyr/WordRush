import { useEffect } from 'react';
import { supabase } from '@/infra/supabase/client';
import { addWins, winsOf } from './bossWins';
import { addDays, daysOf } from './dailyMissions';
import { savedLoadout, storeLoadout } from './hangar';

type Reward = { kind: 'daily' | 'boss'; key: string };
const idOf = ({ kind, key }: Reward) => kind + ':' + key;
const time = (value?: string) => value ? Date.parse(value) || 0 : 0;

/**
 * This device and the account end up with the same rewards. Both only ever gain
 * days and wins, so two devices never undo each other. The newer hangar choice counts.
 */
async function sync(player: string): Promise<void> {
  const [rewards, loadout] = await Promise.all([
    supabase.from('wordrush_rewards').select('kind,key').eq('user_id', player),
    supabase.from('wordrush_loadouts').select('ship,laser,chosen_at').eq('user_id', player).maybeSingle(),
  ]);
  if (rewards.error) throw rewards.error;
  if (loadout.error) throw loadout.error;

  const remote = (rewards.data ?? []) as Reward[];
  addDays(player, remote.filter(reward => reward.kind === 'daily').map(reward => reward.key));
  addWins(player, remote.filter(reward => reward.kind === 'boss').flatMap(({ key }) => {
    const cut = key.indexOf('/');
    return cut > 0 ? [[key.slice(0, cut), key.slice(cut + 1)] as const] : [];
  }));

  const known = new Set(remote.map(idOf));
  const missing = [
    ...daysOf(player).map((key): Reward => ({ kind: 'daily', key })),
    ...winsOf(player).map((win): Reward => ({ kind: 'boss', key: win.join('/') })),
  ].filter(reward => !known.has(idOf(reward)));
  if (missing.length) {
    const { error } = await supabase.from('wordrush_rewards')
      .upsert(missing.map(reward => ({ user_id: player, ...reward })), { onConflict: 'user_id,kind,key', ignoreDuplicates: true });
    if (error) throw error;
  }

  const local = savedLoadout(player);
  if (loadout.data && time(loadout.data.chosen_at) > time(local?.at)) {
    storeLoadout(player, {
      ship: loadout.data.ship ?? undefined, laser: loadout.data.laser ?? undefined, at: loadout.data.chosen_at,
    });
  } else if (local?.at && time(local.at) > time(loadout.data?.chosen_at)) {
    const { error } = await supabase.from('wordrush_loadouts')
      .upsert({ user_id: player, ship: local.ship ?? null, laser: local.laser ?? null, chosen_at: local.at });
    if (error) throw error;
  }
}

const running = new Map<string, Promise<void>>();
const again = new Set<string>();

/** Runs one at a time per player. A reward earned meanwhile starts one more round. */
export function syncRewards(player?: string): Promise<void> {
  if (!player) return Promise.resolve();
  const current = running.get(player);
  if (current) {
    again.add(player);
    return current;
  }
  const run = (async () => {
    await null; // registered as running before the first request goes out
    try {
      do {
        again.delete(player);
        await sync(player);
      } while (again.has(player));
    } catch (error) {
      // Everything stays on this device and goes up with the next attempt.
      console.warn('Rewards stay on this device for now:', error);
    } finally {
      running.delete(player);
      again.delete(player);
    }
  })();
  running.set(player, run);
  return run;
}

/** Brings the account's rewards to this device after sign-in and when the network returns. */
export function useRewardSync(player?: string): void {
  useEffect(() => {
    if (!player) return;
    const start = () => { void syncRewards(player); };
    start();
    window.addEventListener('online', start);
    return () => window.removeEventListener('online', start);
  }, [player]);
}
