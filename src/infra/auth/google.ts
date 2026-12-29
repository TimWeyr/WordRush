import { AuthClient } from '@supabase/supabase-js';
import { supabase } from '../supabase/client';
import { googleCallback, loginDestination } from './loginPath';

const prefix = 'wordrush.google.';
const pending = prefix + 'destination';
const authUrl = import.meta.env.VITE_SUPABASE_URL?.replace(/\/+$/, '') + '/auth/v1';
const apikey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export async function googleAvailable(signal: AbortSignal): Promise<boolean> {
  if (!apikey || !import.meta.env.VITE_SUPABASE_URL) return false;
  const response = await fetch(authUrl + '/settings', { headers: { apikey }, signal, cache: 'no-store' });
  if (!response.ok) throw new Error('Auth settings unavailable');
  return (await response.json()).external?.google === true;
}

// Keep the verifier in this tab. The application's existing session client
// still owns sign-out, refresh and email verification/recovery links.
let oauth: InstanceType<typeof AuthClient> | undefined;
function googleAuth() {
  return oauth ??= new AuthClient({
    url: authUrl, headers: { apikey }, flowType: 'pkce',
    storageKey: prefix + 'pkce',
    storage: {
      getItem: key => sessionStorage.getItem(key),
      removeItem: key => sessionStorage.removeItem(key),
      // Persist PKCE state only. Don't keep an extra copy of the session or Google tokens.
      setItem: (key, value) => {
        if (key !== prefix + 'pkce') sessionStorage.setItem(key, value);
      },
    },
    skipAutoInitialize: true, detectSessionInUrl: false, autoRefreshToken: false,
  });
}

function clearAttempt() {
  for (const key of Object.keys(sessionStorage)) {
    if (key.startsWith(prefix)) sessionStorage.removeItem(key);
  }
}

export async function beginGoogle(destination: string) {
  clearAttempt();
  sessionStorage.setItem(pending, loginDestination(destination));
  try {
    const { data, error } = await googleAuth().signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin + googleCallback, skipBrowserRedirect: true },
    });
    if (error || !data.url) throw new Error('Google unavailable');
    return data.url;
  } catch (error) {
    clearAttempt();
    throw error;
  }
}

export async function finishGoogle(url: URL) {
  let destination = '/';
  try {
    const saved = sessionStorage.getItem(pending);
    if (!saved) throw new Error('No pending login');
    destination = loginDestination(saved);
    const fragment = new URLSearchParams(url.hash.slice(1));
    const problem = url.searchParams.get('error') || fragment.get('error');
    if (problem === 'access_denied') return { destination, error: 'Anmeldung mit Google abgebrochen.' };
    const code = url.searchParams.get('code');
    if (problem || !code) throw new Error('Missing authorization code');
    const { data, error } = await googleAuth().exchangeCodeForSession(code);
    if (error || !data.session) throw new Error('Code exchange failed');
    const { access_token, refresh_token } = data.session;
    const result = await supabase.auth.setSession({ access_token, refresh_token });
    if (result.error || !result.data.session) throw new Error('Session unavailable');
    return { destination, error: null };
  } catch {
    return { destination, error: 'Die Anmeldung mit Google ist fehlgeschlagen. Bitte versuche es noch einmal.' };
  } finally {
    try { clearAttempt(); } catch { /* Storage is disabled. */ }
  }
}
