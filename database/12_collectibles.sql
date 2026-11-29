-- ============================================================
-- Phase 9 — Coleccionables (lego, figuras, funko, etc.)
-- ============================================================
-- Agrega categoría 'Coleccionables' a media_items, campos de ownership
-- a user_media_tracking, y actualiza visibility matrix.

-- 1. Agregar 'Coleccionables' al check de category en media_items
ALTER TABLE public.media_items
  DROP CONSTRAINT IF EXISTS media_items_category_check;

ALTER TABLE public.media_items
  ADD CONSTRAINT media_items_category_check
  CHECK (category IN ('Juegos', 'Peliculas_Series', 'Libros', 'Mangas', 'Coleccionables'));

-- 2. Agregar campos de ownership a user_media_tracking
ALTER TABLE public.user_media_tracking
  ADD COLUMN IF NOT EXISTS ownership_status TEXT
    CHECK (ownership_status IN ('tengo', 'quiero', 'vendido')),
  ADD COLUMN IF NOT EXISTS condition TEXT,
  ADD COLUMN IF NOT EXISTS value NUMERIC(10,2);

-- 3. Actualizar default_visibility para incluir Coleccionables
CREATE OR REPLACE FUNCTION public.default_visibility(p_link_type public.link_type)
RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p_link_type
    WHEN 'pareja' THEN
      '{"Juegos":{"status":true,"rating":true,"wishlist":true,"progress":true,"notes":false,"mods":false,"edition":false},
        "Peliculas_Series":{"status":true,"rating":true,"wishlist":true,"progress":true,"notes":false,"mods":false,"edition":false},
        "Libros":{"status":true,"rating":true,"wishlist":true,"progress":true,"notes":false,"mods":false,"edition":false},
        "Mangas":{"status":true,"rating":true,"wishlist":true,"progress":true,"notes":false,"mods":false,"edition":false},
        "Coleccionables":{"status":true,"rating":true,"wishlist":true,"progress":true,"notes":false,"mods":false,"edition":false}}'::jsonb
    ELSE
      '{"Juegos":{"status":true,"rating":false,"wishlist":false,"progress":false,"notes":false,"mods":false,"edition":false},
        "Peliculas_Series":{"status":true,"rating":false,"wishlist":false,"progress":false,"notes":false,"mods":false,"edition":false},
        "Libros":{"status":true,"rating":false,"wishlist":false,"progress":false,"notes":false,"mods":false,"edition":false},
        "Mangas":{"status":true,"rating":false,"wishlist":false,"progress":false,"notes":false,"mods":false,"edition":false},
        "Coleccionables":{"status":true,"rating":false,"wishlist":false,"progress":false,"notes":false,"mods":false,"edition":false}}'::jsonb
  END;
$$;

-- 4. Actualizar get_items_merged para soportar Coleccionables
-- (la función ya itera por categoría, solo necesita que la categoría exista)

-- 5. Índices para ownership
CREATE INDEX IF NOT EXISTS umt_ownership_idx ON public.user_media_tracking (profile_id, ownership_status)
  WHERE ownership_status IS NOT NULL;

COMMENT ON COLUMN public.user_media_tracking.ownership_status IS 'Estado de posesión: tengo/quiero/vendido (coleccionables)';
COMMENT ON COLUMN public.user_media_tracking.condition IS 'Condición del coleccionable (nuevo, usado, etc.)';
COMMENT ON COLUMN public.user_media_tracking.value IS 'Valor estimado del coleccionable';
