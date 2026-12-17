-- Un compte rendu complet peut confirmer aussi l'absence de passe décisive.
alter table public.match_player_stats
  add column if not exists verified_assists_exact boolean not null default false;

create or replace function public.protect_verified_match_assists()
returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and
    (new.match_id, new.club_id, new.player_id, new.player_external_id) is distinct from
    (old.match_id, old.club_id, old.player_id, old.player_external_id) then
    new.verified_assists := 0;
    new.verified_assist_source := null;
    new.verified_assists_exact := false;
  end if;
  if new.locked is not true and new.source = 'apifootball' and new.verified_assist_source is not null then
    if new.verified_assists_exact then
      new.assists := new.verified_assists;
    elsif new.verified_assists > coalesce(new.assists, 0) then
      new.assists := new.verified_assists;
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.protect_verified_match_assists() from public, anon, authenticated;

-- Les passes confirmées sont soit sourcées à la main, soit concordantes entre
-- la feuille et les buts d'un match complet. Aucun rapprochement flou.
create or replace function public.pro_league_season_assist_evidence(target_season_id uuid)
returns table (stat_id uuid, assists integer)
language sql stable security invoker set search_path = ''
as $$
  with fixtures as materialized (
    select m.id, m.home_club_id, m.away_club_id, m.home_score, m.away_score
    from public.matches m
    join public.seasons s on s.id = m.season_id and s.competition_id = m.competition_id
    join public.competitions c on c.id = s.competition_id
    where s.id = target_season_id and c.provider = 'apifootball' and c.external_id = '144'
      and m.source = 'apifootball' and m.status = 'finished'
      and m.player_stats_synced_at is not null and m.events_synced_at is not null
      and m.home_score is not null and m.away_score is not null
  ), scoring as materialized (
    select e.id, e.match_id, e.club_id, e.provider_assist_id,
      nullif(lower(btrim(e.assist_name)), '') as assist_name,
      lower(btrim(coalesce(e.detail, ''))) = 'normal goal' as has_assist
    from fixtures f
    join public.match_events e on e.match_id = f.id
      and e.club_id in (f.home_club_id, f.away_club_id) and e.type = 'goal' and e.source = 'apifootball'
    where lower(btrim(coalesce(e.detail, ''))) in ('normal goal', 'penalty', 'own goal')
  ), complete_scores as (
    select f.id from fixtures f
    left join scoring e on e.match_id = f.id
    group by f.id, f.home_club_id, f.away_club_id, f.home_score, f.away_score
    having count(*) filter (where e.club_id = f.home_club_id) = f.home_score
      and count(*) filter (where e.club_id = f.away_club_id) = f.away_score
  ), sheets as materialized (
    select p.id, p.match_id, p.club_id, p.player_id, p.player_external_id, p.assists,
      p.verified_assists, p.verified_assist_source, p.locked,
      lower(btrim(p.player_name)) as sheet_name, lower(btrim(player.name)) as profile_name
    from complete_scores f
    join public.match_player_stats p on p.match_id = f.id
      and p.source = 'apifootball' and p.identity_superseded_by is null
    join public.players player on player.id = p.player_id and player.source = 'apifootball'
      and player.external_id = p.player_external_id
  ), precise_events as (
    select e.id, min(p.id::text)::uuid as sheet_id
    from scoring e
    join sheets p on p.match_id = e.match_id and p.club_id = e.club_id
      and (e.provider_assist_id = p.player_external_id or (
        e.provider_assist_id is null and e.assist_name in (p.sheet_name, p.profile_name)
      ))
    where e.has_assist
    group by e.id
    having count(*) = 1
  ), assisted as (
    select sheet_id, count(*)::integer as assists from precise_events group by sheet_id
  ), totals as (
    select p.player_id, p.club_id, sum(case
      when p.verified_assist_source is not null and p.locked is not true then p.verified_assists
      when a.assists = p.assists then a.assists
      else 0
    end)::integer as assists
    from sheets p left join assisted a on a.sheet_id = p.id
    group by p.player_id, p.club_id
  )
  select s.id, t.assists
  from public.player_season_stats s
  join totals t on t.player_id = s.player_id and t.club_id = s.club_id
  join public.seasons season on season.id = s.season_id and season.competition_id = s.competition_id
  where s.season_id = target_season_id and s.source = 'apifootball' and s.identity_superseded_by is null
    and t.assists > 0;
$$;

revoke all on function public.pro_league_season_assist_evidence(uuid) from public, anon, authenticated;
grant execute on function public.pro_league_season_assist_evidence(uuid) to service_role;

create or replace function public.reconcile_pro_league_season_stats(target_season_id uuid)
returns integer language plpgsql security invoker set search_path = ''
as $$
declare
  updated_count integer;
begin
  perform public.relink_pro_league_scorers(target_season_id);
  with evidence as (
    select coalesce(s.stat_id, a.stat_id) as stat_id, s.appearances, s.goals, a.assists
    from public.pro_league_season_stat_evidence(target_season_id) s
    full join public.pro_league_season_assist_evidence(target_season_id) a using (stat_id)
  )
  update public.player_season_stats s
  set verified_match_appearances = greatest(s.verified_match_appearances, e.appearances),
      verified_match_goals = greatest(s.verified_match_goals, e.goals),
      verified_match_assists = greatest(s.verified_match_assists, e.assists)
  from evidence e
  where s.id = e.stat_id and s.locked is not true
    and (s.verified_match_appearances < e.appearances or s.verified_match_goals < e.goals
      or s.verified_match_assists < e.assists or coalesce(s.appearances, 0) < e.appearances
      or coalesce(s.goals, 0) < e.goals or coalesce(s.assists, 0) < e.assists);
  get diagnostics updated_count = row_count;
  return updated_count;
end;
$$;

revoke all on function public.reconcile_pro_league_season_stats(uuid) from public, anon, authenticated;
grant execute on function public.reconcile_pro_league_season_stats(uuid) to service_role;

-- Les buts de chaque rencontre sont recoupés avec une source indépendante.
-- La feuille est corrigée uniquement si le déroulé conservé confirme cette attribution.
with verified(fixture_ext, player_ext, club_ext, assists, event_name, evidence_url) as (values
  ('1558689','327641','554',1,'Lukas Ambros','https://rscanieuws.be/index.php/wedstrijd/pro-league/antwerp-anderlecht/29-11-2026'),
  ('1558698','327641','554',0,'Lukas Ambros','https://www.skysports.com/football/anderlecht-vs-charleroi/559221'),
  ('1558700','301322','569',1,'Kyriani Sabbe','https://kvcwesterlo.be/wedstrijd/club-brugge-westerlo-2026-12-13/'),
  ('1558686','287797','266',1,'M. van Brederode','https://www.skysports.com/football/mechelen-vs-club-brugge/9042224146543274232'),
  ('1558613','161935','631',1,'T. Araujo','https://www.kaagent.be/nl/team/games/jupiler-pro-league-2026-2027/4/kaa-gent/club-brugge-kv/live'),
  ('1558632','161935','631',1,'T. Araujo','https://www.skysports.com/football/genk-vs-aa-gent/live/559155'),
  ('1558656','161935','631',3,'T. Araujo','https://www.skysports.com/football/aa-gent-vs-anderlecht/5512487867149133232'),
  ('1558673','161935','631',1,'T. Araujo','https://www.skysports.com/football/aa-gent-vs-kv-kortrijk/559196'),
  ('1558669','187947','260',1,'W. George','https://www.skysports.com/football/sint-truidense-vv-vs-oud-heverlee-leuven/live/559190'),
  ('1558621','20839','735',1,'A. Sissako','https://www.plaibook.live/pro/matches/2026-09-05-st-truiden-vs-raal-la-louviere'),
  ('1558621','415721','735',2,'K. Matsuzawa','https://www.plaibook.live/pro/matches/2026-09-05-st-truiden-vs-raal-la-louviere'),
  ('1558702','381316','735',1,'Robert-Jan Vanwesemael','https://www.skysports.com/football/aa-gent-vs-sint-truidense-vv/live/7397637725029121232'),
  ('1558683','314377','735',1,'S. Bazdar','https://www.soccernews.com/matches/sporting-du-pays-de-charleroi-vs-k-sint-truidense-vv-jupiler-pro-league-2026-27-561027/'),
  ('1558704','314145','1393',2,'Guilherme Smith','https://www.skysports.com/football/mechelen-vs-union-saint-gilloise/8071599881353791232'),
  ('1558704','414149','1393',1,'Relebohile Mofokeng','https://www.skysports.com/football/mechelen-vs-union-saint-gilloise/8071599881353791232')
), evidence as (
  select sheet.id, proof.assists, proof.evidence_url
  from verified proof
  join public.matches m on m.source = 'apifootball' and m.external_id = proof.fixture_ext and m.status = 'finished'
  join public.competitions c on c.id = m.competition_id and c.provider = 'apifootball' and c.external_id = '144'
  join public.seasons season on season.id = m.season_id and season.competition_id = c.id and season.label = '2026-2027'
  join public.clubs club on club.source = 'apifootball' and club.external_id = proof.club_ext
    and club.id in (m.home_club_id, m.away_club_id)
  join public.players player on player.source = 'apifootball' and player.external_id = proof.player_ext
  join public.match_player_stats sheet on sheet.match_id = m.id and sheet.player_id = player.id
    and sheet.player_external_id = proof.player_ext and sheet.source = 'apifootball'
    and sheet.club_id = club.id and sheet.identity_superseded_by is null and sheet.locked is not true
  join lateral (
    select count(*) filter (where e.club_id = m.home_club_id) as home_goals,
      count(*) filter (where e.club_id = m.away_club_id) as away_goals,
      count(*) filter (where e.club_id = sheet.club_id and lower(btrim(e.detail)) = 'normal goal'
        and (e.provider_assist_id = proof.player_ext or (
          e.provider_assist_id is null and lower(btrim(e.assist_name)) = lower(proof.event_name)
        ))) as player_assists
    from public.match_events e
    where e.match_id = m.id and e.type = 'goal' and e.source = 'apifootball'
      and lower(btrim(coalesce(e.detail, ''))) in ('normal goal', 'penalty', 'own goal')
  ) events on events.home_goals = m.home_score and events.away_goals = m.away_score
    and events.player_assists = proof.assists
  where m.events_synced_at is not null and m.player_stats_synced_at is not null
)
update public.match_player_stats sheet
set verified_assists = proof.assists, verified_assist_source = proof.evidence_url, verified_assists_exact = true
from evidence proof where sheet.id = proof.id;

select public.reconcile_pro_league_season_stats(s.id)
from public.seasons s join public.competitions c on c.id = s.competition_id
where c.provider = 'apifootball' and c.external_id = '144' and s.label = '2026-2027';
