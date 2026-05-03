create table if not exists public.sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.citations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  session_id uuid not null references public.sessions(id) on delete cascade,
  doi text not null,
  metadata jsonb,
  status text not null,
  created_at timestamptz not null default now()
);

create index if not exists citations_user_doi_idx on public.citations(user_id, doi);
create index if not exists citations_session_idx on public.citations(session_id);
create unique index if not exists citations_user_session_doi_uniq on public.citations(user_id, session_id, doi);

alter table public.sessions enable row level security;
alter table public.citations enable row level security;

create policy "sessions_select_own"
  on public.sessions
  for select
  using (auth.uid() = user_id);

create policy "sessions_insert_own"
  on public.sessions
  for insert
  with check (auth.uid() = user_id);

create policy "citations_select_own"
  on public.citations
  for select
  using (auth.uid() = user_id);

create policy "citations_insert_own"
  on public.citations
  for insert
  with check (auth.uid() = user_id);
