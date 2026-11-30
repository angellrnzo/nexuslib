-- 19_notify_users_cron.sql — scheduler diario de notificaciones a usuarios
--
-- La Edge Function `notify-users` envia a cada usuario (webhook de Discord
-- configurado en su perfil) un resumen con: lanzamientos de su lista de
-- deseos, recordatorios de items estancados y actividad de su pareja.
-- Cada tipo se activa/desactiva en profiles.preferences.notifications.
--
-- Prerequisitos POR PROYECTO (antes de correr este archivo):
--   1. Deploy de la Edge Function `notify-users` (--no-verify-jwt).
--   2. Secret CRON_SECRET en la function (el mismo de las demas).
--   3. Dos secretos en vault:
--        select vault.create_secret(
--          'https://<ref>.supabase.co/functions/v1/notify-users',
--          'notify_users_url');
--      (el header x-cron-secret reutiliza 'ttl_refresh_secret',
--       que contiene el mismo CRON_SECRET)
--
-- El cron corre todos los dias a las 14:00 UTC (manana en ES).
--
-- IMPORTANTE: aplicar SOLO en produccion. Si standby tambien programa el
-- cron, ambos proyectos enviarian notificaciones a los mismos webhooks.

do $$
begin
  create extension if not exists pg_cron;
  create extension if not exists pg_net;
  create extension if not exists supabase_vault;
exception when others then
  raise notice '19_notify_users_cron: extension no disponible, se omite (%).', sqlerrm;
  return;
end $$;

do $$
declare
  v_url text;
  v_sec text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets
    where name = 'notify_users_url' limit 1;
  select decrypted_secret into v_sec from vault.decrypted_secrets
    where name = 'ttl_refresh_secret' limit 1;
  if v_url is null or v_sec is null then
    raise notice '19_notify_users_cron: faltan secretos notify_users_url/ttl_refresh_secret en vault, se omite.';
    return;
  end if;

  if exists (select 1 from cron.job where jobname = 'nexuslib-notify-users') then
    perform cron.unschedule('nexuslib-notify-users');
  end if;

  perform cron.schedule(
    'nexuslib-notify-users',
    '0 14 * * *',
    $cron$
      select net.http_post(
        url := (select decrypted_secret from vault.decrypted_secrets
                where name = 'notify_users_url' limit 1),
        body := '{}'::jsonb,
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets
                            where name = 'ttl_refresh_secret' limit 1)
        ),
        timeout_milliseconds := 120000
      ) as request_id;
    $cron$
  );
exception when others then
  raise notice '19_notify_users_cron: no se pudo programar (%).', sqlerrm;
end $$;
