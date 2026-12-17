-- Identités confirmées par le maillot dans les mêmes feuilles et les sources
-- officielles ci-dessous. Le cas Kovács reste exclu (dates de naissance distinctes).
with confirmed(alias_ext, canonical_ext, club_ext, evidence_url) as (values
  ('551259', '491026', '569',  'https://www.clubbrugge.be/en/teams/nxt/players/tian-nai-koren'),
  ('551314', '449619', '259',  'https://lommelsk.be/en/verslag.php?id=633'),
  ('551290', '489371', '1393', 'https://fr.uefa.com/uefaeuropaleague/clubs/64125--union-sg/squad/'),
  ('551235', '381840', '5902', 'https://www.raal.be/equipe-premiere/')
)
insert into public.pro_league_player_aliases (season_id, club_id, alias_id, canonical_id, evidence_url)
select season.id, club.id, shadow.id, player.id, pair.evidence_url
from confirmed pair
join public.competitions league on league.provider = 'apifootball' and league.external_id = '144'
join public.seasons season on season.competition_id = league.id and season.label = '2026-2027'
join public.clubs club on club.source = 'apifootball' and club.external_id = pair.club_ext
join public.players shadow on shadow.source = 'apifootball' and shadow.external_id = pair.alias_ext
join public.players player on player.source = 'apifootball' and player.external_id = pair.canonical_ext
where shadow.birth_date is null or player.birth_date is null or shadow.birth_date = player.birth_date
on conflict (season_id, club_id, alias_id) do nothing;

do $$
declare
  fixture record;
  result record;
  target_season uuid;
begin
  for fixture in
    select m.id, m.kickoff from public.matches m
    where m.source = 'apifootball' and m.status = 'finished' and exists (
      select 1 from public.pro_league_player_aliases a
      where a.season_id = m.season_id and a.club_id in (m.home_club_id, m.away_club_id)
    )
    order by m.kickoff, m.id
  loop
    select * into result from public.normalize_pro_league_match_identity(fixture.id);
    if result.conflicts > 0 then
      raise exception 'Feuilles incompatibles pour le match %', fixture.id;
    end if;
  end loop;

  -- Le déclencheur applique la correspondance existante aux imports conservés.
  update public.player_season_stats s set identity_superseded_by = a.canonical_id
  from public.pro_league_player_aliases a, public.seasons season
  where a.alias_id = s.player_id and a.club_id = s.club_id and a.season_id = s.season_id
    and season.id = a.season_id and season.competition_id = s.competition_id and season.label = '2026-2027'
    and s.source = 'apifootball' and s.locked is not true
    and s.identity_superseded_by is distinct from a.canonical_id;

  -- La passe d'Ilan Hurtevent apparaît dans la feuille individuelle et dans
  -- l'événement du même match. Elle constitue un minimum vérifié.
  update public.player_season_stats season_stats
  set verified_match_assists = greatest(season_stats.verified_match_assists, 1)
  from public.players player, public.seasons season, public.competitions league
  where player.id = season_stats.player_id and player.source = 'apifootball' and player.external_id = '489371'
    and season.id = season_stats.season_id and season.label = '2026-2027'
    and league.id = season.competition_id and league.external_id = '144' and league.provider = 'apifootball'
    and season_stats.competition_id = league.id and season_stats.source = 'apifootball' and season_stats.locked is not true
    and exists (
      select 1
      from public.matches m
      join public.match_player_stats sheet on sheet.match_id = m.id and sheet.player_id = player.id
        and sheet.source = 'apifootball' and sheet.club_id = season_stats.club_id and sheet.minutes > 0 and sheet.assists > 0
      join public.match_events event on event.match_id = m.id and event.club_id = sheet.club_id and event.source = 'apifootball'
        and event.type = 'goal' and lower(btrim(event.detail)) = 'normal goal'
        and (event.provider_assist_id in ('489371', '551290') or lower(btrim(event.assist_name)) = 'i. hurtevent')
      where m.external_id = '1558630' and m.source = 'apifootball' and m.status = 'finished'
        and m.season_id = season.id and m.events_synced_at is not null and m.player_stats_synced_at is not null
    );

  for target_season in select distinct a.season_id from public.pro_league_player_aliases a
  loop
    perform public.reconcile_pro_league_season_stats(target_season);
  end loop;
end;
$$;
