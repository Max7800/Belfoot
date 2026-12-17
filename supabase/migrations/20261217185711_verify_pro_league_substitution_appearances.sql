alter table public.match_player_stats
  add column if not exists verified_entry_source text;

create or replace function public.protect_verified_match_entry()
returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and
    (new.match_id, new.club_id, new.player_id, new.player_external_id) is distinct from
    (old.match_id, old.club_id, old.player_id, old.player_external_id) then
    new.verified_entry_source := null;
  end if;
  if new.locked is not true and new.source = 'apifootball'
    and new.verified_entry_source is not null and new.minutes = 0 then
    new.minutes := null;
  end if;
  return new;
end;
$$;

revoke all on function public.protect_verified_match_entry() from public, anon, authenticated;
create trigger protect_verified_match_entry
  before insert or update of match_id, club_id, player_id, player_external_id, minutes, verified_entry_source
  on public.match_player_stats for each row execute function public.protect_verified_match_entry();

-- Une entrée vérifiée ajoute une apparition même si sa durée est inconnue.
-- Les événements récents disposent d'un identifiant entrant, vérifiable dans
-- le banc brut de la même équipe, sans rapprochement approximatif de noms.
create or replace function public.pro_league_confirmed_entries(target_season_id uuid)
returns table (match_stat_id uuid)
language sql stable security invoker set search_path = ''
as $$
  select sheet.id
  from public.matches m
  join public.competitions c on c.id = m.competition_id and c.provider = 'apifootball' and c.external_id = '144'
  join public.seasons season on season.id = m.season_id and season.competition_id = c.id
  join public.match_player_stats sheet on sheet.match_id = m.id
    and sheet.club_id in (m.home_club_id, m.away_club_id)
    and sheet.source = 'apifootball' and sheet.identity_superseded_by is null
  join public.players player on player.id = sheet.player_id and player.source = 'apifootball'
    and player.external_id = sheet.player_external_id
  where season.id = target_season_id and m.source = 'apifootball' and m.status = 'finished'
    and m.player_stats_synced_at is not null and m.events_synced_at is not null
    and (
      sheet.verified_entry_source is not null
      or (sheet.locked is not true and coalesce(sheet.minutes, 0) <= 0 and not sheet.starter and exists (
        select 1
        from public.match_events change
        join public.match_lineups lineup on lineup.match_id = change.match_id
          and lineup.club_id = change.club_id and lineup.source = 'apifootball' and lineup.locked is not true
        cross join lateral jsonb_array_elements(
          case when jsonb_typeof(lineup.ext->'substitutes') = 'array'
            then lineup.ext->'substitutes' else '[]'::jsonb end
        ) bench(person)
        where change.match_id = sheet.match_id and change.club_id = sheet.club_id
          and change.source = 'apifootball' and change.type = 'sub'
          and change.provider_assist_id = sheet.player_external_id
          and bench.person->'player'->>'id' = sheet.player_external_id
      ))
    );
$$;

revoke all on function public.pro_league_confirmed_entries(uuid) from public, anon, authenticated;
grant execute on function public.pro_league_confirmed_entries(uuid) to service_role;

create or replace function public.pro_league_season_stat_evidence(target_season_id uuid)
returns table (stat_id uuid, appearances integer, goals integer)
language sql stable security invoker set search_path = ''
as $$
  with fixtures as materialized (
    select m.id, m.home_club_id, m.away_club_id, m.home_score, m.away_score, m.events_synced_at, m.lineups_synced_at
    from public.matches m
    join public.seasons s on s.id = m.season_id and s.competition_id = m.competition_id
    join public.competitions c on c.id = s.competition_id
    where s.id = target_season_id and c.provider = 'apifootball' and c.external_id = '144'
      and m.source = 'apifootball' and m.external_id is not null
      and m.status = 'finished' and m.player_stats_synced_at is not null
      and m.home_score is not null and m.away_score is not null
  ), entries as materialized (
    select match_stat_id from public.pro_league_confirmed_entries(target_season_id)
  ), sheets as materialized (
    select p.match_id, p.club_id, p.player_id, p.goals, player.id is not null as same_identity,
      (p.minutes > 0 or (f.lineups_synced_at is not null and p.starter) or
        (p.verified_goals > 0 and p.verified_goal_source is not null) or entry.match_stat_id is not null) as played,
      lower(btrim(p.player_name)) as name_key,
      count(*) over (partition by p.match_id, p.club_id, lower(btrim(p.player_name))) as name_count
    from fixtures f
    join public.match_player_stats p on p.match_id = f.id
      and p.club_id in (f.home_club_id, f.away_club_id)
      and p.source = 'apifootball' and p.identity_superseded_by is null
    left join entries entry on entry.match_stat_id = p.id
    left join public.players player on player.id = p.player_id and player.source = 'apifootball'
      and player.external_id = p.player_external_id
  ), goals_in_events as materialized (
    select e.match_id, e.club_id, e.player_id, lower(btrim(e.player_name)) as name_key,
      lower(btrim(coalesce(e.detail, ''))) = 'own goal' as own_goal
    from fixtures f join public.match_events e on e.match_id = f.id
    where f.events_synced_at is not null and e.type = 'goal' and e.source = 'apifootball'
      and lower(btrim(coalesce(e.detail, ''))) in ('normal goal', 'penalty', 'own goal')
  ), goal_coverage as (
    select f.id
    from fixtures f
    left join goals_in_events e on e.match_id = f.id
    where f.events_synced_at is not null
    group by f.id, f.home_score, f.away_score
    having count(e.match_id) = f.home_score + f.away_score
  ), confirmed_goals as (
    select p.match_id, p.club_id, p.player_id, count(*)::integer as goals
    from sheets p
    join goal_coverage g on g.id = p.match_id
    join goals_in_events e on e.match_id = p.match_id and e.club_id = p.club_id and not e.own_goal
      and (e.player_id = p.player_id or (
        e.player_id is null and p.name_count = 1 and p.name_key <> '' and e.name_key = p.name_key
      ))
    where p.goals > 0 and p.played and p.same_identity
    group by p.match_id, p.club_id, p.player_id, p.goals
    having count(*) = p.goals
  ), totals as (
    select p.player_id, p.club_id, count(distinct p.match_id)::integer as appearances,
      coalesce(sum(g.goals), 0)::integer as goals
    from sheets p
    left join confirmed_goals g using (match_id, club_id, player_id)
    where p.played and p.same_identity
    group by p.player_id, p.club_id
  )
  select s.id, t.appearances, t.goals
  from public.player_season_stats s
  join totals t on t.player_id = s.player_id and t.club_id = s.club_id
  where s.season_id = target_season_id and s.source = 'apifootball' and s.identity_superseded_by is null
    and exists (select 1 from public.seasons season where season.id = s.season_id and season.competition_id = s.competition_id);
$$;

revoke all on function public.pro_league_season_stat_evidence(uuid) from public, anon, authenticated;
grant execute on function public.pro_league_season_stat_evidence(uuid) to service_role;

-- Remplacements recoupés avec les comptes rendus ou la feuille officielle.
with verified(fixture_ext, player_ext, club_ext, substitution_minute, event_name, evidence_url) as (values
  ('1558663', '402781', '738', 90, 'F. Slegers', 'https://www.proleague.be/wedstrijden/seizoen-2026-2027-jupiler-pro-league-10-sk-beveren-vs-royale-union-saint-gilloise-678'),
  ('1558682', '454418', '741', 90, 'A. K. Ouattara', 'https://www.skysports.com/football/cercle-brugge-ksv-vs-westerlo/live/559205'),
  ('1558682', '296046', '741', 86, 'L. Mondele', 'https://www.skysports.com/football/cercle-brugge-ksv-vs-westerlo/live/559205'),
  ('1558675', '467599', '741', 87, 'E. Kakou', 'https://www.proleague.be/wedstrijden/seizoen-2026-2027-jupiler-pro-league-11-raal-la-louviere-vs-cercle-brugge-690'),
  ('1558675', '343319', '741', 83, 'L. Michal', 'https://www.proleague.be/wedstrijden/seizoen-2026-2027-jupiler-pro-league-11-raal-la-louviere-vs-cercle-brugge-690'),
  ('1558670', '338229', '569', 85, 'M. Robberechts', 'https://www.proleague.be/wedstrijden/seizoen-2026-2027-jupiler-pro-league-10-sv-zulte-waregem-vs-club-brugge-685'),
  ('1558670', '524875', '600', 89, 'Y. Mbodji', 'https://www.proleague.be/wedstrijden/seizoen-2026-2027-jupiler-pro-league-10-sv-zulte-waregem-vs-club-brugge-685'),
  ('1558670', '3915', '600', 89, 'S. Ujka', 'https://www.proleague.be/wedstrijden/seizoen-2026-2027-jupiler-pro-league-10-sv-zulte-waregem-vs-club-brugge-685'),
  ('1558685', '8790', '734', 89, 'J. van Landschoot', 'https://www.proleague.be/wedstrijden/seizoen-2026-2027-jupiler-pro-league-12-kv-kortrijk-vs-royale-union-saint-gilloise-699'),
  ('1558668', '294561', '734', 89, 'L. De Smet', 'https://www.proleague.be/fr/matchs/saison-2026-2027-jupiler-pro-league-10-standard-de-liege-vs-kv-kortrijk-684'),
  ('1558673', '335387', '734', 89, 'R. Storman', 'https://www.skysports.com/football/aa-gent-vs-kv-kortrijk/live/559196'),
  ('1558684', '413237', '742', 83, 'A. Bibout', 'https://www.proleague.be/fr/matchs/saison-2026-2027-jupiler-pro-league-12-krc-genk-vs-raal-la-louviere-698'),
  ('1558684', '409011', '5902', 82, 'A. Tajaouart', 'https://www.proleague.be/fr/matchs/saison-2026-2027-jupiler-pro-league-12-krc-genk-vs-raal-la-louviere-698'),
  ('1558666', '494715', '742', 80, 'A. De Wannemacker', 'https://www.skysports.com/football/mechelen-vs-genk/4874436448084907232'),
  ('1558666', '306940', '742', 79, 'Y. Medina', 'https://www.skysports.com/football/mechelen-vs-genk/4874436448084907232'),
  ('1558676', '1942', '742', 83, 'J. Ito', 'https://www.proleague.be/wedstrijden/seizoen-2026-2027-jupiler-pro-league-11-royale-union-saint-gilloise-vs-krc-genk-693'),
  ('1558676', '380647', '742', 84, 'N. Adedeji-Sternberg', 'https://www.proleague.be/wedstrijden/seizoen-2026-2027-jupiler-pro-league-11-royale-union-saint-gilloise-vs-krc-genk-693'),
  ('1558686', '287793', '266', 83, 'L. Marijnissen', 'https://kvmechelen.be/match/mechelen-club-brugge-2026-11-21/'),
  ('1558681', '278233', '631', 86, 'M. Dean', 'https://www.proleague.be/fr/matchs/saison-2026-2027-jupiler-pro-league-12-sk-beveren-vs-kaa-gent-696'),
  ('1558687', '156537', '259', 89, 'J. Tolinsson', 'https://static.standard.be/nl/kalender/lommel-sk-standard-luik'),
  ('1558687', '582349', '259', 84, 'N. Corthouts', 'https://static.standard.be/nl/kalender/lommel-sk-standard-luik'),
  ('1558693', '582349', '259', 66, 'Niek Corthouts', 'https://www.proleague.be/wedstrijden/seizoen-2026-2027-jupiler-pro-league-13-lommel-sk-vs-sv-zulte-waregem-706'),
  ('1558687', '162592', '733', 90, 'D. Dierckx', 'https://static.standard.be/nl/kalender/lommel-sk-standard-luik'),
  ('1558687', '8567', '733', 89, 'M. Ilaimaharitra', 'https://static.standard.be/nl/kalender/lommel-sk-standard-luik'),
  ('1558687', '25155', '733', 90, 'T. Mohr', 'https://static.standard.be/nl/kalender/lommel-sk-standard-luik'),
  ('1558680', '335816', '260', 87, 'C. Ikwuemesi', 'https://www.skysports.com/football/anderlecht-vs-oud-heverlee-leuven/559203'),
  ('1558680', '148351', '260', 87, 'L. Lakomy', 'https://www.skysports.com/football/anderlecht-vs-oud-heverlee-leuven/559203'),
  ('1558669', '148351', '260', 90, 'L. Lakomy', 'https://www.skysports.com/football/sint-truidense-vv-vs-oud-heverlee-leuven/live/559190'),
  ('1558674', '8581', '260', 90, 'N. Dussenne', 'https://www.proleague.be/fr/matchs/saison-2026-2027-jupiler-pro-league-11-oh-leuven-vs-kv-mechelen-689'),
  ('1558683', '197972', '735', 85, 'R. Araki', 'https://www.proleague.be/wedstrijden/seizoen-2026-2027-jupiler-pro-league-12-sporting-charleroi-vs-stvv-702'),
  ('1558683', '668403', '736', 84, 'B. Dembaga', 'https://www.proleague.be/wedstrijden/seizoen-2026-2027-jupiler-pro-league-12-sporting-charleroi-vs-stvv-702'),
  ('1558683', '375313', '736', 84, 'N. Solheid', 'https://www.proleague.be/wedstrijden/seizoen-2026-2027-jupiler-pro-league-12-sporting-charleroi-vs-stvv-702'),
  ('1558688', '406784', '600', 83, 'Z. Atrok', 'https://www.proleague.be/nl/wedstrijden/seizoen-2026-2027-jupiler-pro-league-12-sv-zulte-waregem-vs-royal-antwerp-fc-703')
), matches_to_credit as (
  select sheet.id, proof.evidence_url
  from verified proof
  join public.matches m on m.source = 'apifootball' and m.external_id = proof.fixture_ext and m.status = 'finished'
  join public.competitions c on c.id = m.competition_id and c.provider = 'apifootball' and c.external_id = '144'
  join public.seasons s on s.id = m.season_id and s.competition_id = c.id and s.label = '2026-2027'
  join public.clubs club on club.source = 'apifootball' and club.external_id = proof.club_ext
    and club.id in (m.home_club_id, m.away_club_id)
  join public.players p on p.source = 'apifootball' and p.external_id = proof.player_ext
  join public.match_player_stats sheet on sheet.match_id = m.id and sheet.club_id = club.id
    and sheet.source = 'apifootball' and sheet.player_id = p.id and sheet.player_external_id = proof.player_ext
  where m.player_stats_synced_at is not null and m.events_synced_at is not null
    and sheet.locked is not true and sheet.starter is not true and sheet.substitute is true
    and sheet.identity_superseded_by is null and coalesce(sheet.minutes, 0) <= 0
    and exists (
      select 1 from public.match_events change
      where change.match_id = m.id and change.club_id = club.id
        and change.source = 'apifootball' and change.type = 'sub' and change.minute = proof.substitution_minute
        and (change.provider_assist_id = proof.player_ext or (
          change.provider_assist_id is null and lower(btrim(change.assist_name)) = lower(proof.event_name)
        ))
    )
)
update public.match_player_stats sheet
set verified_entry_source = proof.evidence_url
from matches_to_credit proof
where sheet.id = proof.id and sheet.verified_entry_source is null;

select public.reconcile_pro_league_season_stats(s.id)
from public.seasons s join public.competitions c on c.id = s.competition_id
where c.provider = 'apifootball' and c.external_id = '144' and s.label = '2026-2027';
