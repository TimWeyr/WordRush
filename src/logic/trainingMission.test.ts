import { describe, expect, it } from 'vitest';
import { dueRounds, insertPartners, repeatRounds } from './trainingMission';
import { chooseAnswers, type AnswerEvent } from './answerSelection';
import type { Change, Snapshot, Summary } from './orbitProgress';
import type { CorrectEntry, Item } from '@/types/content.types';

const row = (id: string, theme = 'p'): Summary => [theme, 'm', id, 1, 4, 0, 0, 0, 'slug-' + id, id];
const snapshot = (ids: string[], history: Change[]): Snapshot => ({ today: '2026-12-29', rows: ids.map(id => row(id)), history });
const item = (word: string): Item => ({
  id: word, roundUuid: 'u-' + word, theme: 'p', chapter: 'm', level: 1, base: { word, type: '', visual: {} },
  correct: [], distractors: [], meta: { difficultyScaling: { speedMultiplierPerReplay: 1, colorContrastFade: false } },
});

describe('training mission', () => {
  it('puts open mistakes first and leaves fresh or untouched rounds out', () => {
    const picks = dueRounds(snapshot(['new', 'today', 'old', 'one', 'two', 'secure', 'faded'], [
      ['faded', 'f', -9, 2], ['secure', 's', -3, 2], ['old', 'o', -2, 1],
      ['today', 't', 0, 1], ['one', 'a', 0, 3], ['two', 'b', 0, 3], ['two', 'c', 0, 3],
    ]));
    expect(picks.map(p => p.slug)).toEqual(['slug-two', 'slug-one', 'slug-faded', 'slug-old']);
    expect(picks[0].practice).toBe(2);
  });

  it('uses only the latest state of an answer', () => {
    expect(dueRounds(snapshot(['r'], [['r', 'a', -4, 3], ['r', 'a', 0, 2]]))).toEqual([]);
  });

  it('keeps the limit', () => {
    const ids = Array.from({ length: 14 }, (_, i) => 'r' + i);
    expect(dueRounds(snapshot(ids, ids.map(id => [id, id, 0, 3])))).toHaveLength(10);
  });

  it('places the mixed-up word right after its round, once', () => {
    const [pero, burro, perro] = ['pero', 'burro', 'perro'].map(item);
    const find = (word: string) => word === 'perro' ? perro : undefined;
    const confused = (i: Item) => i === perro ? [] : ['Perro '];
    const plan = insertPartners([pero, burro], confused, find);
    expect(plan).toEqual({ items: [pero, perro, burro], partners: 1 });
    expect(insertPartners([pero, perro], confused, find)).toEqual({ items: [pero, perro], partners: 0 });
    expect(insertPartners([pero, burro], confused, find, 2).items).toEqual([pero, perro]);
  });

  it('repeats missed and wrong rounds of a flight with their counterpart', () => {
    const items = ['pero', 'burro', 'perro', 'casa'].map(item);
    const again = repeatRounds(items, [
      { round: 0, event: 'distractor_hit_ship', redirect: 'perro' }, { round: 0, event: 'correct_collected' },
      { round: 1, event: 'correct_collected' }, { round: 2, event: 'correct_collected' }, { round: 2, event: 'order' },
      { round: 3, event: 'correct_reached_base' },
    ]);
    expect(again.map(i => i.id)).toEqual(['pero', 'perro', 'casa']);
  });

  it('shows every open mistake before new answers in training only', () => {
    const answers = ['a', 'b', 'c', 'd', 'e'].map(word => ({ uuid: word, entry: { word, type: '' } }) as CorrectEntry);
    const event = (word: string, event_type: string, minute: number): AnswerEvent => ({
      round_uuid: 'r', item_uuid: word, object_type: 'correct', word, event_type, game_mode: 'shooter',
      timestamp: new Date(Date.UTC(2026, 0, 1, 0, minute)).toISOString(),
    });
    const events = [event('c', 'correct_shot', 1), event('d', 'correct_shot', 2),
      event('d', 'correct_reached_base', 3), event('e', 'correct_collected', 0)];
    const names = (training: boolean) => chooseAnswers(answers, 'correct', 3, events, training).map(a => a.uuid);
    expect(names(true).sort()).toEqual(['c', 'd', 'e']);
    expect(names(false).filter(id => id === 'a' || id === 'b')).toHaveLength(2);
  });
});
