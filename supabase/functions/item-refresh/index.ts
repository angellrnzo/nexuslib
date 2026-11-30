import { obtenerMetadataDetallada, obtenerMetadataParIdiomas, flatMetaToRow, Category } from '../_shared/providers.ts';
import { json, options, requireUser, rateLimit } from '../_shared/http.ts';

const CATEGORIES: Category[] = ['Juegos', 'Peliculas_Series', 'Libros', 'Mangas', 'Coleccionables'];

// prefijos de provider ya incrustados en external_id — no re-prefixar
const PROVIDER_PREFIX = /^(rawg|igdb|omdb|tvmaze|googlebooks|jikan|mal|isbn:|al-)/i;

// external_id viene en formato de ALMACENAMIENTO (sin prefijo OL/al-, con movie-/tv-).
// Volvemos al formato que espera cada fetcher de providers.ts.
// Coleccionables conserva el prefijo provider- (discogs-123, vendortools-juego:exp:card)
// porque obtenerMetadataColeccionable lo usa para rutear al fetcher correcto.
function toApiId(category: Category, storedId: string): string {
  const id = String(storedId || '').trim();
  if (category === 'Coleccionables') return id;
  if (PROVIDER_PREFIX.test(id)) return id;
  if (category === 'Libros' && !/^OL/i.test(id)) return 'OL' + id;
  if (category === 'Mangas') return 'al-' + id;
  return id;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return options();
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);

  const ctx = await requireUser(req);
  if (ctx instanceof Response) return ctx;
  const _rl = rateLimit(ctx.userId + ':item-refresh', 20, 60000);
  if (_rl) return _rl;
  const { admin, user } = ctx;

  try {
    const body = await req.json();
    const category = String(body.category || '') as Category;
    const id = String(body.id || '').trim();
    if (!CATEGORIES.includes(category)) return json({ success: false, msg: 'Categoría inválida.' }, 400);
    if (!id) return json({ success: false, msg: 'ID vacío.' });

    // localizar el media_item por external_id almacenado
    const { data: item } = await admin
      .from('media_items').select('id, provider, external_id, title')
      .eq('category', category).eq('external_id', id)
      .maybeSingle();
    if (!item) return json({ success: false, msg: 'Elemento no encontrado en el catálogo.' });

    const apiId = toApiId(category, item.external_id);
    const lang = body.lang === 'en' ? 'en' : 'es';
    // par de idiomas solo aplica a Juegos/Peliculas (i18n nativo); coleccionables
    // haría 2 fetches idénticos (los fetchers ignoran lang)
    const bilingual = category === 'Juegos' || category === 'Peliculas_Series';
    const pair = bilingual ? await obtenerMetadataParIdiomas(category, apiId) : null;
    const meta = pair ? (pair[lang] || pair.es || pair.en) : await obtenerMetadataDetallada(category, apiId, lang);
    if (!meta) return json({ success: false, msg: 'No se pudo obtener metadata desde la API externa.' });

    const row = flatMetaToRow(category, meta, pair);
    row.metadata.catalog_lang = lang;
    // conserva external_id almacenado (el flat puede normalizar distinto, ej. OL->sin prefijo ya aplicado)
    const update = {
      title: row.title || item.title,
      cover_url: row.cover_url,
      trailer_url: row.trailer_url,
      metadata: row.metadata,
      metadata_updated_at: new Date().toISOString(),
    };
    const u = await admin.from('media_items').update(update).eq('id', item.id);
    if (u.error) throw new Error(u.error.message);

    // devolver la fila con la MISMA shape plana v1 que getItems
    // (repararItemActual reemplaza el item de la lista con res.data)
    const { data: merged } = await user.rpc('get_item_merged', {
      p_category: category, p_external_id: item.external_id,
    });

    return json({
      success: true,
      msg: 'Metadata actualizada: ' + update.title,
      data: merged || { id: item.external_id, titulo: update.title },
    });
  } catch (e) {
    return json({ success: false, msg: (e as Error).message || 'Error al reparar elemento.' }, 500);
  }
});
