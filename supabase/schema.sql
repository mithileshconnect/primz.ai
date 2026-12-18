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
