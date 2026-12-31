// @vitest-environment happy-dom
import { Laser } from '@/entities/Laser';
import { wordSpeed } from '@/logic/flightPlan';
import { PRAISE } from '@/effects/Praise';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Item, CorrectEntry, DistractorEntry } from '@/types/content.types';
import type { ItemLearningState } from '@/types/progress.types';
import type { ShooterConfig } from '@/logic/ShooterEngine';
import { CorrectObject } from '@/entities/CorrectObject';
import { DistractorObject } from '@/entities/DistractorObject';

const insert = vi.hoisted(() => vi.fn().mockResolvedValue({ error: null }));
vi.mock('@/infra/supabase/client', () => ({
  supabase: {
    from: () => ({
      insert,
    }),
    auth: {
      getSession: async () => ({ data: { session: null } }),
    },
  },
}));

vi.mock('@/infra/utils/SessionManager', () => ({
  sessionManager: {
    getSessionId: () => 'test-session',
  },
}));

const { ShooterEngine } = await import('@/logic/ShooterEngine');

function learning(speed = 1): ItemLearningState {
  return {
    attempts: 0,
    correctCollects: 0,
    correctLaserHits: 0,
    distractorKills: 0,
    distractorCollisions: 0,
    trained: false,
    colorCoded: false,
    bestScore: 0,
    totalScore: 0,
    difficultyScaling: {
      currentSpeedMultiplier: speed,
      replays: 0,
      colorContrast: 1,
    },
  };
}

function correct(word: string, points = 100): CorrectEntry {
  return {
    entry: { word, type: 'text' },
    spawnPosition: 0.5,
    spawnSpread: 0,
    speed: 1,
    points,
    pattern: 'linear_inward',
    context: '',
    visual: { collisionRadius: 10 },
  };
}

function distractor(word: string): DistractorEntry {
  return {
    entry: { word, type: 'text' },
    spawnPosition: 0.5,
    spawnSpread: 0,
    speed: 1,
    points: 50,
    damage: 1,
    redirect: 'nein',
    context: '',
    visual: { collisionRadius: 10 },
  };
}

function roundItem(id: string, corrects: CorrectEntry[], distractors: DistractorEntry[] = []): Item {
  return {
    id,
    theme: 'theme',
    chapter: 'chapter',
    level: 1,
    base: { type: 'text', word: 'basis', visual: {} },
    correct: corrects,
    distractors,
    meta: { difficultyScaling: { speedMultiplierPerReplay: 1.1, colorContrastFade: false } },
  };
}

function config(shotCooldown = 0): ShooterConfig {
  return {
    screenWidth: 800,
    screenHeight: 600,
    baseSpeed: 100,
    shipConfig: {
      health: 5,
      maxHealth: 5,
      radius: 30,
      smoothFactor: 1,
      maxSpeed: 0,
      shotCooldown,
    },
    laserSpeed: 600,
    laserColor: '#ffffff',
    objectsPerSecond: 0,
    isZenMode: true,
    maxCorrect: 10,
    maxDistractors: 10,
  };
}

function engine(mode: 'shooter' | 'lernmodus' = 'shooter', shotCooldown = 0) {
  return new ShooterEngine(config(shotCooldown), mode);
}

function collectAll(game: InstanceType<typeof ShooterEngine>, reaction: 'none' | 'full') {
  for (let step = 0; step < 30; step += 1) {
    const pending = game.getObjects().filter((obj) => obj.active);
    if (pending.length === 0) {
      game.update(0.35, null);
      continue;
    }
    const ship = game.getShip();
    for (const obj of pending) {
      obj.age = reaction === 'none' ? 5 : 0;
      obj.position.x = ship.position.x;
      obj.position.y = ship.position.y;
    }
    game.update(0.016, null);
  }
}

describe('ShooterEngine rules', () => {
  beforeEach(() => {
    vi.stubGlobal('Image', class {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_path: string) {
        this.onerror?.();
      }
    });
  });

  it.each(['shooter', 'lernmodus'] as const)('never derives the pace from the answer or its stored profile in %s', mode => {
    const game = new ShooterEngine({
      ...config(), universeId: 'spanisch', objectsPerSecond: 4, isZenMode: false,
      objectSpeedMultiplier: 1.5,
    }, mode);
    game.loadRound(roundItem('cama',
      [{ ...correct('Bett'), speed: 0.9, spawnPosition: 0.52 }],
      [{ ...distractor('Brett'), speed: 1.2, behavior: 'seek_center', spawnPosition: 0.39 }],
    ), learning());
    for (let frame = 0; frame < 60; frame++) game.update(1 / 60, null);
    expect(game.getObjects()).toHaveLength(2);
    for (const obj of game.getObjects()) {
      expect(obj.velocity.x).toBe(0);
      expect(obj.velocity.y).toBeCloseTo(150 * wordSpeed(obj.word), 5);
    }
  });

  it('logs the answer level and keeps new decisions during a pending event upload', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://test.invalid');
    insert.mockClear();
    let finish: (value: unknown) => void = () => undefined;
    insert.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const history = { record: vi.fn(), forRound: vi.fn(() => []) };
    const game = new ShooterEngine({ ...config(), history }, 'shooter');
    const round = {
      ...roundItem('test', [{ ...correct('test'), uuid: 'first', level: 5 }]),
      roundUuid: 'one',
    };
    try {
      game.loadRound(round, learning());
      collectAll(game, 'none');
      expect(history.record).toHaveBeenCalledWith(expect.objectContaining({
        item_uuid: 'first', round_uuid: 'one', event_type: 'correct_collected',
      }));
      expect(insert.mock.calls[0][0][0]).toMatchObject({ item_uuid: 'first', item_level: 5 });
      game.loadRound({ ...round, roundUuid: 'two' }, learning());
      collectAll(game, 'none');
      expect(insert).toHaveBeenCalledTimes(1);
      finish({ error: null });
      await vi.waitFor(() => expect(insert).toHaveBeenCalledTimes(2));
      expect(insert.mock.calls[1][0]).toEqual([expect.objectContaining({ round_uuid: 'two' })]);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('pays ten percent in lernmodus and no reaction bonus', () => {
    const game = engine('lernmodus');
    game.loadRound(roundItem('learn', [correct('a', 100)]), learning());
    collectAll(game, 'full');
    expect(game.getRoundScore()).toBe(10);
  });

  it('pays the full points in shooter mode when the reaction took five seconds', () => {
    const game = engine('shooter');
    game.loadRound(roundItem('slow', [correct('a', 100)]), learning());
    collectAll(game, 'none');
    expect(game.getRoundScore()).toBe(100);
  });

  it('adds the reaction bonus only in shooter mode', () => {
    const game = engine('shooter');
    game.loadRound(roundItem('fast', [correct('a', 100)]), learning());
    collectAll(game, 'full');
    expect(game.getRoundScore()).toBeGreaterThanOrEqual(149);
    expect(game.getRoundScore()).toBeLessThanOrEqual(150);
  });

  it('uses the learning-state speed when the config does not override it', () => {
    const game = engine();
    game.loadRound(roundItem('speed', [correct('a')]), learning(1.5));
    game.update(1, null);
    const spawned = game.getObjects()[0];
    expect(spawned).toBeInstanceOf(CorrectObject);
    expect((spawned as CorrectObject).speedMultiplier).toBe(1.5);
  });

  it('keeps a streak of four and an active shield across the next round', () => {
    const game = engine();
    game.loadRound(roundItem('four', [correct('a'), correct('b'), correct('c'), correct('d')]), learning());
    collectAll(game, 'none');
    expect(game.getShip().isShielded).toBe(false);

    game.loadRound(roundItem('fifth', [correct('e')]), learning());
    expect(game.getShip().isShielded).toBe(false);
    collectAll(game, 'none');
    expect(game.getShip().isShielded).toBe(true);

    game.loadRound(roundItem('next', [correct('f'), correct('g')]), learning());
    expect(game.getShip().isShielded).toBe(true);
    expect(game.getRoundScore()).toBe(0);
  });

  it('clears the shield when a distractor hits the ship and when the chapter flies out', () => {
    const game = engine();
    game.loadRound(
      roundItem('shield', [correct('a'), correct('b'), correct('c'), correct('d'), correct('e')]),
      learning(),
    );
    collectAll(game, 'none');
    expect(game.getShip().isShielded).toBe(true);

    game.loadRound(roundItem('hit', [], [distractor('falsch')]), learning());
    expect(game.getShip().isShielded).toBe(true);
    for (let step = 0; step < 20; step += 1) {
      const incoming = game.getObjects().find((obj) => obj instanceof DistractorObject && obj.active);
      if (!incoming) {
        game.update(0.35, null);
        continue;
      }
      incoming.position.x = game.getShip().position.x;
      incoming.position.y = game.getShip().position.y;
      game.update(0.016, null);
      break;
    }
    expect(game.getShip().isShielded).toBe(false);

    game.loadRound(
      roundItem('again', [correct('a'), correct('b'), correct('c'), correct('d'), correct('e')]),
      learning(),
    );
    collectAll(game, 'none');
    expect(game.getShip().isShielded).toBe(true);

    game.loadRound(roundItem('last', [correct('z')]), learning(), true);
    collectAll(game, 'none');
    expect(game.getShip().isShielded).toBe(false);
  });

  it('pays 20 for a collected 200-point word in lernmodus and 200 plus reaction bonus in shooter', () => {
    const learningGame = engine('lernmodus');
    learningGame.loadRound(roundItem('learn200', [correct('a', 200)]), learning());
    collectAll(learningGame, 'full');
    expect(learningGame.getRoundScore()).toBe(20);

    const slow = engine();
    slow.loadRound(roundItem('slow200', [correct('a', 200)]), learning());
    collectAll(slow, 'none');
    expect(slow.getRoundScore()).toBe(200);

    const fast = engine();
    fast.loadRound(roundItem('fast200', [correct('a', 200)]), learning());
    collectAll(fast, 'full');
    expect(fast.getRoundScore()).toBeGreaterThanOrEqual(299);
    expect(fast.getRoundScore()).toBeLessThanOrEqual(300);
    expect(fast.flightActions[0].speedBonus).toBe(fast.getRoundScore() - 200);
    expect(fast.flightActions.reduce((total, action) => total + action.points, 0)).toBe(fast.getSessionScore());
  });

  it('scores a correct word that falls through as zero and does not grow the streak', () => {
    const game = engine();
    let perfect = true;
    game.setOnRoundComplete((_score, wasPerfect) => { perfect = wasPerfect; });
    game.loadRound(roundItem('miss', [correct('a', 200)]), learning());
    spawn(game);
    dropWord(game, 'a');

    expect(game.getRoundScore()).toBe(0);
    expect(game.getShip().health).toBe(game.getShip().maxHealth);
    expect(perfect).toBe(false);
    expect(game.getRoundDecisions()[0]).toMatchObject({
      word: 'a',
      result: 'correct_missed',
      kind: 'miss',
    });

    game.loadRound(roundItem('four', [correct('a'), correct('b'), correct('c'), correct('d')]), learning());
    collectAll(game, 'none');
    expect(game.getShip().isShielded).toBe(false);
  });

  it('rejects a perfect round after shooting a solution even while health stays full', () => {
    const game = engine();
    let perfect = true;
    game.setOnRoundComplete((_score, wasPerfect) => { perfect = wasPerfect; });
    game.loadRound(roundItem('shot', [correct('a', 100)]), learning());
    spawn(game);
    shootWord(game, 'a');

    expect(game.getShip().health).toBe(game.getShip().maxHealth);
    expect(game.getRoundScore()).toBe(-100);
    expect(game.flightActions).toMatchObject([{ event: 'correct_shot', points: -100 }]);
    expect(perfect).toBe(false);
    expect(game.getRoundDecisions()[0]).toMatchObject({
      result: 'correct_shot',
      kind: 'mistake',
    });
  });

  it('marks the next clean round perfect even when the ship was already damaged', () => {
    const game = engine();
    game.getShip().takeDamage(2);
    let perfect = false;
    game.setOnRoundComplete((_score, wasPerfect) => { perfect = wasPerfect; });
    game.loadRound(roundItem('clean', [correct('a')]), learning());
    collectAll(game, 'none');

    expect(perfect).toBe(true);
    expect(game.getShip().health).toBe(3);
  });

  it('keeps health and streak when the shield absorbs a hit, without calling the round perfect', () => {
    const game = engine();
    game.loadRound(
      roundItem('five', [correct('a'), correct('b'), correct('c'), correct('d'), correct('e')]),
      learning(),
    );
    collectAll(game, 'none');
    expect(game.getShip().isShielded).toBe(true);

    game.loadRound(roundItem('extra', [correct('f')]), learning());
    collectAll(game, 'none');
    expect(game.getShip().isShielded).toBe(true);

    let perfect = true;
    game.setOnRoundComplete((_score, wasPerfect) => { perfect = wasPerfect; });
    game.loadRound(roundItem('blocked', [], [distractor('falsch')]), learning());
    spawn(game);
    const incoming = byWord(game, 'falsch');
    incoming.position.x = game.getShip().position.x;
    incoming.position.y = game.getShip().position.y;
    game.update(0.016, null);

    expect(game.getShip().isShielded).toBe(false);
    expect(game.getShip().health).toBe(game.getShip().maxHealth);
    expect(perfect).toBe(false);
    expect(game.getRoundDecisions()[0]).toMatchObject({
      result: 'distractor_hit_shield',
      kind: 'miss',
    });

    game.loadRound(roundItem('later', [correct('a'), correct('b'), correct('c'), correct('d')]), learning());
    collectAll(game, 'none');
    expect(game.getShip().isShielded).toBe(true);
  });

  it.each([-10, 10])('uses distractor point magnitude for credit and penalty (%i)', points => {
    const game = engine();
    const wrong = { ...distractor('Betreuung'), points };
    game.loadRound(roundItem('drop', [], [wrong]), learning());
    spawn(game);
    dropWord(game, 'Betreuung');
    expect(game.getRoundScore()).toBe(-10);
    game.loadRound(roundItem('shoot', [], [wrong]), learning());
    spawn(game);
    shootWord(game, 'Betreuung');
    expect(game.getRoundScore()).toBe(10);
    expect(game.getSessionScore()).toBe(0);
  });

  it('counts a redirect as a shot while the correction is still visible', () => {
    const game = engine();
    const wrong = distractor('falsch');
    wrong.redirect = 'richtig';
    let perfect: boolean | null = null;
    game.setOnRoundComplete((_score, wasPerfect) => { perfect = wasPerfect; });
    game.loadRound(roundItem('redirect', [], [wrong]), learning());
    spawn(game);
    shootWord(game, 'falsch');

    const flying = byWord(game, 'falsch');
    expect(flying).toBeInstanceOf(DistractorObject);
    expect((flying as DistractorObject).isRedirected).toBe(true);
    expect(flying.active).toBe(true);
    expect(perfect).toBe(true);
    expect(game.getRoundScore()).toBe(50);
    expect(game.getRoundDecisions()[0]).toMatchObject({
      result: 'distractor_shot',
      kind: 'success',
    });

    game.loadRound(roundItem('next', [correct('B')]), learning(), false, 1);
    expect(game.getObjects()).toHaveLength(0);
    expect(game.getRedirectTrails()).toEqual([flying]);
    game.update(0.016, null);
    expect(byWord(game, 'B')).toBeDefined();
    expect(game.getRoundScore()).toBe(0);
    game.update(1.3, null);
    expect(game.getRedirectTrails()).toHaveLength(0);
    expect(game.getSessionScore()).toBe(50);
  });

  it('scores only the concluding hit when two lasers meet a two-hit distractor in one frame', () => {
    const game = engine('shooter', 0);
    const tough = distractor('falsch');
    tough.hp = 2;
    tough.redirect = '';
    game.loadRound(roundItem('hp', [], [tough]), learning());
    spawn(game);
    const obj = byWord(game, 'falsch');
    obj.position.x = 80;
    obj.position.y = 80;
    game.shoot();
    game.shoot();
    expect(game.getLasers()).toHaveLength(2);
    for (const laser of game.getLasers()) {
      laser.position.x = 80;
      laser.position.y = 80;
    }
    game.update(0, null);

    expect(game.getRoundScore()).toBe(50);
    expect(game.getRoundDecisions().filter(decision => decision.result === 'distractor_shot')).toHaveLength(1);
  });

  describe('words with a double rim', () => {
    const tough = (): DistractorEntry => ({ ...distractor('falsch'), hp: 2, redirect: '' });

    it('takes two shots for the decoy, one for the solution, and both count double', () => {
      const game = engine('shooter', 0);
      game.loadRound(roundItem('rim', [correct('A', 10)], [tough(), distractor('X')]), learning());
      spawn(game);
      const decoy = byWord(game, 'falsch');
      expect([decoy.rim, byWord(game, 'A').rim, byWord(game, 'X').rim]).toEqual(['double', 'double', undefined]);
      shootWord(game, 'falsch');
      expect(decoy.rim).toBe('broken');
      expect(game.getRoundScore()).toBe(0);
      shootWord(game, 'falsch');
      expect(game.getRoundScore()).toBe(100);
      shootWord(game, 'A');
      expect(game.getRoundDecisions().find(d => d.word === 'A')?.result).toBe('correct_shot');
      expect(game.getRoundScore()).toBe(80);
    });
  });

  it('praises a word only when the last real try went wrong', () => {
    const event = (word: string, type: string, event_type: string) => ({
      round_uuid: 'r', item_uuid: null, object_type: type, word, event_type,
      game_mode: 'shooter', timestamp: '2026-12-01T10:00:00Z',
    });
    const history = { record: vi.fn(), forRound: () => [
      event('A', 'correct', 'correct_shot'), event('B', 'correct', 'correct_collected'),
    ] };
    const praised = (mode: 'shooter' | 'lernmodus', word: string): boolean => {
      const game = new ShooterEngine({ ...config(), history }, mode);
      game.loadRound({ ...roundItem('p', [correct('A'), correct('B'), correct('C')]), roundUuid: 'r' }, learning());
      spawn(game);
      collectWord(game, word);
      return game.getParticles().some(particle => PRAISE.includes(particle.text ?? ''));
    };
    expect([praised('shooter', 'A'), praised('shooter', 'B'), praised('shooter', 'C'), praised('lernmodus', 'A')])
      .toEqual([true, false, false, false]);
  });

  it('hits the lowest label in the way, also at its far end and in a long step', () => {
    const game = engine('shooter', 0);
    game.loadRound(roundItem('zone', [], [distractor('ein sehr langer Ablenker'), distractor('X')]), learning());
    spawn(game);
    const long = byWord(game, 'ein sehr langer Ablenker');
    const x = game.getShip().position.x;
    long.position = { x: x + long.hitBox!.width / 2 - 4, y: 200 };
    byWord(game, 'X').position = { x, y: 150 };
    game.shoot();
    game.update(1, null);
    expect(game.getRoundDecisions().filter(d => d.result).map(d => d.word)).toEqual(['ein sehr langer Ablenker']);
  });

  it('does not double the score when only the first ordered solution is collected', () => {
    const game = engine();
    const first = correct('A', 100);
    const second = correct('B', 100);
    first.collectionOrder = 1;
    second.collectionOrder = 2;
    game.loadRound(roundItem('order', [first, second]), learning());
    spawn(game);
    collectWord(game, 'A');
    dropWord(game, 'B');

    expect(game.getRoundScore()).toBe(100);
    expect(game.getSessionScore()).toBe(100);
  });

  it('consumes one laser only once when two targets overlap in one frame', () => {
    const game = engine();
    game.loadRound(roundItem('overlap', [], [distractor('X'), distractor('Y')]), learning());
    spawn(game);
    for (const word of ['X', 'Y']) {
      const obj = byWord(game, word);
      obj.position.x = 80;
      obj.position.y = 80;
    }
    shootWord(game, 'X');
    expect(game.getRoundScore()).toBe(50);
    expect(game.getLasers()).toHaveLength(0);
    expect(game.getRoundDecisions().filter(d => d.result === 'distractor_shot')).toHaveLength(1);
    expect(game.getRoundDecisions().filter(d => d.result === undefined)).toHaveLength(1);
  });

  it('never doubles a negative score for a single numbered answer', () => {
    const game = engine();
    const only = { ...correct('A'), collectionOrder: 1 };
    game.loadRound(roundItem('single', [only], [distractor('X'), distractor('Y'), distractor('Z')]), learning());
    spawn(game);
    collectWord(game, 'A');
    for (const word of ['X', 'Y', 'Z']) dropWord(game, word);
    expect(game.getSessionScore()).toBe(-50);
    expect(game.getRoundScore()).toBe(-50);
  });

  it.each([
    ['shooter', true, 500],
    ['shooter', false, 300],
    ['lernmodus', true, 50],
  ] as const)('reports the same bonus in %s with distractor shot = %s', (mode, shot, expected) => {
    const game = engine(mode);
    const answers = [1, 2].map(n => ({ ...correct(String(n)), collectionOrder: n }));
    const wrong = { ...distractor('X'), points: 100, redirect: '' };
    const complete = vi.fn();
    game.setOnRoundComplete(complete);
    game.loadRound(roundItem('mixed', answers, [wrong]), learning());
    spawn(game);
    collectWord(game, '1');
    collectWord(game, '2');
    if (shot) shootWord(game, 'X');
    else dropWord(game, 'X');
    expect(complete).toHaveBeenCalledWith(expected, shot);
    expect(game.getRoundScore()).toBe(expected);
    expect(game.getSessionScore()).toBe(expected);
  });

  it('earns an instant beam, hits immediately and weakens after mistakes across rounds', () => {
    const game = engine();
    game.loadRound(roundItem('charge', [correct('A')]), learning());
    spawn(game);
    collectWord(game, 'A');
    expect(game.getLaserCharge()).toEqual({ fraction: 1, active: true });
    game.loadRound(roundItem('beam', [correct('B'), correct('C')], [distractor('X')]), learning());
    spawn(game);
    const ship = game.getShip();
    const wrong = byWord(game, 'X');
    wrong.position.x = ship.position.x;
    wrong.position.y = 100;
    for (const word of ['B', 'C']) {
      const obj = byWord(game, word);
      obj.position.x = 20;
      obj.position.y = 80;
    }
    game.shoot();
    expect(game.getRoundScore()).toBe(50);
    expect(game.getLasers()[game.getLasers().length - 1]?.beam).toBeDefined();
    shootWord(game, 'B');
    expect(game.getLaserCharge()).toEqual({ fraction: 0.5, active: true });
    shootWord(game, 'C');
    expect(game.getLaserCharge()).toEqual({ fraction: 0, active: false });
  });

  it('keeps a beam on the moving ship without hitting anything after the shot', () => {
    const game = engine();
    game.loadRound(roundItem('charge', [correct('A')]), learning());
    spawn(game);
    collectWord(game, 'A');
    game.loadRound(roundItem('sweep', [correct('B')], [distractor('X')]), learning());
    spawn(game);
    const ship = game.getShip();
    const { x, y } = ship.position;
    const right = byWord(game, 'B');
    const wrong = byWord(game, 'X');
    right.position = { x: x + 100, y: 150 };
    wrong.position = { x: 20, y: 80 };

    game.shoot(); // A miss.
    game.update(1 / 60, { x: x + 100, y });
    const miss = game.getLasers()[0];
    expect(miss.position).toEqual({ x: x + 100, y });
    expect(miss.beam?.endX).toBeUndefined();
    expect(right.active).toBe(true);
    expect(game.getRoundScore()).toBe(0);

    wrong.position = { x: x + 100, y: 220 };
    game.shoot();
    game.update(1 / 60, { x: x + 40, y: y - 20 });
    const hit = game.getLasers()[1];
    expect(hit.position).toEqual({ x: x + 40, y: y - 20 });
    expect(hit.beam?.endX).toBe(x + 100);
    expect(game.getRoundScore()).toBe(50);
  });

  it('carries the last beam along when the ship leaves the level', () => {
    const game = engine();
    game.loadRound(roundItem('charge', [correct('A')]), learning());
    spawn(game);
    collectWord(game, 'A');
    game.loadRound(roundItem('last', [], [distractor('X')]), learning(), true);
    spawn(game);
    shootWord(game, 'X');
    const ship = game.getShip();
    for (let i = 0; i < 40 && !ship.isBoosting; i++) game.update(0.05, null);
    expect(ship.isBoosting).toBe(true);
    game.getLasers().push(new Laser({ x: 0, y: 0 }, { x: 0, y: -1 }, 0, '#fff', { endY: 0, strength: 1 }));
    game.update(0.05, null);
    expect(game.getLasers()[0].position).toEqual(ship.position);
    for (let i = 0; i < 3; i++) game.update(0.05, null);
    expect(game.getLasers()).toHaveLength(0);
  });

  it('adds only base credit to fast collections', () => {
    const game = engine();
    const answers = [1, 2].map(n => ({ ...correct(String(n)), collectionOrder: n }));
    game.loadRound(roundItem('fast-order', answers), learning());
    spawn(game);
    for (const word of ['1', '2']) {
      const obj = byWord(game, word);
      vi.spyOn(obj, 'getReactionTime').mockReturnValue(2.5);
      obj.position.x = game.getShip().position.x;
      obj.position.y = game.getShip().position.y;
      game.update(0, null);
    }
    expect(game.getRoundScore()).toBe(450);
  });

  it('credits the round and session only when every ordered solution is collected in order', () => {
    const game = engine();
    const first = correct('A', 100);
    const second = correct('B', 100);
    first.collectionOrder = 1;
    second.collectionOrder = 2;
    let perfect = false;
    game.setOnRoundComplete((_score, wasPerfect) => { perfect = wasPerfect; });
    game.loadRound(roundItem('order', [first, second]), learning());
    spawn(game);
    collectWord(game, 'A');
    collectWord(game, 'B');

    expect(game.getRoundScore()).toBe(400);
    expect(game.getSessionScore()).toBe(400);
    expect(perfect).toBe(true);

    const reversed = engine();
    const early = correct('A', 100);
    const late = correct('B', 100);
    early.collectionOrder = 1;
    late.collectionOrder = 2;
    reversed.loadRound(roundItem('reversed', [early, late]), learning());
    spawn(reversed);
    collectWord(reversed, 'B');
    collectWord(reversed, 'A');
    expect(reversed.getRoundScore()).toBe(200);
    expect(reversed.getSessionScore()).toBe(200);
  });

  it('keeps the played object and its item uuid, and clears them for the next round', () => {
    const game = engine();
    const entry = correct('Manie', 100);
    entry.uuid = 'item-manie';
    game.loadRound(roundItem('uuid', [entry]), learning());
    spawn(game);
    const decision = game.getRoundDecisions()[0];

    expect(decision.itemUuid).toBe('item-manie');
    expect(decision.object).toBe(game.getObjects()[0]);
    expect(decision.word).toBe('Manie');
    expect(decision.role).toBe('correct');

    game.loadRound(roundItem('next', [], [distractor('falsch')]), learning());
    spawn(game);
    expect(game.getRoundDecisions()).toHaveLength(1);
    expect(game.getRoundDecisions()[0]).toMatchObject({
      word: 'falsch',
      role: 'distractor',
      itemUuid: undefined,
      result: undefined,
    });
  });

  it('uses an even stream on round 0 and a double wave on round 1 in psychiatrie shooter', () => {
    const game = new ShooterEngine({
      ...config(),
      objectsPerSecond: 2,
      isZenMode: false,
      universeId: 'psychiatrie',
    }, 'shooter');
    const round = roundItem('wave', [correct('A'), correct('B')], [distractor('X'), distractor('Y')]);

    game.loadRound(round, learning(), false, 0);
    expect(cents(game.getSpawnSchedule())).toEqual([0, 0.5, 1, 1.5]);

    game.loadRound(round, learning(), false, 1);
    expect(cents(game.getSpawnSchedule())).toEqual([0, 0.35, 1, 1.5]);
    expect(game.getSpawnSchedule().map(entry => entry.word)).toHaveLength(4);
  });
});

function spawn(game: InstanceType<typeof ShooterEngine>) {
  game.update(3, null);
}

function cents(schedule: readonly { spawnTime: number }[]): number[] {
  return schedule.map(entry => Math.round(entry.spawnTime * 100) / 100);
}

function byWord(game: InstanceType<typeof ShooterEngine>, word: string) {
  const obj = game.getObjects().find(item => item.active && item.word === word);
  if (!obj) throw new Error(`missing ${word}`);
  return obj;
}

function collectWord(game: InstanceType<typeof ShooterEngine>, word: string) {
  const obj = byWord(game, word);
  const ship = game.getShip();
  obj.age = 5;
  obj.position.x = ship.position.x;
  obj.position.y = ship.position.y;
  game.update(0.016, null);
}

function dropWord(game: InstanceType<typeof ShooterEngine>, word: string) {
  const obj = byWord(game, word);
  obj.position.x = 80;
  obj.position.y = 800;
  game.update(0.016, null);
}

function shootWord(game: InstanceType<typeof ShooterEngine>, word: string) {
  // Random start spots must not put another word into the line of fire.
  for (const other of game.getObjects()) other.position = { x: 700, y: 80 };
  const obj = byWord(game, word);
  const instant = game.getLaserCharge().active;
  obj.position.x = instant ? game.getShip().position.x : 80;
  obj.position.y = 80;
  const before = game.getLasers().length;
  game.shoot();
  const laser = game.getLasers()[before];
  if (!laser) throw new Error('no laser');
  if (!instant) {
    laser.position.x = 80;
    laser.position.y = 80;
  }
  game.update(0, null);
}

describe('hint before the round', () => {
  it('holds the round until the hint is over, then stores hits as aided and mistakes as real', () => {
    const record = vi.fn();
    const game = new ShooterEngine({ ...config(), blinkHint: true, history: { forRound: () => [], record } }, 'shooter');
    game.loadRound({ ...roundItem('r', [correct('a'), correct('b')], [distractor('x')]), roundUuid: 'uuid' }, learning(), false);
    expect(game.getHint()?.solutions).toEqual(['✓ a', '✓ b']);
    game.update(2, null);
    game.shoot();
    expect(game.getObjects()).toHaveLength(0);
    expect(game.getLasers()).toHaveLength(0);
    game.update(3, null);
    expect(game.getHint()).toBeUndefined();
    collectAll(game, 'full');
    const modes = Object.fromEntries(record.mock.calls.map(([event]) => [event.word, event.game_mode]));
    expect(modes).toEqual({ a: 'lernmodus', b: 'lernmodus', x: 'shooter' });
    expect(game.getSessionScore()).toBeGreaterThan(50);
  });

  it('shows no hint in learning mode or when it is switched off', () => {
    for (const [blinkHint, mode] of [[true, 'lernmodus'], [false, 'shooter']] as const) {
      const game = new ShooterEngine({ ...config(), blinkHint }, mode);
      game.loadRound(roundItem('r', [correct('a')]), learning(), false);
      expect(game.getHint()).toBeUndefined();
    }
  });
});
