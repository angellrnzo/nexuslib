import { json, options, requireUser, rateLimit } from '../_shared/http.ts';

// Coleccionables: Rebrickable (lego) + BoardGameGeek (juegos de mesa)
// Requiere secrets: REBRICKABLE_API_KEY (opcional), BGG no requiere key para search

const REBRICKABLE_KEY = (Deno.env.get('REBRICKABLE_API_KEY') || '').trim();

async function buscarRebrickable(query: string, lang: string): Promise<any[]> {
  if (!REBRICKABLE_KEY) return [];
  const url = `https://rebrickable.com/api/v3/lego/sets/?search=${encodeURIComponent(query)}&page_size=20`;
  const res = await fetch(url, {
    headers: { 'Authorization': `key ${REBRICKABLE_KEY}` }
  });
  if (!res.ok) return [];
  const data = await res.json();
  return (data.results || []).map((r: any) => ({
    provider: 'rebrickable',
    external_id: String(r.set_num),
    title: r.name,
    cover_url: r.set_img_url,
    subtype: 'lego',
    year: r.year,
    pieces: r.num_parts,
    theme: r.theme_name
  }));
}

async function buscarBGG(query: string, lang: string): Promise<any[]> {
  const url = `https://boardgamegeek.com/xmlapi2/search?query=${encodeURIComponent(query)}&type=boardgame,video,rpgitem,boardgameaccessory`;
  const res = await fetch(url, {
    headers: { 'Accept': 'application/json' }
  });
  if (!res.ok) return [];
  const data = await res.json();
  return (data.items || []).slice(0, 20).map((r: any) => ({
    provider: 'boardgamegeek',
    external_id: String(r.id),
    title: r.name?.value || r.name || '',
    cover_url: null, // BGG no da cover en search, se obtiene en detail
    subtype: 'juego_mesa',
    year: r.yearpublished?.value
  }));
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return options();
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);

  const ctx = await requireUser(req);
  if (ctx instanceof Response) return ctx;
  const _rl = rateLimit(ctx.userId + ':collectibles-search', 30, 60000);
  if (_rl) return _rl;

  try {
    const body = await req.json();
    const query = String(body.query || '').slice(0, 200);
    const lang = body.lang === 'en' ? 'en' : 'es';
    const subtype = String(body.subtype || '');

    if (!query) return json({ error: 'query requerido' }, 400);

    let results: any[] = [];

    // Si no hay API keys, retornar vacío (frontend usará fallback manual)
    if (!REBRICKABLE_KEY) {
      return json({ results: [], message: 'APIs no configuradas. Usa fallback manual.' });
    }

    // Buscar según subtype o ambos
    if (subtype === 'lego' || !subtype) {
      results.push(...await buscarRebrickable(query, lang));
    }
    if (subtype === 'juego_mesa' || subtype === 'boardgame' || !subtype) {
      results.push(...await buscarBGG(query, lang));
    }

    return json({ results });
  } catch (e) {
    return json({ error: (e as Error).message || 'error en búsqueda' }, 500);
  }
});
