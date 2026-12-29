import { googleCallback } from '../auth/loginPath';
// Supabase Client Singleton
// Single instance for entire app

import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  console.warn(
    '⚠️ Supabase credentials not found in environment variables.\n' +
    'Authentication features will not work.\n' +
    'Please create .env.local with VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY'
  );
}

export const supabase = createClient(
  supabaseUrl || 'https://placeholder.supabase.co',
  supabaseAnonKey || 'placeholder-key',
  { auth: { detectSessionInUrl: typeof window === 'undefined' || window.location.pathname !== googleCallback } }
);

