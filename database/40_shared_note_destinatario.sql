-- 40_shared_note_destinatario.sql
-- ---------------------------------------------------------------------------
-- Fix menor sobre send_item_touch (mig 32 §4b): la nota compartida
-- (note/miss_you_note) se escribe en la fila library_items del DESTINATARIO.
-- El fallback `coalesce(v_their, v_item.id)` cubria el caso "el destinatario
-- no tiene el item en su biblioteca" escribiendo la nota en MI fila — el
-- destinatario nunca la ve (notaZona lee SUS library_items) y yo la veia
-- como "nota compartida" propia en get_items_merged.
--
-- Ahora: si el destinatario no tiene fila propia, la nota no se escribe
-- en ningun lado (no hay donde vivir; crear el item seria efecto colateral
-- no pedido por un toque de tipo nota).
--
-- Resto de la funcion identico a la mig 32. Idempotente.
-- Ejecutar en SQL Editor (standby primero, luego prod).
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
    -- la nota compartida vive en SU library_items: escribirla en la mia
    -- (anchor por defecto) nunca la veia el destinatario y ademas me hacia
    -- verla a mi como "nota compartida" propia (mig 40: sin fallback)
    select li.id into v_their
    from public.library_items li
    where li.library_id = their_lib and li.media_item_id = media_id
      and li.deleted_at is null
    limit 1;
    if v_their is not null then
      update public.library_items
      set shared_note = v_note
      where id = v_their;
    end if;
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
