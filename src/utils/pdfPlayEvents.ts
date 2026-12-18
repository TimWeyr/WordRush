import { supabase } from '@/infra/supabase/client';
import type { PlayEventRow } from './pdfPlayStats';

interface GameEventRecord {
  item_id: string | null;
  chapter_id: string | null;
  theme_id: string | null;
  word: string | null;
  event_type: string | null;
  reaction_time: number | null;
  timestamp: string | null;
}

const PAGE_SIZE = 1000;
const ROW_CAP = 8000;

export async function loadPlayEvents(scope: {
  universeId: string;
  themeId?: string;
  chapterId?: string;
}): Promise<PlayEventRow[]> {
  const { data: { session } } = await supabase.auth.getSession();
  const userId = session?.user?.id;
  if (!userId) return [];

  const rows: PlayEventRow[] = [];
  for (let from = 0; from < ROW_CAP; from += PAGE_SIZE) {
    let query = supabase
      .from('game_events')
      .select('item_id, chapter_id, theme_id, word, event_type, reaction_time, timestamp')
      .eq('user_id', userId)
      .eq('universe_id', scope.universeId);
    if (scope.themeId) query = query.eq('theme_id', scope.themeId);
    if (scope.chapterId) query = query.eq('chapter_id', scope.chapterId);
    const { data, error } = await query
      .order('timestamp', { ascending: false })
      .range(from, from + PAGE_SIZE - 1)
      .returns<GameEventRecord[]>();
    if (error || !data) {
      if (error) console.warn('Spielzüge für das PDF konnten nicht geladen werden:', error.message);
      break;
    }
    for (const row of data) {
      rows.push({
        itemId: row.item_id ?? '',
        chapterId: row.chapter_id ?? '',
        themeId: row.theme_id ?? '',
        word: row.word ?? '',
        eventType: row.event_type ?? '',
        reactionTime: typeof row.reaction_time === 'number' ? row.reaction_time : null,
        timestamp: row.timestamp ?? '',
      });
    }
    if (data.length < PAGE_SIZE) break;
  }
  rows.reverse();
  return rows;
}
