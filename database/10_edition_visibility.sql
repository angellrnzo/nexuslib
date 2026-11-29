-- ============================================================
-- Phase 5A+ — Book Editions: campo `edition` en visibility matrix
-- ============================================================
-- Half B ("mi edición") guarda user_media_tracking.edition (texto).
-- Este delta lo expone via matriz de visibilidad por vínculo:
--   - default_visibility(): edition=false en TODAS las categorias y
--     link_types (privacidad primero; el usuario lo activa por vinculo)
--   - get_items_merged(): emite 'edicion{Sufijo}' propio y por vinculado
--     (mismo gate can_see + vis->>'edition' que nota/progreso)
--   - v_cross_library_matches: columna owner_edition con el mismo gate
--
-- Idempotente. Ejecutar en SQL Editor o via apply_schema.py --deltas.
-- ============================================================

begin;

-- 1) defaults: edition apagado por defecto en todas partes
create or replace function public.default_visibility(p_link_type public.link_type)
returns jsonb language sql immutable as $$
  select case p_link_type
    when 'pareja' then
      '{"Juegos":{"status":true,"rating":true,"wishlist":true,"progress":true,"notes":false,"mods":false,"edition":false},
        "Peliculas_Series":{"status":true,"rating":true,"wishlist":true,"progress":true,"notes":false,"mods":false,"edition":false},
        "Libros":{"status":true,"rating":true,"wishlist":true,"progress":true,"notes":false,"mods":false,"edition":false},
        "Mangas":{"status":true,"rating":true,"wishlist":true,"progress":true,"notes":false,"mods":false,"edition":false}}'::jsonb
    else -- amigo / familia / custom heredan defaults restrictivos
      '{"Juegos":{"status":true,"rating":false,"wishlist":false,"progress":false,"notes":false,"mods":false,"edition":false},
        "Peliculas_Series":{"status":true,"rating":false,"wishlist":false,"progress":false,"notes":false,"mods":false,"edition":false},
        "Libros":{"status":true,"rating":false,"wishlist":false,"progress":false,"notes":false,"mods":false,"edition":false},
        "Mangas":{"status":true,"rating":false,"wishlist":false,"progress":false,"notes":false,"mods":false,"edition":false}}'::jsonb
  end;
$$;

-- 2) get_items_merged — misma version que 06_get_items_merged_perf.sql
--    + 'edicion'{Sufijo} propio y por vinculado
create or replace function public.get_items_merged(p_category text)
returns setof jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  my_uid   uuid := auth.uid();
  my_lib   uuid;
  my_pname text;
  my_suf   text;
  rec      record;
  obj      jsonb;
  vp       record;
  vis      jsonb;
  suf      text;
  t        jsonb;
  genres_txt text;
  beta_txt   text;
  can_see  boolean;
  sec_vis  boolean;
  trk_key  text;
  act_key  text;
  -- lookups prefetcheados
  v_my_trk jsonb;
  v_vps    jsonb;
  v_vp_trk jsonb;
  v_active jsonb;
  v_meta   jsonb;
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

  -- --- prefetch 1: perfiles vinculados (UNA pasada, no por item) ---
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

  -- --- prefetch 3: tracking propio -> mapa por media_item_id ---
  select coalesce(jsonb_object_agg(umt.media_item_id::text, to_jsonb(umt)), '{}'::jsonb)
    into v_my_trk
  from public.user_media_tracking umt
  where umt.profile_id = my_uid
    and umt.media_item_id in (
      select li.media_item_id from public.library_items li
      where li.library_id = my_lib and li.deleted_at is null);

  -- --- prefetch 4: tracking de vinculados -> mapa pid|media_item_id ---
  select coalesce(jsonb_object_agg(
           umt.profile_id::text || '|' || umt.media_item_id::text,
           to_jsonb(umt)), '{}'::jsonb)
    into v_vp_trk
  from public.user_media_tracking umt
  where umt.profile_id in (
          select (e ->> 'pid')::uuid from jsonb_array_elements(v_vps) e)
    and umt.media_item_id in (
      select li.media_item_id from public.library_items li
      where li.library_id = my_lib and li.deleted_at is null);

  -- --- prefetch 5: items activos -> mapa owner_lib|media_item_id ---
  select coalesce(jsonb_object_agg(
           li.library_id::text || '|' || li.media_item_id::text,
           'true'::jsonb), '{}'::jsonb)
    into v_active
  from public.library_items li
  where li.deleted_at is null
    and li.library_id in (
      select (e ->> 'owner_lib')::uuid from jsonb_array_elements(v_vps) e);

  -- --- prefetch 6: generos + beta_branches -> mapa por media_item_id ---
  select coalesce(jsonb_object_agg(x.id::text,
           jsonb_build_object('g', x.g, 'b', x.b)), '{}'::jsonb)
    into v_meta
  from (
    select mi.id,
      (select string_agg(e, ', ')
         from jsonb_array_elements_text(
           coalesce(mi.metadata -> 'genres', '[]'::jsonb)) e) as g,
      (select string_agg(e, ', ')
         from jsonb_array_elements_text(
           coalesce(mi.metadata -> 'beta_branches', '[]'::jsonb)) e) as b
    from public.media_items mi
    where mi.category = p_category
  ) x;

  -- --- loop principal: solo ensamblado JSON, cero queries ---
  for rec in
    select mi.*, li.id as li_id
    from public.library_items li
    join public.media_items mi on mi.id = li.media_item_id
    where li.library_id = my_lib and li.deleted_at is null
      and mi.category = p_category
    order by mi.title
  loop
    genres_txt := v_meta -> rec.id::text ->> 'g';
    beta_txt   := coalesce(v_meta -> rec.id::text ->> 'b', '-');

    obj := jsonb_build_object(
      'id',          rec.external_id,
      'titulo',      rec.title,
      'portada',     rec.cover_url,
      'trailer',     rec.trailer_url,
      'descripcion', rec.metadata ->> 'description',
      'generos',     genres_txt,
      'creador',     coalesce(rec.metadata ->> 'developer', rec.metadata ->> 'creator',
                              rec.metadata ->> 'author', ''),
      'autor',       coalesce(rec.metadata ->> 'developer', rec.metadata ->> 'creator',
                              rec.metadata ->> 'author', ''),
      'editorial',   rec.metadata ->> 'publisher',
      'fecha',       rec.metadata ->> 'release_date',
      'precio',      rec.metadata ->> 'price',
      'dlcs',        rec.metadata ->> 'dlcs',
      'puntuacion',  coalesce(rec.metadata ->> 'metacritic', rec.metadata ->> 'catalog_score', 'N/A'),
      'steamdeck',   rec.metadata ->> 'steam_deck',
      'capturas',    rec.metadata ->> 'screenshots',
      'modos',       rec.metadata ->> 'modes',
      'tags',        rec.metadata ->> 'tags',
      'tipo',        case rec.metadata ->> 'media_type'
                       when 'movie' then 'Película' when 'series' then 'Serie' else null end,
      'extension',   coalesce(rec.metadata ->> 'duration_min', rec.metadata ->> 'pages',
                              rec.metadata ->> 'volumes_chapters'),
      'plataformas', rec.metadata ->> 'platforms',
      'estadoEmision', rec.metadata ->> 'emission_status',
      'isbn',        rec.metadata ->> 'isbn',
      'demografia',  rec.metadata ->> 'demographic',
      'capitulosTotales', coalesce((rec.metadata ->> 'total_chapters')::int, 0),
      'versionEstable', coalesce(rec.metadata ->> 'build_estable', '-'),
      'versionPatch', '-',
      'versionBeta', '-',
      'buildEstable', coalesce(rec.metadata ->> 'build_estable', '-'),
      'fechaEstable', coalesce(rec.metadata ->> 'build_date', '-'),
      'beta',        beta_txt,
      'notaParche',  coalesce(rec.metadata ->> 'last_patch_note', '-'),
      'i18n',        rec.metadata -> 'i18n',
      'catalogLang', rec.metadata ->> 'catalog_lang',
      'dupli',       '-'
    );

    -- tracking propio (lookup O(1))
    t := v_my_trk -> rec.id::text;

    obj := obj || jsonb_build_object(
      'username' || my_suf, coalesce(my_pname, 'Yo'),
      'estado'   || my_suf, case t ->> 'status' when 'completed' then 'Completado'
                                   when 'in_progress' then 'En proceso' else 'No jugado' end,
      'estrellas'|| my_suf, coalesce((t ->> 'rating')::numeric, 0),
      'deseado'  || my_suf, coalesce((t ->> 'is_wishlisted')::boolean, false),
      'progreso' || my_suf, coalesce(t ->> 'progress', ''),
      'nota'     || my_suf, coalesce(t ->> 'personal_notes', ''),
      'privado'  || my_suf, coalesce((t ->> 'is_private')::boolean, false),
      'edicion'  || my_suf, coalesce(t ->> 'edition', '')
    );

    -- vinculados: mismo loop, lookups O(1)
    for vp in
      select (e ->> 'pid')::uuid       as pid,
             e ->> 'pname'            as pname,
             e -> 'vis'               as vis,
             (e ->> 'owner_lib')::uuid as owner_lib
      from jsonb_array_elements(v_vps) e
    loop
      vis := vp.vis -> p_category;
      trk_key := vp.pid::text || '|' || rec.id::text;
      t := v_vp_trk -> trk_key;
      act_key := vp.owner_lib::text || '|' || rec.id::text;

      -- privacidad: is_private veto; shared_with [ids] = solo esos viewers;
      -- item debe seguir ACTIVO en SU biblioteca.
      can_see := (t is not null)
        and ((t ->> 'is_private')::boolean is not true)
        and case
          when t ->> 'shared_with' is null then true
          when jsonb_typeof(t -> 'shared_with') <> 'array' then true
          when jsonb_array_length(t -> 'shared_with') = 0 then true
          else (t -> 'shared_with') ? my_uid::text
        end
        and (v_active ? act_key);
      sec_vis := (t is null) or can_see;

      suf := initcap(split_part(coalesce(vp.pname, 'X'), ' ', 1));
      obj := obj || jsonb_build_object(
        'username' || suf, coalesce(vp.pname, 'X'),
        'visible'  || suf, sec_vis,
        'estado'   || suf, case when can_see and coalesce((vis ->> 'status')::boolean, false)
                                then case t ->> 'status' when 'completed' then 'Completado'
                                                          when 'in_progress' then 'En proceso'
                                                          else 'No jugado' end
                                else 'No jugado' end,
        'estrellas'|| suf, case when can_see and coalesce((vis ->> 'rating')::boolean, false)
                                then coalesce((t ->> 'rating')::numeric, 0) else 0 end,
        'deseado'  || suf, case when can_see and coalesce((vis ->> 'wishlist')::boolean, false)
                                then coalesce((t ->> 'is_wishlisted')::boolean, false) else false end,
        'progreso' || suf, case when can_see and coalesce((vis ->> 'progress')::boolean, false)
                                then coalesce(t ->> 'progress', '') else '' end,
        'nota'     || suf, case when can_see and coalesce((vis ->> 'notes')::boolean, false)
                                then coalesce(t ->> 'personal_notes', '') else '' end,
        'edicion'  || suf, case when can_see and coalesce((vis ->> 'edition')::boolean, false)
                                then coalesce(t ->> 'edition', '') else '' end
      );
    end loop;

    return next obj;
  end loop;
  return;
end;
$$;

revoke all on function public.get_items_merged(text) from public, anon;
grant execute on function public.get_items_merged(text) to authenticated;

-- 3) v_cross_library_matches — owner_edition con el mismo gate de visibility
--    DROP+CREATE: OR REPLACE no permite insertar columnas en medio
--    (sigue siendo security definer por defecto de Postgres — intencional,
--    ver nota en 00_schema.sql: la matriz se aplica server-side aqui).
drop view if exists public.v_cross_library_matches;
create view public.v_cross_library_matches as
select
  ll.id as link_id,
  ll.link_type,
  ll.link_label,
  mi.id as media_item_id,
  mi.title,
  mi.category,
  mi.cover_url,
  case when (ll.visibility -> mi.category ->> 'status')::boolean
       then ot.status::text end                              as owner_status,
  case when (ll.visibility -> mi.category ->> 'rating')::boolean
       then ot.rating::text end                              as owner_rating,
  case when (ll.visibility -> mi.category ->> 'wishlist')::boolean
       then ot.is_wishlisted::text end                       as owner_wishlist,
  case when (ll.visibility -> mi.category ->> 'progress')::boolean
       then ot.progress end                                  as owner_progress,
  case when (ll.visibility -> mi.category ->> 'notes')::boolean
       then ot.personal_notes end                            as owner_notes,
  case when (ll.visibility -> mi.category ->> 'edition')::boolean
       then ot.edition end                                   as owner_edition,
  lt.status::text                                            as my_status,
  lt.rating::text                                            as my_rating,
  lt.progress                                                as my_progress,
  lt.is_wishlisted                                           as my_wishlist,
  true                                                       as mutual_wishlist
from library_links ll
join lateral (
  select lm.profile_id from library_members lm
  where lm.library_id = ll.owner_library_id and lm.role = 'owner'
  limit 1
) own on true
join library_items loi on loi.library_id = ll.owner_library_id
  and loi.deleted_at is null
join media_items mi on mi.id = loi.media_item_id
join user_media_tracking ot on ot.media_item_id = mi.id
  and ot.profile_id = own.profile_id
join user_media_tracking lt on lt.media_item_id = mi.id
  and lt.profile_id = auth.uid()
where ll.status = 'accepted'
  and ll.match_enabled
  and not ot.is_private
  and (ot.shared_with is null
       or cardinality(ot.shared_with) = 0
       or auth.uid() = any(ot.shared_with))
  and not lt.is_private
  -- el viewer debe ser miembro de la library vinculada (lado que recibe)
  and exists (select 1 from library_members vm
              where vm.library_id = ll.linked_library_id
                and vm.profile_id = auth.uid())
  -- match = ambos lados interesados (wishlist o backlog)
  and (ot.is_wishlisted or ot.status = 'backlog')
  and (lt.is_wishlisted or lt.status = 'backlog');

commit;
