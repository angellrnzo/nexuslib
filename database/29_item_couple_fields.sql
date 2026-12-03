-- 29_item_couple_fields.sql
-- Campo "fuente" privado de pareja: un valor por (media_item, pareja).
--
-- La fila es GLOBAL por item + par de libraries (no por biblioteca): ambos
-- perfiles del link `pareja` aceptado leen/escriben LA MISMA fila. La
-- privacidad no depende de la matriz `visibility` del link — es absoluta:
-- solo miembros de las dos libraries del par pueden ver la fila, aunque
-- haya otros miembros de biblioteca o el item sea compartido con más
-- gente. Por eso tabla dedicada y NUNCA columna en media_items/
-- library_items (filas compartidas).
--
-- Clave canónica: (media_item_id, library_low, library_high, field) con
-- library_low < library_high (uuid ordenable) — el mismo par siempre
-- produce la misma fila sin importar quién escribe.
--
-- field='source_url' hoy; el CHECK deja margen para más campos privados
-- de pareja sin nueva tabla.
--
-- get_my_library_links ahora expone `other_lib` (uuid de la biblioteca
-- vinculada) — lo necesita el frontend para construir el par canónico.
-- Cambio aditivo en el jsonb; el resto de la función es idéntico a
-- 05_phase5h_username.sql.

begin;

create table if not exists public.item_couple_fields (
  id            uuid primary key default gen_random_uuid(),
  media_item_id uuid not null references public.media_items(id) on delete cascade,
  library_low   uuid not null references public.libraries(id) on delete cascade,
  library_high  uuid not null references public.libraries(id) on delete cascade,
  field         text not null default 'source_url',
  value         text,
  updated_by    uuid references public.profiles(id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (media_item_id, library_low, library_high, field),
  check (library_low < library_high),
  check (field in ('source_url'))
);

alter table public.item_couple_fields enable row level security;

-- Autorización: auth.uid() es miembro de cualquiera de las dos libraries
-- Y existe link `pareja` aceptado exactamente entre ese par (en cualquier
-- dirección — la aceptación crea la fila inversa). security definer porque
-- la policy no puede fiarse del RLS de library_links/library_members para
-- el OTRO lado del par.
create or replace function public.is_couple_field_allowed(p_low uuid, p_high uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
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
  );
$$;

revoke all on function public.is_couple_field_allowed(uuid, uuid) from public, anon;
grant execute on function public.is_couple_field_allowed(uuid, uuid) to authenticated;

drop policy if exists "couple_fields_select" on public.item_couple_fields;
create policy "couple_fields_select" on public.item_couple_fields
  for select to authenticated
  using (public.is_couple_field_allowed(library_low, library_high));

drop policy if exists "couple_fields_insert" on public.item_couple_fields;
create policy "couple_fields_insert" on public.item_couple_fields
  for insert to authenticated
  with check (public.is_couple_field_allowed(library_low, library_high)
              and updated_by = auth.uid());

drop policy if exists "couple_fields_update" on public.item_couple_fields;
create policy "couple_fields_update" on public.item_couple_fields
  for update to authenticated
  using (public.is_couple_field_allowed(library_low, library_high))
  with check (public.is_couple_field_allowed(library_low, library_high)
              and updated_by = auth.uid());

drop policy if exists "couple_fields_delete" on public.item_couple_fields;
create policy "couple_fields_delete" on public.item_couple_fields
  for delete to authenticated
  using (public.is_couple_field_allowed(library_low, library_high));

revoke all on public.item_couple_fields from public, anon;
grant select, insert, update, delete on public.item_couple_fields to authenticated;

drop trigger if exists item_couple_fields_updated_at on public.item_couple_fields;
create trigger item_couple_fields_updated_at
  before update on public.item_couple_fields
  for each row execute function public.touch_updated_at();

-- get_my_library_links + 'other_lib' (uuid del otro extremo del vínculo).
-- Copia de 05_phase5h_username.sql con la clave añadida al jsonb.
create or replace function public.get_my_library_links()
returns setof jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  my_uid uuid := auth.uid();
  my_lib uuid;
  rec    record;
begin
  if my_uid is null then
    raise exception 'not authenticated';
  end if;

  select lm.library_id into my_lib
  from public.library_members lm
  join public.libraries l on l.id = lm.library_id
  where lm.profile_id = my_uid and l.kind = 'personal'
  limit 1;
  if my_lib is null then return; end if;

  for rec in
    select
      ll.id            as link_id,
      ll.link_type,
      ll.status,
      ll.match_enabled,
      ll.visibility,
      ll.created_at,
      case when ll.owner_library_id = my_lib then 'outgoing' else 'incoming' end as direction,
      case when ll.owner_library_id = my_lib then ll.linked_library_id else ll.owner_library_id end as other_lib
    from public.library_links ll
    where (ll.owner_library_id = my_lib or ll.linked_library_id = my_lib)
      and ll.status <> 'blocked'
  loop
    return next jsonb_build_object(
      'link_id',       rec.link_id,
      'link_type',     rec.link_type,
      'status',        rec.status,
      'direction',     rec.direction,
      'other_lib',     rec.other_lib,
      'match_enabled', rec.match_enabled,
      'visibility',    rec.visibility,
      'created_at',    rec.created_at,
      'other',         (
        select jsonb_build_object(
          'profile_id',   p.id,
          'display_name', p.display_name,
          'username',     p.username,
          'invite_code',  ol.invite_code
        )
        from public.library_members olm
        join public.profiles p on p.id = olm.profile_id
        join public.libraries ol on ol.id = rec.other_lib
        where olm.library_id = rec.other_lib
          and p.id <> my_uid
        limit 1
      )
    );
  end loop;
  return;
end;
$$;

revoke all on function public.get_my_library_links() from public, anon;
grant execute on function public.get_my_library_links() to authenticated;

commit;
