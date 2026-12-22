-- Qualifications européennes 2026/27 : Anderlecht, La Gantoise et Union.
-- Le fournisseur n'a donné ni minutes ni buts individuels pour ces 12 matchs.
-- Il les compte pourtant dans les apparitions de la saison.
--
-- Les minutes sont CALCULÉES à partir de la composition et des remplacements
-- déjà en base (sortie, entrée, exclusion), jamais estimées. Elles sont
-- marquées dans ext.minutes_source. Contrôle du calcul sur 180 matchs dont les
-- minutes sont connues : 92 % exactes, 98 % à une minute près.
-- Quatre entrées à la 90e donnent zéro minute et sont laissées telles quelles :
-- Dean et Volckaert (Cherkasy), Keita (Hammarby), Bertaccini (PAOK).
-- Un réimport complet du fournisseur remplacerait ces minutes par les siennes.
set local lock_timeout='3s';
set local statement_timeout='60s';

create temporary table quali_sheet(
  fixture_ext text, club_ext text, player_ext text, player_name text,
  minutes integer, goals integer, assists integer, yellow integer, red integer
) on commit drop;
insert into quali_sheet values
  -- Hammarby – Anderlecht 1-1
  ('1556544','554','401367','A. Maamar',90,0,0,0,0),
  ('1556544','554','8469','C. Coosemans',90,0,0,0,0),
  ('1556544','554','107303','D. Sikan',82,1,0,0,0),
  ('1556544','554','38745','E. Llansana',90,0,0,0,0),
  ('1556544','554','84081','G. Biancone',90,0,0,0,0),
  ('1556544','554','482300','J. Onia Seke',82,0,0,0,0),
  ('1556544','554','502374','K. Nga',64,0,0,0,0),
  ('1556544','554','2852','L. Augustinsson',55,0,0,1,0),
  ('1556544','554','157146','L. Petrot',90,0,0,0,0),
  ('1556544','554','127417','M. Kana',64,0,0,0,0),
  ('1556544','554','294824','N. Saliba',78,0,0,2,1),
  ('1556544','554','327641','L. Ambros',26,0,0,0,0),
  ('1556544','554','398190','M. Cvetkovic',26,0,0,0,0),
  ('1556544','554','175415','M. N''Diaye',35,0,0,0,0),
  ('1556544','554','650475','N. Kalonji Kafumpata',8,0,0,0,0),
  ('1556544','554','392147','Z. Keita',8,0,0,0,0),
  -- LNZ Cherkasy – La Gantoise 0-0
  ('1556515','631','19850','C. Burgess',90,0,0,0,0),
  ('1556515','631','8716','D. Roef',90,0,0,0,0),
  ('1556515','631','477549','H. Goore',77,0,0,0,0),
  ('1556515','631','535819','J. Vergara',90,0,0,1,0),
  ('1556515','631','24962','L. Benes',59,0,0,0,0),
  ('1556515','631','20144','L. Lopes',90,0,0,0,0),
  ('1556515','631','299972','M. Delorge-Knieper',77,0,0,0,0),
  ('1556515','631','338144','M. Ngom',90,0,0,0,0),
  ('1556515','631','37639','S. Van Der Heyden',90,0,0,1,0),
  ('1556515','631','161935','T. Araujo',90,0,0,0,0),
  ('1556515','631','21155','W. Kanga',90,0,0,0,0),
  ('1556515','631','129867','A. Kadri',31,0,0,0,0),
  ('1556515','631','328978','M. Sonko',13,0,0,0,0),
  ('1556515','631','381830','T. De Vlieger',13,0,0,0,0),
  -- Anderlecht – Hammarby 3-1
  ('1556547','554','401367','A. Maamar',90,0,1,0,0),
  ('1556547','554','8469','C. Coosemans',90,0,0,0,0),
  ('1556547','554','107303','D. Sikan',84,1,0,0,0),
  ('1556547','554','38745','E. Llansana',90,0,0,0,0),
  ('1556547','554','84081','G. Biancone',90,0,0,0,0),
  ('1556547','554','482300','J. Onia Seke',68,0,0,1,0),
  ('1556547','554','502374','K. Nga',46,0,0,0,0),
  ('1556547','554','327641','L. Ambros',90,0,0,0,0),
  ('1556547','554','2852','L. Augustinsson',46,0,0,0,0),
  ('1556547','554','157146','L. Petrot',90,0,0,0,0),
  ('1556547','554','127417','M. Kana',90,0,0,0,0),
  ('1556547','554','129126','A. Bertaccini',22,0,0,0,0),
  ('1556547','554','398190','M. Cvetkovic',44,1,0,1,0),
  ('1556547','554','175415','M. N''Diaye',44,0,0,0,0),
  ('1556547','554','400844','T. Degreef',6,1,0,0,0),
  -- La Gantoise – LNZ Cherkasy 0-0 (120 min)
  ('1556533','631','19850','C. Burgess',120,0,0,1,0),
  ('1556533','631','8716','D. Roef',120,0,0,1,0),
  ('1556533','631','477549','H. Goore',117,0,0,0,0),
  ('1556533','631','535819','J. Vergara',70,0,0,0,0),
  ('1556533','631','24962','L. Benes',46,0,0,0,0),
  ('1556533','631','20144','L. Lopes',120,0,0,0,0),
  ('1556533','631','278233','M. Dean',84,0,0,0,0),
  ('1556533','631','299972','M. Delorge-Knieper',84,0,0,0,0),
  ('1556533','631','338144','M. Ngom',105,0,0,0,0),
  ('1556533','631','37639','S. Van Der Heyden',120,0,0,0,0),
  ('1556533','631','161935','T. Araujo',120,0,0,0,0),
  ('1556533','631','129867','A. Kadri',36,0,0,0,0),
  ('1556533','631','513581','E. H. Seck',3,0,0,0,0),
  ('1556533','631','635056','I. Cisse',50,0,0,0,0),
  ('1556533','631','328978','M. Sonko',36,0,0,0,0),
  ('1556533','631','331087','M. Volckaert',15,0,0,0,0),
  ('1556533','631','381830','T. De Vlieger',74,0,0,0,0),
  -- Union – Bodø/Glimt 3-3
  ('1598825','1393','338735','A. Khalaili',90,0,0,0,0),
  ('1598825','1393','43171','D. Olaru',56,0,0,1,0),
  ('1598825','1393','314145','Guilherme Smith',80,0,1,1,0),
  ('1598825','1393','5967','K. Mac Allister',90,0,0,1,0),
  ('1598825','1393','340574','K. Van De Perre',90,0,0,0,0),
  ('1598825','1393','359006','M. Fuseini',71,0,0,0,0),
  ('1598825','1393','466871','M. Sylla',90,0,0,1,0),
  ('1598825','1393','270201','R. Florucz',56,2,0,0,0),
  ('1598825','1393','8939','R. Schoofs',90,0,0,0,0),
  ('1598825','1393','20176','R. Sykes',56,0,0,0,0),
  ('1598825','1393','181815','V. Chambaere',90,0,0,0,0),
  ('1598825','1393','350850','B. Zeneli',34,0,0,1,0),
  ('1598825','1393','361966','K. Rodriguez',34,0,1,0,0),
  ('1598825','1393','48708','N. Havenaar',34,0,0,0,0),
  ('1598825','1393','203456','O. Niang',10,0,0,0,0),
  ('1598825','1393','313353','P. David',19,1,0,0,0),
  -- IFK Göteborg – La Gantoise 0-1
  ('1607583','631','19850','C. Burgess',90,0,0,0,0),
  ('1607583','631','8716','D. Roef',90,0,0,0,0),
  ('1607583','631','477549','H. Goore',86,1,0,1,0),
  ('1607583','631','535819','J. Vergara',67,0,0,0,0),
  ('1607583','631','24962','L. Benes',67,0,1,0,0),
  ('1607583','631','299972','M. Delorge-Knieper',74,0,0,1,0),
  ('1607583','631','338144','M. Ngom',86,0,0,0,0),
  ('1607583','631','331087','M. Volckaert',90,0,0,0,0),
  ('1607583','631','37639','S. Van Der Heyden',90,0,0,0,0),
  ('1607583','631','161935','T. Araujo',90,0,0,0,0),
  ('1607583','631','381830','T. De Vlieger',90,0,0,0,0),
  ('1607583','631','129867','A. Kadri',23,0,0,0,0),
  ('1607583','631','513581','E. H. Seck',4,0,0,0,0),
  ('1607583','631','635056','I. Cisse',23,0,0,0,0),
  ('1607583','631','20144','L. Lopes',16,0,0,0,0),
  ('1607583','631','60353','M. Paskotsi',4,0,0,0,0),
  -- PAOK – Anderlecht 0-1
  ('1607565','554','401367','A. Maamar',90,0,0,0,0),
  ('1607565','554','8469','C. Coosemans',90,0,0,0,0),
  ('1607565','554','107303','D. Sikan',90,0,0,1,0),
  ('1607565','554','38745','E. Llansana',90,0,1,1,0),
  ('1607565','554','84081','G. Biancone',90,0,0,0,0),
  ('1607565','554','482300','J. Onia Seke',57,0,0,0,0),
  ('1607565','554','327641','L. Ambros',71,0,0,0,0),
  ('1607565','554','157146','L. Petrot',90,0,0,0,0),
  ('1607565','554','398190','M. Cvetkovic',71,1,0,0,0),
  ('1607565','554','127417','M. Kana',90,0,0,0,0),
  ('1607565','554','175415','M. N''Diaye',90,0,0,1,0),
  ('1607565','554','294824','N. Saliba',19,0,0,0,0),
  ('1607565','554','15906','O. Antman',33,0,0,0,0),
  ('1607565','554','400844','T. Degreef',19,0,0,0,0),
  -- Anderlecht – PAOK 3-2
  ('1607566','554','401367','A. Maamar',90,0,0,0,0),
  ('1607566','554','8469','C. Coosemans',90,0,0,0,0),
  ('1607566','554','107303','D. Sikan',78,1,0,0,0),
  ('1607566','554','38745','E. Llansana',84,0,0,0,0),
  ('1607566','554','84081','G. Biancone',90,0,1,1,0),
  ('1607566','554','502374','J. Nga Kana',78,0,0,0,0),
  ('1607566','554','327641','L. Ambros',90,1,0,1,0),
  ('1607566','554','157146','L. Petrot',90,1,0,0,0),
  ('1607566','554','398190','M. Cvetkovic',90,0,1,0,0),
  ('1607566','554','127417','M. Kana',90,0,0,0,0),
  ('1607566','554','175415','M. N''Diaye',78,0,0,0,0),
  ('1607566','554','482300','J. Onia Seke',6,0,0,0,0),
  ('1607566','554','2852','L. Augustinsson',12,0,0,0,0),
  ('1607566','554','294824','N. Saliba',12,0,0,1,0),
  ('1607566','554','400844','T. Degreef',12,0,0,0,0),
  -- La Gantoise – IFK Göteborg 1-1
  ('1607608','631','19850','C. Burgess',90,0,0,0,0),
  ('1607608','631','8716','D. Roef',90,0,0,0,0),
  ('1607608','631','477549','H. Goore',65,0,0,0,0),
  ('1607608','631','535819','J. Vergara',90,0,0,0,0),
  ('1607608','631','24962','L. Benes',65,0,0,0,0),
  ('1607608','631','299972','M. Delorge',76,0,0,0,0),
  ('1607608','631','338144','M. Ngom',90,0,0,0,0),
  ('1607608','631','331087','M. Volckaert',90,1,0,0,0),
  ('1607608','631','37639','S. Van Der Heyden',90,0,0,0,0),
  ('1607608','631','161935','T. Araujo',90,0,1,0,0),
  ('1607608','631','381830','T. De Vlieger',90,0,0,1,0),
  ('1607608','631','129867','A. Kadri',25,0,0,0,0),
  ('1607608','631','20144','L. Lopes',14,0,0,0,0),
  ('1607608','631','328978','M. Sonko',25,0,0,0,0),
  -- Kairat – Anderlecht 0-3
  ('1623435','554','401367','A. Maamar',74,0,0,1,0),
  ('1623435','554','8469','C. Coosemans',90,0,0,0,0),
  ('1623435','554','107303','D. Sikan',84,1,0,0,0),
  ('1623435','554','38745','E. Llansana',84,0,0,1,0),
  ('1623435','554','84081','G. Biancone',90,0,0,1,0),
  ('1623435','554','502374','J. Nga Kana',63,0,0,0,0),
  ('1623435','554','327641','L. Ambros',90,1,1,0,0),
  ('1623435','554','2852','L. Augustinsson',90,0,0,0,0),
  ('1623435','554','157146','L. Petrot',90,0,0,0,0),
  ('1623435','554','398190','M. Cvetkovic',46,0,0,1,0),
  ('1623435','554','127417','M. Kana',90,0,0,0,0),
  ('1623435','554','129126','A. Bertaccini',6,0,0,0,0),
  ('1623435','554','202614','M. Winkler',16,0,0,0,0),
  ('1623435','554','655011','N. Ojea',6,0,0,0,0),
  ('1623435','554','15906','O. Antman',27,0,0,0,0),
  ('1623435','554','400844','T. Degreef',44,0,0,0,0),
  -- La Gantoise – Hibernian 0-0
  ('1623390','631','19850','C. Burgess',80,0,0,0,0),
  ('1623390','631','8716','D. Roef',90,0,0,0,0),
  ('1623390','631','535819','J. Vergara',80,0,0,0,0),
  ('1623390','631','24962','L. Benes',64,0,0,0,0),
  ('1623390','631','299972','M. Delorge',89,0,0,0,0),
  ('1623390','631','338144','M. Ngom',90,0,0,0,0),
  ('1623390','631','328978','M. Sonko',80,0,0,0,0),
  ('1623390','631','331087','M. Volckaert',90,0,0,0,0),
  ('1623390','631','37639','S. Van Der Heyden',90,0,0,0,0),
  ('1623390','631','161935','T. Araujo',90,0,0,1,0),
  ('1623390','631','381830','T. De Vlieger',90,0,0,0,0),
  ('1623390','631','513581','E. H. Seck',10,0,0,0,0),
  ('1623390','631','635056','I. Cisse',10,0,0,0,0),
  ('1623390','631','401875','K. Wilson',26,0,0,0,0),
  ('1623390','631','20144','L. Lopes',1,0,0,0,0),
  ('1623390','631','60353','M. Paskotsi',10,0,0,0,0),
  -- Anderlecht – Kairat 3-0
  ('1623442','554','401367','A. Maamar',63,0,0,0,0),
  ('1623442','554','8469','C. Coosemans',90,0,0,0,0),
  ('1623442','554','107303','D. Sikan',55,1,0,1,0),
  ('1623442','554','38745','E. Llansana',55,0,0,0,0),
  ('1623442','554','84081','G. Biancone',90,1,0,0,0),
  ('1623442','554','502374','J. Nga Kana',90,0,0,0,0),
  ('1623442','554','327641','L. Ambros',55,0,0,0,0),
  ('1623442','554','2852','L. Augustinsson',90,0,0,0,0),
  ('1623442','554','157146','L. Petrot',90,0,0,0,0),
  ('1623442','554','398190','M. Cvetkovic',63,1,0,0,0),
  ('1623442','554','127417','M. Kana',90,0,1,0,0),
  ('1623442','554','202614','M. Winkler',27,0,1,0,0),
  ('1623442','554','650475','N. Kalonji Kafumpata',35,0,0,1,0),
  ('1623442','554','655011','N. Ojea',35,0,0,0,0),
  ('1623442','554','15906','O. Antman',27,0,0,0,0),
  ('1623442','554','400844','T. Degreef',35,0,0,0,0);

-- Comptes rendus où les buteurs et les passeurs ont été recoupés.
create temporary table quali_source(fixture_ext text, url text) on commit drop;
insert into quali_source values
  ('1556544','https://www.lalibre.be/dernieres-depeches/2026/07/23/europa-league-2e-tour-preliminaire-hammarbyanderlecht-fiche-technique-PSJTIQZTKNAUFNMJTMEIYMF2VQ/'),
  ('1556547','https://www.fotmob.com/matches/hammarby-vs-anderlecht/2cv0nd'),
  ('1598825','https://www.tuttosport.com/live/partita/union-saint-gilloise-bodo-2668346'),
  ('1607583','https://www.skysports.com/football/ifk-gothenburg-vs-aa-gent/577220'),
  ('1607565','https://www.corrieredellosport.it/live/partita/paok-s-anderlecht-2675969'),
  ('1607566','https://www.sofascore.com/football/match/paok-rsc-anderlecht/aibsbpb'),
  ('1607608','https://www.voetbalprimeur.be/nieuws/2122896/kaa-gent-plaatst-zich-voor-conference-league-play-offs-tegen-goteborg.html'),
  ('1623435','https://www.footmercato.net/live/718394164567491595-kairat-vs-anderlecht'),
  ('1623442','https://www.walfoot.be/europe/europa-league/2026-2027/calendrier/play-offs-r/anderlecht/kairat-almaty2/live-giulian-biancone-fait-3-0-sur-corner-');

do $quali$
declare
  expected integer := 185;
  changed integer;
  target uuid;
begin
  -- Les buts attribués doivent correspondre au score, buts contre son camp exclus.
  if exists (
    select 1
    from (select fixture_ext,club_ext,sum(goals) as goals from quali_sheet group by 1,2) q
    join public.matches m on m.source='apifootball' and m.external_id=q.fixture_ext
    join public.clubs c on c.source='apifootball' and c.external_id=q.club_ext and c.id in (m.home_club_id,m.away_club_id)
    where q.goals <> (case when c.id=m.home_club_id then m.home_score else m.away_score end) - (
      select count(*) from public.match_events e where e.match_id=m.id and e.club_id=c.id
        and e.type='goal' and lower(btrim(e.detail))='own goal')
  ) then raise exception 'Qualifications : buts et score ne correspondent pas'; end if;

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
    goals_conceded=case when s.starter and s.position ~* '^(g|gk|goalkeeper)$'
        and q.minutes=(case when m.ext->>'status_short' in ('AET','PEN') then 120 else 90 end)
      then (case when s.club_id=m.home_club_id then m.away_score else m.home_score end) else s.goals_conceded end,
    ext=coalesce(s.ext,'{}'::jsonb) || jsonb_build_object('minutes_source','composition-et-remplacements')
  from quali_sheet q
  join public.matches m on m.source='apifootball' and m.external_id=q.fixture_ext and m.status='finished'
    and m.events_synced_at is not null and m.lineups_synced_at is not null and m.player_stats_synced_at is not null
  join public.clubs c on c.source='apifootball' and c.external_id=q.club_ext and c.id in (m.home_club_id,m.away_club_id)
  join public.players p on p.source='apifootball' and p.external_id=q.player_ext
  left join quali_source src on src.fixture_ext=q.fixture_ext
  where s.match_id=m.id and s.club_id=c.id and s.player_id=p.id and s.player_external_id=q.player_ext
    and s.source='apifootball' and s.identity_superseded_by is null and s.locked is not true
    -- Ne jamais remplacer une minute fournie.
    and coalesce(s.minutes,0)=0;
  get diagnostics changed = row_count;
  if changed<>expected then
    raise exception 'Qualifications : % lignes trouvées au lieu de %, rien n''est modifié', changed, expected;
  end if;

  for target in select m.id from public.matches m
    where m.source='apifootball' and m.external_id in (select fixture_ext from quali_sheet) order by m.kickoff
  loop
    perform public.refresh_final_match_season_floors(target);
  end loop;
end
$quali$;
