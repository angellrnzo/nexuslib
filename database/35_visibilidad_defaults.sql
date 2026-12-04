-- 35_visibilidad_defaults.sql
-- Matriz de visibilidad definitiva por tipo de vinculo (docs/VISIBILIDAD.md).
--
--   pareja  : los 7 campos en true en las 5 categorias (catalogo ya
--             compartido por diseno; solo is_private o destildado
--             explicito lo apaga).
--   amigo   : status + rating + wishlist.
--   familia : status + rating.
--   custom  : todo false (maximo control; el owner activa campo a campo).
--
-- Vinculos no-pareja ademas exigen activacion POR ITEM (shared_with en
-- "Visible para") — regla ya vigente desde la migracion 34.
--
-- Solo cambia default_visibility(): los vinculos existentes conservan su
-- visibility guardada (los pareja actuales ya son all-true y el merge de
-- get_items_merged les aplica defaults pareja de todas formas).

begin;

create or replace function public.default_visibility(p_link_type public.link_type)
returns jsonb language sql immutable as $$
  select case p_link_type
    when 'pareja' then
      '{"Juegos":{"status":true,"rating":true,"wishlist":true,"progress":true,"notes":true,"edition":true,"mods":true},
        "Peliculas_Series":{"status":true,"rating":true,"wishlist":true,"progress":true,"notes":true,"edition":true,"mods":true},
        "Libros":{"status":true,"rating":true,"wishlist":true,"progress":true,"notes":true,"edition":true,"mods":true},
        "Mangas":{"status":true,"rating":true,"wishlist":true,"progress":true,"notes":true,"edition":true,"mods":true},
        "Coleccionables":{"status":true,"rating":true,"wishlist":true,"progress":true,"notes":true,"edition":true,"mods":true}}'::jsonb
    when 'amigo' then
      '{"Juegos":{"status":true,"rating":true,"wishlist":true,"progress":false,"notes":false,"edition":false,"mods":false},
        "Peliculas_Series":{"status":true,"rating":true,"wishlist":true,"progress":false,"notes":false,"edition":false,"mods":false},
        "Libros":{"status":true,"rating":true,"wishlist":true,"progress":false,"notes":false,"edition":false,"mods":false},
        "Mangas":{"status":true,"rating":true,"wishlist":true,"progress":false,"notes":false,"edition":false,"mods":false},
        "Coleccionables":{"status":true,"rating":true,"wishlist":true,"progress":false,"notes":false,"edition":false,"mods":false}}'::jsonb
    when 'familia' then
      '{"Juegos":{"status":true,"rating":true,"wishlist":false,"progress":false,"notes":false,"edition":false,"mods":false},
        "Peliculas_Series":{"status":true,"rating":true,"wishlist":false,"progress":false,"notes":false,"edition":false,"mods":false},
        "Libros":{"status":true,"rating":true,"wishlist":false,"progress":false,"notes":false,"edition":false,"mods":false},
        "Mangas":{"status":true,"rating":true,"wishlist":false,"progress":false,"notes":false,"edition":false,"mods":false},
        "Coleccionables":{"status":true,"rating":true,"wishlist":false,"progress":false,"notes":false,"edition":false,"mods":false}}'::jsonb
    else -- custom: nada compartido por defecto
      '{"Juegos":{"status":false,"rating":false,"wishlist":false,"progress":false,"notes":false,"edition":false,"mods":false},
        "Peliculas_Series":{"status":false,"rating":false,"wishlist":false,"progress":false,"notes":false,"edition":false,"mods":false},
        "Libros":{"status":false,"rating":false,"wishlist":false,"progress":false,"notes":false,"edition":false,"mods":false},
        "Mangas":{"status":false,"rating":false,"wishlist":false,"progress":false,"notes":false,"edition":false,"mods":false},
        "Coleccionables":{"status":false,"rating":false,"wishlist":false,"progress":false,"notes":false,"edition":false,"mods":false}}'::jsonb
  end;
$$;

commit;
