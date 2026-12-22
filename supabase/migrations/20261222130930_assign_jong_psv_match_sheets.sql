set local lock_timeout='3s';
-- 104 feuilles de Jong PSV (6 matchs d'Eerste Divisie, novembre-décembre 2026)
-- ont été importées sans club : leurs minutes n'entrent dans aucun cumul.
-- Belges concernés : Noah Fernandez (2 matchs) et Monamay (5 matchs).
-- Preuve exigée ligne par ligne : le joueur figure dans la composition officielle
-- de Jong PSV pour ce match. Aucune minute ni statistique modifiée.
do $assign$
declare
  reserve uuid;
  changed integer;
begin
  select id into strict reserve from public.clubs where source='apifootball' and external_id='411';
  update public.match_player_stats s set club_id=reserve
  from public.matches m, public.match_lineups l
  where m.id=s.match_id and m.source='apifootball'
    and m.external_id in ('1551865','1551873','1551892','1551886','1551916','1551919')
    and reserve in (m.home_club_id,m.away_club_id)
    and l.match_id=m.id and l.club_id=reserve
    and s.club_id is null and s.source='apifootball' and s.identity_superseded_by is null
    and s.locked is not true and nullif(s.player_external_id,'') is not null
    and l.ext::text ~ ('(^|[^0-9])'||s.player_external_id||'([^0-9]|$)')
    and not exists(select 1 from public.match_player_stats o
      where o.match_id=s.match_id and o.player_external_id=s.player_external_id and o.id<>s.id);
  get diagnostics changed = row_count;
  if changed<>104 then raise exception 'Jong PSV : % feuilles trouvées au lieu de 104, rien n''est modifié', changed; end if;
  -- Un match par joueur suffit : le pilote recalcule toute la saison du joueur.
  insert into public.final_match_season_queue(match_id)
    select id from public.matches where source='apifootball' and external_id in ('1551873','1551919')
    on conflict(match_id) do nothing;
end
$assign$;
