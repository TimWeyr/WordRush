// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { FlightReview } from '@/components/FlightReview';
import { LiveTrack } from '@/components/FlightTrack';
import { planReturn } from '@/components/progress/paintReturn';
import { advance, perfect, remainingGoals, segment, startLeg, type Track } from './flightTrack';
import { rememberFlight, takeFlight, type Homecoming } from './orbitProgress';
import type { MoonLayout, ItemLayout } from './GalaxyLayout';
import type { FlightAction } from './ShooterEngine';
import type { Item } from '@/types/content.types';

const empty: Track = { legs: [], count: 1, speed: 0, points: 0 };
function action(event: FlightAction['event'], points: number, speedBonus = 0): FlightAction {
  return { round: 0, word: event, base: 'test', event, points, speedBonus };
}
function item(correct: number[], distractors: number[], ordered = false) {
  return {
    correct: correct.map((points,i) => ({ points, collectionOrder: ordered ? i + 1 : 0 })),
    distractors: distractors.map(points => ({ points })),
  } as Item;
}
afterEach(() => vi.unstubAllGlobals());

describe('flight track', () => {
  it('respects caps, negative legacy values, order credit, learning mode and unknown future selections', () => {
    const rounds = [item([10], [10]), item([20, 40, 90], [-10,-10], true), item([30, 50], [10,10])];
    expect(remainingGoals(rounds, 'shooter', 2, 1)).toEqual([240,220,90,0]);
    expect(remainingGoals(rounds, 'lernmodus', 2, 1)).toEqual([24,22,9,0]);
    expect(remainingGoals(rounds, 'shooter', 1, 1)[0]).toBeUndefined();
    expect(startLeg(empty, 2, 2, 40, 0).goal).toBe(40);
  });

  it('never counts bonus events as words, keeps penalties and separates speed', () => {
    let path = startLeg(empty, 0, 3, 30, 0);
    path = advance(path, action('correct_collected', 14, 4));
    path = advance(path, action('correct_shot', -20));
    path = advance(path, action('distractor_hit_shield', 0));
    path = advance(path);
    expect(path.points).toBe(-10);
    expect(path.speed).toBe(4);
    expect(path.legs[0].marks).toEqual(['ok','error','miss']);
    expect(perfect(path.legs[0])).toBe(false);
    expect(segment(path.legs[0])).toContain('var(--rail-error)');
    expect(advance(path, action('correct_collected', 10))).toBe(path);
    let sweep = startLeg(empty, 0, 2, 40, 0);
    for (const event of [action('correct_collected', 10),action('correct_collected', 10),action('order', 20)]) {
      sweep = advance(sweep, event);
    }
    expect(sweep.legs[0].marks).toHaveLength(2);
    expect(perfect(sweep.legs[0])).toBe(false);
    expect(perfect(advance(sweep).legs[0])).toBe(true);
    expect(sweep.points).toBe(40);
  });

  it('hands off the whole flight once, merging only on the same moon and ring', () => {
    const rounds = ['a','b','a','b'].map((chapter,i) => ({
      chapter, id: 'i'+i, title: 'T', correct: i === 3 ? 0 : 1, played: 3, fraction: (i+.5)/4,
    }));
    const event: Homecoming = { universe: 'u', theme: 't', player: 'p', rounds };
    const moons = ['a','b'].map(id => ({id,chapterId:id} as MoonLayout));
    const items = new Map(moons.map(m => [m.id, rounds.filter(r => r.chapter === m.id)
      .map(r => ({itemId:r.id,level:2} as ItemLayout))]));
    expect(planReturn(event,moons,items).map(s => s.target.itemId)).toEqual(['i0','i1','i2']);
    rounds[0].correct = 30;
    expect(planReturn(event,moons,items).map(s => s.count)).toEqual([31,1]);
    rememberFlight(event);
    expect(takeFlight('p','u','t')).toBe(event);
    expect(takeFlight('p','u','t')).toBeUndefined();
    rememberFlight(event);
    expect(takeFlight('other','u','t')).toBeUndefined();
  });

  it('keeps 102 sections but expands only one round, opens individual corrections and filters', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const node = document.createElement('div');
    document.body.appendChild(node);
    const root = createRoot(node);
    let track = { ...empty, count: 102 };
    const actions: FlightAction[] = [];
    for (let i = 0; i < 102; i++) {
      track = startLeg(track, i, 5, 50, (101-i)*50);
      for (let j = 0; j < 5; j++) {
        const fail = i === 70 && j === 2;
        const a = { ...action(fail ? 'correct_shot' : 'distractor_shot', fail ? -10 : 10),
          word: 'W'+i+'-'+j, round:i, context: 'Korrektur '+i+'-'+j };
        actions.push(a);
        track = advance(track,a);
      }
      track = advance(track);
    }
    try {
      expect(track.goal).toBe(5100);
      await act(() => root.render(createElement(LiveTrack, {track})));
      expect(node.querySelectorAll('.route-rail i')).toHaveLength(102);
      expect(node.querySelectorAll('.leg-dots i')).toHaveLength(5);
      await act(() => root.render(createElement(FlightReview, {actions,score:5080,track})));
      const click = async (selector: string) => {
        await act(() => node.querySelector<HTMLButtonElement>(selector)!.click());
        await new Promise(resolve => requestAnimationFrame(resolve));
      };
      await click('.fr-marks .error');
      expect(node.querySelector('.inspect')?.textContent).toContain('Korrektur 70-2');
      await click('[aria-label="Nächste Runde"]');
      expect(node.querySelector('details[open]')?.getAttribute('data-round')).toBe('71');
      await click('.fr-tools button');
      expect(node.querySelectorAll('details')).toHaveLength(1);
    } finally {
      await act(() => root.unmount());
      node.remove();
    }
  });
});
