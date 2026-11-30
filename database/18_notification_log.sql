-- 18_notification_log.sql — dedup de notificaciones por usuario
--
-- La Edge Function `notify-users` (cron diario) registra aqui cada aviso
-- enviado para no repetirlo: lanzamientos (una vez por release),
-- recordatorios (una vez por semana ISO) y actividad de pareja
-- (una vez por item/dia).
--
-- RLS activado SIN policies: solo el service role (Edge Functions)
-- puede leer/escribir. Los usuarios no necesitan ver este log.

create table if not exists public.notification_log (
  id          uuid primary key default gen_random_uuid(),
  profile_id  uuid not null references public.profiles(id) on delete cascade,
  kind        text not null check (kind in ('release', 'reminder', 'partner')),
  dedup_key   text not null,
  sent_at     timestamptz not null default now(),
  unique (profile_id, kind, dedup_key)
);

create index if not exists notification_log_profile_idx
  on public.notification_log (profile_id, kind);

alter table public.notification_log enable row level security;

-- limpieza: el log solo necesita cubrir la ventana de dedup (~8 dias);
-- pg_cron puede purgarlo, pero con el volumen actual basta un delete manual.
