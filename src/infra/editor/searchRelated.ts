import { supabase } from '@/infra/supabase/client';

export interface RelatedHit {
  id: string;
  word: string;
  level: number;
}

export interface ChapterOption {
  id: string;
  title: string;
  uuid: string;
}

interface RoundEmbed {
  id: string;
  level: number | null;
}

function likeNeedle(query: string): string {
  return query.replace(/[%_,.()]/g, '').trim();
}

export async function listChaptersForTheme(themeId: string): Promise<ChapterOption[]> {
  const { data: theme, error } = await supabase
    .from('themes')
    .select('uuid')
    .eq('id', themeId)
    .maybeSingle();
  if (error || !theme?.uuid) return [];

  const { data, error: chapterError } = await supabase
    .from('chapters')
    .select('uuid, id, title')
    .eq('themes_uuid', theme.uuid)
    .order('id');
  if (chapterError || !data) return [];

  const options: ChapterOption[] = [];
  for (const row of data) {
    if (!row.id) continue;
    options.push({ id: row.id, title: row.title || row.id, uuid: row.uuid });
  }
  return options;
}

export async function loadTagSuggestions(chapterIds: readonly string[]): Promise<string[]> {
  if (chapterIds.length === 0) return [];
  const { data, error } = await supabase
    .from('chapters')
    .select('rounds(meta_tags)')
    .in('id', chapterIds);
  if (error || !data) return [];

  const tags = new Set<string>();
  for (const chapter of data) {
    const rounds = chapter.rounds as { meta_tags: string[] | null }[] | { meta_tags: string[] | null } | null;
    const list = Array.isArray(rounds) ? rounds : rounds ? [rounds] : [];
    for (const round of list) {
      for (const tag of round.meta_tags ?? []) {
        const trimmed = tag.trim();
        if (trimmed) tags.add(trimmed);
      }
    }
  }
  return [...tags].sort((a, b) => a.localeCompare(b));
}

export async function searchRelatedRounds(args: {
  query: string;
  chapterId?: string;
  themeId?: string;
  excludeId?: string;
  limit?: number;
}): Promise<RelatedHit[]> {
  const limit = args.limit ?? 20;
  let chapterUuids: string[] | undefined;

  if (args.chapterId) {
    const { data, error } = await supabase
      .from('chapters')
      .select('uuid')
      .eq('id', args.chapterId)
      .maybeSingle();
    if (error || !data?.uuid) return [];
    chapterUuids = [data.uuid];
  } else if (args.themeId) {
    const chapters = await listChaptersForTheme(args.themeId);
    chapterUuids = chapters.map(chapter => chapter.uuid);
    if (chapterUuids.length === 0) return [];
  }

  let request = supabase
    .from('items')
    .select('word, round_id, rounds!inner(id, level, chapter_uuid)')
    .eq('object_type', 'base')
    .limit(limit);

  if (chapterUuids) request = request.in('rounds.chapter_uuid', chapterUuids);

  const needle = likeNeedle(args.query);
  if (needle.length > 0) {
    request = request.or(`word.ilike.%${needle}%,round_id.ilike.%${needle}%`);
  }

  const { data, error } = await request;
  if (error || !data) return [];

  const hits: RelatedHit[] = [];
  for (const row of data) {
    const embedded = row.rounds as RoundEmbed | RoundEmbed[] | null;
    const round = Array.isArray(embedded) ? embedded[0] : embedded;
    if (!round?.id || round.id === args.excludeId) continue;
    hits.push({
      id: round.id,
      word: row.word || '',
      level: round.level ?? 1,
    });
  }
  return hits;
}
