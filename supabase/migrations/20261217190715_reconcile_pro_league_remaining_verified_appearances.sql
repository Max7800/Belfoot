-- Courtrai, 2026/27. The two provider IDs refer to the goalkeeper wearing 77.
insert into public.pro_league_player_aliases (season_id, club_id, alias_id, canonical_id, evidence_url)
select s.id, club.id, shadow.id, player.id,
  'https://www.proleague.be/fr/matchs/saison-2026-2027-jupiler-pro-league-12-kv-kortrijk-vs-royale-union-saint-gilloise-699'
from public.competitions c
join public.seasons s on s.competition_id = c.id and s.label = '2026-2027'
join public.clubs club on club.source = 'apifootball' and club.external_id = '734'
join public.players shadow on shadow.source = 'apifootball' and shadow.external_id = '551304'
join public.players player on player.source = 'apifootball' and player.external_id = '454419'
where c.provider = 'apifootball' and c.external_id = '144'
  and (shadow.birth_date is null or shadow.birth_date = player.birth_date)
  and exists (
    select 1 from public.matches m
    join public.match_player_stats first_sheet on first_sheet.match_id = m.id
      and first_sheet.source = 'apifootball' and first_sheet.club_id = club.id
      and first_sheet.player_id = player.id and first_sheet.number = 77
    join public.match_player_stats second_sheet on second_sheet.match_id = m.id
      and second_sheet.source = 'apifootball' and second_sheet.club_id = club.id
      and second_sheet.player_id = shadow.id and second_sheet.number = first_sheet.number
    where m.source = 'apifootball' and m.external_id = '1558634' and m.season_id = s.id
  )
on conflict (season_id, club_id, alias_id) do nothing;

do $$
declare
  fixture record;
begin
  for fixture in
    select m.id from public.matches m
    join public.pro_league_player_aliases a on a.season_id = m.season_id
      and a.club_id in (m.home_club_id, m.away_club_id)
    join public.players shadow on shadow.id = a.alias_id and shadow.source = 'apifootball'
      and shadow.external_id = '551304'
    join public.players player on player.id = a.canonical_id and player.source = 'apifootball'
      and player.external_id = '454419'
    where m.source = 'apifootball' and m.status = 'finished'
      and m.external_id in ('1558634', '1558692')
    order by m.id
  loop
    if exists (select 1 from public.normalize_pro_league_match_identity(fixture.id) where conflicts > 0) then
      raise exception 'Conflicting Alliet match sheet for %', fixture.id;
    end if;
  end loop;

  update public.player_season_stats snapshot set identity_superseded_by = a.canonical_id
  from public.pro_league_player_aliases a, public.players shadow, public.players player
  where shadow.id = a.alias_id and shadow.source = 'apifootball' and shadow.external_id = '551304'
    and player.id = a.canonical_id and player.source = 'apifootball' and player.external_id = '454419'
    and a.alias_id = snapshot.player_id and a.club_id = snapshot.club_id and a.season_id = snapshot.season_id
    and snapshot.source = 'apifootball' and snapshot.locked is not true
    and snapshot.identity_superseded_by is distinct from a.canonical_id;
end;
$$;

-- Missing source rows retain the verified entry and unknown playing time.
with verified(fixture_ext, player_ext, club_ext, substitution_minute, event_name, shirt, evidence_url) as (values
  ('1558618', '360269', '736', 64, 'T. Rowe', 2, 'https://www.proleague.be/fr/matchs/saison-2026-2027-jupiler-pro-league-5-sporting-charleroi-vs-royale-union-saint-gilloise-635'),
  ('1558633', '360269', '736', 71, 'T. Rowe', 2, 'https://starsporttv.be/fr/content/jupiler-pro-league-charleroi-inflige-une-premiere-defaite-a-zulte-et-revient-a-un-point-des-leaders'),
  ('1558637', '360269', '736', 74, 'T. Rowe', 2, 'https://www.footballwebpages.co.uk/match/2026-2027/belgian-pro-league/sporting-de-charleroi/cercle-brugge/570453'),
  ('1558688', '432055', '600', 90, 'H. Akpa-Chukwu', 90, 'https://www.proleague.be/nl/wedstrijden/seizoen-2026-2027-jupiler-pro-league-12-sv-zulte-waregem-vs-royal-antwerp-fc-703')
)
insert into public.match_player_stats as sheet
  (match_id, competition_id, club_id, player_id, player_external_id, player_name, number, substitute, source, verified_entry_source)
select m.id, c.id, club.id, p.id, p.external_id, p.name, proof.shirt, true, 'apifootball', proof.evidence_url
from verified proof
join public.matches m on m.source = 'apifootball' and m.external_id = proof.fixture_ext and m.status = 'finished'
join public.competitions c on c.id = m.competition_id and c.provider = 'apifootball' and c.external_id = '144'
join public.seasons s on s.id = m.season_id and s.competition_id = c.id and s.label = '2026-2027'
join public.clubs club on club.source = 'apifootball' and club.external_id = proof.club_ext
  and club.id in (m.home_club_id, m.away_club_id)
join public.players p on p.source = 'apifootball' and p.external_id = proof.player_ext
where m.player_stats_synced_at is not null and m.events_synced_at is not null
  and exists (
    select 1 from public.match_events change
    where change.match_id = m.id and change.club_id = club.id
      and change.source = 'apifootball' and change.type = 'sub' and change.minute = proof.substitution_minute
      and (change.provider_assist_id = proof.player_ext or (
        change.provider_assist_id is null and lower(btrim(change.assist_name)) = lower(proof.event_name)
      ))
  )
on conflict (match_id, source, player_external_id) do update
set verified_entry_source = excluded.verified_entry_source
where sheet.club_id = excluded.club_id and sheet.player_id = excluded.player_id
  and not sheet.locked and sheet.identity_superseded_by is null and sheet.verified_entry_source is null;

select public.reconcile_pro_league_season_stats(s.id)
from public.seasons s join public.competitions c on c.id = s.competition_id
where c.provider = 'apifootball' and c.external_id = '144' and s.label = '2026-2027';
