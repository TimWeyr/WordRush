import { describe, expect, it } from 'vitest';
import type { CorrectEntry, DistractorEntry } from '@/types/content.types';
import { planSpawns, type PlannedSpawn } from '@/logic/spawnPlan';

function solution(word: string, extra: Partial<CorrectEntry> = {}): CorrectEntry {
  return {
    entry: { word, type: 'text' },
    spawnPosition: 0.5,
    spawnSpread: 0,
    speed: 1,
    points: 100,
    pattern: 'linear',
    context: '',
    visual: { collisionRadius: 10 },
    ...extra,
  };
}

function noise(word: string, extra: Partial<DistractorEntry> = {}): DistractorEntry {
  return {
    entry: { word, type: 'text' },
    spawnPosition: 0.5,
    spawnSpread: 0,
    speed: 1,
    points: 50,
    damage: 1,
    redirect: 'nein',
    context: '',
    visual: {},
    ...extra,
  };
}

function always(value: number): () => number {
  return () => value;
}

function words(plan: readonly PlannedSpawn[]): string[] {
  return plan.map(item => item.entry.entry.word ?? '');
}

describe('spawn plan', () => {
  const correct = solution('lösung');
  const distractors = [noise('a'), noise('b'), noise('c'), noise('d')];

  it('assigns Spanish flight lanes independently of role and preserves other universes', () => {
    const input = {
      correct: [solution('Bett', { speed: 0.9, spawnPosition: 0.52, collectionOrder: 1 })],
      distractors: [noise('Brett', { speed: 1.2, spawnPosition: 0.39, behavior: 'seek_center', spawnDelay: 4 })],
      maxCorrect: 1, maxDistractors: 1, objectsPerSecond: 2, isZenMode: false,
    };
    const seen = new Set<number>();
    for (const roll of [0, 0.99]) {
      // Keep answer order fixed and vary only the lane shuffle.
      const rolls = [0.99, roll];
      const plan = planSpawns({ ...input, universeId: 'spanisch', random: () => rolls.shift() ?? 0 });
      expect(plan.map(p => p.spawnTime)).toEqual([0, 0.5]);
      expect(plan[0].type).toBe('correct');
      seen.add(plan[0].entry.spawnPosition);
      for (const { entry } of plan) {
        expect(entry).toMatchObject({ speed: 1, behavior: 'linear_inward', spawnSpread: 0.16 });
      }
      expect(plan[0].entry.spawnPosition).not.toBe(plan[1].entry.spawnPosition);
    }
    expect(seen.size).toBe(2);
    const original = planSpawns({ ...input, universeId: 'englisch' });
    expect(original.find(p => p.type === 'correct')?.entry.speed).toBe(0.9);
    expect(original.find(p => p.type === 'distractor')?.entry).toMatchObject({
      speed: 1.2, behavior: 'seek_center', spawnDelay: 4, spawnPosition: 0.39,
    });
  });

  it('gives the double rim to one decoy and one solution, and drops it once the decoy is mastered', () => {
    const input = {
      correct: [solution('A'), solution('B', { level: 5 })],
      distractors: [noise('X', { hp: 2 }), noise('Y', { hp: 2 }), noise('Z')],
      maxCorrect: 5, maxDistractors: 5, objectsPerSecond: 2, isZenMode: false,
    };
    const plan = planSpawns(input);
    const tough = plan.filter(item => item.tough);
    expect(tough.map(item => item.type).sort()).toEqual(['correct', 'distractor']);
    expect(tough.find(item => item.type === 'correct')?.entry.entry.word).toBe('B');
    expect(plan.filter(item => item.entry.hp === 2)).toHaveLength(1);
    expect(input.distractors.map(entry => entry.hp)).toEqual([2, 2, undefined]);

    const duel = planSpawns({ ...input, mode: 'duell' });
    expect(duel.some(item => item.tough)).toBe(false);
    const single = [...input.correct, ...input.distractors].map(entry => entry.points);
    expect(duel.map(item => item.entry.points).sort()).toEqual(single.sort());

    const won = (word: string, count: number) => Array.from({ length: count }, (_, day) => ({
      round_uuid: 'r', item_uuid: null, object_type: 'distractor', word, event_type: 'distractor_shot',
      game_mode: 'shooter', timestamp: `2026-12-0${day + 1}T10:00:00Z`,
    }));
    expect(planSpawns({ ...input, history: [...won('X', 3), ...won('Y', 2)] }).find(item => item.tough && item.type === 'distractor')?.entry.entry.word).toBe('Y');
    expect(planSpawns({ ...input, history: [...won('X', 3), ...won('Y', 3)] }).some(item => item.tough)).toBe(false);
  });

  it('picks new words with a low level first', () => {
    const pool = [5, 1, 3, 1, 2].map((level, i) => noise('w' + i, { level }));
    const plan = planSpawns({
      correct: [], distractors: pool, maxCorrect: 5, maxDistractors: 3, objectsPerSecond: 2, isZenMode: false,
    });
    expect(plan.map(item => item.entry.level).sort()).toEqual([1, 1, 2]);
  });

  it('can place the single solution first or last with a fixed random source', () => {
    const first = planSpawns({
      correct: [correct],
      distractors,
      maxCorrect: 10,
      maxDistractors: 10,
      objectsPerSecond: 2,
      isZenMode: false,
      random: always(0.999),
    });
    const last = planSpawns({
      correct: [correct],
      distractors,
      maxCorrect: 10,
      maxDistractors: 10,
      objectsPerSecond: 2,
      isZenMode: false,
      random: always(0),
    });

    expect(words(first)[0]).toBe('lösung');
    expect(words(last)[words(last).length - 1]).toBe('lösung');
    expect(words(first)[0]).not.toBe(words(last)[0]);
  });

  it('keeps ordered solutions in place and weaves distractors between them', () => {
    const plan = planSpawns({
      correct: [solution('A', { collectionOrder: 1 }), solution('B', { collectionOrder: 2 })],
      distractors: [noise('X'), noise('Y')],
      maxCorrect: 10,
      maxDistractors: 10,
      objectsPerSecond: 2,
      isZenMode: false,
      random: always(0),
    });

    expect(words(plan)).toEqual(['A', 'Y', 'X', 'B']);
  });

  it('keeps an unordered solution behind the ordered one', () => {
    const plan = planSpawns({
      correct: [solution('A', { collectionOrder: 1 }), solution('B')],
      distractors: [noise('X')],
      maxCorrect: 10,
      maxDistractors: 10,
      objectsPerSecond: 2,
      isZenMode: false,
      random: always(0),
    });

    expect(words(plan)).toEqual(['A', 'X', 'B']);
  });

  it('uses the zen start and spacing, including when the spawn rate is zero', () => {
    const delayed = solution('A', { spawnDelay: 9 });
    const zen = planSpawns({
      correct: [delayed],
      distractors: [noise('B')],
      maxCorrect: 10,
      maxDistractors: 10,
      objectsPerSecond: 2,
      isZenMode: true,
      random: always(0.999),
    });
    const stopped = planSpawns({
      correct: [solution('A')],
      distractors: [noise('B')],
      maxCorrect: 10,
      maxDistractors: 10,
      objectsPerSecond: 0,
      isZenMode: false,
      random: always(0.999),
    });

    expect(zen.map(item => item.spawnTime)).toEqual([1, 1.3]);
    expect(stopped.map(item => item.spawnTime)).toEqual([1, 1.3]);
  });

  it('limits the selection and lets an explicit delay of zero replace only that slot', () => {
    const answers = [solution('one', { spawnDelay: 0 }), solution('two')];
    const wrong = [noise('bad'), noise('worse')];
    const limited = planSpawns({
      correct: answers,
      distractors: wrong,
      maxCorrect: 1,
      maxDistractors: 1,
      objectsPerSecond: 2,
      isZenMode: false,
      random: always(0.999),
    });

    expect(words(limited)).toEqual(['one', 'bad']);
    expect(limited.map(item => item.spawnTime)).toEqual([0, 0.5]);
    expect(answers.map(entry => entry.entry.word)).toEqual(['one', 'two']);
    expect(wrong.map(entry => entry.entry.word)).toEqual(['bad', 'worse']);
  });

  it('uses a delay of zero even when that object would otherwise spawn later', () => {
    const plan = planSpawns({
      correct: [solution('lösung', { spawnDelay: 0 })],
      distractors: [noise('a'), noise('b')],
      maxCorrect: 10,
      maxDistractors: 10,
      objectsPerSecond: 1,
      isZenMode: false,
      random: always(0),
    });
    const byWord = Object.fromEntries(plan.map(item => [item.entry.entry.word, item.spawnTime]));

    expect(byWord.lösung).toBe(0);
    expect(byWord.b).toBe(1);
  });

  it('does not change the input entries', () => {
    const answers = [solution('lösung')];
    const wrong = [noise('a')];
    const before = JSON.stringify({ answers, wrong });
    const plan = planSpawns({
      correct: answers,
      distractors: wrong,
      maxCorrect: 10,
      maxDistractors: 10,
      objectsPerSecond: 2,
      isZenMode: false,
      random: always(0),
    });

    plan[0].entry.entry.word = 'changed';
    expect(JSON.stringify({ answers, wrong })).toBe(before);
    expect(answers[0].entry.word).toBe('lösung');
  });
});

function cents(plan: readonly PlannedSpawn[]): number[] {
  return plan.map(item => Math.round(item.spawnTime * 100) / 100);
}

describe('psychiatrie double wave', () => {
  const answers = [solution('A'), solution('B')];
  const wrong = [noise('X'), noise('Y')];
  const shared = {
    correct: answers,
    distractors: wrong,
    maxCorrect: 10,
    maxDistractors: 10,
    objectsPerSecond: 2,
    isZenMode: false,
    universeId: 'psychiatrie',
    mode: 'shooter' as const,
    random: always(0),
  };

  it('keeps the mixed objects and pairs the gaps on an odd round', () => {
    const steady = planSpawns({ ...shared, roundIndex: 0 });
    const wave = planSpawns({ ...shared, roundIndex: 1 });

    expect(words(wave)).toEqual(words(steady));
    expect(cents(steady)).toEqual([0, 0.5, 1, 1.5]);
    expect(cents(wave)).toEqual([0, 0.35, 1, 1.5]);
  });

  it('allows the editor default of 1 for a single played solution, respecting explicit timing', () => {
    const single = {
      ...shared,
      roundIndex: 1,
      correct: [solution('A', { collectionOrder: 1 })],
      distractors: [noise('X'), noise('Y'), noise('Z')],
    };
    expect(cents(planSpawns(single))).toEqual([0, 0.35, 1, 1.5]);
    const fixed = solution('A', { collectionOrder: 1, spawnDelay: 0 });
    expect(cents(planSpawns({ ...single, correct: [fixed] }))).not.toContain(0.35);
  });

  it('ends five objects at the same time as the even stream', () => {
    const plan = planSpawns({
      correct: [solution('lösung')],
      distractors: [noise('a'), noise('b'), noise('c'), noise('d')],
      maxCorrect: 10,
      maxDistractors: 10,
      objectsPerSecond: 2,
      isZenMode: false,
      universeId: 'psychiatrie',
      mode: 'shooter',
      roundIndex: 1,
      random: always(0.999),
    });

    expect(words(plan)).toEqual(['lösung', 'a', 'b', 'c', 'd']);
    expect(cents(plan)).toEqual([0, 0.35, 1, 1.35, 2]);
  });

  it('stays on the even stream for every listed exception', () => {
    const even = [0, 0.5, 1, 1.5];
    expect(cents(planSpawns({ ...shared, universeId: 'englisch', roundIndex: 1 }))).toEqual(even);
    expect(cents(planSpawns({ ...shared, mode: 'lernmodus', roundIndex: 1 }))).toEqual(even);
    expect(cents(planSpawns({ ...shared, roundIndex: 2 }))).toEqual(even);
    expect(cents(planSpawns({ ...shared, roundIndex: 1, correct: [solution('A')], distractors: [noise('X'), noise('Y')] }))).toEqual([0, 0.5, 1]);
    const delayed = planSpawns({
      ...shared,
      roundIndex: 1,
      correct: [solution('A', { spawnDelay: 0 }), solution('B')],
    });
    expect(cents(delayed)).toEqual([0, 0, 0.5, 1]);
    expect(delayed.find(item => item.entry.entry.word === 'A')?.spawnTime).toBe(0);
    expect(cents(planSpawns({
      ...shared,
      roundIndex: 1,
      correct: [solution('A', { collectionOrder: 1 }), solution('B', { collectionOrder: 2 })],
    }))).toEqual(even);
    expect(cents(planSpawns({
      ...shared,
      roundIndex: 1,
      isZenMode: true,
    }))).toEqual([0, 0.3, 0.6, 0.9]);
    expect(cents(planSpawns({
      ...shared,
      roundIndex: 1,
      objectsPerSecond: 0,
      isZenMode: false,
    }))).toEqual([0, 0.3, 0.6, 0.9]);
  });
});

describe('adaptive selection before the per-role limits', () => {
  const pool = {
    correct: Array.from({ length: 12 }, (_, i) => solution('C' + i, { uuid: 'C' + i, collectionOrder: 0 })),
    distractors: Array.from({ length: 8 }, (_, i) => noise('D' + i, { uuid: 'D' + i })),
    maxCorrect: 5, maxDistractors: 3, objectsPerSecond: 2, isZenMode: false,
    random: always(0.999),
  };
  function event(word: string, type = 'correct_collected', minute = 1, mode = 'shooter') {
    return {
      round_uuid: 'test', item_uuid: word, word, timestamp: new Date(minute * 60000).toISOString(),
      event_type: type, object_type: word.startsWith('C') ? 'correct' : 'distractor', game_mode: mode,
    };
  }

  it('includes the tail of both lists without history and preserves the source data', () => {
    const before = JSON.stringify(pool);
    const plan = planSpawns({ ...pool, random: always(0) });
    expect(words(plan)).toContain('C5');
    expect(words(plan)).toContain('D3');
    expect(new Set(words(plan)).size).toBe(8);
    expect(JSON.stringify(pool)).toBe(before);
  });

  it('covers all twelve and all eight in three clean plays, never repeating inside a play', () => {
    const history: ReturnType<typeof event>[] = [];
    const seen = new Set<string>();
    for (let play = 1; play <= 3; play++) {
      const plan = planSpawns({ ...pool, history });
      expect(new Set(words(plan)).size).toBe(8);
      for (const word of words(plan)) {
        seen.add(word);
        history.push(event(word, word.startsWith('C') ? 'correct_collected' : 'distractor_shot', play));
      }
      expect(seen.size).toBe([8, 16, 20][play - 1]);
    }
  });

  it('mixes one active mistake per pool with fresh words, leaving passive misses for later', () => {
    const history = [
      event('C0', 'correct_shot'), event('C1', 'correct_reached_base'), event('C2'),
      event('D0', 'distractor_shot'), event('D1', 'distractor_hit_ship'), event('D2', 'distractor_hit_base'),
    ];
    expect(words(planSpawns({ ...pool, history }))).toEqual(['C3', 'C4', 'C5', 'C6', 'C0', 'D3', 'D4', 'D1']);
    expect(words(planSpawns({ ...pool, history, maxCorrect: 1, maxDistractors: 1 }))).toEqual(['C3', 'D3']);
  });

  it('lets a newer success clear a retry, independent of fetch order and local duplicates', () => {
    const history = [event('C0', 'correct_shot'), event('C0', 'correct_collected', 2)];
    for (const events of [history, [...history].reverse(), history.concat(history)]) {
      expect(words(planSpawns({ ...pool, history: events }))).not.toContain('C0');
    }
  });

  it('preserves ordered solutions while rotating their distractors', () => {
    const correct = pool.correct.map((c, i) => ({ ...c, collectionOrder: i + 1 }));
    const history = [event('C0'), event('D0', 'distractor_shot')];
    const plan = planSpawns({ ...pool, correct, history, random: always(0) });
    expect(words(plan.filter(s => s.type === 'correct'))).toEqual(['C0', 'C1', 'C2', 'C3', 'C4']);
    expect(words(plan)).not.toContain('D0');
  });

  it('allows a recreated UUID only for a unique matching word in the same role', () => {
    const history = [{ ...event('C0'), item_uuid: 'deleted', word: ' c0 ' }];
    expect(words(planSpawns({ ...pool, history }))).not.toContain('C0');
    const correct = [...pool.correct, solution('C0', { uuid: 'other' })];
    expect(words(planSpawns({ ...pool, correct, history }))).toContain('C0');
    const changed = [{ ...event('C0'), word: 'replaced' }];
    expect(words(planSpawns({ ...pool, history: changed }))).toContain('C0');
    const wrongRole = [{ ...event('C0'), object_type: 'distractor', event_type: 'distractor_shot' }];
    expect(words(planSpawns({ ...pool, history: wrongRole }))).toContain('C0');
  });

  it('rotates the oldest answer and prioritizes mistakes, misses, aided and unaided recall', () => {
    const history = [
      event('C0'), event('C1', 'correct_collected', 2), event('C1', 'correct_collected', 3),
      event('C2', 'correct_collected', 4), event('C3', 'correct_collected', 5, 'lernmodus'),
      event('C4', 'correct_reached_base', 6), event('C5', 'correct_shot', 7),
    ];
    const plan = planSpawns({ ...pool, correct: pool.correct.slice(0, 6), maxDistractors: 0, history });
    expect(words(plan)).toEqual(['C0', 'C5', 'C4', 'C3', 'C2']);
  });

  it('still reaches the whole pool when every answer is wrong, even at a limit of one', () => {
    for (const limit of [1, 3, 5, 8, 10]) {
      const history: ReturnType<typeof event>[] = [];
      for (let play = 1; play <= pool.correct.length; play++) {
        const plan = planSpawns({ ...pool, history, maxCorrect: limit, maxDistractors: 0 });
        expect(new Set(words(plan)).size).toBe(limit);
        for (const word of words(plan)) history.push(event(word, 'correct_shot', play));
      }
      expect(new Set(history.map(e => e.item_uuid)).size).toBe(pool.correct.length);
    }
  });

  it('ignores malformed and unrelated events and respects disabled pools', () => {
    const history = [
      event('C0', 'unknown'), { ...event('C1'), timestamp: 'invalid' }, event('C2', 'distractor_shot'),
    ];
    expect(words(planSpawns({ ...pool, history, maxDistractors: 0 }))).toEqual(['C0', 'C1', 'C2', 'C3', 'C4']);
    expect(planSpawns({ ...pool, history, maxCorrect: 0, maxDistractors: 0 })).toEqual([]);
  });

  it('deals fresh lanes when the hint has shown the answers, and keeps speed and content untouched', () => {
    const correct = [solution('a', { spawnPosition: 0.2, speed: 1.4 }), solution('b', { spawnPosition: 0.2 })];
    const distractors = [noise('x', { spawnPosition: 0.8, spawnDelay: 4 }), noise('y', { spawnPosition: 0.8 })];
    const input = { correct, distractors, maxCorrect: 5, maxDistractors: 5, objectsPerSecond: 2, isZenMode: false };
    const lanes = (plan: readonly PlannedSpawn[]) => plan.map(item => item.entry.spawnPosition);
    const dealt = planSpawns({ ...input, shuffleLanes: true });
    expect(new Set(lanes(dealt)).size).toBe(4);
    expect(dealt.map(item => item.spawnTime)).toEqual([0, 0.5, 1, 1.5]);
    expect(dealt.find(item => item.entry.entry.word === 'a')?.entry.speed).toBe(1.4);
    expect(correct[0].spawnPosition).toBe(0.2);
    expect(new Set(lanes(planSpawns(input)))).toEqual(new Set([0.2, 0.8]));
  });
});
