// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { HudSnapshot } from './GameSession';
import type { Item, Theme, Universe } from '@/types/content.types';
import { LearningStateManager } from '@/logic/LearningStateManager';

const insert = vi.hoisted(() => vi.fn().mockResolvedValue({ error: null }));
const loop = vi.hoisted(() => ({ tick: (_dt: number): void => {} }));

vi.mock('@/core/GameLoop', () => ({ GameLoop: class {
  constructor(tick: (dt: number) => void) { loop.tick = tick; }
  start(): void {}
  stop(): void {}
} }));
vi.mock('@/infra/supabase/client', () => ({ supabase: { from: () => ({ insert }) } }));
vi.mock('@/infra/utils/SessionManager', () => ({ sessionManager: { getSessionId: () => 'test-session' } }));

const { DuelSession } = await import('./DuelSession');

const answer = (word: string) => ({
  uuid: word, entry: { word, type: 'text' }, spawnPosition: 0.5, spawnSpread: 0, speed: 1, points: 100,
  pattern: 'linear_inward', damage: 1, redirect: '', context: '', visual: {},
});
const items: Item[] = ['a', 'b'].map(id => ({
  id, roundUuid: id, theme: 't', chapter: 'c', level: 1, base: { word: id, type: 'text', visual: {} },
  correct: [answer('richtig ' + id)], distractors: [answer('falsch ' + id)],
  meta: { difficultyScaling: { speedMultiplierPerReplay: 1, colorContrastFade: false } },
}));
const look = { name: '', description: '', colorPrimary: '#112233', colorAccent: '#445566', backgroundGradient: ['#112233'],
  icon: '', available: true, language: 'de', meta: { author: '', version: '', created: '' } };

async function open(duelTarget?: 'wrong') {
  if (duelTarget) localStorage.setItem('wf_ui_settings', JSON.stringify({ gameplaySettings: { preset: 'medium', duelTarget } }));
  const canvas = document.createElement('canvas');
  canvas.getBoundingClientRect = () => ({ width: 390, height: 844, left: 0, top: 0, right: 390, bottom: 844, x: 0, y: 0, toJSON: () => ({}) });
  vi.spyOn(canvas, 'getContext').mockReturnValue(new Proxy({}, { get: () => () => undefined, set: () => true }) as unknown as CanvasRenderingContext2D);
  const learningManager = new LearningStateManager({
    async getProgress() { throw new Error('unused'); }, async saveProgress() { throw new Error('unused'); },
    async getLearningState() { return {}; }, async saveLearningState() {},
    async getChapterProgress() { return null; }, async updateChapterProgress() {},
  });
  const session = new DuelSession({
    universe: { ...look, id: 'u', themes: ['t'] } as Universe, theme: { ...look, id: 't', chapters: {} } as Theme,
    chapterId: 'c', mode: 'duell', items, learningManager, currentChapterIndex: 0, totalChapters: 1,
  });
  let hud!: HudSnapshot;
  session.subscribe(next => { hud = next; });
  await session.start(canvas);
  return { session, hud: () => hud, run: (seconds: number) => { for (let t = 0; t < seconds; t += 0.05) loop.tick(0.05); } };
}

describe('DuelSession', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://example.test');
    insert.mockClear();
    localStorage.clear();
    vi.spyOn(Math, 'random').mockImplementation(() => 0.99);
  });

  it.each([
    [undefined, [['correct_collected', 'duell'], ['distractor_hit_ship', 'shooter']]],
    ['wrong' as const, [['correct_shot', 'shooter'], ['distractor_shot', 'duell']]],
  ])('plays to the end and stores hits as played, mistakes in full (%s)', async (target, expected) => {
    const game = await open(target);
    // The first key only closes the announcement.
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
    expect(game.hud().track?.legs[0].marks).toEqual([]);
    // The order of the two words is the same for every round here. Find the wrong one by its result.
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
    game.run(2);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    game.run(3);
    expect(game.hud()).toMatchObject({ chapterComplete: true, gameOver: false, finalScore: 0 });
    game.session.stop();
    const stored = () => insert.mock.calls.flatMap(([batch]) => batch as Record<string, unknown>[]);
    await vi.waitFor(() => expect(stored()).toHaveLength(2));
    expect(stored().map(row => [row.event_type, row.game_mode]).sort()).toEqual(expected);
  });

  it('waits for the announcement before the first round falls', async () => {
    const game = await open();
    game.run(1.5);
    expect(game.hud().health).toBe(10);
    game.run(9);
    expect(game.hud().health).toBeLessThan(10);
    game.session.stop();
  });

  it('ignores decisions while paused', async () => {
    const game = await open();
    game.session.setPaused(true);
    game.session.choose(0);
    game.run(20);
    expect(game.hud()).toMatchObject({ score: 0, health: 10, currentItemIndex: 0 });
    game.session.stop();
  });
});
