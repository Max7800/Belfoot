-- Lectures par joueur : tout lire dans l'index, sans ouvrir les lignes.
--
-- Chaque ligne de statistique porte la réponse brute du fournisseur (ext, 0,8 à 1 Ko) :
-- lire 60 joueurs ouvrait plus de 550 pages pour quelques chiffres. Sur la petite
-- instance, une page qui n'a pas servi récemment coûte 1 à 4 ms : la lecture
-- dépassait les 3 secondes accordées aux visiteurs et le calcul des Belges ou des
-- Espoirs était annulé (22 et 23/12/2026). Les deux premiers remplacent un index
-- de même clé ; aucune donnée n'est modifiée.
set local lock_timeout = '5s';
set local statement_timeout = '120s';

create index if not exists match_player_stats_player_read on public.match_player_stats (player_id, match_id)
  include (id, club_id, starter, minutes, goals, assists, yellow, red, rating, grid, synced_at, identity_superseded_by);
drop index if exists public.match_player_stats_player;

create index if not exists player_team_seasons_player_read on public.player_team_seasons (player_id, season_start_year desc)
  include (id, club_id, active, is_primary, joined_at, created_at, updated_at);
drop index if exists public.player_team_seasons_player_season;

create index if not exists player_season_stats_player_read on public.player_season_stats (player_id, competition_id)
  include (id, club_id, season_id, season, appearances, lineups, minutes, goals, assists, yellow, red, rating, source, locked, identity_superseded_by);

-- Lire dans l'index seul suppose un nettoyage récent : dès 2 % de lignes changées, et non 20 %.
alter table public.match_player_stats set (autovacuum_vacuum_scale_factor = 0.02, autovacuum_vacuum_insert_scale_factor = 0.02);
alter table public.player_season_stats set (autovacuum_vacuum_scale_factor = 0.02, autovacuum_vacuum_insert_scale_factor = 0.02);
alter table public.player_team_seasons set (autovacuum_vacuum_scale_factor = 0.02, autovacuum_vacuum_insert_scale_factor = 0.02);
