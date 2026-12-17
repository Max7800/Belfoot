do $migration$
declare
  installed_job record;
  old_clause constant text := $old$(status = 'paused' and params->'auto_continue' = 'true'::jsonb))$old$;
  new_clause constant text := $new$(status = 'paused' and params->'auto_continue' = 'true'::jsonb
              and coalesce((params->>'_not_before')::timestamptz <= now(), true)))$new$;
begin
  if to_regclass('cron.job') is null then return; end if;
  select jobid, command into installed_job from cron.job
  where jobname = 'belfoot-pipeline-continue';
  if not found or position('BEGIN PIPELINE PREFLIGHT' in installed_job.command) = 0 then return; end if;
  if position(old_clause in installed_job.command) > 0 then
    perform cron.alter_job(job_id := installed_job.jobid,
      command := replace(installed_job.command, old_clause, new_clause));
  end if;
end;
$migration$;
