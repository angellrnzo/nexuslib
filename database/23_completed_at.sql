-- ============================================================
-- 23_completed_at.sql — fecha real de completado para retos anuales
-- ============================================================
-- Problema: nexusChallengesCounts contaba por updated_at >= yearStart.
-- Cualquier edicion (nota, progreso) de un item completado el año
-- pasado lo hacia contar como completado este año.
--
-- Solucion: completed_at timestamptz en user_media_tracking, mantenido
-- por trigger en TODAS las rutas de escritura (edge functions, RPCs,
-- updates directos):
--   - al pasar a 'completed' -> now()
--   - al salir de 'completed' -> null
--   - resto de updates -> conserva el valor
-- Backfill: completed_at = updated_at para filas ya completadas
-- (aproximacion historica; el dato exacto no existia).
--
-- Idempotente. Ejecutar en SQL Editor o via psql.
-- ============================================================

begin;

alter table public.user_media_tracking
  add column if not exists completed_at timestamptz;

comment on column public.user_media_tracking.completed_at is
  'Fecha en que el tracking paso a completed (trigger). Null si no completado.';

create or replace function public.tg_tracking_completed_at()
returns trigger
language plpgsql
as $$
begin
  if new.status = 'completed'::track_status
     and (tg_op = 'INSERT'
          or old.status is distinct from 'completed'::track_status
          or new.completed_at is null) then
    new.completed_at := now();
  elsif new.status is distinct from 'completed'::track_status then
    new.completed_at := null;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_tracking_completed_at on public.user_media_tracking;
create trigger trg_tracking_completed_at
  before insert or update of status, completed_at on public.user_media_tracking
  for each row execute function public.tg_tracking_completed_at();

-- backfill idempotente: solo filas completadas sin completed_at
update public.user_media_tracking
set completed_at = updated_at
where status = 'completed'::track_status
  and completed_at is null;

commit;
