import type { Env } from '../types';

function base(env: Env): string {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) throw new Error('Supabase server credentials are not configured.');
  return `${env.SUPABASE_URL.replace(/\/$/, '')}/rest/v1/`;
}

export async function dbRequest<T = unknown>(env: Env, path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers || {});
  headers.set('apikey', env.SUPABASE_SERVICE_ROLE_KEY);
  headers.set('authorization', `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`);
  if (!headers.has('content-type') && init.body) headers.set('content-type', 'application/json');
  const response = await fetch(`${base(env)}${path}`, { ...init, headers });
  const text = await response.text();
  if (!response.ok) {
    let detail = text;
    try { detail = (JSON.parse(text) as { message?: string; error?: string }).message || (JSON.parse(text) as { error?: string }).error || text; } catch { /* keep raw response */ }
    throw new Error(`Database request failed (${response.status}): ${detail.slice(0, 400)}`);
  }
  if (!text) return undefined as T;
  return JSON.parse(text) as T;
}

export function q(value: string): string { return encodeURIComponent(value); }
