-- ============================================================================
-- Phase 5D — item_touches: capa social ligera (toques sobre items compartidos)
--
-- Spec: AppScript/road.md → "5D — Lightweight social layer".
-- Decisiones tomadas con el usuario (2026-…):
--   - Entrada UI: FAB inferior-izquierda → inbox global de actividad.
--   - Toques de pareja: los 4 aprobados tal cual (react_love, date_night,
--     inside, miss_you_note).
--   - Rate-limit: 10 toques/hora por remitente (global, no por vínculo).
--
-- Modelo:
--   - item_touches ya existe (00_schema.sql) con enum touch_type y RLS
--     (miembros de to_library leen; from_profile escribe).
--   - send_item_touch es SECURITY DEFINER: valida vínculo aceptado,
--     allowlist por link_type, rate-limit, resuelve el anchor
--     library_items y aplica el ECTO del toque sobre user_media_tracking
--     del destinatario (o del remitente para watching_now).
--   - Columnas nuevas en user_media_tracking: recommended_by,
--     watching_now, watching_now_by (ephemeral, TTL 12h por convención).
--   - item_touches.read_at para el badge de no leídos del inbox.
--
-- Efectos por touch_type (enum real de 00_schema.sql):
--   interested  -> wishlist del destinatario + recommended_by
--   save        -> status='backlog' del destinatario + recommended_by
--   later       -> wishlist del destinatario (snooze = Phase posterior)
--   note        -> shared_note en el library_item ancla
--   miss_you_note -> shared_note en el library_item ancla (v1 mismo canal)
--   watching_now -> watching_now/by en el tracking del REMITENTE (broadcast)
--   date_night  -> igual que watching_now (v1; invitación formal = posterior)
--   inside      -> solo fila (badge "nuestra" = posterior)
--   react_good / react_funny / react_love -> solo fila (acks puros)
--
-- OJO: el enum NO incluye 'seen' ni 'vote' del borrador de spec — el schema
-- es la fuente de verdad; "ya la vi" se hace por el tracking normal.
--
-- Ejecutar en SQL Editor (standby primero, luego prod). Idempotente.
-- ============================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1) Columnas auxiliares
-- ---------------------------------------------------------------------------
alter table public.user_media_tracking
  add column if not exists recommended_by uuid references public.profiles(id),
  add column if not exists watching_now    timestamptz,
  add column if not exists watching_now_by uuid references public.profiles(id);

alter table public.item_touches
  add column if not exists read_at timestamptz;

create index if not exists umt_watching_idx
  on public.user_media_tracking (watching_now)
  where watching_now is not null;

-- el remitente también ve sus toques enviados (el select policy original
-- solo cubre miembros de to_library_id)
drop policy if exists "touches_sender" on public.item_touches;
create policy "touches_sender" on public.item_touches
  for select using (from_profile_id = auth.uid());

-- ---------------------------------------------------------------------------
-- 2) send_item_touch — envía un toque de un vínculo aceptado sobre un item
--    p_category + p_external_id identifican el media_item (convención
--    get_items_merged / send_item_share).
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
    update public.library_items
    set shared_note = v_note
    where id = v_item.id;
  elsif p_touch_type in ('watching_now','date_night') then
    -- broadcast efímero en MI tracking (lo ven en el inbox del otro);
    -- TTL por convención: >12h se considera expirado
    insert into public.user_media_tracking
      (profile_id, media_item_id, watching_now, watching_now_by, is_private)
    values (my_uid, media_id, v_now, my_uid, true)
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
-- 3) get_my_touches — inbox: toques recibidos (dir='in') + enviados ('out')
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
      where t.to_library_id = any(my_libs) or t.from_profile_id = my_uid
      order by t.created_at desc
      limit 100
    ) rw
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.get_my_touches() from public, anon;
grant execute on function public.get_my_touches() to authenticated;

-- ---------------------------------------------------------------------------
-- 4) mark_touches_read — marca leídos los toques recibidos
-- ---------------------------------------------------------------------------
create or replace function public.mark_touches_read()
returns integer
language plpgsql security definer set search_path = public
as $$
declare
  my_uid  uuid := auth.uid();
  my_libs uuid[];
  n       integer;
begin
  if my_uid is null then return 0; end if;
  select array_agg(library_id) into my_libs
  from public.library_members where profile_id = my_uid;

  update public.item_touches
  set read_at = now()
  where to_library_id = any(my_libs)
    and read_at is null
    and from_profile_id <> my_uid;
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke all on function public.mark_touches_read() from public, anon;
grant execute on function public.mark_touches_read() to authenticated;

-- ---------------------------------------------------------------------------
-- 5) get_unread_touches_count — badge del FAB
-- ---------------------------------------------------------------------------
create or replace function public.get_unread_touches_count()
returns integer
language plpgsql security definer set search_path = public
as $$
declare
  my_uid  uuid := auth.uid();
  my_libs uuid[];
  n       integer;
begin
  if my_uid is null then return 0; end if;
  select array_agg(library_id) into my_libs
  from public.library_members where profile_id = my_uid;

  select count(*) into n
  from public.item_touches
  where to_library_id = any(my_libs)
    and read_at is null
    and from_profile_id <> my_uid;
  return n;
end;
$$;

revoke all on function public.get_unread_touches_count() from public, anon;
grant execute on function public.get_unread_touches_count() to authenticated;

commit;
