-- Passage du recalcul post-match en mode permanent (accord de Max, 22/12/2026).
-- À exécuter après la migration 20261222132312 ET le déploiement du code qui
-- reconnaît l'échéance « permanent ». Sans ce code, le recalcul reste arrêté.
--
-- Arrêt immédiat, sans perdre la file :
--   update belfoot_projection.final_match_season_pilot set permanent=false,
--     starts_at=clock_timestamp()-interval '1 minute',expires_at=clock_timestamp(),
--     remaining_attempts=0,reservation=null,reserved_until=null where id=1;
do $open$
declare
  changed integer;
begin
  update belfoot_projection.final_match_season_pilot
    set permanent=true,starts_at=clock_timestamp(),expires_at='infinity',remaining_attempts=240,failures=0,
      credited_on=(clock_timestamp() at time zone 'UTC')::date,reservation=null,reserved_until=null,reserved_match=null
    where id=1 and not permanent;
  get diagnostics changed = row_count;
  if changed<>1 then raise exception 'Recalcul absent ou déjà permanent : rien n''a été modifié'; end if;
  update public.site_settings
    set data=data || jsonb_build_object(
      'football_final_match_queue_enabled',true,
      'football_final_match_queue_pilot_until','permanent',
      '_rev',coalesce((data->>'_rev')::bigint,0)+1)
    where id=1;
  get diagnostics changed = row_count;
  if changed<>1 then raise exception 'Réglages du site introuvables : rien n''a été modifié'; end if;
end
$open$;
