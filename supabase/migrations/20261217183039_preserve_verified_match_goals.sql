-- Un but recoupé avec un compte rendu officiel reste acquis lors des réimports.
alter table public.match_player_stats
  add column if not exists verified_goals integer not null default 0,
  add column if not exists verified_goal_source text;

create or replace function public.protect_verified_match_goals()
returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and
    (new.match_id, new.club_id, new.player_id) is distinct from (old.match_id, old.club_id, old.player_id) then
    new.verified_goals := 0;
    new.verified_goal_source := null;
  end if;
  if new.locked is not true and new.source = 'apifootball'
    and new.verified_goal_source is not null and new.verified_goals > coalesce(new.goals, 0) then
    new.goals := new.verified_goals;
  end if;
  return new;
end;
$$;

revoke all on function public.protect_verified_match_goals() from public, anon, authenticated;
create trigger protect_verified_match_goals
  before insert or update of match_id, club_id, player_id, goals, verified_goals, verified_goal_source
  on public.match_player_stats for each row execute function public.protect_verified_match_goals();

-- Le score, l'événement et le club doivent aussi coïncider en base avant de
-- compléter la feuille. On conserve les statistiques brutes du fournisseur.
with confirmed(fixture_ext, player_ext, evidence_url) as (values
  ('1558669', '450485', 'https://www.proleague.be/wedstrijden/seizoen-2026-2027-jupiler-pro-league-10-stvv-vs-oh-leuven-682'),
  ('1558679', '369059', 'https://www.proleague.be/fr/matchs/saison-2026-2027-jupiler-pro-league-11-kvc-westerlo-vs-sporting-charleroi-694'),
  ('1558674', '2108',   'https://www.proleague.be/fr/matchs/saison-2026-2027-jupiler-pro-league-11-oh-leuven-vs-kv-mechelen-689'),
  ('1558683', '37671',  'https://www.proleague.be/fr/matchs/saison-2026-2027-jupiler-pro-league-12-sporting-charleroi-vs-stvv-702'),
  ('1558686', '388568', 'https://kvmechelen.be/match/mechelen-club-brugge-2026-11-21/'),
  ('1558686', '271276', 'https://kvmechelen.be/match/mechelen-club-brugge-2026-11-21/'),
  ('1558687', '474378', 'https://www.proleague.be/fr/matchs/saison-2026-2027-jupiler-pro-league-12-lommel-sk-vs-standard-de-liege-700')
), evidence as (
  select sheet.id, proof.evidence_url
  from confirmed proof
  join public.matches m on m.source = 'apifootball' and m.external_id = proof.fixture_ext and m.status = 'finished'
  join public.competitions c on c.id = m.competition_id and c.provider = 'apifootball' and c.external_id = '144'
  join public.seasons season on season.id = m.season_id and season.competition_id = c.id and season.label = '2026-2027'
  join public.players player on player.source = 'apifootball' and player.external_id = proof.player_ext
  join public.match_player_stats sheet on sheet.match_id = m.id and sheet.player_id = player.id
    and sheet.player_external_id = proof.player_ext and sheet.source = 'apifootball'
    and sheet.club_id in (m.home_club_id, m.away_club_id) and sheet.identity_superseded_by is null
  join lateral (
    select count(*) filter (where e.club_id = m.home_club_id) as home_goals,
      count(*) filter (where e.club_id = m.away_club_id) as away_goals,
      count(*) filter (where e.player_id = player.id and e.club_id = sheet.club_id
        and lower(btrim(e.detail)) in ('normal goal', 'penalty')) as player_goals
    from public.match_events e
    where e.match_id = m.id and e.type = 'goal' and e.source = 'apifootball'
      and lower(btrim(e.detail)) in ('normal goal', 'penalty', 'own goal')
  ) events on events.home_goals = m.home_score and events.away_goals = m.away_score and events.player_goals = 1
  where m.events_synced_at is not null and m.player_stats_synced_at is not null and sheet.locked is not true
)
update public.match_player_stats sheet
set verified_goals = greatest(sheet.verified_goals, 1),
    verified_goal_source = coalesce(sheet.verified_goal_source, evidence.evidence_url)
from evidence
where sheet.id = evidence.id;

select public.reconcile_pro_league_season_stats(s.id)
from public.seasons s join public.competitions c on c.id = s.competition_id
where c.provider = 'apifootball' and c.external_id = '144' and s.label = '2026-2027';
