import { expect, it, vi } from 'vitest';
import type { Item } from '@/types/content.types';

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), loadChapters: vi.fn() }));
vi.mock('@/infra/supabase/client', () => ({ supabase: { rpc: mocks.rpc } }));
vi.mock('@/infra/auth/AuthContext', () => ({ useAuth: () => ({}) }));
vi.mock('@/infra/utils/JSONLoader', () => ({ jsonLoader: { loadChapters: mocks.loadChapters } }));
import { prepareTraining } from './trainingMission';

const round = (word: string, chapter: string, redirect = '') => ({
  id: word, roundUuid: 'u-' + word, theme: 'p', chapter, base: { word }, correct: [{ uuid: word + '-c' }],
  distractors: [{ uuid: word + '-d', redirect }],
}) as unknown as Item;

it('needs one progress query and one bundle, plus one for the mixed-up word', async () => {
  mocks.rpc.mockResolvedValue({ data: {
    today: '', rows: [['p', 'm1', 'u-pero', 1, 2, 1, 0, 1, 'pero', 'pero', true],
      ['p', 'm2', 'u-perro', 1, 2, 0, 0, 0, 'perro', 'perro', true]],
    history: [['u-pero', 'pero-d', 0, 3]],
  } });
  const chapters: Record<string, Item[]> = { m1: [round('pero', 'm1', 'perro')], m2: [round('perro', 'm2')] };
  mocks.loadChapters.mockImplementation(async (_u: string, refs: { chapterId: string }[]) => refs.flatMap(r => chapters[r.chapterId]));
  const mission = await prepareTraining('spanisch', 'player');
  expect(mission).toMatchObject({ mistakes: 1, partners: 1, refresh: 0 });
  expect(mission.items.map(i => i.id)).toEqual(['pero', 'perro']);
  expect(mocks.rpc).toHaveBeenCalledTimes(1);
  expect(mocks.loadChapters).toHaveBeenCalledTimes(2);
});
