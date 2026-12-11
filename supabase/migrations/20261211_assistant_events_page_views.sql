-- Visit tracking for the homepage and the Writing Assistant page.
-- Run once in the Supabase SQL Editor, after 20261211_assistant_events.sql.
--
-- Adds a 'page_view' event type and the page path. Uses the same anonymous
-- browser ID as assistant events, so visits can be linked to questions asked.

alter table public.assistant_events
  drop constraint if exists assistant_events_type_check;

alter table public.assistant_events
  add constraint assistant_events_type_check
  check (type in ('request', 'feedback', 'copy', 'page_view'));

-- '/' (homepage) or '/assistant', for page_view events.
alter table public.assistant_events
  add column if not exists path text;
