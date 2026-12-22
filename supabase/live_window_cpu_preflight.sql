-- À exécuter une fois dans Supabase, avec l'accord de Max. Ce n'est pas une
-- migration : seule la commande du job change, son horaire reste le même.
-- Retour arrière : rejouer supabase/live_cron_setup.sql (cadence du fichier).
-- La fenêtre large couvre toutes les valeurs acceptées par live-window :
-- jusqu'à 120 min avant et 300 min après le coup d'envoi, plus 5 min de marge. En cas d'erreur
-- de lecture, on appelle la fonction comme auparavant (repli ouvert).
do $install$
declare
  target_job bigint;
begin
  select jobid into strict target_job from cron.job where jobname = 'belfoot-live-window';
  perform cron.alter_job(job_id := target_job, command := $cron$
    do $dispatch$
    declare should_call boolean := true;
    begin
      begin
        -- BEGIN LIVE PREFLIGHT
        select exists (
          select 1 from public.matches m
          join public.competitions c on c.id = m.competition_id
          where c.live_enabled = true and c.provider is not null
            and m.status in ('scheduled', 'live')
            and m.kickoff >= now() - interval '305 minutes'
            and m.kickoff <= now() + interval '125 minutes'
        ) into should_call;
        -- END LIVE PREFLIGHT
      exception when others then
        should_call := true;
      end;
      if should_call then
        perform net.http_post(
          url := rtrim((select decrypted_secret from vault.decrypted_secrets where name = 'belfoot_site_url'), '/') || '/api/cron/live-window',
          headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'belfoot_cron_secret')),
          body := '{}'::jsonb, timeout_milliseconds := 55000
        );
      end if;
    end
    $dispatch$;
  $cron$);
end
$install$;
