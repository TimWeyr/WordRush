import { describe, expect, it, vi } from 'vitest';
import { duelMetrics, wordAt, wordCentre } from '@/effects/DuelView';
import { canDuel, DuelEngine, duelMix, HOLD, planDuel, PULL, type DuelDecision, type DuelTarget, type DuelWords } from './duel';
import type { CorrectEntry, DistractorEntry, Item } from '@/types/content.types';

const entry = (word: string) => ({
  entry: { word, type: 'text' }, spawnPosition: 0.5, spawnSpread: 0, speed: 1, points: 100,
  pattern: 'linear_inward', damage: 1, redirect: '', context: '', visual: {},
}) as CorrectEntry & DistractorEntry;

const round = (id: string, right: number, wrong: number): Item => ({
  id, theme: 't', chapter: 'c', level: 1, base: { word: id, type: 'text', visual: {} },
  correct: Array.from({ length: right }, (_, i) => entry('R' + i)),
  distractors: Array.from({ length: wrong }, (_, i) => entry('F' + i)),
  meta: { difficultyScaling: { speedMultiplierPerReplay: 1, colorContrastFade: false } },
});

function flight(words: DuelWords, items: Item[], speed = 1, health = 10, target: DuelTarget = 'wrong') {
  const decisions: DuelDecision[] = [];
  const onEnd = vi.fn();
  const engine = new DuelEngine({
    items, startIndex: 0, words, target, speed, health, field: duelMetrics(390, 844, words).field,
    plan: item => planDuel(item, words), onDecision: decision => decisions.push(decision), onEnd,
  });
  engine.begin();
  const run = (seconds: number) => { for (let t = 0; t < seconds; t += 1 / 60) engine.update(1 / 60); };
  const shoot = (role: 'correct' | 'distractor') =>
    engine.shoot(engine.current!.choices.findIndex(choice => choice.role === role && !choice.shot));
  return { engine, decisions, onEnd, run, shoot };
}

describe('duel selection', () => {
  it('needs a base and both kinds of words', () => {
    expect(canDuel(round('a', 1, 1))).toBe(true);
    expect(canDuel(round('a', 0, 3))).toBe(false);
    expect(canDuel(round('a', 3, 0))).toBe(false);
    expect(canDuel(round('', 1, 1))).toBe(false);
  });

  it('prefers two of each kind and fills up with the other kind', () => {
    expect(duelMix(5, 5, 2)).toEqual({ correct: 1, distractors: 1 });
    expect(duelMix(5, 5, 4)).toEqual({ correct: 2, distractors: 2 });
    expect(duelMix(1, 5, 4)).toEqual({ correct: 1, distractors: 3 });
    expect(duelMix(5, 1, 4)).toEqual({ correct: 3, distractors: 1 });
    expect(duelMix(1, 1, 4)).toEqual({ correct: 1, distractors: 1 });
  });

  it('puts the wrong word on either side and is not pinned to the first ordered solution', () => {
    const item = round('a', 4, 4);
    item.correct.forEach((answer, i) => { answer.collectionOrder = i + 1; });
    item.distractors.forEach(answer => { answer.spawnDelay = 9; });
    const plans = Array.from({ length: 60 }, () => planDuel(item, 2));
    expect(new Set(plans.map(plan => plan[0].role)).size).toBe(2);
    expect(new Set(plans.map(plan => plan.find(c => c.role === 'correct')?.entry.entry.word)).size).toBeGreaterThan(1);
  });
});

describe('duel rules', () => {
  const three = () => [round('a', 2, 2), round('b', 2, 2), round('c', 2, 2)];

  it('keeps several rounds on the way and moves on right after a hit', () => {
    const { engine, shoot, decisions } = flight(2, three());
    expect(engine.rounds).toHaveLength(3);
    shoot('distractor');
    expect(decisions.map(d => [d.event, d.points])).toEqual([['distractor_shot', 100]]);
    expect(engine.current?.index).toBe(1);
    expect(shoot('distractor')).toBeTruthy();
    expect(engine).toMatchObject({ score: 200, streak: 2, health: 10 });
  });

  it('shows a mistake for a moment, costs energy and blocks further shots meanwhile', () => {
    const { engine, shoot, run } = flight(2, three());
    shoot('correct');
    expect(engine).toMatchObject({ score: -100, health: 9, streak: 0 });
    expect(engine.rounds[0].result).toBe('error');
    expect(shoot('distractor')).toBeUndefined();
    run(HOLD.error + 0.1);
    expect(shoot('distractor')).toBeTruthy();
  });

  it('collects the right words when asked to, and counts a wrong one as a mistake', () => {
    const { engine, decisions, shoot, run } = flight(4, three(), 1, 10, 'right');
    shoot('correct');
    expect(engine.current?.index).toBe(0);
    shoot('correct');
    expect(engine).toMatchObject({ score: 200, streak: 2, health: 10 });
    // The solved round waits for its last word, but the next one can already be answered.
    const y = engine.rounds[0].y;
    run(PULL / 2);
    expect(engine.rounds[0].y).toBe(y);
    shoot('distractor');
    expect(engine).toMatchObject({ score: 100, streak: 0, health: 9 });
    expect(decisions.map(d => d.event)).toEqual(['correct_collected', 'correct_collected', 'distractor_hit_ship']);
    run(HOLD.error + 12);
    expect(decisions[3]).toMatchObject({ event: 'correct_reached_base', points: 0 });
  });

  it('asks for every wrong word of four', () => {
    const { engine, shoot } = flight(4, three());
    shoot('distractor');
    expect(engine.current?.index).toBe(0);
    shoot('distractor');
    expect(engine.current?.index).toBe(1);
  });

  it('counts a round that falls through as missed, and stands still in zen', () => {
    const falling = flight(2, three());
    falling.run(8);
    expect(falling.decisions[0].event).toBe('distractor_reached_base');
    expect(falling.engine.health).toBeLessThan(10);
    const zen = flight(2, three(), 0);
    zen.run(60);
    expect(zen.decisions).toHaveLength(0);
  });

  it('lets a shield from five hits absorb the next mistake', () => {
    const { engine, shoot } = flight(2, Array.from({ length: 7 }, (_, i) => round('r' + i, 1, 1)));
    for (let i = 0; i < 5; i++) shoot('distractor');
    expect(engine.shielded).toBe(true);
    shoot('correct');
    expect(engine).toMatchObject({ shielded: false, health: 10 });
  });

  it('ends once, after the last round or without energy', () => {
    const done = flight(2, [round('a', 1, 1)]);
    done.shoot('distractor');
    done.run(2);
    expect(done.onEnd.mock.calls).toEqual([[true]]);
    const lost = flight(2, three(), 1, 1);
    lost.shoot('correct');
    lost.run(3);
    expect(lost.onEnd.mock.calls).toEqual([[false]]);
  });
});

describe('duel layout', () => {
  it.each([[320, 568], [390, 844], [740, 360], [1024, 768], [1440, 900]])('keeps rounds apart and above the ship at %i × %i', (width, height) => {
    for (const words of [2, 4] as const) {
      const m = duelMetrics(width, height, words);
      expect(m.field.spacing).toBeGreaterThan(m.group);
      expect(m.field.miss).toBeGreaterThan(m.field.read);
      expect(m.field.miss + m.group).toBeLessThan(m.ship.y);
      const { engine } = flight(words, [round('a', 2, 2)]);
      const active = { ...engine.current!, y: m.field.read };
      active.choices.forEach((_, i) => expect(wordAt(m, active, wordCentre(m, active, i))).toBe(i));
      if (words === 4) expect(wordAt(m, active, { x: width / 2, y: 0 })).toBe(-1);
    }
  });
});
