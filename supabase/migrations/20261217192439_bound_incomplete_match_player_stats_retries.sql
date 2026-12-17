alter table public.matches
  add column if not exists player_stats_retry_at timestamptz;

comment on column public.matches.player_stats_retry_at is
  'Next automatic attempt after an incomplete finished-match player sheet. A deferred sheet has no completion timestamp.';
