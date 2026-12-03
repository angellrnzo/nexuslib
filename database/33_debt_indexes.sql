-- 33_debt_indexes.sql — limpieza de deuda detectada en auditoría
--
-- 1) media_items_metadata_gin: índice GIN sobre media_items.metadata sin
--    ninguna consulta de contención (@>, ?, ?|) en SQL ni edge functions —
--    las lecturas usan proyecciones ->> que no lo aprovechan. Índice muerto.
--
-- 2) Funciones de item_touches: reescritas para que el filtro por biblioteca
--    use `in (select ...)` en vez de `= any(array)`. Equivalente en
--    semántica; el planificador resuelve el subquery una vez y aprovecha
--    item_touches_to_idx (to_library_id, created_at desc) por fila.

begin;

-- ---------------------------------------------------------------------------
-- 1) Índice GIN muerto
-- ---------------------------------------------------------------------------
drop index if exists public.media_items_metadata_gin;

-- ---------------------------------------------------------------------------
-- 2) get_my_touches — mismas columnas/orden, filtro por subquery
-- ---------------------------------------------------------------------------
create or replace function public.get_my_touches()
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  my_uid uuid := auth.uid();
  my_libs uuid[];
begin
  if my_uid is null then return '[]'::jsonb; end if;
  select array_agg(library_id) into my_libs
  from public.library_members where profile_id = my_uid;

  return coalesce((
    select jsonb_agg(rw order by rw.created_at desc) from (
      select
        t.id, t.touch_type, t.note, t.created_at, t.read_at,
        t.from_profile_id,
        coalesce(p.username, p.display_name) as from_name,
        tn.names as to_names,
        mi.title, mi.category, mi.external_id,
        case when t.to_library_id = any(my_libs) then 'in' else 'out' end as dir
      from public.item_touches t
      join public.library_items li on li.id = t.library_item_id
      join public.media_items  mi on mi.id = li.media_item_id
      join public.profiles     p  on p.id  = t.from_profile_id
      left join lateral (
        select string_agg(coalesce(p2.username, p2.display_name), ', ') as names
        from public.library_members lm2
        join public.profiles p2 on p2.id = lm2.profile_id
        where lm2.library_id = t.to_library_id
      ) tn on true
      where t.to_library_id in (
              select lm.library_id from public.library_members lm
              where lm.profile_id = my_uid)
         or t.from_profile_id = my_uid
      order by t.created_at desc
      limit 100
    ) rw
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.get_my_touches() from public, anon;
grant execute on function public.get_my_touches() to authenticated;

-- ---------------------------------------------------------------------------
-- 3) mark_touches_read
-- ---------------------------------------------------------------------------
create or replace function public.mark_touches_read()
returns integer
language plpgsql security definer set search_path = public
as $$
declare
  my_uid  uuid := auth.uid();
  n       integer;
begin
  if my_uid is null then return 0; end if;

  update public.item_touches
  set read_at = now()
  where to_library_id in (
          select lm.library_id from public.library_members lm
          where lm.profile_id = my_uid)
    and read_at is null
    and from_profile_id <> my_uid;
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke all on function public.mark_touches_read() from public, anon;
grant execute on function public.mark_touches_read() to authenticated;

-- ---------------------------------------------------------------------------
-- 4) get_unread_touches_count
-- ---------------------------------------------------------------------------
create or replace function public.get_unread_touches_count()
returns integer
language plpgsql security definer set search_path = public
as $$
declare
  my_uid  uuid := auth.uid();
  n       integer;
begin
  if my_uid is null then return 0; end if;

  select count(*) into n
  from public.item_touches
  where to_library_id in (
          select lm.library_id from public.library_members lm
          where lm.profile_id = my_uid)
    and read_at is null
    and from_profile_id <> my_uid;
  return n;
end;
$$;

revoke all on function public.get_unread_touches_count() from public, anon;
grant execute on function public.get_unread_touches_count() to authenticated;

commit;
