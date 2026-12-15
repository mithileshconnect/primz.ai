export interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  META_APP_ID?: string;
  META_LOGIN_CONFIG_ID?: string;
  META_APP_SECRET?: string;
  META_REDIRECT_URI?: string;
  META_WEBHOOK_VERIFY_TOKEN?: string;
  META_GRAPH_VERSION?: string;
  OAUTH_STATE_SECRET?: string;
  IG_TOKEN_ENCRYPTION_KEY?: string;
  GROQ_API_KEY?: string;
  GROQ_MODEL?: string;
  APP_URL?: string;
  ADMIN_EMAILS?: string;
}

export interface WorkerExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException?(): void;
}

export interface AuthUser {
  id: string;
  email?: string;
  user_metadata?: Record<string, unknown>;
}
