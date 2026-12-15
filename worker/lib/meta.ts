import type { Env } from '../types';

export interface InstagramProfile { user_id: string; username: string; account_type?: string }
export interface UnifiedLoginToken { access_token: string; expires_in?: number }

function graphVersion(env: Env): string { return env.META_GRAPH_VERSION || 'v27.0'; }

function graphError(data: { error?: { message?: string }; error_description?: string }, fallback: string): string {
  return data.error?.message || data.error_description || fallback;
}

/** Exchange the authorization code returned by Facebook Login for Business / Unified Login. */
export async function exchangeUnifiedLoginCode(env: Env, code: string): Promise<UnifiedLoginToken> {
  if (!env.META_APP_ID || !env.META_APP_SECRET || !env.META_REDIRECT_URI) {
    throw new Error('Meta OAuth credentials are incomplete.');
  }
  const url = new URL(`https://graph.facebook.com/${graphVersion(env)}/oauth/access_token`);
  url.searchParams.set('client_id', env.META_APP_ID);
  url.searchParams.set('client_secret', env.META_APP_SECRET);
  url.searchParams.set('redirect_uri', env.META_REDIRECT_URI);
  url.searchParams.set('code', code);
  const response = await fetch(url);
  const data = await response.json() as UnifiedLoginToken & { error?: { message?: string }; error_description?: string };
  if (!response.ok || !data.access_token) {
    throw new Error(graphError(data, 'Meta authorization code exchange failed.'));
  }
  return data;
}

/** Lists Instagram professional accounts explicitly assigned to the business integration token. */
export async function getAssignedInstagramAccounts(env: Env, token: string): Promise<InstagramProfile[]> {
  const url = new URL(`https://graph.facebook.com/${graphVersion(env)}/me/assigned_instagram_accounts`);
  url.searchParams.set('fields', 'id,username,account_type');
  url.searchParams.set('access_token', token);
  const response = await fetch(url);
  const data = await response.json() as {
    data?: Array<{ id?: string; username?: string; account_type?: string }>;
    error?: { message?: string };
  };
  if (!response.ok || !Array.isArray(data.data)) {
    throw new Error(graphError(data, 'Could not retrieve the Instagram accounts shared with Primz.'));
  }
  return data.data
    .filter((account) => Boolean(account.id && account.username))
    .map((account) => ({
      user_id: account.id as string,
      username: account.username as string,
      account_type: account.account_type,
    }));
}

/** Legacy Instagram Login refresh helper. Unified Login configurations set to Never do not need token refresh. */
export async function refreshLongLivedToken(env: Env, token: string): Promise<{ access_token: string; expires_in?: number }> {
  const url = new URL(`https://graph.facebook.com/${graphVersion(env)}/oauth/access_token`);
  url.searchParams.set('grant_type', 'fb_exchange_token');
  url.searchParams.set('client_id', env.META_APP_ID || '');
  url.searchParams.set('client_secret', env.META_APP_SECRET || '');
  url.searchParams.set('fb_exchange_token', token);
  const response = await fetch(url);
  const data = await response.json() as { access_token?: string; expires_in?: number; error?: { message?: string } };
  if (!response.ok || !data.access_token) {
    throw new Error(data.error?.message || 'Meta token refresh failed. Reconnect the Instagram account.');
  }
  return data as { access_token: string; expires_in?: number };
}

export async function sendInstagramMessage(env: Env, igUserId: string, recipientId: string, text: string, accessToken: string): Promise<{ message_id?: string }> {
  const url = new URL(`https://graph.facebook.com/${graphVersion(env)}/${encodeURIComponent(igUserId)}/messages`);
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
  const url = new URL(`https://graph.facebook.com/${graphVersion(env)}/${encodeURIComponent(commentId)}/replies`);
  url.searchParams.set('access_token', accessToken);
  const form = new URLSearchParams({ message: text });
  const response = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: form });
  const data = await response.json() as { error?: { message?: string } };
  if (!response.ok || data.error) throw new Error(data.error?.message || 'Instagram did not accept the comment reply.');
}
