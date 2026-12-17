-- The season feed abbreviates this player as R. M. Alberto J. The match sheet
-- stores the same provider ID, shirt 31, and the name confirmed by the league.
with confirmed as (
  select sheet.id as sheet_id, player.id as player_id
  from public.matches m
  join public.competitions c on c.id = m.competition_id and c.provider = 'apifootball' and c.external_id = '144'
  join public.seasons season on season.id = m.season_id and season.competition_id = c.id and season.label = '2026-2027'
  join public.clubs club on club.id = m.home_club_id and club.source = 'apifootball' and club.external_id = '733'
  join public.players player on player.source = 'apifootball' and player.external_id = '655610'
  join public.match_player_stats sheet on sheet.match_id = m.id and sheet.club_id = club.id
    and sheet.source = 'apifootball' and sheet.player_external_id = player.external_id
    and (sheet.player_id is null or sheet.player_id = player.id)
    and sheet.number = 31 and sheet.player_name = 'Jordi Makiese' and not sheet.locked
  where m.source = 'apifootball' and m.external_id = '1558677' and m.status = 'finished'
    and m.player_stats_synced_at is not null and m.events_synced_at is not null
    and not player.locked and player.name in ('R. M. Alberto J.', 'Jordi Makiese')
    and exists (
      select 1 from public.match_events change
      where change.match_id = m.id and change.club_id = club.id and change.source = 'apifootball'
        and change.type = 'sub' and change.minute = 88 and lower(btrim(change.assist_name)) = 'j. makiese'
    )
), corrected_name as (
  update public.players p
  set name = 'Jordi Makiese',
      ext = jsonb_set(coalesce(p.ext, '{}'::jsonb), '{editorial_fields}',
        case
          when jsonb_typeof(p.ext->'editorial_fields') is distinct from 'array' then '["name"]'::jsonb
          when p.ext->'editorial_fields' ? 'name' then p.ext->'editorial_fields'
          else (p.ext->'editorial_fields') || '["name"]'::jsonb
        end)
  from confirmed proof
  where p.id = proof.player_id
  returning p.id
)
update public.match_player_stats sheet
set player_id = proof.player_id
from confirmed proof join corrected_name player on player.id = proof.player_id
where sheet.id = proof.sheet_id and sheet.player_id is null;

-- Apply the appearance proof after linking the row: changing a player's
-- identity deliberately clears any prior proof attached to that row.
update public.match_player_stats sheet
set verified_entry_source = 'https://www.proleague.be/fr/matchs/saison-2026-2027-jupiler-pro-league-11-standard-de-liege-vs-sk-beveren-692'
from public.matches m, public.clubs club, public.players player
where m.id = sheet.match_id and m.source = 'apifootball' and m.external_id = '1558677'
  and club.id = m.home_club_id and club.source = 'apifootball' and club.external_id = '733'
  and player.id = sheet.player_id and player.source = 'apifootball' and player.external_id = '655610'
  and player.name = 'Jordi Makiese' and sheet.club_id = club.id and sheet.source = 'apifootball'
  and sheet.player_external_id = player.external_id and sheet.number = 31 and not sheet.locked
  and sheet.verified_entry_source is null;

select public.reconcile_pro_league_season_stats(s.id)
from public.seasons s join public.competitions c on c.id = s.competition_id
where c.provider = 'apifootball' and c.external_id = '144' and s.label = '2026-2027';
