-- Même maillot dans la composition et les statistiques, mais deux identifiants fournisseur.
-- Les résultats sont des candidats à vérifier, pas une table de correspondance.
with fixtures as (
  select m.id, m.home_club_id, m.away_club_id
  from public.matches m
  join public.seasons s on s.id = m.season_id and s.competition_id = m.competition_id
  join public.competitions c on c.id = s.competition_id
  where c.provider = 'apifootball' and c.external_id = '144' and s.label = '2026-2027'
    and m.source = 'apifootball' and m.status = 'finished'
), lineup_players as (
  select l.match_id, l.club_id, row.player->'player'->>'id' as external_id,
    row.player->'player'->>'number' as shirt
  from fixtures f
  join public.match_lineups l on l.match_id = f.id and l.club_id in (f.home_club_id, f.away_club_id)
    and l.source = 'apifootball'
  cross join lateral jsonb_array_elements(
    case when jsonb_typeof(l.ext->'startXI') = 'array' then l.ext->'startXI' else '[]'::jsonb end
    || case when jsonb_typeof(l.ext->'substitutes') = 'array' then l.ext->'substitutes' else '[]'::jsonb end
  ) row(player)
), single_lineup_shirt as (
  select match_id, club_id, shirt, min(external_id) as external_id
  from lineup_players
  where shirt ~ '^[1-9][0-9]*$'
  group by match_id, club_id, shirt
  having count(distinct external_id) = 1
), sheet_players as (
  select p.match_id, p.club_id, p.player_external_id as external_id,
    coalesce(p.ext->'games'->>'number', p.number::text) as shirt
  from fixtures f
  join public.match_player_stats p on p.match_id = f.id and p.club_id in (f.home_club_id, f.away_club_id)
    and p.source = 'apifootball'
  where p.minutes > 0
), single_sheet_shirt as (
  select match_id, club_id, shirt, min(external_id) as external_id
  from sheet_players
  group by match_id, club_id, shirt
  having count(distinct external_id) = 1
), conflicting_ids as (
  select l.club_id, l.match_id, l.shirt, least(l.external_id, p.external_id) as first_id,
    greatest(l.external_id, p.external_id) as second_id
  from single_lineup_shirt l
  join single_sheet_shirt p using (match_id, club_id, shirt)
  where l.external_id <> p.external_id
)
select club.name as club, conflict.shirt, first.external_id as first_provider_id, first.name as first_name,
  second.external_id as second_provider_id, second.name as second_name,
  count(distinct conflict.match_id) as observed_matches
from conflicting_ids conflict
join public.clubs club on club.id = conflict.club_id
join public.players first on first.source = 'apifootball' and first.external_id = conflict.first_id
join public.players second on second.source = 'apifootball' and second.external_id = conflict.second_id
group by club.name, conflict.shirt, first.external_id, first.name, second.external_id, second.name
having count(distinct conflict.match_id) >= 2
order by observed_matches desc, club.name, first.name;
