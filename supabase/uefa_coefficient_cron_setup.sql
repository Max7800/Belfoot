-- À appliquer après le déploiement. Réutilise les secrets Vault du cron national.
-- Rejouer ce fichier met à jour la planification existante, sans créer de doublon.
do $$
begin
  if coalesce(current_setting('cron.timezone', true), 'GMT') not in ('GMT', 'UTC') then
    raise exception 'La planification du coefficient UEFA attend un cron en UTC';
  end if;
  if (select count(distinct name) from vault.decrypted_secrets
      where name in ('belfoot_site_url', 'belfoot_cron_secret')) <> 2 then
    raise exception 'Secrets Vault Belfoot incomplets';
  end if;
end;
$$;

-- Deux créneaux UTC couvrent l'heure d'été et l'heure d'hiver. Un seul peut
-- appeler Belfoot et seulement si une des trois coupes se joue ce jour-là.
select cron.schedule(
  'belfoot-uefa-coefficient',
  '55 21,22 * * 2-4',
  $cron$
    with brussels as (
      select statement_timestamp() at time zone 'Europe/Brussels' as local_time
    )
    select net.http_post(
      url := rtrim((select decrypted_secret from vault.decrypted_secrets where name = 'belfoot_site_url'), '/')
        || '/api/cron/national-refresh?pass=uefa-coefficient',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'belfoot_cron_secret')
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 20000
    ) as request_id
    from brussels
    where extract(hour from local_time) = 23
      and exists (
        select 1
        from public.matches m
        join public.competitions c on c.id = m.competition_id
        where c.provider = 'apifootball'
          and c.external_id in ('2', '3', '848')
          and m.kickoff >= (local_time::date::timestamp at time zone 'Europe/Brussels')
          and m.kickoff < ((local_time::date + 1)::timestamp at time zone 'Europe/Brussels')
          and m.status in ('scheduled', 'live', 'finished')
          and coalesce(m.ext->>'status_short', m.ext#>>'{fixture,status,short}', '') not in ('TBD', 'PST', 'CANC', 'ABD')
      );
  $cron$
);
