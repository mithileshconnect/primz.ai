-- Primz clip history schema. Run this in the SQL editor of the dedicated Primz Supabase project.
create table if not exists public.primz_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  source_name text,
  source_storage_key text,
  source_duration_seconds integer,
  status text not null default 'uploaded' check (status in ('uploaded','analysing','ready','failed')),
  created_at timestamptz not null default now()
);
create table if not exists public.primz_clips (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.primz_jobs(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  hook text,
  start_seconds numeric not null check (start_seconds >= 0),
  end_seconds numeric not null check (end_seconds > start_seconds),
  score integer check (score between 1 and 100),
  storage_key text,
  created_at timestamptz not null default now()
);
alter table public.primz_jobs enable row level security;
alter table public.primz_clips enable row level security;
create policy "Users manage their own Primz jobs" on public.primz_jobs
 for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users manage their own Primz clips" on public.primz_clips
 for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create index if not exists primz_jobs_user_created_idx on public.primz_jobs(user_id, created_at desc);
create index if not exists primz_clips_job_idx on public.primz_clips(job_id);


-- Resumable YouTube transcript analysis jobs.
create table if not exists public.primz_analysis_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'queued' check (status in ('queued','processing','completed','failed')),
  duration_seconds integer not null check (duration_seconds > 0 and duration_seconds <= 21600),
  batches jsonb not null default '[]'::jsonb,
  candidates jsonb not null default '[]'::jsonb,
  completed_batches integer not null default 0 check (completed_batches >= 0),
  total_batches integer not null default 0 check (total_batches >= 0),
  last_request_at timestamptz,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.primz_analysis_jobs enable row level security;
grant select, insert, update, delete on public.primz_analysis_jobs to authenticated;
drop policy if exists "Users manage their own Primz analysis jobs" on public.primz_analysis_jobs;
create policy "Users manage their own Primz analysis jobs"
  on public.primz_analysis_jobs for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create index if not exists primz_analysis_jobs_user_created_idx
  on public.primz_analysis_jobs(user_id, created_at desc);
