-- 06_profile_locale.sql — handle_new_user guarda el idioma elegido en el signup
-- El front manda options.data.locale ('es'|'en'); profiles.locale ya existía
-- pero el trigger no lo poblaba (quedaba siempre 'es' por default).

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
begin
  uname := regexp_replace(lower(split_part(coalesce(new.email, ''), '@', 1)), '[^a-z0-9_]', '', 'g');
  if uname = '' then uname := 'user' || substr(replace(new.id::text, '-', ''), 1, 6); end if;
  if exists (select 1 from public.profiles where username = uname) then
    uname := uname || substr(replace(new.id::text, '-', ''), 1, 4);
  end if;

  new_locale := lower(coalesce(new.raw_user_meta_data ->> 'locale', 'es'));
  if new_locale not in ('es', 'en') then new_locale := 'es'; end if;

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
