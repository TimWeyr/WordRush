// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FlightMotion } from '@/effects/FlightMotion';
import type { HudSnapshot } from './GameSession';
import type { Item, Theme, Universe } from '@/types/content.types';
import type { ItemLearningState } from '@/types/progress.types';
import { LearningStateManager } from '@/logic/LearningStateManager';
import type { ProgressProvider } from '@/infra/providers/ProgressProvider.interface';

const query = vi.hoisted(() => ({
  select: vi.fn().mockReturnThis(),
  eq: vi.fn().mockReturnThis(),
  in: vi.fn().mockReturnThis(),
  order: vi.fn().mockReturnThis(),
  limit: vi.fn().mockReturnThis(),
  abortSignal: vi.fn().mockResolvedValue({ data: [], error: null }),
  insert: vi.fn().mockResolvedValue({ error: null }),
}));

const loops = vi.hoisted(() => ({ count: 0, tick: (_dt: number): void => {} }));

vi.mock('@/core/GameLoop', () => ({
  GameLoop: class {
    constructor(tick: (dt: number) => void) {
      loops.tick = tick;
      loops.count += 1;
    }
    start(): void {}
    stop(): void {}
  },
}));

vi.mock('@/infra/supabase/client', () => ({
  supabase: {
    from: () => query,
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
    vi.clearAllMocks();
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

  it('freezes motion on pause and applies live mode and system preferences without restarting', async () => {
    const motion = vi.spyOn(FlightMotion.prototype, 'update');
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const media = vi.spyOn(window, 'matchMedia').mockReturnValue(preference);
    const session = new GameSession({
      universe: { id: 'uni' } as Universe, theme: { id: 'theme' } as Theme,
      chapterId: 'chapter', mode: 'lernmodus', items: [playedItem('first')],
      learningManager: new LearningStateManager(provider), currentChapterIndex: 0, totalChapters: 1,
    });
    let hud!: HudSnapshot;
    session.subscribe(value => { hud = value; });
    try {
      await session.start(canvas());
      loops.tick(.016);
      const camera = motion.mock.contexts[0] as FlightMotion;
      expect(camera.strength).toBe(.3);
      const distance = camera.distance;
      session.setPaused(true);
      session.setFlightOptions({ ...hud.gameplay!, flightIntensity: { lernmodus: 8, shooter: 1 } });
      loops.tick(.016);
      expect(camera.distance).toBe(distance);
      expect(camera.strength).toBe(.8);
      session.setPaused(false);
      loops.tick(.016);
      expect(camera.distance).toBeGreaterThan(distance);
      Object.defineProperty(preference, 'matches', { value: true, configurable: true });
      preference.dispatchEvent(new Event('change'));
      expect(camera.strength).toBe(0);
      expect(loops.count).toBe(1);
    } finally {
      session.stop();
      motion.mockRestore();
      media.mockRestore();
      await Promise.resolve();
      localStorage.removeItem('wf_ui_settings');
    }
  });

  it.each(['flow', 'slow', 'pause', 'off'])('handles feedback in %s without shooting through the reader', async mode => {
    const { ShooterEngine } = await import('@/logic/ShooterEngine');
    const load = vi.spyOn(ShooterEngine.prototype, 'loadRound');
    const update = vi.spyOn(ShooterEngine.prototype, 'update');
    localStorage.setItem('wf_ui_settings', JSON.stringify({gameplaySettings:{
      feedbackMode: mode, showFeedback: mode !== 'off',
    }}));
    const first = playedItem('first');
    first.correct = [];
    first.distractors = first.distractors.slice(0, 1);
    const session = new GameSession({
      universe: { id: 'uni' } as Universe, theme: { id: 'theme' } as Theme,
      chapterId: 'chapter', mode: 'shooter', items: [first, playedItem('next')],
      learningManager: new LearningStateManager(provider), currentChapterIndex: 0, totalChapters: 1,
    });
    let hud!: HudSnapshot;
    session.subscribe(value => { hud = value; });
    try {
      await session.start(canvas());
      const engine = load.mock.contexts[0] as InstanceType<typeof ShooterEngine>;
      loops.tick(0.016);
      engine.getObjects()[0].position.y = 900;
      loops.tick(0.016);
      expect(hud.pausedByContext).toBe(mode === 'pause');
      expect(Boolean(hud.contextEvent)).toBe(mode !== 'off');
      expect(engine.flightActions[0].feedbackDurationMs).toBe(0);
      expect(hud.track?.legs[0]).toMatchObject({ marks: ['miss'], goal: 50, done: true });
      expect(hud.track?.points).toBe(engine.getSessionScore());
      await new Promise(resolve => setTimeout(resolve, 35));
      if (mode === 'pause') {
        expect(hud.currentItemIndex).toBe(0);
        const fire = vi.spyOn(engine, 'shoot');
        session.shoot();
        expect(fire).not.toHaveBeenCalled();
        session.dismissContext();
      }
      loops.tick(0.1);
      expect(hud.currentItemIndex).toBe(1);
      expect(hud.track?.legs.map(l => l.marks)).toEqual([['miss'], []]);
      const calls = update.mock.calls;
      const speed = calls[calls.length - 1][2];
      if (mode === 'flow') {
        const shoot = vi.spyOn(engine, 'shoot');
        session.setFireHeld(true);
        session.setFireHeld(false);
        expect(shoot).toHaveBeenCalledTimes(1);
      }
      if (mode === 'slow') {
        expect(speed).toBeLessThan(0.5);
        expect(hud.contextEvent?.action?.word).toBe('first-falsch');
        session.expandContext();
        expect(hud.pausedByContext).toBe(true);
        session.dismissContext();
      } else expect(speed).toBe(1);
      for (let i = 0; i < 25; i++) loops.tick(0.1);
      expect(hud.contextEvent).toBeNull();
    } finally {
      session.stop();
      load.mockRestore();
      update.mockRestore();
      localStorage.removeItem('wf_ui_settings');
    }
  });

  it('survives the first frame when only the pause-card switches were saved', async () => {
    const { ShooterEngine } = await import('@/logic/ShooterEngine');
    const spy = vi.spyOn(ShooterEngine.prototype, 'loadRound');
    localStorage.setItem('wf_ui_settings', JSON.stringify({gameplaySettings:{showFeedback:false}}));
    const session = new GameSession({
      universe: { id: 'psychiatrie' } as Universe, theme: { id: 'suizid' } as Theme,
      chapterId: 'psy_suizidallg', mode: 'shooter', items: [playedItem('first')],
      learningManager: new LearningStateManager(provider), currentChapterIndex: 0, totalChapters: 1,
    });
    const ended: boolean[] = [];
    session.subscribe(hud => ended.push(hud.gameOver));
    try {
      await session.start(canvas());
      const engine = spy.mock.contexts[0] as InstanceType<typeof ShooterEngine>;
      engine.update(0.016, null);
      expect(ended).not.toContain(true);
      expect(engine.getShip().health).toBe(10);
      expect(cents(engine.getSpawnSchedule())).toEqual([0, 0.4, 0.8, 1.2]);
      expect(engine.getObjects()).toHaveLength(1);
      expect(Number.isFinite(engine.getObjects()[0].position.y)).toBe(true);
    } finally {
      session.stop();
      spy.mockRestore();
      localStorage.removeItem('wf_ui_settings');
    }
  });

  it('uses the account’s game events for the first capped round before the loop starts', async () => {
    const { ShooterEngine } = await import('@/logic/ShooterEngine');
    const round = playedItem('adaptive');
    round.roundUuid = 'adaptive';
    round.correct = Array.from({ length: 10 }, (_, index) => ({
      ...round.correct[0], uuid: 'item-' + index, entry: { type: 'text', word: 'C' + index },
    }));
    query.abortSignal.mockResolvedValueOnce({
      data: round.correct.slice(0, 5).map(answer => ({
        round_uuid: round.roundUuid, item_uuid: answer.uuid, word: answer.entry.word,
        event_type: 'correct_collected', object_type: 'correct', game_mode: 'shooter',
        timestamp: new Date().toISOString(),
      })),
      error: null,
    });
    const spy = vi.spyOn(ShooterEngine.prototype, 'loadRound');
    const session = new GameSession({
      universe: { id: 'uni' } as Universe, theme: { id: 'theme' } as Theme,
      chapterId: 'chapter', mode: 'shooter', userId: 'p1', items: [round, playedItem('small')],
      learningManager: new LearningStateManager(provider), currentChapterIndex: 0, totalChapters: 1,
    });
    try {
      await session.start(canvas());
      expect(query.eq).toHaveBeenCalledWith('user_id', 'p1');
      expect(query.in).toHaveBeenCalledWith('round_uuid', ['adaptive']);
      expect(query.select).toHaveBeenCalledTimes(1);
      const played = (spy.mock.contexts[0] as InstanceType<typeof ShooterEngine>).getSpawnSchedule().map(obj => obj.word);
      expect(played.filter(word => word.startsWith('C')).sort()).toEqual(['C5', 'C6', 'C7', 'C8', 'C9']);
    } finally {
      session.stop();
      spy.mockRestore();
    }
  });

  it('keeps guest and account replays separate without querying anonymous rows', async () => {
    const { AnswerHistory } = await import('@/infra/providers/AnswerHistory');
    const guest = new AnswerHistory();
    const round = { ...playedItem('source'), roundUuid: 'source' };
    const seen = {
      round_uuid: 'source', item_uuid: 'abc', object_type: 'correct', word: 'antwort',
      event_type: 'correct_shot', game_mode: 'shooter', timestamp: new Date().toISOString(),
    };
    guest.record(seen);
    await guest.prepare([round], 1, 1);
    expect(new AnswerHistory().forRound('source')).toEqual([seen]);
    expect(guest.forRound('other')).toEqual([]);
    const loggedIn = new AnswerHistory('p2');
    expect(loggedIn.forRound('source')).toEqual([]);
    loggedIn.record(seen);
    expect(new AnswerHistory('p3').forRound('source')).toEqual([]);
    await loggedIn.prepare([round], 5, 5);
    expect(query.select).not.toHaveBeenCalled();
  });

  it('starts on time with a stalled read and ignores responses after stop', async () => {
    const { AnswerHistory } = await import('@/infra/providers/AnswerHistory');
    const history = new AnswerHistory('stalled');
    const round = { ...playedItem('slow'), roundUuid: 'slow' };
    vi.useFakeTimers();
    try {
      let finish: (value: unknown) => void = () => undefined;
      query.abortSignal.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
      const ready = history.prepare([round], 1, 1);
      await vi.advanceTimersByTimeAsync(700);
      await ready;
      history.stop();
      expect(query.abortSignal.mock.calls[0][0].aborted).toBe(true);
      finish({ data: [{ round_uuid: 'slow' }], error: null });
      await Promise.resolve();
      expect(history.forRound('slow')).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps the game playable after a failed history request', async () => {
    const { AnswerHistory } = await import('@/infra/providers/AnswerHistory');
    const history = new AnswerHistory('offline');
    query.abortSignal.mockRejectedValueOnce(new Error('offline'));
    await history.prepare([{ ...playedItem('offline'), roundUuid: 'offline' }], 1, 1);
    expect(history.forRound('offline')).toEqual([]);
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
