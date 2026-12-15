-- Primz AI initial schema. Apply this migration in the Supabase SQL editor or with Supabase CLI.
create extension if not exists pgcrypto;

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  avatar_url text,
  is_admin boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.instagram_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  ig_user_id text not null unique,
  username text not null,
  account_type text,
  encrypted_access_token text not null,
  token_expires_at timestamptz,
  scopes text[] not null default '{}',
  connected_at timestamptz not null default now(),
  disconnected_at timestamptz,
  last_refreshed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists instagram_connections_user_idx on public.instagram_connections(user_id);
create unique index if not exists instagram_connections_one_active_per_user_idx on public.instagram_connections(user_id) where disconnected_at is null;

create table if not exists public.automations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  description text,
  trigger_type text not null check (trigger_type in ('dm_any','dm_keyword','comment_any','comment_keyword')),
  trigger_config jsonb not null default '{}'::jsonb,
  action_type text not null check (action_type in ('text_reply','ai_reply','qualify','human_handoff','public_comment_reply')),
  action_config jsonb not null default '{}'::jsonb,
  enabled boolean not null default false,
  executions_count bigint not null default 0,
  last_executed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists automations_user_enabled_idx on public.automations(user_id, enabled);

create table if not exists public.automation_triggers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  automation_id uuid not null references public.automations(id) on delete cascade,
  trigger_type text not null,
  configuration jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists automation_triggers_automation_idx on public.automation_triggers(automation_id);

create table if not exists public.automation_actions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  automation_id uuid not null references public.automations(id) on delete cascade,
  action_type text not null,
  configuration jsonb not null default '{}'::jsonb,
  position integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists automation_actions_automation_idx on public.automation_actions(automation_id, position);

create table if not exists public.business_knowledge (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  entry_type text not null check (entry_type in ('business_profile','faq','product','service','price','policy','tone_of_voice','sales_pitch','qualification','fallback','custom')),
  title text not null,
  content text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists business_knowledge_user_type_idx on public.business_knowledge(user_id, entry_type);

create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  connection_id uuid not null references public.instagram_connections(id) on delete cascade,
  external_id text not null,
  username text,
  display_name text,
  last_message text,
  last_message_at timestamptz,
  last_inbound_at timestamptz,
  unread_count integer not null default 0,
  lead_status text not null default 'New' check (lead_status in ('New','Interested','Qualified','Converted','Closed')),
  ai_enabled boolean not null default true,
  human_takeover boolean not null default false,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(connection_id, external_id)
);
create index if not exists conversations_user_updated_idx on public.conversations(user_id, last_message_at desc);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  connection_id uuid not null references public.instagram_connections(id) on delete cascade,
  external_message_id text,
  direction text not null check (direction in ('inbound','outbound','system')),
  content text not null default '',
  message_type text not null default 'text',
  sent_by text not null default 'instagram',
  created_at timestamptz not null default now(),
  unique(connection_id, external_message_id)
);
create index if not exists messages_conversation_created_idx on public.messages(conversation_id, created_at desc);

create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  conversation_id uuid references public.conversations(id) on delete set null,
  instagram_username text,
  full_name text,
  email text,
  phone text,
  source text not null default 'instagram_dm',
  status text not null default 'New' check (status in ('New','Interested','Qualified','Converted','Closed')),
  notes text,
  captured_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists leads_user_created_idx on public.leads(user_id, created_at desc);

create table if not exists public.automation_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  automation_id uuid references public.automations(id) on delete set null,
  conversation_id uuid references public.conversations(id) on delete set null,
  event_type text not null,
  status text not null check (status in ('success','skipped','failed','pending')),
  detail text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists automation_logs_user_created_idx on public.automation_logs(user_id, created_at desc);

create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  plan_code text not null default 'free',
  status text not null default 'inactive' check (status in ('inactive','pending','active','expired','cancelled')),
  starts_at timestamptz,
  expires_at timestamptz,
  verified_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists public.payment_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  plan_code text not null,
  amount_paise bigint not null default 0 check (amount_paise >= 0),
  currency text not null default 'INR',
  payment_reference text not null,
  status text not null default 'pending' check (status in ('pending','verified','rejected')),
  verified_by uuid references auth.users(id) on delete set null,
  verified_at timestamptz,
  admin_note text,
  created_at timestamptz not null default now()
);
create index if not exists payment_records_user_idx on public.payment_records(user_id, created_at desc);
create index if not exists payment_records_status_idx on public.payment_records(status, created_at desc);

create table if not exists public.usage_metrics (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  metric_date date not null default current_date,
  conversations_count integer not null default 0,
  automated_replies_count integer not null default 0,
  comments_count integer not null default 0,
  leads_count integer not null default 0,
  conversions_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(user_id, metric_date)
);

create table if not exists public.billing_plans (
  code text primary key,
  name text not null,
  duration_days integer not null check (duration_days > 0),
  amount_paise bigint not null default 0 check (amount_paise >= 0),
  currency text not null default 'INR',
  active boolean not null default true,
  sort_order integer not null default 0,
  updated_at timestamptz not null default now()
);
insert into public.billing_plans(code,name,duration_days,amount_paise,currency,sort_order)
values ('monthly','Monthly',30,0,'INR',1),('six_month','6 months',180,0,'INR',2),('annual','Annual',365,0,'INR',3)
on conflict (code) do nothing;

create table if not exists public.webhook_events (
  id uuid primary key default gen_random_uuid(),
  provider_event_id text not null unique,
  event_type text not null,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  status text not null default 'received' check (status in ('received','processing','processed','failed','ignored')),
  error text
);

create table if not exists public.oauth_states (
  state_hash text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  consumed_at timestamptz
);
create index if not exists oauth_states_expiry_idx on public.oauth_states(expires_at);

-- Updated-at triggers
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['profiles','instagram_connections','automations','business_knowledge','conversations','leads','subscriptions','usage_metrics']
  LOOP
    EXECUTE format('drop trigger if exists set_updated_at on public.%I', t);
    EXECUTE format('create trigger set_updated_at before update on public.%I for each row execute function public.set_updated_at()', t);
  END LOOP;
END $$;

-- Automatically create a profile after signup.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create or replace function private.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles(user_id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', split_part(coalesce(new.email, ''), '@', 1)))
  on conflict (user_id) do nothing;
  insert into public.subscriptions(user_id, plan_code, status)
  values (new.id, 'free', 'inactive')
  on conflict (user_id) do nothing;
  return new;
end;
$$;
revoke all on function private.handle_new_user() from public, anon, authenticated;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute procedure private.handle_new_user();

-- RLS on every exposed table.
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.instagram_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_triggers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_actions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_knowledge ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.usage_metrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.oauth_states ENABLE ROW LEVEL SECURITY;

-- Profile: users can read their own profile and update display fields only.
DROP POLICY IF EXISTS "profile read own" ON public.profiles;
CREATE POLICY "profile read own" ON public.profiles FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
REVOKE ALL ON public.profiles FROM anon, authenticated;
GRANT SELECT ON public.profiles TO authenticated;
GRANT UPDATE (display_name, avatar_url) ON public.profiles TO authenticated;

-- Instagram tokens are server-only. The Worker uses the service role after validating the user's auth token.
REVOKE ALL ON public.instagram_connections FROM anon, authenticated;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['automations','automation_triggers','automation_actions','business_knowledge','conversations','messages','leads','automation_logs','subscriptions','payment_records','usage_metrics']
  LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
    EXECUTE format('DROP POLICY IF EXISTS "owner select" ON public.%I', t);
    EXECUTE format('CREATE POLICY "owner select" ON public.%I FOR SELECT TO authenticated USING ((select auth.uid()) = user_id)', t);
    EXECUTE format('DROP POLICY IF EXISTS "owner insert" ON public.%I', t);
    EXECUTE format('CREATE POLICY "owner insert" ON public.%I FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = user_id)', t);
    EXECUTE format('DROP POLICY IF EXISTS "owner update" ON public.%I', t);
    EXECUTE format('CREATE POLICY "owner update" ON public.%I FOR UPDATE TO authenticated USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id)', t);
    EXECUTE format('DROP POLICY IF EXISTS "owner delete" ON public.%I', t);
    EXECUTE format('CREATE POLICY "owner delete" ON public.%I FOR DELETE TO authenticated USING ((select auth.uid()) = user_id)', t);
  END LOOP;
END $$;

-- Billing plan catalog is read-only for signed-in users.
GRANT SELECT ON public.billing_plans TO authenticated;
DROP POLICY IF EXISTS "active plans visible" ON public.billing_plans;
CREATE POLICY "active plans visible" ON public.billing_plans FOR SELECT TO authenticated USING (active = true);

-- Payment records are user-submittable but only the Worker/admin can update verification state.
REVOKE UPDATE, DELETE ON public.payment_records FROM authenticated;
GRANT INSERT (user_id, plan_code, amount_paise, currency, payment_reference) ON public.payment_records TO authenticated;

-- Subscriptions can only be read by the account owner. The Worker/admin manages status changes.
REVOKE INSERT, UPDATE, DELETE ON public.subscriptions FROM authenticated;

-- Automation logs and usage metrics are read-only to customers; server writes them.
REVOKE INSERT, UPDATE, DELETE ON public.automation_logs FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.usage_metrics FROM authenticated;

-- Webhook de-duplication and operational records are server-only.
REVOKE ALL ON public.webhook_events FROM anon, authenticated;
REVOKE ALL ON public.oauth_states FROM anon, authenticated;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO service_role;


-- Keep operational conversations and messages server-managed. Customers may update only lead status and notes.
REVOKE INSERT, DELETE ON public.conversations FROM authenticated;
REVOKE UPDATE ON public.conversations FROM authenticated;
GRANT UPDATE (lead_status, notes) ON public.conversations TO authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.messages FROM authenticated;
GRANT SELECT ON public.messages TO authenticated;
REVOKE INSERT, DELETE ON public.leads FROM authenticated;
REVOKE UPDATE ON public.leads FROM authenticated;
GRANT UPDATE (status, notes, full_name, email, phone) ON public.leads TO authenticated;

-- Child workflow records must belong to an automation owned by the same authenticated user.
DROP POLICY IF EXISTS "owner select" ON public.automation_triggers;
CREATE POLICY "owner select" ON public.automation_triggers FOR SELECT TO authenticated
USING ((select auth.uid()) = user_id AND EXISTS (SELECT 1 FROM public.automations a WHERE a.id = automation_id AND a.user_id = (select auth.uid())));
DROP POLICY IF EXISTS "owner insert" ON public.automation_triggers;
CREATE POLICY "owner insert" ON public.automation_triggers FOR INSERT TO authenticated
WITH CHECK ((select auth.uid()) = user_id AND EXISTS (SELECT 1 FROM public.automations a WHERE a.id = automation_id AND a.user_id = (select auth.uid())));
DROP POLICY IF EXISTS "owner update" ON public.automation_triggers;
CREATE POLICY "owner update" ON public.automation_triggers FOR UPDATE TO authenticated
USING ((select auth.uid()) = user_id AND EXISTS (SELECT 1 FROM public.automations a WHERE a.id = automation_id AND a.user_id = (select auth.uid())))
WITH CHECK ((select auth.uid()) = user_id AND EXISTS (SELECT 1 FROM public.automations a WHERE a.id = automation_id AND a.user_id = (select auth.uid())));
DROP POLICY IF EXISTS "owner delete" ON public.automation_triggers;
CREATE POLICY "owner delete" ON public.automation_triggers FOR DELETE TO authenticated
USING ((select auth.uid()) = user_id AND EXISTS (SELECT 1 FROM public.automations a WHERE a.id = automation_id AND a.user_id = (select auth.uid())));

DROP POLICY IF EXISTS "owner select" ON public.automation_actions;
CREATE POLICY "owner select" ON public.automation_actions FOR SELECT TO authenticated
USING ((select auth.uid()) = user_id AND EXISTS (SELECT 1 FROM public.automations a WHERE a.id = automation_id AND a.user_id = (select auth.uid())));
DROP POLICY IF EXISTS "owner insert" ON public.automation_actions;
CREATE POLICY "owner insert" ON public.automation_actions FOR INSERT TO authenticated
WITH CHECK ((select auth.uid()) = user_id AND EXISTS (SELECT 1 FROM public.automations a WHERE a.id = automation_id AND a.user_id = (select auth.uid())));
DROP POLICY IF EXISTS "owner update" ON public.automation_actions;
CREATE POLICY "owner update" ON public.automation_actions FOR UPDATE TO authenticated
USING ((select auth.uid()) = user_id AND EXISTS (SELECT 1 FROM public.automations a WHERE a.id = automation_id AND a.user_id = (select auth.uid())))
WITH CHECK ((select auth.uid()) = user_id AND EXISTS (SELECT 1 FROM public.automations a WHERE a.id = automation_id AND a.user_id = (select auth.uid())));
DROP POLICY IF EXISTS "owner delete" ON public.automation_actions;
CREATE POLICY "owner delete" ON public.automation_actions FOR DELETE TO authenticated
USING ((select auth.uid()) = user_id AND EXISTS (SELECT 1 FROM public.automations a WHERE a.id = automation_id AND a.user_id = (select auth.uid())));
