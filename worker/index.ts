import type { AuthUser, Env, WorkerExecutionContext } from './types';
import { getAuthUser } from './lib/auth';
import { dbRequest, q } from './lib/db';
import { decryptToken, encryptToken, createOAuthState, verifyOAuthState, verifyMetaSignature } from './lib/crypto';
import { exchangeUnifiedLoginCode, getAssignedInstagramAccounts, refreshLongLivedToken, sendInstagramMessage } from './lib/meta';
import { generateBusinessReply } from './lib/ai';
import { processInstagramWebhook } from './lib/automations';
import { error, json, readJson, redirect } from './lib/http';

interface InstagramConnection {
  id: string; user_id: string; ig_user_id: string; username: string; account_type?: string;
  encrypted_access_token: string; token_expires_at?: string | null; last_refreshed_at?: string | null; scopes?: string[];
}
interface Conversation {
  id: string; user_id: string; connection_id: string; external_id: string; username?: string;
  ai_enabled: boolean; human_takeover: boolean; last_inbound_at?: string | null;
}

async function requireUser(request: Request, env: Env): Promise<AuthUser> {
  const user = await getAuthUser(request, env);
  if (!user) throw new Response(JSON.stringify({ error: 'Please sign in again.' }), { status: 401, headers: { 'content-type': 'application/json' } });
  return user;
}

function appUrl(request: Request, env: Env): string {
  return (env.APP_URL || new URL(request.url).origin).replace(/\/$/, '');
}

async function connectionForUser(env: Env, userId: string): Promise<InstagramConnection | null> {
  const rows = await dbRequest<InstagramConnection[]>(env, `instagram_connections?select=id,user_id,ig_user_id,username,account_type,encrypted_access_token,token_expires_at,last_refreshed_at,scopes&user_id=eq.${q(userId)}&disconnected_at=is.null&limit=1`);
  return rows[0] || null;
}

function adminAllowed(user: AuthUser, env: Env): boolean {
  const admins = (env.ADMIN_EMAILS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  return Boolean(user.email && admins.includes(user.email.toLowerCase()));
}

async function hashOAuthState(state: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(state)));
  return [...digest].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function issueOAuthState(env: Env, userId: string): Promise<string> {
  const state = await createOAuthState(env, userId);
  const hash = await hashOAuthState(state);
  const now = new Date();
  await dbRequest(env, 'oauth_states', {
    method: 'POST', headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({ state_hash: hash, user_id: userId, expires_at: new Date(now.getTime() + 10 * 60 * 1000).toISOString() }),
  });
  await dbRequest(env, `oauth_states?expires_at=lt.${q(now.toISOString())}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
  return state;
}

async function consumeOAuthState(env: Env, state: string): Promise<string | null> {
  const verifiedUserId = await verifyOAuthState(env, state);
  if (!verifiedUserId) return null;
  const hash = await hashOAuthState(state);
  const rows = await dbRequest<Array<{ user_id: string }>>(env, `oauth_states?select=user_id&state_hash=eq.${q(hash)}&user_id=eq.${q(verifiedUserId)}&consumed_at=is.null&expires_at=gt.${q(new Date().toISOString())}`, {
    method: 'PATCH', headers: { Prefer: 'return=representation' },
    body: JSON.stringify({ consumed_at: new Date().toISOString() }),
  });
  return rows[0]?.user_id || null;
}

async function handleConnect(request: Request, env: Env): Promise<Response> {
  const user = await requireUser(request, env);
  if (!env.META_APP_ID || !env.META_LOGIN_CONFIG_ID || !env.META_REDIRECT_URI) {
    return error('Instagram connection is not configured yet. Add META_APP_ID, META_LOGIN_CONFIG_ID and META_REDIRECT_URI to the Worker environment.', 503);
  }
  const state = await issueOAuthState(env, user.id);
  const url = new URL('https://www.facebook.com/dialog/oauth');
  url.searchParams.set('client_id', env.META_APP_ID);
  url.searchParams.set('config_id', env.META_LOGIN_CONFIG_ID);
  url.searchParams.set('redirect_uri', env.META_REDIRECT_URI);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('override_default_response_type', 'true');
  url.searchParams.set('display', 'popup');
  url.searchParams.set('prompt', 'login');
  url.searchParams.set('state', state);
  return json({ url: url.toString() });
}

async function handleInstagramCallback(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const base = appUrl(request, env);
  if (url.searchParams.has('error')) {
    const detail = url.searchParams.get('error_description') || url.searchParams.get('error') || 'Instagram authorization was cancelled.';
    return redirect(`${base}/instagram?error=${encodeURIComponent(detail)}`);
  }
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state') || '';
  if (!code || !state) return redirect(`${base}/instagram?error=${encodeURIComponent('Instagram did not return an authorization code.')}`);
  const userId = await consumeOAuthState(env, state);
  if (!userId) return redirect(`${base}/instagram?error=${encodeURIComponent('Instagram connection expired. Please try again.')}`);
  try {
    const token = await exchangeUnifiedLoginCode(env, code);
    const assignedAccounts = await getAssignedInstagramAccounts(env, token.access_token);
    if (assignedAccounts.length === 0) {
      throw new Error('No Instagram professional account was shared with Primz. During Meta login, select an eligible Instagram account in your business portfolio and grant the requested access.');
    }
    if (assignedAccounts.length > 1) {
      throw new Error('More than one Instagram account was shared. This Primz workspace currently supports one connected Instagram account; reconnect and select only one.');
    }
    const profile = assignedAccounts[0];
    // This configuration is set to a non-expiring System User token, so no legacy Instagram token exchange/refresh is used.
    const encrypted = await encryptToken(env, token.access_token);
    const expiresAt = null;
    const accountOwner = await dbRequest<Array<{ id: string; user_id: string }>>(env, `instagram_connections?select=id,user_id&ig_user_id=eq.${q(profile.user_id)}&limit=1`);
    if (accountOwner[0] && accountOwner[0].user_id !== userId) {
      throw new Error('This Instagram account is already connected to another Primz workspace.');
    }
    const existingAccount = await dbRequest<Array<{ id: string }>>(env, `instagram_connections?select=id&user_id=eq.${q(userId)}&ig_user_id=eq.${q(profile.user_id)}&limit=1`);
    const connectionPayload = {
      username: profile.username,
      account_type: profile.account_type || null,
      encrypted_access_token: encrypted,
      token_expires_at: expiresAt,
      scopes: ['instagram_basic', 'instagram_manage_messages', 'instagram_manage_comments'],
      last_refreshed_at: null,
      disconnected_at: null,
    };
    if (existingAccount[0]) {
      await dbRequest(env, `instagram_connections?user_id=eq.${q(userId)}&disconnected_at=is.null&id=neq.${q(existingAccount[0].id)}`, {
        method: 'PATCH', headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ disconnected_at: new Date().toISOString(), encrypted_access_token: '' }),
      });
      await dbRequest(env, `instagram_connections?id=eq.${q(existingAccount[0].id)}&user_id=eq.${q(userId)}`, {
        method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(connectionPayload),
      });
    } else {
      // Preserve the previous account's conversation history, but remove its ability to receive/send messages.
      await dbRequest(env, `instagram_connections?user_id=eq.${q(userId)}&disconnected_at=is.null`, {
        method: 'PATCH', headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ disconnected_at: new Date().toISOString(), encrypted_access_token: '' }),
      });
      await dbRequest(env, 'instagram_connections', {
        method: 'POST', headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ user_id: userId, ig_user_id: profile.user_id, ...connectionPayload }),
      });
    }
    return redirect(`${base}/instagram?connected=1`);
  } catch (cause) {
    console.error('Instagram OAuth callback failed', cause);
    const message = cause instanceof Error ? cause.message : 'Instagram connection failed.';
    return redirect(`${base}/instagram?error=${encodeURIComponent(message.slice(0, 220))}`);
  }
}

async function handleInstagramStatus(request: Request, env: Env): Promise<Response> {
  const user = await requireUser(request, env);
  const connection = await connectionForUser(env, user.id);
  if (!connection) return json({ connected: false, account: null });
  let tokenState = 'valid';
  let expiresAt = connection.token_expires_at || null;
  try {
    const token = await decryptToken(env, connection.encrypted_access_token);
    const expiry = expiresAt ? new Date(expiresAt).getTime() : 0;
    const lastRefresh = connection.last_refreshed_at ? new Date(connection.last_refreshed_at).getTime() : 0;
    if (expiry > Date.now() && expiry - Date.now() < 7 * 24 * 60 * 60 * 1000 && (!lastRefresh || Date.now() - lastRefresh > 24 * 60 * 60 * 1000)) {
      const refreshed = await refreshLongLivedToken(env, token);
      const nextExpiry = refreshed.expires_in ? new Date(Date.now() + refreshed.expires_in * 1000).toISOString() : expiresAt;
      await dbRequest(env, `instagram_connections?id=eq.${q(connection.id)}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ encrypted_access_token: await encryptToken(env, refreshed.access_token), token_expires_at: nextExpiry, last_refreshed_at: new Date().toISOString() }) });
      expiresAt = nextExpiry || null;
    } else if (expiry && expiry <= Date.now()) tokenState = 'expired';
  } catch (cause) { tokenState = 'refresh_required'; console.error('Instagram token refresh check failed', cause); }
  return json({ connected: true, token_state: tokenState, account: { username: connection.username, ig_user_id: connection.ig_user_id, account_type: connection.account_type || null, connected_at: null, token_expires_at: expiresAt, token_state: tokenState } });
}

async function handleDisconnect(request: Request, env: Env): Promise<Response> {
  const user = await requireUser(request, env);
  await dbRequest(env, `instagram_connections?user_id=eq.${q(user.id)}&disconnected_at=is.null`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ disconnected_at: new Date().toISOString(), encrypted_access_token: '' }) });
  return json({ ok: true });
}

async function handleWebhook(request: Request, env: Env, ctx: WorkerExecutionContext): Promise<Response> {
  if (request.method === 'GET') {
    const url = new URL(request.url);
    const mode = url.searchParams.get('hub.mode');
    const token = url.searchParams.get('hub.verify_token');
    const challenge = url.searchParams.get('hub.challenge');
    if (mode === 'subscribe' && token && env.META_WEBHOOK_VERIFY_TOKEN && token === env.META_WEBHOOK_VERIFY_TOKEN && challenge) {
      return new Response(challenge, { status: 200, headers: { 'content-type': 'text/plain' } });
    }
    return error('Webhook verification failed.', 403);
  }
  if (request.method !== 'POST') return error('Method not allowed.', 405);
  if (!env.META_APP_SECRET) return error('Meta webhook secret is not configured.', 503);
  const raw = await request.text();
  if (raw.length > 1_000_000) return error('Webhook payload too large.', 413);
  const valid = await verifyMetaSignature(env.META_APP_SECRET, raw, request.headers.get('x-hub-signature-256'));
  if (!valid) return error('Invalid webhook signature.', 401);
  let payload: Record<string, unknown>;
  try { payload = JSON.parse(raw) as Record<string, unknown>; } catch { return error('Invalid webhook JSON.', 400); }
  ctx.waitUntil(processInstagramWebhook(env, payload).catch((cause) => console.error('Webhook processing failed', cause)));
  return json({ received: true });
}

async function handleAiTest(request: Request, env: Env): Promise<Response> {
  const user = await requireUser(request, env);
  const body = await readJson<{ message?: string }>(request, 8_000);
  const prompt = String(body.message || '').trim();
  if (!prompt || prompt.length > 1_000) return error('Enter a message between 1 and 1,000 characters.');
  const knowledge = await dbRequest<Array<{ entry_type: string; title: string; content: string }>>(env, `business_knowledge?select=entry_type,title,content&user_id=eq.${q(user.id)}&order=created_at.asc`);
  const reply = await generateBusinessReply(env, knowledge, [], prompt);
  return json({ reply });
}

async function handleConversationReply(request: Request, env: Env, conversationId: string): Promise<Response> {
  const user = await requireUser(request, env);
  const body = await readJson<{ message?: string }>(request, 8_000);
  const message = String(body.message || '').trim();
  if (!message || message.length > 1_000) return error('Enter a message between 1 and 1,000 characters.');
  const conversations = await dbRequest<Conversation[]>(env, `conversations?select=*&id=eq.${q(conversationId)}&user_id=eq.${q(user.id)}&limit=1`);
  const conversation = conversations[0];
  if (!conversation) return error('Conversation not found.', 404);
  if (!conversation.last_inbound_at || Date.now() - new Date(conversation.last_inbound_at).getTime() > 24 * 60 * 60 * 1000) {
    return error('This conversation is outside Instagram’s standard 24-hour messaging window. Primz will not send this message.', 409);
  }
  const connections = await dbRequest<InstagramConnection[]>(env, `instagram_connections?select=id,user_id,ig_user_id,encrypted_access_token,token_expires_at,last_refreshed_at&user_id=eq.${q(user.id)}&id=eq.${q(conversation.connection_id)}&limit=1`);
  const connection = connections[0];
  if (!connection) return error('Connect Instagram before replying.', 409);
  let token = await decryptToken(env, connection.encrypted_access_token);
  const expiry = connection.token_expires_at ? new Date(connection.token_expires_at).getTime() : 0;
  const lastRefresh = connection.last_refreshed_at ? new Date(connection.last_refreshed_at).getTime() : 0;
  if (expiry && expiry <= Date.now()) return error('Instagram access token expired. Reconnect the account.', 409);
  if (expiry && expiry - Date.now() < 7 * 24 * 60 * 60 * 1000 && (!lastRefresh || Date.now() - lastRefresh > 24 * 60 * 60 * 1000)) {
    const refreshed = await refreshLongLivedToken(env, token);
    token = refreshed.access_token;
    await dbRequest(env, `instagram_connections?id=eq.${q(connection.id)}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ encrypted_access_token: await encryptToken(env, token), token_expires_at: refreshed.expires_in ? new Date(Date.now() + refreshed.expires_in * 1000).toISOString() : connection.token_expires_at, last_refreshed_at: new Date().toISOString() }) });
  }
  const result = await sendInstagramMessage(env, connection.ig_user_id, conversation.external_id, message, token);
  await dbRequest(env, 'messages', {
    method: 'POST', headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({ user_id: user.id, conversation_id: conversation.id, connection_id: connection.id, external_message_id: result.message_id || null, direction: 'outbound', content: message, sent_by: 'human' }),
  });
  await dbRequest(env, `conversations?id=eq.${q(conversation.id)}&user_id=eq.${q(user.id)}`, {
    method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ last_message: message, last_message_at: new Date().toISOString(), ai_enabled: false, human_takeover: true }),
  });
  return json({ ok: true, message_id: result.message_id || null });
}

async function handleConversationAi(request: Request, env: Env, conversationId: string): Promise<Response> {
  const user = await requireUser(request, env);
  const body = await readJson<{ enabled?: boolean }>(request, 2_000);
  if (typeof body.enabled !== 'boolean') return error('enabled must be true or false.');
  const rows = await dbRequest<Array<{ id: string }>>(env, `conversations?select=id&id=eq.${q(conversationId)}&user_id=eq.${q(user.id)}&limit=1`);
  if (!rows[0]) return error('Conversation not found.', 404);
  await dbRequest(env, `conversations?id=eq.${q(conversationId)}&user_id=eq.${q(user.id)}`, {
    method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ ai_enabled: body.enabled, human_takeover: !body.enabled }),
  });
  return json({ ok: true, enabled: body.enabled });
}

async function handleCreatePayment(request: Request, env: Env): Promise<Response> {
  const user = await requireUser(request, env);
  const body = await readJson<{ planCode?: string; paymentReference?: string }>(request, 4_000);
  const planCode = String(body.planCode || '').trim();
  const paymentReference = String(body.paymentReference || '').trim();
  if (!planCode || !paymentReference || paymentReference.length > 160) return error('A plan and payment reference are required.');
  const plans = await dbRequest<Array<{ code: string; amount_paise: number; currency: string; duration_days: number }>>(env, `billing_plans?select=code,amount_paise,currency,duration_days&code=eq.${q(planCode)}&active=eq.true&limit=1`);
  if (!plans[0]) return error('That plan is not available.', 404);
  const plan = plans[0];
  if (Number(plan.amount_paise) <= 0) return error('This plan has no price configured yet.');
  const payment = await dbRequest<Array<{ id: string; status: string }>>(env, 'payment_records?select=id,status', {
    method: 'POST', headers: { Prefer: 'return=representation' },
    body: JSON.stringify({ user_id: user.id, plan_code: plan.code, amount_paise: plan.amount_paise, currency: plan.currency, payment_reference: paymentReference, status: 'pending' }),
  });
  await dbRequest(env, 'subscriptions?on_conflict=user_id', {
    method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({ user_id: user.id, plan_code: plan.code, status: 'pending' }),
  });
  return json({ ok: true, payment: payment[0] || null }, 201);
}

async function handleAdminPayments(request: Request, env: Env, paymentId?: string): Promise<Response> {
  const user = await requireUser(request, env);
  if (!adminAllowed(user, env)) return error('Admin access required.', 403);
  if (request.method === 'GET') {
    const rows = await dbRequest<unknown>(env, 'payment_records?select=*&order=created_at.desc&limit=100');
    return json({ payments: rows });
  }
  if (!paymentId) return error('Payment ID is required.', 400);
  const body = await readJson<{ decision?: string; note?: string }>(request, 4_000);
  if (!['verified', 'rejected'].includes(String(body.decision))) return error('Decision must be verified or rejected.');
  const paymentRows = await dbRequest<Array<{ id: string; user_id: string; plan_code: string; status: string }>>(env, `payment_records?select=id,user_id,plan_code,status&id=eq.${q(paymentId)}&limit=1`);
  const payment = paymentRows[0];
  if (!payment) return error('Payment not found.', 404);
  const reviewed = await dbRequest<Array<{ id: string }>>(env, `payment_records?select=id&id=eq.${q(paymentId)}&status=eq.pending`, {
    method: 'PATCH', headers: { Prefer: 'return=representation' },
    body: JSON.stringify({ status: body.decision, verified_by: user.id, verified_at: new Date().toISOString(), admin_note: String(body.note || '').slice(0, 500) }),
  });
  if (!reviewed.length) return error('This payment has already been reviewed.', 409);
  if (body.decision === 'verified') {
    const plans = await dbRequest<Array<{ duration_days: number }>>(env, `billing_plans?select=duration_days&code=eq.${q(payment.plan_code)}&limit=1`);
    const duration = Math.max(1, Number(plans[0]?.duration_days || 30));
    const current = await dbRequest<Array<{ expires_at?: string | null }>>(env, `subscriptions?select=expires_at&user_id=eq.${q(payment.user_id)}&limit=1`);
    const now = new Date();
    const existingExpiry = current[0]?.expires_at ? new Date(current[0].expires_at) : null;
    const starts = existingExpiry && existingExpiry > now ? existingExpiry : now;
    const expires = new Date(starts.getTime() + duration * 86_400_000);
    await dbRequest(env, 'subscriptions?on_conflict=user_id', {
      method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({ user_id: payment.user_id, plan_code: payment.plan_code, status: 'active', starts_at: starts.toISOString(), expires_at: expires.toISOString(), verified_by: user.id }),
    });
  }
  return json({ ok: true });
}

async function routeApi(request: Request, env: Env, ctx: WorkerExecutionContext): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { 'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS', 'access-control-allow-headers': 'authorization,content-type', 'access-control-max-age': '86400' } });
  if (path === '/api/health' && request.method === 'GET') return json({ ok: true, service: 'primz-ai-worker' });
  if (path === '/api/instagram/webhook') return handleWebhook(request, env, ctx);
  if (path === '/api/instagram/callback' && request.method === 'GET') return handleInstagramCallback(request, env);
  if (path === '/api/instagram/connect' && request.method === 'POST') return handleConnect(request, env);
  if (path === '/api/instagram/status' && request.method === 'GET') return handleInstagramStatus(request, env);
  if (path === '/api/instagram/disconnect' && request.method === 'POST') return handleDisconnect(request, env);
  if (path === '/api/ai/test' && request.method === 'POST') return handleAiTest(request, env);
  if (path === '/api/plans' && request.method === 'GET') return json(await dbRequest(env, 'billing_plans?select=code,name,duration_days,amount_paise,currency,sort_order&active=eq.true&order=sort_order.asc'));
  if (path === '/api/payments' && request.method === 'POST') return handleCreatePayment(request, env);
  if (path === '/api/admin/payments' && ['GET'].includes(request.method)) return handleAdminPayments(request, env);
  const adminMatch = /^\/api\/admin\/payments\/([0-9a-f-]+)\/verify$/i.exec(path);
  if (adminMatch && request.method === 'POST') return handleAdminPayments(request, env, adminMatch[1]);
  const replyMatch = /^\/api\/conversations\/([0-9a-f-]+)\/reply$/i.exec(path);
  if (replyMatch && request.method === 'POST') return handleConversationReply(request, env, replyMatch[1]);
  const aiMatch = /^\/api\/conversations\/([0-9a-f-]+)\/ai$/i.exec(path);
  if (aiMatch && request.method === 'PATCH') return handleConversationAi(request, env, aiMatch[1]);
  return error('API route not found.', 404);
}

export default {
  async fetch(request: Request, env: Env, ctx: WorkerExecutionContext): Promise<Response> {
    if (new URL(request.url).pathname.startsWith('/api/')) {
      try { return await routeApi(request, env, ctx); }
      catch (cause) {
        if (cause instanceof Response) return cause;
        console.error('API request failed', cause);
        const message = cause instanceof Error ? cause.message : 'Unexpected server error.';
        return error(message, 500);
      }
    }
    return env.ASSETS.fetch(request);
  },
};
