import type { Env } from '../types';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}
function fromBase64Url(value: string): Uint8Array {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - normalized.length % 4) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function hmac(secret: string, input: string): Promise<string> {
  const raw = encoder.encode(secret);
  const keyBytes = new Uint8Array(new ArrayBuffer(raw.byteLength));\n  keyBytes.set(raw);\n  const key = await crypto.subtle.importKey('raw', keyBytes.buffer as ArrayBuffer, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const data = encoder.encode(input);
  const dataBytes = new Uint8Array(new ArrayBuffer(data.byteLength));\n  dataBytes.set(data);\n  const signature = await crypto.subtle.sign('HMAC', key, dataBytes.buffer as ArrayBuffer);
  return toBase64Url(new Uint8Array(signature));
}

export async function createOAuthState(env: Env, userId: string): Promise<string> {
  if (!env.OAUTH_STATE_SECRET || env.OAUTH_STATE_SECRET.length < 32) throw new Error('OAUTH_STATE_SECRET must be at least 32 characters.');
  const payload = toBase64Url(encoder.encode(JSON.stringify({ uid: userId, iat: Date.now(), nonce: crypto.randomUUID() })));
  const signature = await hmac(env.OAUTH_STATE_SECRET, payload);
  return `${payload}.${signature}`;
}

export async function verifyOAuthState(env: Env, state: string): Promise<string | null> {
  if (!env.OAUTH_STATE_SECRET || env.OAUTH_STATE_SECRET.length < 32) return null;
  const [payload, signature, extra] = state.split('.');
  if (!payload || !signature || extra) return null;
  const expected = await hmac(env.OAUTH_STATE_SECRET, payload);
  if (expected.length !== signature.length) return null;
  let mismatch = 0;
  for (let i = 0; i < expected.length; i++) mismatch |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
  if (mismatch !== 0) return null;
  try {
    const parsed = JSON.parse(decoder.decode(fromBase64Url(payload))) as { uid?: string; iat?: number };
    if (!parsed.uid || !parsed.iat || Date.now() - parsed.iat > 10 * 60 * 1000 || parsed.iat > Date.now() + 30_000) return null;
    return parsed.uid;
  } catch { return null; }
}

function encryptionKey(env: Env): Promise<CryptoKey> {
  if (!env.IG_TOKEN_ENCRYPTION_KEY) throw new Error('IG_TOKEN_ENCRYPTION_KEY is not configured.');
  const decoded = Uint8Array.from(atob(env.IG_TOKEN_ENCRYPTION_KEY), (char) => char.charCodeAt(0));
  if (decoded.length !== 32) throw new Error('IG_TOKEN_ENCRYPTION_KEY must be base64 for exactly 32 bytes.');
  // Copy into an ArrayBuffer-backed view to satisfy current TypeScript DOM BufferSource types.
  const bytes = new Uint8Array(new ArrayBuffer(decoded.length));
  bytes.set(decoded);
  return crypto.subtle.importKey('raw', bytes.buffer, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

export async function encryptToken(env: Env, token: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await encryptionKey(env);
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv.buffer as ArrayBuffer }, key, encoder.encode(token).buffer as ArrayBuffer);
  return `v1.${toBase64Url(iv)}.${toBase64Url(new Uint8Array(encrypted))}`;
}

export async function decryptToken(env: Env, value: string): Promise<string> {
  const [version, ivText, cipherText] = value.split('.');
  if (version !== 'v1' || !ivText || !cipherText) throw new Error('Stored Instagram token has an unsupported format.');
  const key = await encryptionKey(env);
  const clear = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64Url(ivText).buffer as ArrayBuffer }, key, fromBase64Url(cipherText).buffer as ArrayBuffer);
  return decoder.decode(clear);
}

export async function verifyMetaSignature(secret: string, rawBody: string, header: string | null): Promise<boolean> {
  if (!header?.startsWith('sha256=')) return false;
  const raw = encoder.encode(secret);
  const keyBytes = new Uint8Array(new ArrayBuffer(raw.byteLength));\n  keyBytes.set(raw);\n  const key = await crypto.subtle.importKey('raw', keyBytes.buffer as ArrayBuffer, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const data = encoder.encode(rawBody);
  const dataBytes = new Uint8Array(new ArrayBuffer(data.byteLength));\n  dataBytes.set(data);\n  const digest = new Uint8Array(await crypto.subtle.sign('HMAC', key, dataBytes.buffer as ArrayBuffer));
  const hex = [...digest].map((n) => n.toString(16).padStart(2, '0')).join('');
  const expected = `sha256=${hex}`;
  if (expected.length !== header.length) return false;
  let mismatch = 0;
  for (let i = 0; i < expected.length; i++) mismatch |= expected.charCodeAt(i) ^ header.charCodeAt(i);
  return mismatch === 0;
}
