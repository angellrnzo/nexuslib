import { json, options, requireUser, rateLimit } from '../_shared/http.ts';

// Coleccionables: Rebrickable (lego) + BoardGameGeek (juegos de mesa)
// Requiere secrets: REBRICKABLE_API_KEY (opcional), BGG_TOKEN+BGG_USERNAME
// (BGG xmlapi2 exige auth desde 2024 — sin credenciales devuelve [])

const REBRICKABLE_KEY = (Deno.env.get('REBRICKABLE_API_KEY') || '').trim();
const BGG_TOKEN = (Deno.env.get('BGG_TOKEN') || '').trim();
const BGG_USERNAME = (Deno.env.get('BGG_USERNAME') || '').trim();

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
  if (!BGG_TOKEN || !BGG_USERNAME) return [];
  const url = `https://boardgamegeek.com/xmlapi2/search?query=${encodeURIComponent(query)}&type=boardgame,video,rpgitem,boardgameaccessory&token=${encodeURIComponent(BGG_TOKEN)}&username=${encodeURIComponent(BGG_USERNAME)}`;
  const res = await fetch(url, {
    headers: { 'Accept': 'application/xml' }
  });
  if (!res.ok) return [];
  // xmlapi2 devuelve XML (no hay JSON oficial): extraccion minima de <item>
  const xml = await res.text();
  const items: any[] = [];
  const itemRe = /<item\b([^>]*)>([\s\S]*?)<\/item>/g;
  let m: RegExpExecArray | null;
  while ((m = itemRe.exec(xml)) && items.length < 20) {
    const attrs = m[1], body = m[2];
    const attr = (name: string) => {
      const t = attrs.match(new RegExp('\\b' + name + '="([^"]*)"'));
      return t ? t[1] : '';
    };
    const val = (tag: string) => {
      const t = body.match(new RegExp('<' + tag + '\\b[^>]*>([^<]*)</' + tag + '>'));
      return t ? t[1].trim() : '';
    };
    const nameObj = body.match(/<name[^>]*value="([^"]*)"/);
    const yearObj = body.match(/<yearpublished[^>]*value="([^"]*)"/);
    items.push({
      provider: 'boardgamegeek',
      external_id: attr('id'),
      title: nameObj ? nameObj[1] : val('name'),
      cover_url: null, // BGG no da cover en search, se obtiene en detail
      subtype: 'juego_mesa',
      year: yearObj ? yearObj[1] : val('yearpublished')
    });
  }
  return items;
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

    // Degradacion por proveedor: cada API aporta lo que pueda; si ninguna
    // esta configurada se devuelve vacio (frontend usara fallback manual)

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
