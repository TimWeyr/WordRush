// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Item, Theme, Universe } from '@/types/content.types';
import type { ItemLearningState } from '@/types/progress.types';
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

  it('plays an even psychiatrie wave first and a double wave on the next round', async () => {
    const { ShooterEngine } = await import('@/logic/ShooterEngine');
    const original = ShooterEngine.prototype.loadRound;
    let waveEngine: InstanceType<typeof ShooterEngine> | undefined;
    const remember = (engine: InstanceType<typeof ShooterEngine>) => {
      waveEngine = engine;
    };
    const spy = vi.spyOn(ShooterEngine.prototype, 'loadRound').mockImplementation(function (
      this: InstanceType<typeof ShooterEngine>,
      nextItem: Item,
      state: ItemLearningState,
      isLast = false,
      roundIndex = 0,
    ) {
      remember(this);
      return original.call(this, nextItem, state, isLast, roundIndex);
    });
    const session = new GameSession({
      universe: { id: 'psychiatrie', name: 'Psychiatrie', backgroundGradient: ['#000', '#111'] } as Universe,
      theme: {
        id: 'f10',
        name: 'F10',
        colorPrimary: '#123',
        colorAccent: '#456',
        backgroundGradient: ['#000', '#111'],
        chapters: {},
      } as Theme,
      chapterId: 'F10_Alkohol',
      mode: 'shooter',
      items: [playedItem('eins'), playedItem('zwei')],
      learningManager: new LearningStateManager(provider),
      currentChapterIndex: 0,
      totalChapters: 1,
    });
    await session.start(canvas());
    if (!waveEngine) throw new Error('engine missing');
    expect(spy.mock.calls[0]?.[3]).toBe(0);
    expect(cents(waveEngine.getSpawnSchedule())).toEqual([0, 0.4, 0.8, 1.2]);

    clearRound(waveEngine);
    await new Promise(resolve => setTimeout(resolve, 40));

    expect(spy.mock.calls[1]?.[3]).toBe(1);
    expect(cents(waveEngine.getSpawnSchedule())).toEqual([0, 0.28, 0.8, 1.2]);
    session.stop();
    spy.mockRestore();
  });
});

function playedItem(id: string): Item {
  const visual = {};
  const correct = (word: string) => ({
    entry: { word, type: 'text' },
    spawnPosition: 0.5,
    spawnSpread: 0,
    speed: 1,
    points: 100,
    pattern: 'linear',
    context: '',
    visual,
  });
  const distractor = (word: string) => ({
    entry: { word, type: 'text' },
    spawnPosition: 0.5,
    spawnSpread: 0,
    speed: 1,
    points: 50,
    damage: 1,
    redirect: 'nein',
    context: '',
    visual,
  });
  return {
    ...item,
    id,
    correct: [correct(`${id}-lösung`), correct(`${id}-zweite`)],
    distractors: [distractor(`${id}-falsch`), distractor(`${id}-andere`)],
  };
}

function cents(schedule: readonly { spawnTime: number }[]): number[] {
  return schedule.map(entry => Math.round(entry.spawnTime * 100) / 100);
}

function clearRound(engine: {
  getObjects: () => { active: boolean; position: { x: number; y: number } }[];
  getShip: () => { position: { x: number; y: number } };
  update: (deltaTime: number, mousePos: null) => void;
}) {
  for (let step = 0; step < 30; step += 1) {
    const pending = engine.getObjects().filter(obj => obj.active);
    if (pending.length === 0) {
      engine.update(0.5, null);
      continue;
    }
    const ship = engine.getShip();
    for (const obj of pending) {
      obj.position.x = ship.position.x;
      obj.position.y = ship.position.y;
    }
    engine.update(0.016, null);
  }
}
