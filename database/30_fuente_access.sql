-- 30_fuente_access.sql
-- Restringe item_couple_fields a UNA pareja concreta: Angel + Talmai.
--
-- 29_item_couple_fields.sql abrió el campo a CUALQUIER link `pareja`
-- aceptado. El alcance real acordado es solo dos perfiles concretos —
-- las "fuentes" son enlaces no oficiales para conseguir el juego, un dato
-- que no debe verse ni por otros vínculos de pareja.
--
-- Mecanismo: tabla `private_couple_access` (allowlist de profiles). La
-- policy exige, además del link pareja aceptado entre el par de libraries,
-- que AMBAS libraries tengan al menos un miembro en la allowlist. Las
-- libraries personales tienen un solo miembro, así que en la práctica:
-- los dos profiles del vínculo deben estar en la tabla.
--
-- Alta/baja de acceso = INSERT/DELETE con service role (los usuarios no
-- pueden auto-autorizarse: la tabla no tiene policies de escritura).

begin;

create table if not exists public.private_couple_access (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  note       text,
  created_at timestamptz not null default now()
);

alter table public.private_couple_access enable row level security;

-- lectura abierta a autenticados (la lista no es secreta; solo sirve de
-- gate — la escritura queda solo para service role / dashboard)
drop policy if exists "couple_access_read" on public.private_couple_access;
create policy "couple_access_read" on public.private_couple_access
  for select to authenticated using (true);

revoke all on public.private_couple_access from public, anon;
grant select on public.private_couple_access to authenticated;

-- is_couple_field_allowed: mismo chequeo de 29 + allowlist en ambos lados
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

-- Seed: Angel + Talmai (ids estables, iguales en standby por migración de auth)
insert into public.private_couple_access (profile_id, note) values
  ('5f40cc6c-7a59-4de6-8d49-bf0ad8927715', 'Angel'),
  ('086bec26-8b8c-4013-86f9-4799eb41f37b', 'Talmai')
on conflict (profile_id) do nothing;

commit;
