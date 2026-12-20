// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createElement, StrictMode, act } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { loginDestination, loginPath } from './loginPath';

const setSession = vi.hoisted(() => vi.fn());
vi.mock('../supabase/client', () => ({ supabase: { auth: { setSession } } }));
vi.mock('./AuthContext', () => ({ useAuth: () => ({}) }));
vi.mock('@/components/Toast/ToastContainer', () => ({ useToast: () => ({}) }));

const request = vi.fn();
const base = 'https://app.example';
const game = '/?universe=englisch&theme=music&chapter=hits&level=2';
const callback = '/login/google';

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', request);
  vi.stubEnv('VITE_SUPABASE_URL', base);
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'public-test-key');
  request.mockReset();
  setSession.mockReset();
  sessionStorage.clear();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  history.replaceState(null, '', '/');
});

it('preserves game parameters and editor paths without passing on share links or external URLs', () => {
  expect(loginPath(game + '&_vercel_share=private&code=secret')).toBe('/login?redirect=' + encodeURIComponent(game));
  expect(loginDestination('/editor/en/music')).toBe('/editor/en/music');
  for (const raw of ['//example.com', '/\\example.com', 'https://example.com', '/login/google', '/..//example.com']) {
    expect(loginDestination(raw)).toBe('/');
  }
});

it.each([false, true])('keeps email available and reflects the Google provider flag (%s)', async (enabled) => {
  const { LoginScreen } = await import('@/components/Auth/LoginScreen');
  request.mockResolvedValue(new Response(JSON.stringify({ external: { google: enabled } })));
  const el = document.createElement('div');
  const root = createRoot(el);
  try {
    await act(() => root.render(createElement(BrowserRouter, {}, createElement(LoginScreen))));
    expect(el.querySelector<HTMLButtonElement>('.google-login')?.disabled).toBe(!enabled);
    if (!enabled) expect(el.querySelector('#google-status')?.textContent).toContain('noch nicht');
    expect(el.querySelector<HTMLInputElement>('#email')?.disabled).toBe(false);
  } finally { await act(() => root.unmount()); }
});

it('uses a fixed same-origin PKCE return URL and hands only Supabase credentials to the app once', async () => {
  const { beginGoogle } = await import('./google');
  const { GoogleReturn } = await import('@/components/Auth/LoginScreen');
  sessionStorage.setItem('sessionId', 'existing');
  const url = new URL(await beginGoogle(game));
  expect(url.pathname).toBe('/auth/v1/authorize');
  expect(url.searchParams.get('provider')).toBe('google');
  expect(url.searchParams.get('redirect_to')).toBe(location.origin + callback);
  expect(url.searchParams.get('code_challenge_method')).toBe('s256');
  request.mockResolvedValue(new Response(JSON.stringify({
    access_token: 'test-access', refresh_token: 'test-refresh', provider_token: 'test-provider',
    expires_in: 3600, token_type: 'bearer', user: { id: 'existing-id' },
  })));
  setSession.mockResolvedValue({ data: { session: {} }, error: null });
  history.replaceState(null, '', callback + '?code=single-use');
  const root = createRoot(document.createElement('div'));
  try {
    await act(() => root.render(createElement(StrictMode, {}, createElement(BrowserRouter, {},
      createElement(Routes, {},
        createElement(Route, {path:callback, element:createElement(GoogleReturn)}),
        createElement(Route, {path:'/', element:createElement('div')}),
      ),
    ))));
    await vi.waitFor(() => expect(location.pathname + location.search).toBe(game));
    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0][0]).toBe(base + '/auth/v1/token?grant_type=pkce');
    expect(setSession).toHaveBeenCalledExactlyOnceWith({ access_token:'test-access', refresh_token:'test-refresh' });
    expect(sessionStorage.getItem('sessionId')).toBe('existing');
    expect(sessionStorage.length).toBe(1);
  } finally { await act(() => root.unmount()); }
});

it('handles denial and rejects a callback without an active sign-in', async () => {
  const { beginGoogle, finishGoogle } = await import('./google');
  await beginGoogle(game);
  const denied = await finishGoogle(new URL(callback + '#error=access_denied', base));
  expect(denied.error).toContain('abgebrochen');
  expect(denied.destination).toBe(game);
  expect((await finishGoogle(new URL(callback + '?code=stray', base))).error).toBeTruthy();
  expect(setSession).not.toHaveBeenCalled();
  expect(request).not.toHaveBeenCalled();
});

it('does not log in on a failed exchange', async () => {
  const { beginGoogle, finishGoogle } = await import('./google');
  await beginGoogle(game);
  request.mockResolvedValue(new Response('{"message":"expired"}', {status:400}));
  expect((await finishGoogle(new URL(callback + '?code=expired', base))).error).toBeTruthy();
  expect(setSession).not.toHaveBeenCalled();
  expect(sessionStorage.length).toBe(0);
});
