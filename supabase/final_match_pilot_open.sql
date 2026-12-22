-- Ouverture du palier 2 du pilote post-match. À exécuter seulement avec
-- l'accord de Max, après la migration 20261222110000 ET le déploiement du code
-- qui accepte plus de quatre tentatives. Ce n'est pas une migration.
--
-- Les réglages du site et le pilote reçoivent la même échéance dans la même
-- transaction. Les matchs déjà en file sont repris en premier.
-- Arrêt immédiat :
--   update belfoot_projection.final_match_season_pilot set remaining_attempts=0 where id=1;
do $open$
declare
  opened timestamptz := clock_timestamp();
  closing timestamptz := opened + interval '72 hours';
  changed integer;
begin
  update belfoot_projection.final_match_season_pilot
    set starts_at=opened,expires_at=closing,remaining_attempts=72,reservation=null,reserved_until=null
    where id=1 and (remaining_attempts=0 or expires_at<=opened);
  get diagnostics changed = row_count;
  if changed<>1 then raise exception 'Pilote absent ou encore ouvert : rien n''a été modifié'; end if;
  update public.site_settings
    set data=data || jsonb_build_object(
      'football_final_match_queue_enabled',true,
      'football_final_match_queue_pilot_until',closing,
      '_rev',coalesce((data->>'_rev')::bigint,0)+1)
    where id=1;
  get diagnostics changed = row_count;
  if changed<>1 then raise exception 'Réglages du site introuvables : rien n''a été modifié'; end if;
end
$open$;
