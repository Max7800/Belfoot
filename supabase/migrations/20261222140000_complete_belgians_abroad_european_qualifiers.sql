-- Qualifications européennes 2026/27 : Belges suivis dans des clubs étrangers.
-- Même manque et même méthode que 20261222115430 (clubs belges) : le
-- fournisseur n'a donné que les compositions et les événements. Les minutes
-- sont calculées avec la composition, les remplacements et les exclusions,
-- puis marquées dans ext.minutes_source. Contrôle par équipe avant écriture :
-- 11 joueurs sur le terrain à chaque minute et buts égaux au score.
-- Seuls les Belges suivis sont complétés. P. Rommens, entré à la 90e contre
-- Vojvodina, reste sans minute.
set local lock_timeout='3s';
set local statement_timeout='60s';

create temporary table quali_abroad(
  fixture_ext text, club_ext text, player_ext text,
  minutes integer, goals integer, assists integer, yellow integer, red integer
) on commit drop;
insert into quali_abroad values
  -- A. Leya (OFI)
  ('1623437','1124','22153',14,0,0,0,0), -- OFI 3-0 CSKA Sofia
  -- A. Van Hoorenbeeck (HNK Hajduk Split)
  ('1554443','608','8935',90,0,0,0,0), -- HNK Hajduk Split 2-0 Žilina
  ('1554452','608','8935',90,1,0,1,0), -- Žilina 2-1 HNK Hajduk Split
  ('1593520','608','8935',90,0,0,0,0), -- HNK Hajduk Split 2-0 Pafos
  ('1593527','608','8935',120,0,0,0,0), -- Pafos 2-0 HNK Hajduk Split
  ('1607600','608','8935',49,0,0,0,0), -- FK Zalgiris Vilnius 2-5 HNK Hajduk Split
  ('1623393','608','8935',13,0,0,0,0), -- HNK Hajduk Split 2-2 Raków Częstochowa
  -- D. De Roeve (Brann)
  ('1593493','319','304373',67,0,0,0,0), -- Universitatea Cluj 2-2 Brann
  ('1593500','319','304373',90,0,1,0,0), -- Brann 3-1 Universitatea Cluj
  ('1607578','319','304373',90,0,0,0,0), -- Brann 0-1 Apollon Limassol
  ('1607601','319','304373',120,0,0,0,0), -- Apollon Limassol 2-4 Brann
  ('1623412','319','304373',90,0,0,0,0), -- Brann 3-2 PAOK
  -- D. Lukebakio (Benfica)
  ('1556548','211','25458',15,0,1,0,0), -- Benfica 5-0 FC ST. Gallen
  ('1607570','211','25458',79,1,0,0,0), -- Heart Of Midlothian 1-1 Benfica
  ('1623441','211','25458',16,0,0,0,0), -- Aarhus 1-3 Benfica
  -- L. Trossard (Beşiktaş)
  ('1607567','549','1946',24,0,0,0,0), -- Beşiktaş 1-0 Hradec Králové
  ('1623432','549','1946',72,0,0,0,0), -- Beşiktaş 3-0 Kauno Žalgiris
  -- N. Fonkeu (Milsami Orhei)
  ('1554411','691','353679',90,0,0,1,0), -- Velež 1-1 Milsami Orhei
  ('1554429','691','353679',90,0,0,1,0), -- Milsami Orhei 0-1 Velež
  -- N. Raskin (Rangers)
  ('1598830','257','2120',44,0,0,1,0), -- Jagiellonia 2-1 Rangers
  ('1598831','257','2120',66,0,0,0,0), -- Rangers 1-1 Jagiellonia
  -- N. Saviolo (Trabzonspor)
  ('1623439','998','454973',64,0,0,0,0), -- Trabzonspor 0-1 Ferencvarosi TC
  ('1623445','998','454973',64,0,0,0,0), -- Ferencvarosi TC 4-0 Trabzonspor
  -- P. Rommens (Ferencvarosi TC)
  ('1593523','651','37833',90,0,0,0,0), -- Twente 1-2 Ferencvarosi TC
  ('1593525','651','37833',36,0,0,0,1), -- Ferencvarosi TC 2-2 Twente
  ('1607569','651','37833',59,0,0,1,0), -- Gornik Zabrze 1-1 Ferencvarosi TC
  ('1623439','651','37833',61,0,0,0,0), -- Trabzonspor 0-1 Ferencvarosi TC
  -- T. Raemaekers (Ferencvarosi TC)
  ('1554446','651','153287',90,0,0,0,0), -- Vojvodina 1-2 Ferencvarosi TC
  ('1554449','651','153287',90,0,0,0,0), -- Ferencvarosi TC 3-0 Vojvodina
  ('1593523','651','153287',90,0,0,0,0), -- Twente 1-2 Ferencvarosi TC
  ('1593525','651','153287',90,1,0,0,0), -- Ferencvarosi TC 2-2 Twente
  ('1607561','651','153287',90,0,0,0,0), -- Ferencvarosi TC 1-0 Gornik Zabrze
  ('1607569','651','153287',90,0,0,0,0), -- Gornik Zabrze 1-1 Ferencvarosi TC
  ('1623439','651','153287',90,0,0,0,0), -- Trabzonspor 0-1 Ferencvarosi TC
  ('1623445','651','153287',90,0,0,0,0), -- Ferencvarosi TC 4-0 Trabzonspor
  -- T. Rommens (Rangers)
  ('1598830','257','162159',90,0,0,1,0), -- Jagiellonia 2-1 Rangers
  -- Y. Vertessen (Red Bull Salzburg)
  ('1607564','571','129072',65,0,0,0,0), -- Red Bull Salzburg 1-0 Pafos
  ('1607571','571','129072',82,0,0,0,0), -- Pafos 3-3 Red Bull Salzburg
  ('1623436','571','129072',60,0,0,0,0), -- Mjallby AIF 0-1 Red Bull Salzburg
  ('1623450','571','129072',16,0,0,0,0) -- Red Bull Salzburg 3-0 Mjallby AIF
;

-- Comptes rendus où les buts et les passes ont été recoupés.
create temporary table quali_abroad_source(fixture_ext text, url text) on commit drop;
insert into quali_abroad_source values
  ('1554452','https://glashrvatske.hrt.hr/en/sports/hajduk-split-advances-to-the-second-stage-of-europa-league-qualifications-12820868'),
  ('1593525','https://www.fradi.hu/en/football/men-s/news/in-the-next-round-with-a-draw'),
  ('1607570','https://www.skysports.com/football/hearts-vs-benfica/live/575712'),
  ('1556548','https://www.abola.pt/noticias/classe-de-lenglet-na-estreia-a-marcar-pelo-benfica-video-2026073020451036503'),
  ('1593500','https://www.sportinglife.com/football/live/231862/brann-vs-universitatea-cluj/commentary');

do $quali$
declare
  expected integer := 40;
  changed integer;
  target uuid;
begin
  update public.match_player_stats s set
    minutes=q.minutes,
    goals=greatest(coalesce(s.goals,0),q.goals),
    assists=greatest(coalesce(s.assists,0),q.assists),
    yellow=greatest(coalesce(s.yellow,0),q.yellow),
    red=greatest(coalesce(s.red,0),q.red),
    verified_goals=greatest(s.verified_goals,q.goals),
    verified_goal_source=case when q.goals>0 then coalesce(s.verified_goal_source,src.url) else s.verified_goal_source end,
    verified_assists=greatest(s.verified_assists,q.assists),
    verified_assist_source=case when q.assists>0 then coalesce(s.verified_assist_source,src.url) else s.verified_assist_source end,
    ext=coalesce(s.ext,'{}'::jsonb) || jsonb_build_object('minutes_source','composition-et-remplacements')
  from quali_abroad q
  join public.matches m on m.source='apifootball' and m.external_id=q.fixture_ext and m.status='finished'
    and m.events_synced_at is not null and m.lineups_synced_at is not null and m.player_stats_synced_at is not null
  join public.clubs c on c.source='apifootball' and c.external_id=q.club_ext and c.id in (m.home_club_id,m.away_club_id)
  join public.players p on p.source='apifootball' and p.external_id=q.player_ext
  left join quali_abroad_source src on src.fixture_ext=q.fixture_ext
  where s.match_id=m.id and s.club_id=c.id and s.player_id=p.id and s.player_external_id=q.player_ext
    and s.source='apifootball' and s.identity_superseded_by is null and s.locked is not true
    -- Ne jamais remplacer une minute fournie.
    and coalesce(s.minutes,0)=0;
  get diagnostics changed = row_count;
  if changed<>expected then
    raise exception 'Qualifications à l''étranger : % lignes trouvées au lieu de %, rien n''est modifié', changed, expected;
  end if;

  for target in select m.id from public.matches m
    where m.source='apifootball' and m.external_id in (select fixture_ext from quali_abroad) order by m.kickoff
  loop
    perform public.refresh_final_match_season_floors(target);
  end loop;
end
$quali$;
