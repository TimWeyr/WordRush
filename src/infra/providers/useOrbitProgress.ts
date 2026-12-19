import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/infra/auth/AuthContext';
import { supabase } from '@/infra/supabase/client';
import { jsonLoader } from '@/infra/utils/JSONLoader';
import { guestSnapshot, progressAt, progressWrites, type Snapshot } from '@/logic/orbitProgress';
import type { Item } from '@/types/content.types';

const cache = new Map<string, Snapshot>();
async function guestCatalog(universe: string, signal: AbortSignal) {
  const result = await jsonLoader.loadGalaxyView(universe);
  if (!result.ok) throw new Error(result.error);
  const items: Item[] = [];
  // Reuse cached chapter data. Limit concurrency on direct planet links.
  await Promise.all(result.data.themes.map(async theme => {
    for (const chapter of Object.keys(theme.chapters)) {
      if (signal.aborted) return;
      items.push(...await jsonLoader.loadChapter(universe, theme.id, chapter));
    }
  }));
  return guestSnapshot(items);
}

export function useOrbitProgress(universe?: string, theme?: string, timeline = false, guestItems?: Item[]) {
  const { user, loading } = useAuth();
  const player = user?.id;
  const key = JSON.stringify([player, universe, theme, timeline]);
  const [result, setResult] = useState<{key: string; data?: Snapshot; error?: boolean}>();
  const [revision, retry] = useState(0);
  const local = !player && !timeline ? guestItems : undefined;
  const guestData = useMemo(() => local && guestSnapshot(local), [local]);
  useEffect(() => {
    if (loading || !universe || (!player && !timeline)) return;
    const controller = new AbortController();
    const signal = controller.signal;
    const reload = () => retry(r => r + 1);
    progressWrites.addEventListener('saved', reload);
    const request = async () => {
      if (!player) return guestCatalog(universe, signal);
      const { data, error } = await supabase.rpc('wordrush_progress', {
        p_universe: universe, p_theme: theme ?? null, p_timeline: timeline,
      }).abortSignal(signal);
      if (error || !Array.isArray(data?.rows) || !Array.isArray(data.history)) throw new Error('progress');
      return data as Snapshot;
    };
    void request().then(data => {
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
  }, [loading, universe, theme, player, timeline, key, revision]);
  const current = result?.key === key ? result : undefined;
  const data = loading ? undefined : guestData ?? current?.data ?? cache.get(key);
  const progress = useMemo(() => data && progressAt(data), [data]);
  return { progress, data, player, error: current?.error, retry: () => {
    setResult(undefined);
    retry(r => r + 1);
  } };
}
