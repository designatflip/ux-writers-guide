-- Writing Assistant usage tracking.
-- Run once in the Supabase SQL Editor.
--
-- Stores metadata only: never the text people type or the answers they get.

create table if not exists public.assistant_events (
  id               uuid primary key default gen_random_uuid(),
  created_at       timestamptz not null default now(),

  -- 'request'  = one assistant request (one user message)
  -- 'feedback' = a thumbs up/down on an answer
  -- 'copy'     = someone clicked Copy on an answer
  type             text not null check (type in ('request', 'feedback', 'copy')),

  -- Anonymous IDs generated in the browser. Not linked to any person.
  client_id        uuid,
  conversation_id  uuid,
  -- Links feedback/copy events to the request they're about.
  request_id       uuid,

  mode             text check (mode in ('ask', 'review', 'generate')),
  product          text,
  turn             smallint,

  -- completed | stopped | error | refusal | max_tokens | rate_limited
  outcome          text,
  duration_ms      integer,
  first_token_ms   integer,
  model            text,
  input_tokens          integer,
  output_tokens         integer,
  cache_read_tokens     integer,
  cache_creation_tokens integer,

  -- 1 = thumbs up, -1 = thumbs down (feedback events only)
  rating           smallint check (rating in (-1, 1))
);

create index if not exists assistant_events_created_at_idx on public.assistant_events (created_at desc);
create index if not exists assistant_events_request_id_idx on public.assistant_events (request_id);

alter table public.assistant_events enable row level security;

-- The assistant's server writes events with the public (anon) key.
-- Insert-only: nobody can update or delete through the API.
drop policy if exists "Anyone can log assistant events" on public.assistant_events;
create policy "Anyone can log assistant events"
  on public.assistant_events for insert
  to anon, authenticated
  with check (true);

-- Only signed-in writers (Dashboard users) can read usage data.
drop policy if exists "Writers can read assistant events" on public.assistant_events;
create policy "Writers can read assistant events"
  on public.assistant_events for select
  to authenticated
  using (true);
