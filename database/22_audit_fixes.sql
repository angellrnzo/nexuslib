-- ============================================================
-- 22_audit_fixes.sql — fixes de la auditoria funcional
-- ============================================================
-- 1) respond_library_link: la fila inversa nacia 'pending' -> el
--    vinculo nunca era bidireccional hasta aceptar una solicitud
--    fantasma. Ahora nace 'accepted' con resolved_at.
-- 2) request_library_link: ON CONFLICT DO NOTHING devolvia null y la
--    UI mostraba exito falso. Ahora lanza exception con el estado
--    real de la fila existente.
-- 3) bulk_import_library_items: is_private hacia COALESCE(...,false)
--    y el upsert lo sobreescribia siempre -> importar hacia PUBLICO
--    cualquier item privado (rompia el opt-in de 04). Ahora: default
--    true en INSERT y en UPDATE solo se toca si la clave viene en
--    el payload.
-- 4) get_items_merged: sec_vis = (t is null) or can_see hacia visible
--    a personas SIN tracking del item -> "Match de Pareja" contaba
--    items que el vinculo ni tiene y stats inflaban contadores.
--    Ahora sec_vis = can_see (visible solo si hay tracking visible).
--
-- Idempotente (create or replace). Ejecutar en SQL Editor o via psql.
-- ============================================================

begin;

-- ---------------------------------------------------------------------------
-- 1+2) request_library_link / respond_library_link
-- ---------------------------------------------------------------------------

create or replace function public.request_library_link(
  p_invite_code text,
  p_link_type   public.link_type default 'amigo',
  p_link_label  text default null
)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  my_lib uuid;
  target_lib uuid;
  target_owner uuid;
  new_link uuid;
  existing_status public.link_status;
begin
  select lm.library_id into my_lib
  from library_members lm
  join libraries l on l.id = lm.library_id
  where lm.profile_id = auth.uid() and l.kind = 'personal'
  limit 1;
  if my_lib is null then raise exception 'sin biblioteca personal'; end if;

  select l.id, l.created_by into target_lib, target_owner
  from libraries l
  where l.invite_code = upper(trim(p_invite_code)) and l.kind = 'personal';
  if target_lib is null then raise exception 'código inválido'; end if;
  if target_lib = my_lib then raise exception 'no puedes vincularte contigo mismo'; end if;

  insert into library_links (owner_library_id, linked_library_id, link_type, link_label, visibility)
  values (my_lib, target_lib, p_link_type,
          case when p_link_type = 'custom' then nullif(trim(p_link_label), '') else null end,
          default_visibility(p_link_type))
  on conflict (owner_library_id, linked_library_id) do nothing
  returning id into new_link;

  if new_link is null then
    select ll.status into existing_status
    from library_links ll
    where ll.owner_library_id = my_lib and ll.linked_library_id = target_lib;
    if existing_status = 'accepted' then
      raise exception 'ya están vinculados';
    elsif existing_status = 'blocked' then
      raise exception 'vínculo bloqueado';
    else
      raise exception 'ya hay una solicitud pendiente con esta biblioteca';
    end if;
  end if;

  return new_link;
end;
$$;

revoke all on function public.request_library_link(text, public.link_type, text) from public, anon;
grant execute on function public.request_library_link(text, public.link_type, text) to authenticated;

create or replace function public.respond_library_link(p_link_id uuid, p_accept boolean)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  target_owner uuid;
  link_owner_lib uuid;
begin
  select ll.owner_library_id into link_owner_lib
  from library_links ll
  join library_members lm on lm.library_id = ll.linked_library_id
  where ll.id = p_link_id and lm.profile_id = auth.uid() and ll.status = 'pending';
  if link_owner_lib is null then raise exception 'link no encontrado o no autorizado'; end if;

  update library_links set status = case when p_accept then 'accepted'::link_status else 'blocked'::link_status end,
         resolved_at = now()
  where id = p_link_id;

  if p_accept then
    -- fila inversa: aceptada en el acto (vinculo bidireccional);
    -- hereda link_label para que 'custom' tenga nombre
    insert into library_links (owner_library_id, linked_library_id, link_type, link_label, visibility, status, resolved_at)
    select ll.linked_library_id, ll.owner_library_id, ll.link_type, ll.link_label,
           default_visibility(ll.link_type), 'accepted'::link_status, now()
    from library_links ll where ll.id = p_link_id
    on conflict (owner_library_id, linked_library_id) do nothing;
  end if;
end;
$$;

revoke all on function public.respond_library_link(uuid, boolean) from public, anon;
grant execute on function public.respond_library_link(uuid, boolean) to authenticated;

-- Reparacion de datos: filas inversas 'pending' huerfanas creadas por el
-- bug anterior (su reversa ya esta 'accepted' = el consentimiento ya se
-- dio al aceptar). No puede existir un pending legitimo con reversa
-- accepted: request_library_link hace ON CONFLICT DO NOTHING.
update public.library_links a
set status = 'accepted'::link_status, resolved_at = now()
from public.library_links b
where a.owner_library_id = b.linked_library_id
  and a.linked_library_id = b.owner_library_id
  and b.status = 'accepted'
  and a.status = 'pending';

-- ---------------------------------------------------------------------------
-- 3) bulk_import_library_items — is_private opt-in
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.bulk_import_library_items(
  p_library_id UUID,
  p_items JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_profile_id UUID;
  v_item JSONB;
  v_media_id UUID;
  v_success_count INT := 0;
  v_error_count INT := 0;
  v_errors JSONB := '[]'::JSONB;
  v_index INT := 0;

  v_title TEXT;
  v_category TEXT;
  v_provider TEXT;
  v_ext_id TEXT;
  v_cover_url TEXT;
  v_status TEXT;
  v_rating NUMERIC;
  v_progress INT;
  v_progress_raw TEXT;
  v_notes TEXT;
  v_is_private BOOLEAN;
  v_has_private BOOLEAN;
  v_ownership TEXT;
  v_condition TEXT;
  v_value NUMERIC;
BEGIN
  v_profile_id := auth.uid();
  IF v_profile_id IS NULL THEN
    RAISE EXCEPTION 'Usuario no autenticado.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.library_members
    WHERE library_id = p_library_id AND profile_id = v_profile_id
  ) THEN
    RAISE EXCEPTION 'No tienes acceso a esta biblioteca.';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_index := v_index + 1;
    BEGIN
      v_title      := TRIM(v_item->>'title');
      v_category   := TRIM(v_item->>'category');
      v_provider   := COALESCE(NULLIF(TRIM(v_item->>'provider'), ''), 'manual');
      v_cover_url  := NULLIF(TRIM(v_item->>'cover_url'), '');

      v_status     := COALESCE(NULLIF(TRIM(v_item->>'status'), ''), 'backlog');
      v_rating     := (v_item->>'rating')::NUMERIC;
      v_progress_raw := NULLIF(TRIM(v_item->>'progress'), '');
      IF v_progress_raw IS NOT NULL THEN
        BEGIN
          v_progress := v_progress_raw::INTEGER;
        EXCEPTION WHEN OTHERS THEN
          v_progress := 0;
        END;
      ELSE
        v_progress := 0;
      END IF;
      v_notes      := NULLIF(TRIM(v_item->>'notes'), '');
      -- is_private: opt-in. Si la clave no viene en el payload, la fila
      -- nueva nace privada (true) y el UPDATE no toca la columna.
      v_has_private := v_item ? 'is_private';
      v_is_private  := COALESCE((v_item->>'is_private')::BOOLEAN, true);

      v_ownership  := NULLIF(TRIM(v_item->>'ownership_status'), '');
      v_condition  := NULLIF(TRIM(v_item->>'condition'), '');
      v_value      := NULLIF(TRIM(v_item->>'value'), '')::NUMERIC;

      v_ext_id := TRIM(v_item->>'external_id');
      IF v_ext_id IS NULL OR v_ext_id = '' THEN
        IF v_provider = 'manual' THEN
          v_ext_id := 'manual-' || md5(LOWER(v_title) || '-' || LOWER(v_category));
        ELSE
          RAISE EXCEPTION 'external_id es requerido para el proveedor %', v_provider;
        END IF;
      END IF;

      IF v_title IS NULL OR v_title = '' THEN
        RAISE EXCEPTION 'El título es obligatorio';
      END IF;

      IF v_category IS NULL OR v_category NOT IN ('Juegos', 'Peliculas_Series', 'Libros', 'Mangas', 'Coleccionables') THEN
        RAISE EXCEPTION 'Categoría inválida: %', v_category;
      END IF;

      IF v_status IS NULL OR v_status NOT IN ('backlog', 'in_progress', 'completed') THEN
        RAISE EXCEPTION 'Estado inválido: %', v_status;
      END IF;

      IF v_rating IS NOT NULL AND (v_rating < 0 OR v_rating > 10) THEN
        RAISE EXCEPTION 'Rating fuera de rango (0-10): %', v_rating;
      END IF;

      IF v_ownership IS NOT NULL AND v_ownership NOT IN ('tengo', 'quiero', 'vendido') THEN
        RAISE EXCEPTION 'ownership_status inválido: % (usa tengo|quiero|vendido)', v_ownership;
      END IF;

      INSERT INTO public.media_items (
        category, provider, external_id, title, cover_url
      ) VALUES (
        v_category, v_provider, v_ext_id, v_title, v_cover_url
      )
      ON CONFLICT (category, provider, external_id)
      DO UPDATE SET
        cover_url = COALESCE(media_items.cover_url, EXCLUDED.cover_url)
      RETURNING id INTO v_media_id;

      INSERT INTO public.library_items (
        library_id, media_item_id, added_by, shared_note
      )
      SELECT p_library_id, v_media_id, v_profile_id, v_notes
      WHERE NOT EXISTS (
        SELECT 1 FROM public.library_items
        WHERE library_id = p_library_id
          AND media_item_id = v_media_id
          AND deleted_at IS NULL
      );

      INSERT INTO public.user_media_tracking (
        profile_id, media_item_id, status, rating, progress, personal_notes, is_private,
        ownership_status, condition, value
      ) VALUES (
        v_profile_id, v_media_id, v_status::track_status, v_rating, v_progress, v_notes, v_is_private,
        v_ownership, v_condition, v_value
      )
      ON CONFLICT (profile_id, media_item_id)
      DO UPDATE SET
        status = EXCLUDED.status,
        rating = COALESCE(EXCLUDED.rating, user_media_tracking.rating),
        progress = EXCLUDED.progress,
        personal_notes = COALESCE(EXCLUDED.personal_notes, user_media_tracking.personal_notes),
        is_private = CASE WHEN v_has_private THEN EXCLUDED.is_private
                          ELSE user_media_tracking.is_private END,
        ownership_status = COALESCE(EXCLUDED.ownership_status, user_media_tracking.ownership_status),
        condition = COALESCE(EXCLUDED.condition, user_media_tracking.condition),
        value = COALESCE(EXCLUDED.value, user_media_tracking.value),
        updated_at = NOW();

      v_success_count := v_success_count + 1;

    EXCEPTION WHEN OTHERS THEN
      v_error_count := v_error_count + 1;
      v_errors := v_errors || jsonb_build_object(
        'index', v_index,
        'title', COALESCE(v_title, 'Desconocido'),
        'error', SQLERRM
      );
    END;
  END LOOP;

  RETURN jsonb_build_object(
    'total_processed', jsonb_array_length(p_items),
    'success_count', v_success_count,
    'error_count', v_error_count,
    'errors', v_errors
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.bulk_import_library_items(UUID, JSONB) TO authenticated;

-- ---------------------------------------------------------------------------
-- 4) get_items_merged — sec_vis = can_see
--    (misma funcion que 21_playtime.sql, un solo cambio en la linea de
--    sec_vis; el resto es identico para no divergir copias)
-- ---------------------------------------------------------------------------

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
      'precioMin',   case when p_category = 'Juegos' then rec.metadata ->> 'price_low' else null end,
      'precioMinFecha', case when p_category = 'Juegos' then rec.metadata ->> 'price_low_date' else null end,
      'precioMinShop',  case when p_category = 'Juegos' then rec.metadata ->> 'price_low_shop' else null end,
      'precioMinDto',   case when p_category = 'Juegos' then rec.metadata ->> 'price_low_cut' else null end,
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
      'provider',    rec.provider,
      'meta',        case when p_category = 'Coleccionables' then rec.metadata else null end,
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
      'edicion'  || my_suf, coalesce(t ->> 'edition', ''),
      'horas'    || my_suf, case when p_category = 'Juegos'
                                 then nullif(t ->> 'playtime_hours', '')::numeric
                                 else null end,
      'ownership',   t ->> 'ownership_status',
      'condicion',   t ->> 'condition',
      'valor',       t ->> 'value'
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
      -- item debe seguir ACTIVO en SU biblioteca y tener tracking.
      -- sec_vis = can_see: sin tracking del vinculo la seccion no se
      -- muestra (antes visible=true con defaults -> falsos positivos
      -- en Match de Pareja y contadores inflados en Estadisticas).
      can_see := (t is not null)
        and ((t ->> 'is_private')::boolean is not true)
        and case
          when t ->> 'shared_with' is null then true
          when jsonb_typeof(t -> 'shared_with') <> 'array' then true
          when jsonb_array_length(t -> 'shared_with') = 0 then true
          else (t -> 'shared_with') ? my_uid::text
        end
        and (v_active ? act_key);
      sec_vis := can_see;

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

commit;
