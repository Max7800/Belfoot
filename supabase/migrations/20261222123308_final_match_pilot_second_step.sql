set local lock_timeout='3s';
-- Deuxième palier du pilote post-match : 400 tentatives sur 8 jours au plus.
-- Un seul match par passage des détails (toutes les 20 min, soit 72 par jour).
-- Le calcul reste dans Postgres : aucun appel API-Football, aucun nouveau cron.
-- La migration n'ouvre rien. L'ouverture est dans supabase/final_match_pilot_open.sql.
alter table belfoot_projection.final_match_season_pilot
  drop constraint final_match_season_pilot_check,
  drop constraint final_match_season_pilot_remaining_attempts_check,
  add constraint final_match_season_pilot_window_check
    check(expires_at>starts_at and expires_at<=starts_at+interval '8 days'),
  add constraint final_match_season_pilot_remaining_attempts_check
    check(remaining_attempts between 0 and 400);
