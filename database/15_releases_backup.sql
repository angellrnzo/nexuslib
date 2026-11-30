-- 15_releases_backup.sql — calendario de lanzamientos + backup de biblioteca
--
-- 1. cached_releases: sets de TCG con fecha futura (Magic via Scryfall,
--    Pokémon via pokemontcg.io). La Edge Function releases-calendar la
--    refresca lazy (si max(fetched_at) > 24h) y el frontend la lee directo
--    por PostgREST (RLS select authenticated). Escritura solo service_role.
--
-- 2. export_library_backup(): jsonb con los items de la library personal
--    del usuario + sus library_items + user_media_tracking, keyed por
--    (category, provider, external_id) — portable entre cuentas/entornos.
--
-- 3. import_library_backup(p_backup, p_mode, p_dry_run): upsert idempotente.
--    p_mode 'merge' (default): añade/actualiza sin borrar nada.
--    p_mode 'replace': borra tracking + library_items del usuario y
--    reimporta (la UI exige confirmación escrita antes de llamarlo).
--    p_dry_run=true: solo cuenta qué haría, sin escribir.

-- ---------------------------------------------------------------------------
-- 1. cached_releases
-- ---------------------------------------------------------------------------

create table if not exists public.cached_releases (
  id           uuid primary key default gen_random_uuid(),
  source       text not null check (source in ('magic', 'pokemon')),
  external_key text not null,
  title        text not null,
  release_date date not null,
  url          text,
  image_url    text,
  detail       jsonb not null default '{}'::jsonb,
  fetched_at   timestamptz not null default now(),
  unique (source, external_key)
);

create index if not exists cached_releases_date_idx
  on public.cached_releases (release_date);

alter table public.cached_releases enable row level security;

drop policy if exists cached_releases_read on public.cached_releases;
create policy cached_releases_read on public.cached_releases
  for select to authenticated using (true);
-- sin policies de escritura: solo service_role (edge function) escribe

-- ---------------------------------------------------------------------------
-- 2. export_library_backup
-- ---------------------------------------------------------------------------

create or replace function public.export_library_backup()
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  my_uid  uuid := auth.uid();
  my_lib  uuid;
  entries jsonb;
begin
  if my_uid is null then
    raise exception 'not authenticated';
  end if;

  select l.id into my_lib
  from public.libraries l
  join public.library_members lm on lm.library_id = l.id
  where lm.profile_id = my_uid and l.kind = 'personal'
  limit 1;

  if my_lib is null then
    return jsonb_build_object(
      'version', 1,
      'exported_at', now(),
      'entries', '[]'::jsonb
    );
  end if;

  select coalesce(jsonb_agg(e order by e.title), '[]'::jsonb)
    into entries
  from (
    select
      mi.category,
      mi.provider,
      mi.external_id,
      mi.title,
      mi.cover_url,
      mi.banner_url,
      mi.trailer_url,
      mi.metadata,
      li.shared_note,
      t.status,
      t.rating,
      t.progress,
      t.is_wishlisted,
      t.personal_notes,
      t.is_private,
      t.shared_with,
      t.edition,
      t.ownership_status,
      t.condition,
      t.value
    from public.library_items li
    join public.media_items mi on mi.id = li.media_item_id
    left join public.user_media_tracking t
      on t.media_item_id = mi.id and t.profile_id = my_uid
    where li.library_id = my_lib and li.deleted_at is null
  ) e;

  return jsonb_build_object(
    'version', 1,
    'exported_at', now(),
    'entries', entries
  );
end;
$$;

revoke all on function public.export_library_backup() from public, anon;
grant execute on function public.export_library_backup() to authenticated;

-- ---------------------------------------------------------------------------
-- 3. import_library_backup
-- ---------------------------------------------------------------------------

create or replace function public.import_library_backup(
  p_backup   jsonb,
  p_mode     text default 'merge',
  p_dry_run  boolean default false
)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  my_uid      uuid := auth.uid();
  my_lib      uuid;
  v_mode      text := lower(coalesce(p_mode, 'merge'));
  v_dry       boolean := coalesce(p_dry_run, false);
  v_fresh     boolean;
  v_entry     jsonb;
  v_cat       text;
  v_prov      text;
  v_ext       text;
  v_title     text;
  v_mi        uuid;
  v_mi_ins    uuid;
  v_li_active uuid;
  v_li_del    uuid;
  v_has_trk   boolean;
  v_added_mi  int := 0;
  v_added_li  int := 0;
  v_upd_li    int := 0;
  v_added_trk int := 0;
  v_upd_trk   int := 0;
  v_skipped   int := 0;
  v_errors    jsonb := '[]'::jsonb;
begin
  if my_uid is null then
    raise exception 'not authenticated';
  end if;
  if v_mode not in ('merge', 'replace') then
    raise exception 'invalid mode: %', p_mode;
  end if;
  if p_backup is null
     or jsonb_typeof(p_backup -> 'entries') is distinct from 'array'
     or coalesce(p_backup ->> 'version', '') <> '1' then
    raise exception 'invalid backup file';
  end if;

  select l.id into my_lib
  from public.libraries l
  join public.library_members lm on lm.library_id = l.id
  where lm.profile_id = my_uid and l.kind = 'personal'
  limit 1;
  if my_lib is null then
    raise exception 'no personal library';
  end if;

  -- en replace todo lo del usuario se borra antes de reimportar;
  -- los checks de existencia se saltan (v_fresh) y todo cuenta como added
  v_fresh := (v_mode = 'replace');

  if v_fresh and not v_dry then
    delete from public.user_media_tracking where profile_id = my_uid;
    delete from public.library_items where library_id = my_lib;
  end if;

  for v_entry in
    select * from jsonb_array_elements(p_backup -> 'entries')
  loop
    v_cat   := v_entry ->> 'category';
    v_prov  := v_entry ->> 'provider';
    v_ext   := v_entry ->> 'external_id';
    v_title := v_entry ->> 'title';

    if v_cat is null or v_prov is null or v_ext is null or v_title is null then
      v_skipped := v_skipped + 1;
      v_errors := v_errors || jsonb_build_object(
        'entry', coalesce(v_title, '?'), 'error', 'missing required fields');
    else
      begin
        -- media_items: upsert por clave natural; en conflicto NO se tocan
        -- los datos de catálogo (la metadata enriquecida manda sobre la
        -- del backup, salvo que el item sea 'manual' del propio usuario)
        select mi.id into v_mi
        from public.media_items mi
        where mi.category = v_cat and mi.provider = v_prov and mi.external_id = v_ext;

        if v_mi is null then
          v_added_mi := v_added_mi + 1;
          if v_dry then
            -- uuid provisional: no existirá en library/tracking, así que
            -- los checks cuentan todo como "added" (preview correcto)
            v_mi := gen_random_uuid();
          else
            insert into public.media_items
              (id, category, provider, external_id, title, cover_url,
               banner_url, trailer_url, metadata, metadata_updated_at)
            values
              (gen_random_uuid(), v_cat, v_prov, v_ext, v_title,
               nullif(v_entry ->> 'cover_url', ''),
               nullif(v_entry ->> 'banner_url', ''),
               nullif(v_entry ->> 'trailer_url', ''),
               coalesce(v_entry -> 'metadata', '{}'::jsonb), now())
            on conflict (category, provider, external_id) do nothing
            returning id into v_mi_ins;
            if v_mi_ins is null then
              select mi.id into v_mi
              from public.media_items mi
              where mi.category = v_cat and mi.provider = v_prov
                and mi.external_id = v_ext;
            else
              v_mi := v_mi_ins;
            end if;
          end if;
        elsif v_prov = 'manual' and not v_dry then
          -- item manual: restaurar metadata del backup (es dato del usuario)
          update public.media_items
          set title       = v_title,
              cover_url   = coalesce(nullif(v_entry ->> 'cover_url', ''), cover_url),
              banner_url  = coalesce(nullif(v_entry ->> 'banner_url', ''), banner_url),
              trailer_url = coalesce(nullif(v_entry ->> 'trailer_url', ''), trailer_url),
              metadata    = coalesce(v_entry -> 'metadata', metadata)
          where id = v_mi;
        end if;

        -- library_items
          if v_fresh then
            v_added_li := v_added_li + 1;
            if not v_dry then
              insert into public.library_items
                (library_id, media_item_id, added_by, shared_note)
              values (my_lib, v_mi, my_uid,
                      nullif(v_entry ->> 'shared_note', ''));
            end if;
          else
            select li.id into v_li_active
            from public.library_items li
            where li.library_id = my_lib and li.media_item_id = v_mi
              and li.deleted_at is null
            limit 1;

            if v_li_active is not null then
              v_upd_li := v_upd_li + 1;
              if not v_dry then
                update public.library_items
                set shared_note = nullif(v_entry ->> 'shared_note', '')
                where id = v_li_active;
              end if;
            else
              select li.id into v_li_del
              from public.library_items li
              where li.library_id = my_lib and li.media_item_id = v_mi
              order by li.deleted_at desc nulls last
              limit 1;
              if v_li_del is not null then
                v_upd_li := v_upd_li + 1;
                if not v_dry then
                  update public.library_items
                  set deleted_at = null,
                      shared_note = nullif(v_entry ->> 'shared_note', '')
                  where id = v_li_del;
                end if;
              else
                v_added_li := v_added_li + 1;
                if not v_dry then
                  insert into public.library_items
                    (library_id, media_item_id, added_by, shared_note)
                  values (my_lib, v_mi, my_uid,
                          nullif(v_entry ->> 'shared_note', ''));
                end if;
              end if;
            end if;
          end if;

          -- user_media_tracking: solo si la entry trae algún campo de tracking
          if v_entry ?| array[
               'status','rating','progress','is_wishlisted','personal_notes',
               'is_private','shared_with','edition','ownership_status',
               'condition','value'] then
            if v_fresh then
              v_added_trk := v_added_trk + 1;
            else
              select exists (
                select 1 from public.user_media_tracking t
                where t.profile_id = my_uid and t.media_item_id = v_mi
              ) into v_has_trk;
              if v_has_trk then
                v_upd_trk := v_upd_trk + 1;
              else
                v_added_trk := v_added_trk + 1;
              end if;
            end if;

            if not v_dry then
              insert into public.user_media_tracking
                (profile_id, media_item_id, status, rating, progress,
                 is_wishlisted, personal_notes, is_private, shared_with,
                 edition, ownership_status, condition, value)
              values (
                my_uid, v_mi,
                nullif(v_entry ->> 'status', '')::public.track_status,
                (v_entry ->> 'rating')::numeric,
                nullif(v_entry ->> 'progress', ''),
                coalesce((v_entry ->> 'is_wishlisted')::boolean, false),
                nullif(v_entry ->> 'personal_notes', ''),
                coalesce((v_entry ->> 'is_private')::boolean, true),
                case
                  when jsonb_typeof(v_entry -> 'shared_with') = 'array'
                  then (select array_agg(x :: uuid)
                        from jsonb_array_elements_text(v_entry -> 'shared_with') x)
                  else null
                end,
                nullif(v_entry ->> 'edition', ''),
                nullif(v_entry ->> 'ownership_status', ''),
                nullif(v_entry ->> 'condition', ''),
                (v_entry ->> 'value')::numeric
              )
              on conflict (profile_id, media_item_id) do update set
                status           = excluded.status,
                rating           = excluded.rating,
                progress         = excluded.progress,
                is_wishlisted    = excluded.is_wishlisted,
                personal_notes   = excluded.personal_notes,
                is_private       = excluded.is_private,
                shared_with      = excluded.shared_with,
                edition          = excluded.edition,
                ownership_status = excluded.ownership_status,
                condition        = excluded.condition,
                value            = excluded.value,
                updated_at       = now();
            end if;
          end if;
      exception when others then
        v_skipped := v_skipped + 1;
        v_errors := v_errors || jsonb_build_object(
          'entry', coalesce(v_title, '?'), 'error', sqlerrm);
      end;
    end if;
  end loop;

  return jsonb_build_object(
    'ok', true,
    'mode', v_mode,
    'dry_run', v_dry,
    'wiped', (v_fresh and not v_dry),
    'entries', jsonb_array_length(p_backup -> 'entries'),
    'media_items_added', v_added_mi,
    'library_items_added', v_added_li,
    'library_items_updated', v_upd_li,
    'tracking_added', v_added_trk,
    'tracking_updated', v_upd_trk,
    'skipped', v_skipped,
    'errors', v_errors
  );
end;
$$;

revoke all on function public.import_library_backup(jsonb, text, boolean) from public, anon;
grant execute on function public.import_library_backup(jsonb, text, boolean) to authenticated;
