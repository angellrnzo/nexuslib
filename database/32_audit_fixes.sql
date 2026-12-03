-- 32_audit_fixes.sql — segunda tanda de la auditoría 4-agentes (capa de datos)
--
--  1. is_couple_field_allowed: el caller debe estar en private_couple_access
--     (antes bastaba ser miembro de una library del par — un futuro path de
--     membresía habría abierto la feature "fuente" a terceros).
--  2. item_touches: se elimina la policy INSERT directa — todo toque entra
--     por send_item_touch (security definer) que valida vínculo, allowlist
--     por link_type y rate-limit. La policy permitía INSERT arbitrario por
--     PostgREST con to_library_id/library_item_id ajenos.
--  3. set_media_total_chapters: exige que el caller sea miembro de una
--     biblioteca que contenga el item activo (antes cualquiera mutaba
--     metadata->>'total_chapters' de cualquier media_item).
--  4. send_item_touch:
--       a) los efectos ECTO (interested/save/later) escribían tracking del
--          destinatario SIN crear su library_items -> fila huérfana invisible.
--          Ahora se crea el item en SU biblioteca antes del upsert.
--       b) note/miss_you_note escriben shared_note en la fila del DESTINATARIO
--          (antes caía siempre en la mía y nunca la veía).
--       c) watching_now/date_night: la fila de tracking nueva nace
--          is_private=false para que el broadcast 'viendo' sea visible;
--          en conflicto NO se toca is_private (se respeta la privacidad
--          explícita del usuario).
--  5. respond_item_share: el update final no re-verificaba status='pending'
--     -> dos accepts concurrentes procesaban dos veces. Ahora el claim del
--     estado es atómico (update ... where status='pending' + row_count).
--  6. handle_new_user: dedup de username era check-then-insert sin retry —
--     dos signups concurrentes con mismo prefijo de email violaban el índice
--     único y el registro fallaba. Ahora reintenta con sufijo.
--  7. bulk_import_library_items: validaba membresía pero no role — un
--     'viewer' podía importar masivamente. Ahora exige owner/editor.
--  8. Vistas muertas: v_cross_library_matches y v_library_matches no se usan
--     en frontend ni functions y estaban desactualizadas vs la matriz v31.
--  9. cached_releases.announced_at: dedup para discord-announce (evita
--     re-anunciar un set si el cron se reejecuta o cambia la ventana).
-- 10. get_items_merged: el merge de defaults 'pareja' no incluía la clave
--     'mods' (inocuo hoy — ningún campo mods||suf se emite — pero
--     get_activity_feed sí la evalúa; consistencia).
--
-- Ejecutar en SQL Editor (standby primero, luego prod). Idempotente.

begin;

-- ---------------------------------------------------------------------------
-- 1) is_couple_field_allowed — caller debe estar en la allowlist
-- ---------------------------------------------------------------------------
create or replace function public.is_couple_field_allowed(p_low uuid, p_high uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select coalesce(auth.uid() in (select profile_id from public.private_couple_access), false)
  and exists (
    select 1
    from public.library_links ll
    where ll.status = 'accepted'
      and ll.link_type = 'pareja'
      and ((ll.owner_library_id = p_low and ll.linked_library_id = p_high)
        or (ll.owner_library_id = p_high and ll.linked_library_id = p_low))
  )
  and (
    exists (select 1 from public.library_members lm
            where lm.library_id = p_low and lm.profile_id = auth.uid())
    or exists (select 1 from public.library_members lm
               where lm.library_id = p_high and lm.profile_id = auth.uid())
  )
  -- allowlist: cada lado del par debe tener un miembro autorizado
  and exists (select 1 from public.library_members lm
              join public.private_couple_access a on a.profile_id = lm.profile_id
              where lm.library_id = p_low)
  and exists (select 1 from public.library_members lm
              join public.private_couple_access a on a.profile_id = lm.profile_id
              where lm.library_id = p_high);
$$;

revoke all on function public.is_couple_field_allowed(uuid, uuid) from public, anon;
grant execute on function public.is_couple_field_allowed(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 2) item_touches — fuera la policy INSERT directa
-- ---------------------------------------------------------------------------
drop policy if exists "touches_insert" on public.item_touches;

-- ---------------------------------------------------------------------------
-- 3) set_media_total_chapters — ownership por membresía de biblioteca
-- ---------------------------------------------------------------------------
create or replace function public.set_media_total_chapters(p_media_id uuid, p_total integer)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if p_total is null or p_total < 0 then
    raise exception 'total inválido';
  end if;
  -- solo quien tiene el item activo en alguna de sus bibliotecas puede
  -- tocar su metadata (media_items es catálogo global compartido)
  if not exists (
    select 1
    from public.library_items li
    join public.library_members lm on lm.library_id = li.library_id
    where li.media_item_id = p_media_id
      and li.deleted_at is null
      and lm.profile_id = auth.uid()
  ) then
    raise exception 'sin acceso al item';
  end if;
  update public.media_items
  set metadata = coalesce(metadata, '{}'::jsonb)
                 || jsonb_build_object('total_chapters', p_total)
  where id = p_media_id;
end;
$$;

revoke all on function public.set_media_total_chapters(uuid, integer) from public, anon;
grant execute on function public.set_media_total_chapters(uuid, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- 4) send_item_touch — ecto crea library_items del destinatario, nota va a SU
--    fila, watching_now nace no-privado (broadcast visible)
-- ---------------------------------------------------------------------------
create or replace function public.send_item_touch(
  p_category      text,
  p_external_id   text,
  p_to_profile_id uuid,
  p_touch_type    text,
  p_note          text default null
)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  my_uid     uuid := auth.uid();
  my_lib     uuid;
  their_lib  uuid;
  media_id   uuid;
  v_link     record;
  v_item     public.library_items%rowtype;
  v_their    uuid;
  v_cnt      int;
  v_allowed  text[];
  v_now      timestamptz := now();
  v_note     text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if my_uid is null then raise exception 'not authenticated'; end if;
  if p_to_profile_id = my_uid then raise exception 'no puedes tocarte items a ti mismo'; end if;
  if p_touch_type not in (
    'interested','save','note','later',
    'react_good','react_funny','react_love',
    'watching_now','date_night','inside','miss_you_note'
  ) then raise exception 'touch_type inválido'; end if;

  -- mis biblioteca y la personal del destinatario
  select l.id into my_lib
  from public.libraries l
  join public.library_members lm on lm.library_id = l.id
  where lm.profile_id = my_uid and l.kind = 'personal'
  limit 1;
  if my_lib is null then raise exception 'sin biblioteca personal'; end if;

  select l.id into their_lib
  from public.libraries l
  join public.library_members lm on lm.library_id = l.id
  where lm.profile_id = p_to_profile_id and l.kind = 'personal'
  limit 1;
  if their_lib is null then raise exception 'el destinatario no tiene biblioteca personal'; end if;

  -- vínculo aceptado entre ambas (cualquier dirección) -> link_type manda
  select ll.id, ll.link_type into v_link
  from public.library_links ll
  join public.library_members olm on olm.library_id = ll.owner_library_id
  join public.library_members dlm on dlm.library_id = ll.linked_library_id
  where ll.status = 'accepted'
    and ((ll.owner_library_id = my_lib and dlm.profile_id = p_to_profile_id)
      or (ll.linked_library_id = my_lib and olm.profile_id = p_to_profile_id))
  limit 1;
  if v_link.id is null then raise exception 'no hay vínculo aceptado con esa persona'; end if;

  -- allowlist por link_type (spec 5D: tabla de toques por relación)
  v_allowed := case v_link.link_type
    when 'pareja' then array[
      'interested','save','note','later',
      'react_good','react_funny','react_love',
      'watching_now','date_night','inside','miss_you_note']
    when 'amigo'  then array['interested','save','note','later','react_good','react_funny']
    when 'familia' then array['save','note']
    else array['interested','save','note','later','react_good']  -- custom: subset base v1
  end;
  if not (p_touch_type = any(v_allowed)) then
    raise exception 'ese toque no está disponible para este vínculo';
  end if;

  -- rate-limit: 10 toques/hora por remitente (decisión usuario)
  select count(*) into v_cnt
  from public.item_touches
  where from_profile_id = my_uid and created_at > v_now - interval '1 hour';
  if v_cnt >= 10 then raise exception 'límite de toques por hora alcanzado'; end if;

  select mi.id into media_id
  from public.media_items mi
  where mi.category = p_category and mi.external_id = p_external_id;
  if media_id is null then raise exception 'item no encontrado en el catálogo'; end if;

  -- anchor library_items: el mío si existe, si no el del destinatario,
  -- si ninguno -> crear en MI biblioteca (estoy tocando algo de su catálogo
  -- fusionado; anclarlo en la mía lo deja trazable)
  select * into v_item
  from public.library_items
  where media_item_id = media_id and deleted_at is null
    and library_id in (
      select library_id from public.library_members where profile_id in (my_uid, p_to_profile_id))
  order by case when library_id = my_lib then 0 else 1 end
  limit 1;
  if v_item.id is null then
    insert into public.library_items (library_id, media_item_id, added_by)
    values (my_lib, media_id, my_uid)
    returning * into v_item;
  end if;

  insert into public.item_touches
    (library_item_id, from_profile_id, to_library_id, touch_type, note)
  values (v_item.id, my_uid, their_lib, p_touch_type::public.touch_type, v_note);

  -- ---- efectos (spec: cada touch_type escribe en user_media_tracking) ----
  if p_touch_type in ('interested','save','later') then
    -- el item debe existir en la biblioteca DEL DESTINATARIO: el tracking
    -- sin library_items quedaba huérfano (invisible en get_items_merged)
    insert into public.library_items (library_id, media_item_id, added_by)
    select their_lib, media_id, my_uid
    where not exists (
      select 1 from public.library_items
      where library_id = their_lib and media_item_id = media_id
        and deleted_at is null
    );
    -- entra a la biblioteca del destinatario con atribución
    insert into public.user_media_tracking
      (profile_id, media_item_id, is_wishlisted, status, recommended_by, is_private)
    values (
      p_to_profile_id, media_id,
      p_touch_type in ('interested','later'),
      case when p_touch_type = 'save' then 'backlog'::public.track_status else null end,
      my_uid, true)
    on conflict (profile_id, media_item_id) do update
      set is_wishlisted   = case when p_touch_type in ('interested','later')
                                 then true else user_media_tracking.is_wishlisted end,
          status          = case when p_touch_type = 'save'
                                 then 'backlog'::public.track_status
                                 else user_media_tracking.status end,
          recommended_by  = my_uid,
          updated_at      = v_now;
  elsif p_touch_type in ('note','miss_you_note') and v_note is not null then
    -- la nota compartida vive en SU library_items: escribirla en la mía
    -- (anchor por defecto) nunca la veía el destinatario
    select li.id into v_their
    from public.library_items li
    where li.library_id = their_lib and li.media_item_id = media_id
      and li.deleted_at is null
    limit 1;
    update public.library_items
    set shared_note = v_note
    where id = coalesce(v_their, v_item.id);
  elsif p_touch_type in ('watching_now','date_night') then
    -- broadcast efímero en MI tracking (lo ven en el inbox del otro);
    -- TTL por convención: >12h se considera expirado.
    -- Fila nueva: is_private=false para que 'viendo' sea visible (el toque
    -- ES la intención de compartir presencia). En conflicto no se toca
    -- is_private: si el usuario marcó el item privado, se respeta.
    insert into public.user_media_tracking
      (profile_id, media_item_id, watching_now, watching_now_by, is_private)
    values (my_uid, media_id, v_now, my_uid, false)
    on conflict (profile_id, media_item_id) do update
      set watching_now    = v_now,
          watching_now_by = my_uid,
          updated_at      = v_now;
  end if;
  -- react_* / inside: solo la fila del toque (ack puro / v2)

  return jsonb_build_object('ok', true, 'touch', p_touch_type);
end;
$$;

revoke all on function public.send_item_touch(text, text, uuid, text, text) from public, anon;
grant execute on function public.send_item_touch(text, text, uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 5) respond_item_share — claim atómico del estado pending
-- ---------------------------------------------------------------------------
create or replace function public.respond_item_share(p_request_id uuid, p_accept boolean)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  my_uid   uuid := auth.uid();
  my_lib   uuid;
  v_media  uuid;
  v_n      integer;
begin
  if my_uid is null then raise exception 'not authenticated'; end if;

  select media_item_id into v_media
  from public.item_share_requests
  where id = p_request_id
    and to_profile_id = my_uid
    and status = 'pending';
  if v_media is null then raise exception 'solicitud no encontrada o ya resuelta'; end if;

  -- claim atómico: dos accepts/rejects concurrentes — solo el primero gana
  update public.item_share_requests
  set status = case when p_accept then 'accepted' else 'declined' end,
      resolved_at = now()
  where id = p_request_id
    and to_profile_id = my_uid
    and status = 'pending';
  get diagnostics v_n = row_count;
  if v_n = 0 then raise exception 'solicitud no encontrada o ya resuelta'; end if;

  if p_accept then
    select l.id into my_lib
    from public.libraries l
    join public.library_members lm on lm.library_id = l.id
    where lm.profile_id = my_uid and l.kind = 'personal'
    limit 1;
    if my_lib is null then raise exception 'sin biblioteca personal'; end if;

    -- el item aparece en su biblioteca con tracking vacío (estatus inicial)
    if not exists (
      select 1 from public.library_items li
      where li.library_id = my_lib
        and li.media_item_id = v_media
        and li.deleted_at is null
    ) then
      insert into public.library_items (library_id, media_item_id, added_by)
      values (my_lib, v_media, my_uid);
    end if;
  end if;
end;
$$;

revoke all on function public.respond_item_share(uuid, boolean) from public, anon;
grant execute on function public.respond_item_share(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- 6) handle_new_user — retry de username ante unique_violation concurrente
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  new_library_id uuid;
  new_code text;
  uname text;
  new_locale text;
  v_try int := 0;
begin
  uname := regexp_replace(lower(split_part(coalesce(new.email, ''), '@', 1)), '[^a-z0-9_]', '', 'g');
  if uname = '' then uname := 'user' || substr(replace(new.id::text, '-', ''), 1, 6); end if;
  if exists (select 1 from public.profiles where username = uname) then
    uname := uname || substr(replace(new.id::text, '-', ''), 1, 4);
  end if;

  new_locale := lower(coalesce(new.raw_user_meta_data ->> 'locale', 'es'));
  if new_locale not in ('es', 'en') then new_locale := 'es'; end if;

  -- check-then-insert + retry: dos signups concurrentes con el mismo prefijo
  -- de email pueden chocar en el índice único de username
  loop
    begin
      insert into public.profiles (id, display_name, username, locale)
      values (
        new.id,
        coalesce(
          nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''),
          initcap(split_part(coalesce(new.email, ''), '@', 1)),
          'Usuario'
        ),
        uname,
        new_locale
      );
      exit;
    exception when unique_violation then
      v_try := v_try + 1;
      if v_try > 3 then raise; end if;
      uname := uname || substr(replace(new.id::text, '-', ''), 1, 4);
    end;
  end loop;

  -- invite_code: 10 chars url-safe
  new_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
  insert into public.libraries (name, kind, invite_code, created_by)
  values ('Mi biblioteca', 'personal', new_code, new.id)
  returning id into new_library_id;

  insert into public.library_members (library_id, profile_id, role)
  values (new_library_id, new.id, 'owner');

  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 7) bulk_import_library_items — exige rol owner/editor (viewer no importa)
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
      AND role IN ('owner', 'editor')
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
  v_sufs   jsonb;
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
           'ltype',     ll.link_type,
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

  -- --- sufijos de persona unicos (self + vinculados) ---
  -- base = initcap(primer nombre); si el base se repite, se añade
  -- '_'+4 hex del pid. row_number ordena por pid -> determinista.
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
    select mi.*, li.id as li_id, li.shared_note as li_shared_note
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
      'ttbMain',        case when p_category = 'Juegos' then nullif(rec.metadata ->> 'time_to_beat_main', '')::numeric else null end,
      'ttbCompletionist', case when p_category = 'Juegos' then nullif(rec.metadata ->> 'time_to_beat_completionist', '')::numeric else null end,
      'precioHist',     case when p_category = 'Juegos' then rec.metadata -> 'price_history' else null end,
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
      'dupli',       '-',
      'notaZona',    nullif(rec.li_shared_note, '')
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
             e ->> 'ltype'            as ltype,
             (e ->> 'owner_lib')::uuid as owner_lib
      from jsonb_array_elements(v_vps) e
    loop
      vis := vp.vis -> p_category;
      -- pareja: catalogo compartido por diseno -> tracking visible por
      -- defecto; defaults || actual = la clave ausente hereda true y un
      -- false explicito del owner sigue ganando
      if vp.ltype = 'pareja' then
        vis := jsonb_build_object(
                 'status', true, 'rating', true, 'wishlist', true,
                 'progress', true, 'notes', true, 'edition', true,
                 'mods', true)
               || coalesce(vis, '{}'::jsonb);
      end if;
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

      suf := coalesce(v_sufs ->> vp.pid::text,
                      initcap(split_part(coalesce(vp.pname, 'X'), ' ', 1)));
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
                                then coalesce(t ->> 'edition', '') else '' end,
        'viendo'   || suf, case when can_see and t ->> 'watching_now' is not null
                                then t ->> 'watching_now' else null end
      );
    end loop;

    return next obj;
  end loop;
  return;
end;
$$;


revoke all on function public.get_items_merged(text) from public, anon;
grant execute on function public.get_items_merged(text) to authenticated;
-- ---------------------------------------------------------------------------
-- 8) Vistas muertas — sin uso en frontend/functions, desactualizadas vs v31
-- ---------------------------------------------------------------------------
drop view if exists public.v_cross_library_matches;
drop view if exists public.v_library_matches;

-- ---------------------------------------------------------------------------
-- 9) cached_releases.announced_at — dedup de discord-announce
-- ---------------------------------------------------------------------------
alter table public.cached_releases
  add column if not exists announced_at timestamptz;

create index if not exists cached_releases_pending_idx
  on public.cached_releases (release_date)
  where announced_at is null;

-- ---------------------------------------------------------------------------
-- 10) get_items_merged — defaults pareja incluyen 'mods'
-- ---------------------------------------------------------------------------

commit;
