-- Palmarès futurs issus des finales confirmées ; l'historique déjà publié reste intact.
create table public.competition_auto_honours (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references public.competitions(id) on delete cascade,
  season_id uuid not null references public.seasons(id) on delete cascade,
  season_label text not null,
  club_id uuid not null references public.clubs(id),
  winner_name text not null,
  final_external_id text not null,
  recorded_at timestamptz not null default now(),
  unique (competition_id, season_id),
  unique (competition_id, season_label)
);
create index competition_auto_honours_club_idx on public.competition_auto_honours (club_id);
alter table public.competition_auto_honours enable row level security;
revoke all on public.competition_auto_honours from anon, authenticated;
grant select on public.competition_auto_honours to anon, authenticated;
grant select, insert, update, delete on public.competition_auto_honours to service_role;
create policy competition_auto_honours_public_read on public.competition_auto_honours
  for select to anon, authenticated
  using (
    exists (select 1 from public.competitions c where c.id = competition_auto_honours.competition_id and c.public_visible is not false)
    and exists (select 1 from public.seasons s where s.id = competition_auto_honours.season_id and s.competition_id = competition_auto_honours.competition_id and (s.public_active or s.import_status in ('ready', 'active')))
  );
