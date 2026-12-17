// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Item, CorrectEntry, DistractorEntry } from '@/types/content.types';
import type { ItemLearningState } from '@/types/progress.types';
import type { ShooterConfig } from '@/logic/ShooterEngine';
import { CorrectObject } from '@/entities/CorrectObject';
import { DistractorObject } from '@/entities/DistractorObject';

vi.mock('@/infra/supabase/client', () => ({
  supabase: {
    from: () => ({
      insert: async () => ({ error: null }),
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

function config(): ShooterConfig {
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
      shotCooldown: 10,
    },
    laserSpeed: 600,
    laserColor: '#ffffff',
    objectsPerSecond: 0,
    isZenMode: true,
    maxCorrect: 10,
    maxDistractors: 10,
  };
}

function engine(mode: 'shooter' | 'lernmodus' = 'shooter') {
  return new ShooterEngine(config(), mode);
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
      obj.spawnTime = reaction === 'none' ? performance.now() - 5000 : performance.now();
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
});
