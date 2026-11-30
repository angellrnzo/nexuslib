-- 16_discord_announce_cron.sql — scheduler semanal de anuncios TCG a Discord
--
-- Prerequisitos POR PROYECTO (antes de correr este archivo):
--   1. Deploy de la Edge Function `discord-announce` (--no-verify-jwt).
--   2. Secrets en el proyecto: CRON_SECRET, DISCORD_BOT_TOKEN,
--      DISCORD_CHANNEL_ID (ver supabase/functions/discord-announce).
--   3. Dos secretos en vault:
--        select vault.create_secret(
--          'https://<ref>.supabase.co/functions/v1/discord-announce',
--          'discord_announce_url');
--      (el header x-cron-secret reutiliza el vault 'ttl_refresh_secret',
--       que contiene el mismo CRON_SECRET)
--
-- El cron corre lunes 13:00 UTC y publica en Discord los sets de TCG
-- que estrenan en los proximos 7 dias (ANNOUNCE_DAYS).
--
-- IMPORTANTE: aplicar SOLO en produccion. Si standby tambien programa el
-- cron, ambos proyectos anunciarian al mismo canal de Discord.

do $$
begin
  create extension if not exists pg_cron;
  create extension if not exists pg_net;
  create extension if not exists supabase_vault;
exception when others then
  raise notice '16_discord_announce_cron: extension no disponible, se omite (%).', sqlerrm;
  return;
end $$;

do $$
declare
  v_url text;
  v_sec text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets
    where name = 'discord_announce_url' limit 1;
  select decrypted_secret into v_sec from vault.decrypted_secrets
    where name = 'ttl_refresh_secret' limit 1;
  if v_url is null or v_sec is null then
    raise notice '16_discord_announce_cron: faltan secretos discord_announce_url/ttl_refresh_secret en vault, se omite.';
    return;
  end if;

  if exists (select 1 from cron.job where jobname = 'nexuslib-discord-announce') then
    perform cron.unschedule('nexuslib-discord-announce');
  end if;

  perform cron.schedule(
    'nexuslib-discord-announce',
    '0 13 * * 1',
    $cron$
      select net.http_post(
        url := (select decrypted_secret from vault.decrypted_secrets
                where name = 'discord_announce_url' limit 1),
        body := '{}'::jsonb,
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets
                            where name = 'ttl_refresh_secret' limit 1)
        ),
        timeout_milliseconds := 60000
      ) as request_id;
    $cron$
  );
exception when others then
  raise notice '16_discord_announce_cron: no se pudo programar (%).', sqlerrm;
end $$;
