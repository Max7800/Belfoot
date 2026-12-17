-- Préparation : conserve l'horaire et le job existants. Repli ouvert en erreur.
-- Ne saute un appel que si aucune reprise, aucun bail à surveiller et aucun
-- historique automatique ne peut nécessiter le contrôleur.
do $install$
declare target_job bigint;
begin
  select jobid into strict target_job from cron.job where jobname = 'belfoot-pipeline-continue';
  perform cron.alter_job(job_id := target_job, command := $cron$
    do $dispatch$
    declare should_call boolean := true;
    begin
      begin
        -- BEGIN PIPELINE PREFLIGHT
        select not (
          exists (select 1 from public.site_settings where id=1 and
            data->'football_jpl_history_enabled' = 'false'::jsonb and
            data->'football_champions_history_enabled' = 'false'::jsonb and
            data->'football_challenger_history_enabled' = 'false'::jsonb)
          and not exists (select 1 from public.job_runs where status = 'running')
          and not exists (select 1 from public.pipeline_runs where status = 'running' or
            (status = 'paused' and params->'auto_continue' = 'true'::jsonb
              and coalesce((params->>'_not_before')::timestamptz <= now(), true)))
        ) into should_call;
        -- END PIPELINE PREFLIGHT
      exception when others then should_call := true;
      end;
      if should_call then
        perform net.http_post(
          url := rtrim((select decrypted_secret from vault.decrypted_secrets where name = 'belfoot_site_url'), '/') || '/api/cron/pipeline-continue',
          headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'belfoot_cron_secret')),
          body := '{}'::jsonb, timeout_milliseconds := 55000
        );
      end if;
    end
    $dispatch$;
  $cron$);
end
$install$;
