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
    }))).toEqual([1, 1.3, 1.6, 1.9]);
    expect(cents(planSpawns({
      ...shared,
      roundIndex: 1,
      objectsPerSecond: 0,
      isZenMode: false,
    }))).toEqual([1, 1.3, 1.6, 1.9]);
  });
});
