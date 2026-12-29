import { beforeEach, expect, it, vi } from 'vitest';

const fetchMock = vi.fn();
vi.mock('@/infra/supabase/client', async () => {
  const { createClient } = await import('@supabase/supabase-js');
  return { supabase: createClient('http://db.test', 'key', { global: { fetch: (...args: unknown[]) => fetchMock(...args) } }) };
});
const { supabaseLoader } = await import('@/infra/utils/SupabaseLoader');

const chapters = Array.from({ length: 7 }, (_, i) => ({ id: 'c' + i, uuid: 'u' + i }));
const answer = (rows: unknown) => new Response(JSON.stringify(rows), { status: 200 });
const urls = () => fetchMock.mock.calls.map(([url]) => new URL(String(url)).searchParams);

beforeEach(() => fetchMock.mockReset());

it('filters rounds directly by chapter, so the database never reads unrelated rounds', async () => {
  fetchMock.mockImplementation(async () => answer([]));
  await supabaseLoader.loadRoundsWithItems(chapters);
  expect(urls().map(q => q.get('chapter_uuid'))).toEqual(['in.(u0,u1,u2,u3,u4)', 'in.(u5,u6)']);
  for (const query of urls()) expect(query.get('select')).not.toContain('chapters');
});

it('continues after a full page, names the chapter and sorts by level and id', async () => {
  const row = (n: number) => ({ uuid: 'r' + n, id: 'r' + n, level: 2, chapter_uuid: 'u1', items: [] });
  fetchMock.mockResolvedValueOnce(answer(Array.from({ length: 500 }, (_, i) => row(i))))
    .mockResolvedValueOnce(answer([{ ...row(500), level: 1 }]));
  const rounds = await supabaseLoader.loadRoundsWithItems(chapters.slice(0, 2));
  expect(urls()[1].get('uuid')).toBe('gt.r499');
  expect(rounds).toHaveLength(501);
  expect(rounds.slice(0, 3).map(round => round.id)).toEqual(['r500', 'r0', 'r1']);
  expect(rounds[0].chapters.id).toBe('c1');
});

it('stops at the first failing request', async () => {
  fetchMock.mockImplementation(async () => new Response('{"message":"timeout"}', { status: 500 }));
  await expect(supabaseLoader.loadRoundsWithItems(chapters)).rejects.toThrow('timeout');
  expect(fetchMock).toHaveBeenCalledTimes(1);
});
