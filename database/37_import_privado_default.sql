-- 37_import_privado_default.sql
-- bulk_import_library_items: el alta por importacion nace COMPARTIDA.
-- Antes (mig 22) el COALESCE hacia true -> toda fila importada nacia
-- is_private=true, inconsistente con catalog-add/manual (default
-- compartido) y con la matriz de visibilidad: la pareja no veia el item
-- salvo que lo registrara ella. Ahora el default es false; si el payload
-- trae is_private explicito se respeta, y en UPDATE una clave ausente
-- sigue sin tocar la columna (comportamiento de mig 22 intacto).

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
      -- nueva nace compartida (false) — igual que catalog-add/manual.
      -- En UPDATE una clave ausente sigue sin tocar la columna.
      v_has_private := v_item ? 'is_private';
      v_is_private  := COALESCE((v_item->>'is_private')::BOOLEAN, false);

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

GRANT EXECUTE ON FUNCTION public.bulk_import_library_items(UUID, JSONB) TO authenticated;
