// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Item, Theme, Universe } from '@/types/content.types';
import { LearningStateManager } from '@/logic/LearningStateManager';
import type { ProgressProvider } from '@/infra/providers/ProgressProvider.interface';

const loops = vi.hoisted(() => ({ count: 0 }));

vi.mock('@/core/GameLoop', () => ({
  GameLoop: class {
    constructor() {
      loops.count += 1;
    }
    start(): void {}
    stop(): void {}
  },
}));

vi.mock('@/infra/supabase/client', () => ({
  supabase: {
    from: () => ({ insert: async () => ({ error: null }) }),
    auth: { getSession: async () => ({ data: { session: null } }) },
  },
}));

vi.mock('@/infra/utils/SessionManager', () => ({
  sessionManager: { getSessionId: () => 'test-session' },
}));

const { GameSession } = await import('@/logic/GameSession');

const provider: ProgressProvider = {
  async getProgress() { throw new Error('unused'); },
  async saveProgress() { throw new Error('unused'); },
  async getLearningState() { return {}; },
  async saveLearningState() {},
  async getChapterProgress() { return null; },
  async updateChapterProgress() {},
};

function canvas(): HTMLCanvasElement {
  const element = document.createElement('canvas');
  element.width = 800;
  element.height = 600;
  element.getBoundingClientRect = () => ({
    width: 800,
    height: 600,
    left: 0,
    top: 0,
    right: 800,
    bottom: 600,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  });
  const context = new Proxy({}, {
    get: () => () => undefined,
    set: () => true,
  });
  vi.spyOn(element, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D);
  return element;
}

const item: Item = {
  id: 'round',
  theme: 'theme',
  chapter: 'chapter',
  level: 1,
  base: { type: 'text', word: 'basis', visual: {} },
  correct: [],
  distractors: [],
  meta: { difficultyScaling: { speedMultiplierPerReplay: 1, colorContrastFade: false } },
};

describe('GameSession', () => {
  beforeEach(() => {
    loops.count = 0;
    vi.stubGlobal('Image', class {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_path: string) {
        this.onerror?.();
      }
    });
  });

  it('builds one loop for a play, including a second start call', async () => {
    const session = new GameSession({
      universe: { id: 'uni', name: 'Uni', backgroundGradient: ['#000', '#111'] } as Universe,
      theme: {
        id: 'theme',
        name: 'Theme',
        colorPrimary: '#123',
        colorAccent: '#456',
        backgroundGradient: ['#000', '#111'],
        chapters: {},
      } as Theme,
      chapterId: 'chapter',
      mode: 'shooter',
      items: [item],
      learningManager: new LearningStateManager(provider),
      currentChapterIndex: 0,
      totalChapters: 1,
    });
    const scores: number[] = [];
    session.subscribe(snapshot => scores.push(snapshot.score));
    await session.start(canvas());
    await session.start(canvas());
    expect(loops.count).toBe(1);
    expect(scores[0]).toBe(0);
    session.stop();
  });
});
