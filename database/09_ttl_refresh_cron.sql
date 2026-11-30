-- 09_ttl_refresh_cron.sql — scheduler diario de refresh de metadata (TTL)
--
-- Prerequisitos POR PROYECTO (antes de correr este archivo):
--   1. Deploy de la Edge Function `catalog-ttl-refresh` (--no-verify-jwt).
--   2. Secret CRON_SECRET en la function (supabase secrets set).
--   3. Dos secretos en vault:
--        select vault.create_secret(
--          'https://<ref>.supabase.co/functions/v1/catalog-ttl-refresh',
--          'ttl_refresh_url');
--        select vault.create_secret('<CRON_SECRET>', 'ttl_refresh_secret');
--
-- El cron corre diario 06:00 UTC y refresca hasta TTL_BATCH items con
-- metadata_updated_at > TTL_DAYS (default 30) o NULL.

-- Tolerante a fallos: si una extension no esta disponible en el proyecto
-- (p.ej. pg_cron no habilitado), se omite sin abortar apply_schema.py.
do $$
begin
  create extension if not exists pg_cron;
  create extension if not exists pg_net;
  create extension if not exists supabase_vault;
exception when others then
  raise notice '09_ttl_refresh_cron: extension no disponible, se omite (%).', sqlerrm;
  return;
end $$;

do $$
declare
  v_url text;
  v_sec text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets
    where name = 'ttl_refresh_url' limit 1;
  select decrypted_secret into v_sec from vault.decrypted_secrets
    where name = 'ttl_refresh_secret' limit 1;
  if v_url is null or v_sec is null then
    raise notice '09_ttl_refresh_cron: faltan secretos ttl_refresh_url/ttl_refresh_secret en vault, se omite.';
    return;
  end if;

  if exists (select 1 from cron.job where jobname = 'nexuslib-ttl-refresh') then
    perform cron.unschedule('nexuslib-ttl-refresh');
  end if;

  -- el body lee los secretos en runtime (rotacion automatica); el guard
  -- de arriba solo verifica que existan antes de programar
  perform cron.schedule(
    'nexuslib-ttl-refresh',
    '0 6 * * *',
    $cron$
      select net.http_post(
        url := (select decrypted_secret from vault.decrypted_secrets
                where name = 'ttl_refresh_url' limit 1),
        body := '{}'::jsonb,
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets
                            where name = 'ttl_refresh_secret' limit 1)
        ),
        timeout_milliseconds := 150000
      ) as request_id;
    $cron$
  );
exception when others then
  raise notice '09_ttl_refresh_cron: no se pudo programar (%).', sqlerrm;
end $$;
