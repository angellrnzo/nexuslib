-- 27_activity_feed.sql — feed de actividad por persona para las graficas
-- de la seccion Estadisticas (barras semanales, heatmap 30d, sparkline 12m).
--
-- Devuelve {suf, day, upd, done} agregada por dia (UTC) para MI perfil y
-- los perfiles de library_links aceptados, replicando la visibilidad de
-- get_items_merged: el tracking de un vinculado solo cuenta si
--   - no es is_private (veto absoluto)
--   - shared_with es null/vacio o me incluye
--   - el item sigue activo en SU biblioteca personal
--   - el item existe en MI biblioteca (catalogo compartido visible)
--   - la matriz de visibilidad del link permite ver ALGO de esa categoria
-- MI actividad cuenta todos mis items (es mi propia vista).
--
-- Idempotente: create or replace. NO toca datos.

create or replace function public.get_activity_feed(p_days int default 380)
returns table(suf text, day date, upd bigint, done bigint)
language plpgsql
security definer
set search_path = public
as $$
declare
  my_uid  uuid := auth.uid();
  my_lib  uuid;
  my_pname text;
  my_suf  text;
  v_vps   jsonb;
  v_sufs  jsonb;
begin
  if my_uid is null then
    raise exception 'not authenticated';
  end if;

  select l.id into my_lib
  from public.libraries l
  join public.library_members lm on lm.library_id = l.id
  where lm.profile_id = my_uid and l.kind = 'personal'
  limit 1;
  if my_lib is null then return; end if;

  select coalesce(nullif(p.username, ''), p.display_name, 'Yo')
    into my_pname
  from public.profiles p where p.id = my_uid;
  my_suf := initcap(split_part(coalesce(my_pname, 'Yo'), ' ', 1));

  -- perfiles vinculados (misma query que get_items_merged)
  select coalesce(jsonb_agg(jsonb_build_object(
           'pid',       p.id,
           'pname',     coalesce(nullif(p.username, ''), p.display_name, 'X'),
           'vis',       ll.visibility,
           'owner_lib', ll.owner_library_id
         )), '[]'::jsonb)
    into v_vps
  from public.library_links ll
  join public.libraries ol on ol.id = ll.owner_library_id and ol.kind = 'personal'
  join public.library_members olm on olm.library_id = ol.id
  join public.profiles p on p.id = olm.profile_id
  join public.library_members vlm on vlm.library_id = ll.linked_library_id
                                 and vlm.profile_id = my_uid
  where ll.status = 'accepted' and p.id <> my_uid;

  -- sufijos unicos self+vinculados (misma dedup que get_items_merged, mig 24):
  -- base = initcap(primer nombre); repetidos -> '_'+4hex del pid
  select coalesce(jsonb_object_agg(s.pid::text, s.suf), '{}'::jsonb)
    into v_sufs
  from (
    select u.pid,
           initcap(split_part(coalesce(u.pname, 'X'), ' ', 1))
             || case when u.rn > 1
                     then '_' || substr(replace(u.pid::text, '-', ''), 1, 4)
                     else '' end as suf
    from (
      select x.pid, x.pname,
             row_number() over (
               partition by initcap(split_part(coalesce(x.pname, 'X'), ' ', 1))
               order by x.pid) as rn
      from (
        select my_uid as pid, my_pname as pname
        union all
        select (e ->> 'pid')::uuid, e ->> 'pname'
        from jsonb_array_elements(v_vps) e
      ) x
    ) u
  ) s;
  my_suf := coalesce(v_sufs ->> my_uid::text, my_suf);

  -- MI actividad: todos mis items de mi biblioteca
  return query
  with ev as (
    select umt.updated_at as ts, umt.completed_at as cts, umt.status
    from public.user_media_tracking umt
    where umt.profile_id = my_uid
      and umt.updated_at >= now() - make_interval(days => greatest(p_days, 1))
      and exists (
        select 1 from public.library_items li
        where li.library_id = my_lib
          and li.media_item_id = umt.media_item_id
          and li.deleted_at is null)
  )
  select my_suf, (e.ts at time zone 'UTC')::date, count(*)::bigint, 0::bigint
    from ev e group by 2
  union all
  select my_suf, (e.cts at time zone 'UTC')::date, 0::bigint, count(*)::bigint
    from ev e
    where e.status = 'completed' and e.cts is not null
      and e.cts >= now() - make_interval(days => greatest(p_days, 1))
    group by 2;

  -- ACTIVIDAD DE VINCULADOS: con filtros de privacidad/visibilidad
  return query
  with pev as (
    select coalesce(v_sufs ->> (vp ->> 'pid'),
                    initcap(split_part(coalesce(vp ->> 'pname', 'X'), ' ', 1))) as suf,
           (vp ->> 'pid')::uuid as pid,
           (vp ->> 'owner_lib')::uuid as owner_lib,
           vp -> 'vis' as vis
    from jsonb_array_elements(v_vps) vp
  ),
  rows_in as (
    select pe.suf, umt.updated_at as ts, umt.completed_at as cts, umt.status,
           mi.category
    from pev pe
    join public.user_media_tracking umt on umt.profile_id = pe.pid
    join public.media_items mi on mi.id = umt.media_item_id
    -- item presente en MI biblioteca (catalogo que puedo ver)
    join public.library_items myli
      on myli.library_id = my_lib
     and myli.media_item_id = umt.media_item_id
     and myli.deleted_at is null
    -- item ACTIVO en la biblioteca dueña del vínculo (owner_library_id,
    -- igual que get_items_merged — no cualquier biblioteca personal)
    join public.library_items pli
      on pli.library_id = pe.owner_lib
     and pli.media_item_id = umt.media_item_id
     and pli.deleted_at is null
    where umt.updated_at >= now() - make_interval(days => greatest(p_days, 1))
      -- privacidad: is_private veto; shared_with uuid[] = solo esos viewers
      and umt.is_private is not true
      and (umt.shared_with is null
           or coalesce(array_length(umt.shared_with, 1), 0) = 0
           or my_uid = any(umt.shared_with))
      -- la categoria debe tener ALGO visible en la matriz del link
      and (
        coalesce((pe.vis -> mi.category ->> 'status')::boolean, false)
        or coalesce((pe.vis -> mi.category ->> 'rating')::boolean, false)
        or coalesce((pe.vis -> mi.category ->> 'wishlist')::boolean, false)
        or coalesce((pe.vis -> mi.category ->> 'progress')::boolean, false)
        or coalesce((pe.vis -> mi.category ->> 'notes')::boolean, false))
  )
  select r.suf, (r.ts at time zone 'UTC')::date, count(*)::bigint, 0::bigint
    from rows_in r group by 1, 2
  union all
  select r.suf, (r.cts at time zone 'UTC')::date, 0::bigint, count(*)::bigint
    from rows_in r
    where r.status = 'completed' and r.cts is not null
      and r.cts >= now() - make_interval(days => greatest(p_days, 1))
    group by 1, 2;
end;
$$;

grant execute on function public.get_activity_feed(int) to authenticated;
