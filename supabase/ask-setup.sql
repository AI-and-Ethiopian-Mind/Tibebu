-- "Ask the book" guide: a small log used for the daily question limit.
-- Paste into Supabase > SQL Editor > New query, then press Run.
create table if not exists public.ask_log (
  id         bigint generated always as identity primary key,
  user_id    uuid not null,
  member     boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists ask_log_user_day on public.ask_log (user_id, created_at);
alter table public.ask_log enable row level security;  -- no policies: only the server function can read or write it
