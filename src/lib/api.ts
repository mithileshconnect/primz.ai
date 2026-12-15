import { supabase } from './supabase';

export async function api<T = unknown>(path: string, init: RequestInit = {}): Promise<T> {
  if (!supabase) throw new Error('Supabase is not configured. Add the VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY values.');
  const { data } = await supabase.auth.getSession();
  const headers = new Headers(init.headers || {});
  headers.set('content-type', 'application/json');
  if (data.session?.access_token) headers.set('authorization', `Bearer ${data.session.access_token}`);
  const response = await fetch(path, { ...init, headers, cache: 'no-store' });
  const result = await response.json().catch(() => ({})) as T & { error?: string };
  if (!response.ok) throw new Error(result.error || `Request failed (${response.status}).`);
  return result;
}
