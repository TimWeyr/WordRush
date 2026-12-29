import { afterEach, describe, expect, it, vi } from 'vitest';
import { bossHealth, bossRounds, reverseItem, speechLanguage } from './missions';
import { Boss } from '@/effects/Boss';
import { Speaker } from '@/infra/speech';
import type { Item } from '@/types/content.types';

const item = (word: string, chapter = 'm', decoys: [string, string][] = [['Auge', 'ojo'], ['Knolle', 'ajo '], ['Blick', 'Ojo'], ['Leer', '']]) => ({
  id: word, theme: 'p', chapter, base: { word, uuid: 'b' }, correct: [{ uuid: 'c', entry: { word: 'Knoblauch' } }],
  distractors: decoys.map(([w, redirect], i) => ({ uuid: 'd' + i, entry: { word: w }, redirect })),
}) as unknown as Item;

describe('reverse mission', () => {
  it('asks in German, keeps decoys unique and never equal to the solution', () => {
    const turned = reverseItem(item('ajo'))!;
    expect(turned.base.word).toBe('Knoblauch');
    expect(turned.correct[0].entry.word).toBe('ajo');
    expect(turned.distractors.map(d => [d.entry.word, d.redirect])).toEqual([['ojo', 'Auge']]);
    // Progress belongs to the original direction.
    expect([...turned.correct, ...turned.distractors].every(entry => entry.uuid === undefined)).toBe(true);
  });

  it('skips rounds it cannot turn and worlds with mixed directions', () => {
    expect(reverseItem(item('ajo', 'm', []))).toBeUndefined();
    const two = item('ajo');
    two.correct.push(two.correct[0]);
    expect(reverseItem(two)).toBeUndefined();
    expect([speechLanguage('spanisch'), speechLanguage('englisch')]).toEqual(['es-ES', undefined]);
  });
});

describe('boss fight', () => {
  it('covers every moon before repeating one', () => {
    const items = ['a', 'b', 'c'].flatMap(moon => Array.from({ length: 10 }, (_, i) => item(moon + i, moon)));
    const chosen = bossRounds(items);
    expect(chosen).toHaveLength(12);
    expect(new Set(chosen.slice(0, 3).map(i => i.chapter)).size).toBe(3);
    expect(new Set(chosen).size).toBe(12);
    expect(bossRounds(items.slice(0, 2))).toHaveLength(2);
  });

  it('falls after 80 percent of the visible answers', () => {
    const health = bossHealth([item('a'), item('b')], 5, 3);
    expect(health).toBe(7); // 2 × (1 + 3) answers
    const boss = new Boss(health, '#fff');
    for (let i = 0; i < 6; i++) boss.hit();
    expect(boss.defeated).toBe(false);
    boss.hit();
    boss.hit();
    expect([boss.defeated, boss.hp]).toEqual([true, 0]);
  });
});

describe('speaker', () => {
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
  const setup = (langs: string[]) => {
    vi.useFakeTimers();
    const spoken: { onstart?: () => void; onerror?: () => void; text: string }[] = [];
    vi.stubGlobal('SpeechSynthesisUtterance', class { constructor(readonly text: string) {} });
    vi.stubGlobal('window', { speechSynthesis: { getVoices: () => langs.map(lang => ({ lang })), cancel: vi.fn(), speak: (u: never) => spoken.push(u) } });
    return spoken;
  };

  it('stays silent about a word that was heard', () => {
    const spoken = setup(['es-MX']);
    const silent = vi.fn();
    new Speaker('es-ES').speak('*ajo*', silent);
    expect(spoken[0].text).toBe('ajo');
    spoken[0].onstart?.();
    vi.advanceTimersByTime(5000);
    expect(silent).not.toHaveBeenCalled();
  });

  it('reports a missing voice, a blocked start and an error once', () => {
    const silent = vi.fn();
    setup(['de-DE']);
    new Speaker('es-ES').speak('ajo', silent);
    expect(silent).toHaveBeenCalledTimes(1);
    const spoken = setup([]);
    new Speaker('es-ES').speak('ajo', silent);
    vi.advanceTimersByTime(2600);
    spoken[0].onerror?.();
    expect(silent).toHaveBeenCalledTimes(2);
  });

  it('ignores the old word when the next one starts', () => {
    const spoken = setup([]);
    const first = vi.fn();
    const speaker = new Speaker('es-ES');
    speaker.speak('ajo', first);
    speaker.speak('ojo', vi.fn());
    spoken[0].onerror?.();
    speaker.stop();
    vi.advanceTimersByTime(5000);
    expect(first).not.toHaveBeenCalled();
  });
});
