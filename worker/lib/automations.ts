import type { Env } from '../types';
import { dbRequest, q } from './db';
import { decryptToken, encryptToken } from './crypto';
import { generateBusinessReply } from './ai';
import { refreshLongLivedToken, replyToInstagramComment, sendInstagramMessage } from './meta';

interface Connection {
  id: string; user_id: string; ig_user_id: string; username: string; encrypted_access_token: string; token_expires_at?: string | null; last_refreshed_at?: string | null;
}
interface Automation {
  id: string; user_id: string; name: string; trigger_type: string; trigger_config: Record<string, unknown>;
  action_type: string; action_config: Record<string, unknown>; enabled: boolean;
}
interface Conversation {
  id: string; user_id: string; connection_id: string; external_id: string; username?: string;
  ai_enabled: boolean; human_takeover: boolean; last_inbound_at?: string | null;
}

async function logEvent(env: Env, userId: string, type: string, status: 'success'|'skipped'|'failed', detail: string, automationId?: string, conversationId?: string): Promise<void> {
  await dbRequest(env, 'automation_logs', {
    method: 'POST', headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({ user_id: userId, event_type: type, status, detail, automation_id: automationId || null, conversation_id: conversationId || null }),
  });
}

async function claimWebhookEvent(env: Env, eventId: string, eventType: string): Promise<boolean> {
  const inserted = await dbRequest<Array<{ id: string }>>(env, 'webhook_events?select=id&on_conflict=provider_event_id', {
    method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=representation' },
    body: JSON.stringify({ provider_event_id: eventId, event_type: eventType, status: 'processing', received_at: new Date().toISOString() }),
  });
  if (inserted.length) return true;
  const existing = await dbRequest<Array<{ status: string; received_at: string }>>(env, `webhook_events?select=status,received_at&provider_event_id=eq.${q(eventId)}&limit=1`);
  const row = existing[0];
  if (!row || row.status === 'processed' || row.status === 'ignored') return false;
  const stale = Date.now() - new Date(row.received_at).getTime() > 2 * 60 * 1000;
  const canRetry = row.status === 'failed' || row.status === 'received' || (row.status === 'processing' && stale);
  if (!canRetry) return false;
  const filterStatus = row.status;
  const updated = await dbRequest<Array<{ id: string }>>(env, `webhook_events?select=id&provider_event_id=eq.${q(eventId)}&status=eq.${q(filterStatus)}&received_at=eq.${q(row.received_at)}`, {
    method: 'PATCH', headers: { Prefer: 'return=representation' },
    body: JSON.stringify({ status: 'processing', received_at: new Date().toISOString(), error: null }),
  });
  return updated.length > 0;
}

async function finishWebhookEvent(env: Env, eventId: string, status: 'processed'|'failed'|'ignored', detail?: string): Promise<void> {
  await dbRequest(env, `webhook_events?provider_event_id=eq.${q(eventId)}`, {
    method: 'PATCH', headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({ status, processed_at: new Date().toISOString(), error: detail ? detail.slice(0, 500) : null }),
  });
}

async function createOrFindConversation(env: Env, connection: Connection, senderId: string, username?: string, message?: string, at?: string): Promise<Conversation> {
  const existing = await dbRequest<Conversation[]>(env, `conversations?select=*&connection_id=eq.${q(connection.id)}&external_id=eq.${q(senderId)}&limit=1`);
  if (existing[0]) {
    const patch: Record<string, unknown> = { last_message: message || existing[0].last_inbound_at, last_message_at: at || new Date().toISOString(), last_inbound_at: at || new Date().toISOString(), unread_count: 0 };
    if (username) patch.username = username;
    await dbRequest(env, `conversations?id=eq.${q(existing[0].id)}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(patch) });
    return { ...existing[0], ...patch } as Conversation;
  }
  const created = await dbRequest<Conversation[]>(env, 'conversations?select=*', {
    method: 'POST', headers: { Prefer: 'return=representation' },
    body: JSON.stringify({ user_id: connection.user_id, connection_id: connection.id, external_id: senderId, username, last_message: message || null, last_message_at: at || new Date().toISOString(), last_inbound_at: at || new Date().toISOString(), ai_enabled: true, human_takeover: false }),
  });
  if (!created[0]) throw new Error('Conversation could not be created.');
  return created[0];
}

async function getConnection(env: Env, igUserId: string): Promise<Connection | null> {
  const rows = await dbRequest<Connection[]>(env, `instagram_connections?select=id,user_id,ig_user_id,username,encrypted_access_token,token_expires_at,last_refreshed_at&ig_user_id=eq.${q(igUserId)}&disconnected_at=is.null&limit=1`);
  return rows[0] || null;
}

async function matchAutomation(env: Env, userId: string, event: 'dm'|'comment', text: string): Promise<Automation[]> {
  const triggerTypes = event === 'dm' ? ['dm_any','dm_keyword'] : ['comment_any','comment_keyword'];
  const inFilter = `(${triggerTypes.join(',')})`;
  const rows = await dbRequest<Automation[]>(env, `automations?select=*&user_id=eq.${q(userId)}&enabled=eq.true&trigger_type=in.${q(inFilter)}&order=created_at.asc`);
  const normalized = text.toLocaleLowerCase();
  return rows.filter((automation) => {
    if (automation.trigger_type.endsWith('_any')) return true;
    const keyword = String(automation.trigger_config?.keyword || '').trim().toLocaleLowerCase();
    return keyword.length > 0 && normalized.includes(keyword);
  });
}

async function maybeCreateLead(env: Env, conversation: Conversation, username?: string): Promise<void> {
  const found = await dbRequest<Array<{ id: string }>>(env, `leads?select=id&conversation_id=eq.${q(conversation.id)}&limit=1`);
  if (found.length) return;
  await dbRequest(env, 'leads', {
    method: 'POST', headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({ user_id: conversation.user_id, conversation_id: conversation.id, instagram_username: username || null, source: 'instagram_dm', status: 'New' }),
  });
}

async function usableToken(env: Env, connection: Connection): Promise<string> {
  let token = await decryptToken(env, connection.encrypted_access_token);
  const expiresAt = connection.token_expires_at ? new Date(connection.token_expires_at).getTime() : 0;
  const lastRefreshedAt = connection.last_refreshed_at ? new Date(connection.last_refreshed_at).getTime() : 0;
  const oldEnough = !lastRefreshedAt || Date.now() - lastRefreshedAt > 24 * 60 * 60 * 1000;
  if (expiresAt > Date.now() && expiresAt - Date.now() < 7 * 24 * 60 * 60 * 1000 && oldEnough) {
    const refreshed = await refreshLongLivedToken(env, token);
    token = refreshed.access_token;
    await dbRequest(env, `instagram_connections?id=eq.${q(connection.id)}`, {
      method: 'PATCH', headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ encrypted_access_token: await encryptToken(env, token), token_expires_at: refreshed.expires_in ? new Date(Date.now() + refreshed.expires_in * 1000).toISOString() : connection.token_expires_at, last_refreshed_at: new Date().toISOString() }),
    });
  }
  if (expiresAt && expiresAt <= Date.now()) throw new Error('Instagram access token expired. Reconnect the Instagram account.');
  return token;
}

async function executeDm(env: Env, connection: Connection, conversation: Conversation, senderId: string, messageText: string, automation: Automation): Promise<void> {
  if (conversation.human_takeover || !conversation.ai_enabled) {
    await logEvent(env, connection.user_id, 'dm_automation', 'skipped', 'Human takeover or AI pause is active.', automation.id, conversation.id);
    return;
  }
  let reply = '';
  if (automation.action_type === 'text_reply') {
    reply = String(automation.action_config?.reply || automation.action_config?.message || '').trim();
  } else if (automation.action_type === 'qualify') {
    reply = String(automation.action_config?.question || automation.action_config?.reply || 'Thanks for reaching out. What are you looking for so I can guide you?').trim();
  } else if (automation.action_type === 'ai_reply') {
    const [knowledge, history] = await Promise.all([
      dbRequest<Array<{ entry_type: string; title: string; content: string }>>(env, `business_knowledge?select=entry_type,title,content&user_id=eq.${q(connection.user_id)}&order=created_at.asc`),
      dbRequest<Array<{ direction: string; content: string }>>(env, `messages?select=direction,content&conversation_id=eq.${q(conversation.id)}&order=created_at.desc&limit=9`),
    ]);
    // The just-persisted inbound message is passed separately, so exclude it from history.
    reply = await generateBusinessReply(env, knowledge, history.reverse().slice(0, -1).slice(-8), messageText);
  } else if (automation.action_type === 'human_handoff') {
    await dbRequest(env, `conversations?id=eq.${q(conversation.id)}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ ai_enabled: false, human_takeover: true }) });
    await logEvent(env, connection.user_id, 'dm_handoff', 'success', 'Conversation handed to a person.', automation.id, conversation.id);
    return;
  }
  if (!reply) {
    await logEvent(env, connection.user_id, 'dm_automation', 'skipped', 'Automation reply text is empty.', automation.id, conversation.id);
    return;
  }
  const token = await usableToken(env, connection);
  const sent = await sendInstagramMessage(env, connection.ig_user_id, senderId, reply, token);
  await dbRequest(env, 'messages', {
    method: 'POST', headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({ user_id: connection.user_id, conversation_id: conversation.id, connection_id: connection.id, external_message_id: sent.message_id || null, direction: 'outbound', content: reply, sent_by: 'automation' }),
  });
  await dbRequest(env, `conversations?id=eq.${q(conversation.id)}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ last_message: reply, last_message_at: new Date().toISOString() }) });
  await dbRequest(env, `automations?id=eq.${q(automation.id)}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ executions_count: Number((automation as Automation & { executions_count?: number }).executions_count || 0) + 1, last_executed_at: new Date().toISOString() }) });
  await logEvent(env, connection.user_id, 'dm_automation', 'success', 'Instagram reply sent.', automation.id, conversation.id);
}

async function handleMessage(env: Env, entry: Record<string, unknown>, event: Record<string, unknown>): Promise<void> {
  const message = (event.message || {}) as Record<string, unknown>;
  const sender = (event.sender || {}) as Record<string, unknown>;
  const recipient = (event.recipient || {}) as Record<string, unknown>;
  const senderId = String(sender.id || '');
  const igUserId = String(entry.id || recipient.id || '');
  const text = typeof message.text === 'string' ? message.text.trim() : '';
  const mid = String(message.mid || '');
  if (!senderId || !igUserId || !mid || !text || senderId === igUserId) return;
  const connection = await getConnection(env, igUserId);
  if (!connection) return;
  const eventId = `dm:${mid}`;
  if (!await claimWebhookEvent(env, eventId, 'messages')) return;
  try {
    const timestamp = Number(event.timestamp || Date.now());
    const at = new Date(timestamp).toISOString();
    const existing = await createOrFindConversation(env, connection, senderId, undefined, text, at);
    // The unique key keeps the message row idempotent even when an earlier attempt failed after persistence.
    await dbRequest(env, 'messages?on_conflict=connection_id,external_message_id', {
      method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
      body: JSON.stringify({ user_id: connection.user_id, conversation_id: existing.id, connection_id: connection.id, external_message_id: mid, direction: 'inbound', content: text, sent_by: 'instagram' }),
    });
    const conversation = await createOrFindConversation(env, connection, senderId, undefined, text, at);
    await maybeCreateLead(env, conversation);
    const automations = await matchAutomation(env, connection.user_id, 'dm', text);
    const chosen = automations[0];
    if (chosen) await executeDm(env, connection, conversation, senderId, text, chosen);
    await finishWebhookEvent(env, eventId, 'processed');
  } catch (cause) {
    const detail = cause instanceof Error ? cause.message : 'Unknown DM webhook processing failure.';
    await finishWebhookEvent(env, eventId, 'failed', detail);
    throw cause;
  }
}

async function handleComment(env: Env, entry: Record<string, unknown>, value: Record<string, unknown>): Promise<void> {
  const commentId = String(value.id || '');
  const igUserId = String(entry.id || '');
  const text = typeof value.text === 'string' ? value.text.trim() : '';
  const from = (value.from || {}) as Record<string, unknown>;
  if (!commentId || !igUserId || !text || String(from.id || '') === igUserId) return;
  const connection = await getConnection(env, igUserId);
  if (!connection) return;
  const eventId = `comment:${commentId}`;
  if (!await claimWebhookEvent(env, eventId, 'comments')) return;
  try {
    const automations = await matchAutomation(env, connection.user_id, 'comment', text);
    const chosen = automations.find((item) => item.action_type === 'public_comment_reply');
    if (!chosen) { await finishWebhookEvent(env, eventId, 'ignored'); return; }
    const reply = String(chosen.action_config?.reply || chosen.action_config?.message || '').trim();
    if (!reply) {
      await logEvent(env, connection.user_id, 'comment_automation', 'skipped', 'Comment reply text is empty.', chosen.id);
      await finishWebhookEvent(env, eventId, 'ignored');
      return;
    }
    const token = await usableToken(env, connection);
    await replyToInstagramComment(env, commentId, reply, token);
    await dbRequest(env, `automations?id=eq.${q(chosen.id)}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ executions_count: Number((chosen as Automation & { executions_count?: number }).executions_count || 0) + 1, last_executed_at: new Date().toISOString() }) });
    await logEvent(env, connection.user_id, 'comment_automation', 'success', 'Public comment reply sent.', chosen.id);
    await finishWebhookEvent(env, eventId, 'processed');
  } catch (cause) {
    const detail = cause instanceof Error ? cause.message : 'Unknown comment automation failure.';
    await finishWebhookEvent(env, eventId, 'failed', detail);
    throw cause;
  }
}

export async function processInstagramWebhook(env: Env, payload: Record<string, unknown>): Promise<void> {
  const entries = Array.isArray(payload.entry) ? payload.entry as Array<Record<string, unknown>> : [];
  for (const entry of entries) {
    const messaging = Array.isArray(entry.messaging) ? entry.messaging as Array<Record<string, unknown>> : [];
    for (const event of messaging) {
      try { await handleMessage(env, entry, event); } catch (cause) { console.error('Instagram DM webhook processing failed', cause); }
    }
    const changes = Array.isArray(entry.changes) ? entry.changes as Array<Record<string, unknown>> : [];
    for (const change of changes) {
      if (change.field === 'comments' && change.value && typeof change.value === 'object') {
        try { await handleComment(env, entry, change.value as Record<string, unknown>); } catch (cause) { console.error('Instagram comment webhook processing failed', cause); }
      }
    }
  }
}
