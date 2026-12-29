import { buildPlaySearch, parsePlayLocation } from '@/navigation/playLocation';

export const googleCallback = '/login/google';

// Rebuild game links from recognised parameters only. Avoid carrying an auth
// code, a Vercel share link or an external redirect through the login flow.
export function loginDestination(raw: string | null): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\') || /[\t\n\r]/.test(raw)) return '/';
  const url = new URL(raw, window.location.origin);
  if (url.origin !== window.location.origin) return '/';
  if (/^\/editor(\/|$)/.test(url.pathname)) return url.pathname;
  if (url.pathname !== '/') return '/';
  const query = buildPlaySearch(parsePlayLocation(url.search));
  return query ? '/?' + query : '/';
}

export function loginPath(destination = window.location.pathname + window.location.search) {
  const path = loginDestination(destination);
  return path === '/' ? '/login' : '/login?redirect=' + encodeURIComponent(path);
}
