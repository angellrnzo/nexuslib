import { obtenerMetadataParIdiomas, obtenerMetadataDetallada, flatMetaToRow, Category } from '../_shared/providers.ts';
import { json, options } from '../_shared/http.ts';
import { createClient } from 'jsr:@supabase/supabase-js@2';

// catalog-ttl-refresh — la invoca pg_cron via pg_net (header x-cron-secret).
// Refresca metadata de media_items cuyo metadata_updated_at sea más viejo
// que TTL_DAYS (default 30) o NULL. Batch chico para respetar cuotas de
// las APIs externas en free tier.

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const CRON_SECRET = Deno.env.get('CRON_SECRET') || '';
const TTL_DAYS = Number(Deno.env.get('TTL_DAYS') || 30);
const BATCH = Number(Deno.env.get('TTL_BATCH') || 20);

const CATEGORIES: Category[] = ['Juegos', 'Peliculas_Series', 'Libros', 'Mangas', 'Coleccionables'];

// prefijos de provider ya incrustados en external_id — no re-prefixar
const PROVIDER_PREFIX = /^(rawg|igdb|omdb|tvmaze|googlebooks|jikan|mal|isbn:|al-)/i;

// mismo mapeo que item-refresh: external_id almacenado -> id de API
function toApiId(category: Category, storedId: string): string {
  const id = String(storedId || '').trim();
  if (PROVIDER_PREFIX.test(id)) return id;
  if (category === 'Libros' && !/^OL/i.test(id)) return 'OL' + id;
  if (category === 'Mangas') return 'al-' + id;
  return id;
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return options();
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);
  if (!CRON_SECRET) return json({ error: 'cron no configurado' }, 503);
  if (req.headers.get('x-cron-secret') !== CRON_SECRET) {
    return json({ error: 'unauthorized' }, 401);
  }

  const admin = createClient(SUPABASE_URL, SERVICE_KEY);
  const cutoff = new Date(Date.now() - TTL_DAYS * 86400000).toISOString();

  const { data: items, error } = await admin
    .from('media_items')
    .select('id, category, provider, external_id, title')
    .neq('provider', 'manual')
    .or(`metadata_updated_at.is.null,metadata_updated_at.lt.${cutoff}`)
    .order('metadata_updated_at', { ascending: true, nullsFirst: true })
    .limit(BATCH);
  if (error) return json({ error: error.message }, 500);
  if (!items || items.length === 0) return json({ ok: true, checked: 0, updated: 0 });

  let updated = 0;
  const errors: string[] = [];

  for (const it of items) {
    const category = it.category as Category;
    if (!CATEGORIES.includes(category)) continue;
    try {
      const apiId = toApiId(category, it.external_id);
      // par de idiomas solo para Juegos/Peliculas; coleccionables haría
      // 2 fetches idénticos (sus fetchers ignoran lang)
      const bilingual = category === 'Juegos' || category === 'Peliculas_Series';
      const pair = bilingual ? await obtenerMetadataParIdiomas(category, apiId) : null;
      const meta = pair
        ? (pair.es || pair.en)
        : await obtenerMetadataDetallada(category, apiId, 'es');
      if (!meta) { errors.push(`${it.external_id}: sin metadata`); continue; }

      const row = flatMetaToRow(category, meta, pair);
      const u = await admin.from('media_items').update({
        title: row.title || it.title,
        cover_url: row.cover_url,
        trailer_url: row.trailer_url,
        metadata: row.metadata,
        metadata_updated_at: new Date().toISOString(),
      }).eq('id', it.id);
      if (u.error) throw new Error(u.error.message);
      updated++;
    } catch (e) {
      errors.push(`${it.external_id}: ${(e as Error).message}`);
    }
    await sleep(300); // cortesía con las APIs externas
  }

  return json({ ok: true, checked: items.length, updated, errors: errors.slice(0, 10) });
});
