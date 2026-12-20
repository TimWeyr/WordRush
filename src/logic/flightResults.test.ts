// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { Game } from '@/components/Game';
import type { HudSnapshot } from './GameSession';
import type { Theme, Universe } from '@/types/content.types';
import type { FlightAction } from './ShooterEngine';
import { advance, startLeg } from './flightTrack';

const session = vi.hoisted(() => ({ send: (_hud: HudSnapshot) => {} }));
vi.mock('./GameSession', () => ({
  GameSession: class {
    subscribe(fn: typeof session.send) { session.send = fn; return () => {}; }
    start() {}
    stop() {}
    syncSurface() {}
  },
}));
vi.mock('@/infra/auth/AuthContext', () => ({ useAuth: () => ({}) }));
vi.mock('@/infra/providers/LocalProgressProvider', () => ({
  localProgressProvider: { getUISettings: async () => ({}), getLearningState: async () => ({}) },
}));
vi.mock('@/infra/utils/JSONLoader', () => ({
  jsonLoader: { loadChapter: async () => [{ id:'a', level:1, freeTier:true, correct:[{}] }] },
}));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it.each([
  { complete:true, reduced:false },
  { complete:false, reduced:false },
  { complete:true, reduced:true },
])('transfers exactly one rail to the review ($complete, reduced motion $reduced)', async ({complete, reduced}) => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true);
  vi.stubGlobal('matchMedia', () => ({ matches: reduced }));
  vi.stubGlobal('ontouchstart', null);
  const el = document.createElement('div');
  document.body.append(el);
  const root = createRoot(el);
  const action: FlightAction = { round:0, base:'target', word:'Ziel', event:'correct_shot', points:-10 };
  const path = startLeg({count:1, legs:[], speed:0, points:0},0,1,10,0);
  const hud = { score:0, health:1, maxHealth:1, streak:0, currentItemIndex:0, itemCount:1,
    track:path, gameOver:false, chapterComplete:false } as HudSnapshot;
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    return this.closest('.flight-results') ? new DOMRect(30,180,300,10) : new DOMRect(0,80,360,5);
  });
  const animate = vi.fn(() => ({cancel:vi.fn()}));
  const old = Object.getOwnPropertyDescriptor(HTMLElement.prototype,'animate');
  Object.defineProperty(HTMLElement.prototype,'animate',{ configurable:true, value:animate });
  try {
    await act(() => root.render(createElement(Game, {
      universe:{id:'u'} as Universe, theme:{id:'t',chapters:{}} as Theme,
      chapterId:'c',mode:'shooter',onExit:vi.fn(),
    })));
    await act(() => session.send(hud));
    expect(el.querySelectorAll('.flight-hud .route-rail')).toHaveLength(1);
    expect(el.querySelector('.pause-button')).toBeTruthy();
    await act(() => session.send({...hud, chapterComplete:complete, gameOver:!complete, review:[action],
      finalScore:-10, track:advance(advance(path,action)) }));
    expect(el.querySelectorAll('.route-rail')).toHaveLength(1);
    expect(el.querySelector('.flight-results .route-rail input')).toBeTruthy();
    expect(el.querySelector('.flight-hud,.pause-button,.fire-button')).toBeNull();
    expect(animate).toHaveBeenCalledTimes(reduced ? 0 : 1);
    if (!reduced) expect(animate).toHaveBeenCalledWith(
      [{transform:'translate(-30px,-100px) scale(1.2,0.5)'},{transform:'none'}], expect.anything());
  } finally {
    await act(() => root.unmount());
    el.remove();
    if (old) Object.defineProperty(HTMLElement.prototype,'animate',old);
    else Reflect.deleteProperty(HTMLElement.prototype,'animate');
  }
});
