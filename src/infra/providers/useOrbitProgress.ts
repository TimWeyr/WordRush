import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/infra/auth/AuthContext';
import { supabase } from '@/infra/supabase/client';
import { jsonLoader } from '@/infra/utils/JSONLoader';
import { guestSnapshot, progressAt, progressWrites, type Snapshot } from '@/logic/orbitProgress';
import type { Item } from '@/types/content.types';

const cache = new Map<string, Snapshot>();

export async function loadSnapshot({ universe, theme, player, timeline, signal }: {
  universe: string; theme?: string; player?: string; timeline: boolean; signal?: AbortSignal;
}): Promise<Snapshot> {
  if (!player) return guestSnapshot(await jsonLoader.loadFreeRounds(universe));
  const query = supabase.rpc('wordrush_progress', {
    p_universe: universe, p_theme: theme ?? null, p_timeline: timeline,
  });
  const { data, error } = await (signal ? query.abortSignal(signal) : query);
  if (error || !Array.isArray(data?.rows) || !Array.isArray(data.history)) throw new Error('progress');
  return data as Snapshot;
}

export function useOrbitProgress(universe?: string, theme?: string, timeline = false, guestItems?: Item[]) {
  const { user, loading } = useAuth();
  const player = user?.id;
  const key = JSON.stringify([player, universe, theme, timeline]);
  const [result, setResult] = useState<{key: string; data?: Snapshot; error?: boolean}>();
  const [revision, retry] = useState(0);
  const local = !player && !timeline ? guestItems : undefined;
  const hasLocal = !!local;
  const guestData = useMemo(() => local && guestSnapshot(local), [local]);
  useEffect(() => {
    if (loading || !universe || hasLocal) return;
    const controller = new AbortController();
    const signal = controller.signal;
    const reload = () => retry(r => r + 1);
    progressWrites.addEventListener('saved', reload);
    void loadSnapshot({ universe, theme, player, timeline, signal }).then(data => {
      if (signal.aborted) return;
      if (player && !timeline) {
        if (cache.size >= 24) cache.delete(cache.keys().next().value!);
        cache.set(key, data);
      }
      setResult({key, data});
    }).catch(() => {
      if (!signal.aborted) setResult({key, error: true});
    });
    return () => {
      controller.abort();
      progressWrites.removeEventListener('saved', reload);
    };
  }, [loading, universe, theme, player, timeline, hasLocal, key, revision]);
  const current = result?.key === key ? result : undefined;
  const data = loading ? undefined : guestData ?? current?.data ?? cache.get(key);
  const progress = useMemo(() => data && progressAt(data), [data]);
  return { progress, data, player, error: current?.error, retry: () => {
    setResult(undefined);
    retry(r => r + 1);
  } };
}
