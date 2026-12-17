alter table public.match_player_stats
  add column if not exists verified_assists integer not null default 0,
  add column if not exists verified_assist_source text;

create or replace function public.protect_verified_match_assists()
returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and
    (new.match_id, new.club_id, new.player_id) is distinct from (old.match_id, old.club_id, old.player_id) then
    new.verified_assists := 0;
    new.verified_assist_source := null;
  end if;
  if new.locked is not true and new.source = 'apifootball'
    and new.verified_assist_source is not null and new.verified_assists > coalesce(new.assists, 0) then
    new.assists := new.verified_assists;
  end if;
  return new;
end;
$$;

revoke all on function public.protect_verified_match_assists() from public, anon, authenticated;
create trigger protect_verified_match_assists
  before insert or update of match_id, club_id, player_id, assists, verified_assists, verified_assist_source
  on public.match_player_stats for each row execute function public.protect_verified_match_assists();

-- Le compte rendu confirme les deux passes à Cvetkovic (69e) et Maamar (75e).
-- Leur événement, leur auteur et le score doivent coïncider avant la correction.
with verified as (
  update public.match_player_stats sheet
  set verified_assists = greatest(sheet.verified_assists, 2),
      verified_assist_source = coalesce(sheet.verified_assist_source,
        'https://www.skysports.com/football/anderlecht-vs-charleroi/559221')
  from public.matches m, public.competitions c, public.seasons season, public.players player
  where m.id = sheet.match_id and m.source = 'apifootball' and m.external_id = '1558698'
    and m.status = 'finished' and m.home_score = 3 and m.away_score = 0
    and m.events_synced_at is not null and m.player_stats_synced_at is not null
    and c.id = m.competition_id and c.provider = 'apifootball' and c.external_id = '144'
    and season.id = m.season_id and season.competition_id = c.id and season.label = '2026-2027'
    and player.id = sheet.player_id and player.source = 'apifootball' and player.external_id = '129126'
    and sheet.player_external_id = player.external_id and sheet.club_id = m.home_club_id
    and sheet.identity_superseded_by is null and sheet.source = 'apifootball' and sheet.locked is not true
    and 2 = (
      select count(distinct e.minute) from public.match_events e
      where e.match_id = m.id and e.club_id = sheet.club_id and e.type = 'goal' and e.source = 'apifootball'
        and lower(btrim(e.detail)) = 'normal goal' and e.minute in (69, 75)
        and (e.provider_assist_id = player.external_id or lower(btrim(e.assist_name)) = 'adriano bertaccini')
    )
  returning sheet.player_id, sheet.club_id, season.id as season_id, c.id as competition_id
)
update public.player_season_stats s
set verified_match_assists = greatest(s.verified_match_assists, 2)
from verified v
where s.player_id = v.player_id and s.club_id = v.club_id
  and s.season_id = v.season_id and s.competition_id = v.competition_id
  and s.source = 'apifootball' and s.identity_superseded_by is null and s.locked is not true;
