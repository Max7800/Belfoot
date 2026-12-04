-- La preuve d'un champion de championnat est un classement, pas une finale.
alter table public.competition_auto_honours alter column final_external_id drop not null;
alter table public.competition_auto_honours add column evidence_type text not null default 'cup_final';
alter table public.competition_auto_honours add column evidence jsonb not null default '{}'::jsonb;
alter table public.competition_auto_honours add constraint competition_auto_honours_evidence_check
  check ((evidence_type = 'cup_final' and final_external_id is not null)
      or (evidence_type = 'league_table' and final_external_id is null));
