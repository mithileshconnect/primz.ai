import type { Env } from '../types';

export interface InstagramProfile { user_id: string; username: string; account_type?: string }

function graphVersion(env: Env): string { return env.META_GRAPH_VERSION || 'v27.0'; }

export async function exchangeInstagramCode(env: Env, code: string): Promise<{ access_token: string; user_id?: string; expires_in?: number }> {
  if (!env.META_APP_ID || !env.META_APP_SECRET || !env.META_REDIRECT_URI) throw new Error('Meta OAuth credentials are incomplete.');
  const form = new FormData();
  form.set('client_id', env.META_APP_ID);
  form.set('client_secret', env.META_APP_SECRET);
  form.set('grant_type', 'authorization_code');
  form.set('redirect_uri', env.META_REDIRECT_URI);
  form.set('code', code);
  const response = await fetch('https://api.instagram.com/oauth/access_token', { method: 'POST', body: form });
  const data = await response.json() as { access_token?: string; user_id?: string; expires_in?: number; error_message?: string; error?: { message?: string } };
  if (!response.ok || !data.access_token) throw new Error(data.error_message || data.error?.message || 'Instagram authorization code exchange failed.');
  return data as { access_token: string; user_id?: string; expires_in?: number };
}

export async function exchangeLongLivedToken(env: Env, shortToken: string): Promise<{ access_token: string; expires_in?: number }> {
  if (!env.META_APP_SECRET) throw new Error('META_APP_SECRET is not configured.');
  const url = new URL('https://graph.instagram.com/access_token');
  url.searchParams.set('grant_type', 'ig_exchange');
  url.searchParams.set('client_secret', env.META_APP_SECRET);
  url.searchParams.set('access_token', shortToken);
  const response = await fetch(url);
  const data = await response.json() as { access_token?: string; expires_in?: number; error?: { message?: string } };
  if (!response.ok || !data.access_token) throw new Error(data.error?.message || 'Could not exchange the Instagram token.');
  return data as { access_token: string; expires_in?: number };
}


export async function refreshLongLivedToken(env: Env, token: string): Promise<{ access_token: string; expires_in?: number }> {
  const url = new URL('https://graph.instagram.com/refresh_access_token');
  url.searchParams.set('grant_type', 'ig_refresh_token');
  url.searchParams.set('access_token', token);
  const response = await fetch(url);
  const data = await response.json() as { access_token?: string; expires_in?: number; error?: { message?: string } };
  if (!response.ok || !data.access_token) throw new Error(data.error?.message || 'Instagram token refresh failed. Reconnect your account.');
  return data as { access_token: string; expires_in?: number };
}

export async function getInstagramProfile(env: Env, token: string): Promise<InstagramProfile> {
  const url = new URL(`https://graph.instagram.com/${graphVersion(env)}/me`);
  url.searchParams.set('fields', 'user_id,username,account_type');
  url.searchParams.set('access_token', token);
  const response = await fetch(url);
  const data = await response.json() as InstagramProfile & { id?: string; error?: { message?: string } };
  if (!response.ok || !(data.user_id || data.id) || !data.username) throw new Error(data.error?.message || 'Could not retrieve the Instagram professional account.');
  return { user_id: data.user_id || data.id || '', username: data.username, account_type: data.account_type };
}

export async function sendInstagramMessage(env: Env, igUserId: string, recipientId: string, text: string, accessToken: string): Promise<{ message_id?: string }> {
  const url = new URL(`https://graph.instagram.com/${graphVersion(env)}/${encodeURIComponent(igUserId)}/messages`);
  url.searchParams.set('access_token', accessToken);
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ recipient: { id: recipientId }, message: { text } }),
  });
  const data = await response.json() as { message_id?: string; error?: { message?: string } };
  if (!response.ok || data.error) throw new Error(data.error?.message || 'Instagram did not accept the message.');
  return data;
}

export async function replyToInstagramComment(env: Env, commentId: string, text: string, accessToken: string): Promise<void> {
  const url = new URL(`https://graph.instagram.com/${graphVersion(env)}/${encodeURIComponent(commentId)}/replies`);
  url.searchParams.set('access_token', accessToken);
  const form = new URLSearchParams({ message: text });
  const response = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: form });
  const data = await response.json() as { error?: { message?: string } };
  if (!response.ok || data.error) throw new Error(data.error?.message || 'Instagram did not accept the comment reply.');
}
