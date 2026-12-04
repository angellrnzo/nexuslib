-- 39_import_casts.sql
-- bulk_import_library_items: casts robustos para celdas vacias/no numericas
-- y estados en espanol (round-trip de exports NexusLib).
--
-- Bugs corregidos (audit):
--   * rating: '(v_item->>''rating'')::NUMERIC' rompia con celda vacia
--     (''::numeric -> invalid input syntax) y con decimales '4,5'. Ahora
--     NULLIF + coma->punto + EXCEPTION -> NULL (item ya no cae entero).
--   * is_private: ''::BOOLEAN lanzaba error; ahora mapa explicito
--     true/1/si/sí/yes -> true, false/0/no -> false, resto -> false
--     (default compartido de mig 37 intacto; v_has_private sigue
--     gobernando el UPDATE).
--   * status: solo aceptaba backlog|in_progress|completed; ahora mapea
--     etiquetas ES/EN del frontend ('Completado', 'En proceso',
--     'No jugado', 'Pendiente', etc.) al enum track_status. Valores
--     realmente desconocidos siguen rechazandose.
--   * value: mismo tratamiento de coma decimal que rating.
--   * revoke public/anon por higiene (convencion del resto de RPCs).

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
  v_status_raw TEXT;
  v_rating NUMERIC;
  v_rating_raw TEXT;
  v_progress INT;
  v_progress_raw TEXT;
  v_notes TEXT;
  v_is_private BOOLEAN;
  v_has_private BOOLEAN;
  v_ownership TEXT;
  v_condition TEXT;
  v_value NUMERIC;
  v_value_raw TEXT;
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

      -- status: normalizar etiquetas ES/EN del frontend al enum
      v_status_raw := NULLIF(TRIM(v_item->>'status'), '');
      v_status := CASE lower(COALESCE(v_status_raw, 'backlog'))
        WHEN 'completed'      THEN 'completed'
        WHEN 'completado'     THEN 'completed'
        WHEN 'done'           THEN 'completed'
        WHEN 'terminado'      THEN 'completed'
        WHEN 'in_progress'    THEN 'in_progress'
        WHEN 'en proceso'     THEN 'in_progress'
        WHEN 'en_proceso'     THEN 'in_progress'
        WHEN 'en curso'       THEN 'in_progress'
        WHEN 'playing'        THEN 'in_progress'
        WHEN 'backlog'        THEN 'backlog'
        WHEN 'no jugado'      THEN 'backlog'
        WHEN 'not started'    THEN 'backlog'
        WHEN 'pending'        THEN 'backlog'
        WHEN 'pendiente'      THEN 'backlog'
        WHEN 'wishlist'       THEN 'backlog'
        WHEN 'deseado'        THEN 'backlog'
        ELSE lower(COALESCE(v_status_raw, 'backlog'))
      END;

      -- rating: vacio/no numerico -> NULL (no tirar la fila entera);
      -- coma decimal estilo Excel ('4,5') -> punto
      v_rating_raw := NULLIF(TRIM(v_item->>'rating'), '');
      IF v_rating_raw IS NOT NULL THEN
        BEGIN
          v_rating := REPLACE(v_rating_raw, ',', '.')::NUMERIC;
        EXCEPTION WHEN OTHERS THEN
          v_rating := NULL;
        END;
      ELSE
        v_rating := NULL;
      END IF;

      v_progress_raw := NULLIF(TRIM(v_item->>'progress'), '');
      IF v_progress_raw IS NOT NULL THEN
        BEGIN
          v_progress := REPLACE(v_progress_raw, ',', '.')::INTEGER;
        EXCEPTION WHEN OTHERS THEN
          v_progress := 0;
        END;
      ELSE
        v_progress := 0;
      END IF;
      v_notes      := NULLIF(TRIM(v_item->>'notes'), '');
      -- is_private: opt-in. Si la clave no viene en el payload, la fila
      -- nueva nace compartida (false) — igual que catalog-add/manual.
      -- En UPDATE una clave ausente sigue sin tocar la columna.
      v_has_private := v_item ? 'is_private';
      v_is_private  := CASE
        WHEN v_item->>'is_private' IS NULL THEN false
        WHEN lower(TRIM(v_item->>'is_private')) IN ('true', '1', 'si', 'sí', 'yes') THEN true
        ELSE false
      END;

      v_ownership  := NULLIF(TRIM(v_item->>'ownership_status'), '');
      v_condition  := NULLIF(TRIM(v_item->>'condition'), '');
      v_value_raw  := NULLIF(TRIM(v_item->>'value'), '');
      IF v_value_raw IS NOT NULL THEN
        BEGIN
          v_value := REPLACE(v_value_raw, ',', '.')::NUMERIC;
        EXCEPTION WHEN OTHERS THEN
          v_value := NULL;
        END;
      ELSE
        v_value := NULL;
      END IF;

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

REVOKE ALL ON FUNCTION public.bulk_import_library_items(UUID, JSONB) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bulk_import_library_items(UUID, JSONB) TO authenticated;
