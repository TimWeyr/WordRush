// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { GameStartScreen } from '@/components/GameStartScreen';
import { Game } from '@/components/Game';
import type { Theme, Universe } from '@/types/content.types';

const state = vi.hoisted(() => ({
  user: null as null | {id: string}, loading: false, start: vi.fn(),
}));
vi.mock('@/infra/auth/AuthContext', () => ({ useAuth: () => state }));
vi.mock('./GameSession', () => ({
  GameSession: class {
    constructor({items}: {items: {id:string}[]}) { state.start(items.map(item => item.id)); }
    subscribe() { return () => {}; }
    start() {}
    stop() {}
    syncSurface() {}
  },
}));
vi.mock('@/infra/providers/LocalProgressProvider', () => ({
  localProgressProvider: {
    getUISettings: async () => ({gameplaySettings:(await import('@/config/gameplayPresets')).DEFAULT_GAMEPLAY_SETTINGS}),
    getLearningState: async () => ({}),
  },
}));
vi.mock('@/infra/utils/JSONLoader', () => ({
  jsonLoader: { loadChapter: async () => [
    { id:'first', level:1, freeTier:true, correct:[{}] },
    { id:'second', level:2, freeTier:false, correct:[{}] },
    { id:'draft', level:2, freeTier:true, published:false, correct:[{}] },
  ] },
}));

const el = document.createElement('div');
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true);
  vi.stubGlobal('matchMedia', () => ({matches:true}));
  history.replaceState(null,'','/?universe=englisch&theme=english_grammar&_vercel_share=ignored');
  state.user = null;
  state.loading = false;
  state.start.mockClear();
  document.body.append(el);
  root = createRoot(el);
});
afterEach(async () => {
  await act(() => root.unmount());
  el.remove();
  vi.unstubAllGlobals();
});

const confirm = vi.fn();
const show = (count: number) => act(() => root.render(createElement(BrowserRouter, {},
  createElement(GameStartScreen, {name:'Grammar',itemCount:9,freeTierItemCount:count,colorPrimary:'#abc',
    onConfirm:confirm,onCancel:vi.fn()}))));
it('shows total and playable counts together only for guests', async () => {
  await show(3);
  expect(el.querySelector('.stat-value')?.textContent).toBe('9');
  expect(el.querySelector('.guest-count .stat-value')?.textContent).toBe('3');
  expect(el.querySelector('.primary')?.textContent).toContain('Flug starten');
  await show(9);
  expect(el.querySelector('.guest-count .stat-value')?.textContent).toBe('9');
  state.user = {id:'player'};
  await show(0);
  expect(el.querySelector('.guest-count')).toBeNull();
  expect(el.querySelector('.primary')?.textContent).toContain('Flug starten');
});
it('offers sign-in for a locked selection and preserves only game parameters', async () => {
  await show(0);
  const primary = el.querySelector<HTMLButtonElement>('.launch-button.primary')!;
  expect(primary.textContent).toContain('anmelden');
  await act(() => primary.click());
  expect(confirm).not.toHaveBeenCalled();
  expect(location.pathname).toBe('/login');
  expect(new URLSearchParams(location.search).get('redirect')).toBe('/?universe=englisch&theme=english_grammar');
});
const open = (levelFilter?:number) => act(() => root.render(createElement(Game, {
  universe:{id:'englisch'} as Universe, theme:{id:'english_grammar',chapters:{}} as Theme,
  chapterId:'enggr_tenses',mode:'shooter',onExit:vi.fn(),levelFilter,
})));
it('starts only guest rounds and never includes drafts', async () => {
  await open();
  expect(state.start).toHaveBeenCalledExactlyOnceWith(['first']);
});
it('waits for the account before launching and applies account changes without stale guest filtering', async () => {
  state.loading = true;
  await open(2);
  expect(state.start).not.toHaveBeenCalled();
  expect(el.textContent).not.toContain('Anmeldung erforderlich');
  state.loading = false;
  state.user = {id:'player'};
  await open(2);
  expect(state.start).toHaveBeenCalledExactlyOnceWith(['second']);
  state.user = null;
  await open(2);
  expect(el.textContent).toContain('Anmeldung erforderlich');
  expect(el.querySelector('canvas')).toBeNull();
});
it('distinguishes an empty link from a members-only link', async () => {
  await open(8);
  expect(el.textContent).toContain('Keine spielbare Runde');
  expect(el.textContent).not.toContain('anmelden');
});
