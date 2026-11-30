import { json, options, requireUser, rateLimit, errMsg } from '../_shared/http.ts';

// Coleccionables: Rebrickable (lego) + BoardGameGeek (juegos de mesa)
// Requiere secrets: REBRICKABLE_API_KEY, BGG_TOKEN (Bearer de app
// registrada en boardgamegeek.com/applications — sin credenciales
// el proveedor devuelve [])

const REBRICKABLE_KEY = (Deno.env.get('REBRICKABLE_API_KEY') || '').trim();
const BGG_TOKEN = (Deno.env.get('BGG_TOKEN') || '').trim();
const COMICVINE_KEY = (Deno.env.get('COMICVINE_API_KEY') || '').trim();
const VT_KEY = (Deno.env.get('VENDOR_TOOLS_KEY') || '').trim();
const VT_SECRET = (Deno.env.get('VENDOR_TOOLS_SECRET') || '').trim();
const DISCOGS_KEY = (Deno.env.get('DISCOGS_CONSUMER_KEY') || '').trim();
const DISCOGS_SECRET = (Deno.env.get('DISCOGS_CONSUMER_SECRET') || '').trim();

async function buscarRebrickable(query: string, lang: string): Promise<any[]> {
  if (!REBRICKABLE_KEY) return [];
  const url = `https://rebrickable.com/api/v3/lego/sets/?search=${encodeURIComponent(query)}&page_size=20`;
  const res = await fetch(url, {
    headers: { 'Authorization': `key ${REBRICKABLE_KEY}` }, signal: AbortSignal.timeout(8000)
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
  if (!BGG_TOKEN) return [];
  const url = `https://boardgamegeek.com/xmlapi2/search?query=${encodeURIComponent(query)}&type=boardgame,videogame,rpgitem,boardgameaccessory,boardgameexpansion`;
  const res = await fetch(url, {
    headers: { 'Accept': 'application/xml', 'Authorization': `Bearer ${BGG_TOKEN}` }, signal: AbortSignal.timeout(8000)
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
      provider: 'bgg', // canónico: providers.ts detalle acepta bgg|boardgamegeek y emite 'bgg-'
      external_id: attr('id'),
      title: nameObj ? nameObj[1] : val('name'),
      cover_url: (val('thumbnail') || '').replace('http://', 'https://') || null,
      subtype: 'juego_mesa',
      year: yearObj ? yearObj[1] : val('yearpublished')
    });
  }
  return items;
}

// The Board Game DB — juegos de mesa (JSON, sin key; 60 req/min anon,
// 250/semana — provisional mientras BGG_TOKEN no este configurado)
const BGDB_BASE = 'https://api.theboardgamedb.com';
async function buscarBGDB(query: string): Promise<any[]> {
  const res = await fetch(`${BGDB_BASE}/v1/search?q=${encodeURIComponent(query)}&limit=20`, {
    headers: { 'Accept': 'application/json', 'User-Agent': 'NexusLib/1.0 (https://github.com/angellrnzo/nexuslib)' },
    signal: AbortSignal.timeout(8000)
  });
  if (!res.ok) return [];
  const data = await res.json();
  return (data.data || []).map((g: any) => ({
    provider: 'bgdb',
    external_id: String(g.slug || g.id),
    title: g.name,
    cover_url: g.image ? BGDB_BASE + g.image : null,
    subtype: 'juego_mesa',
    year: g.yearPublished,
    pieces: undefined,
    theme: g.kind && g.kind !== 'game' ? g.kind : undefined
  }));
}

// Scryfall — Magic: The Gathering (sin key, API publica)
async function buscarScryfall(query: string): Promise<any[]> {
  const url = `https://api.scryfall.com/cards/search?q=${encodeURIComponent(query)}&unique=prints`;
  const res = await fetch(url, { headers: { 'Accept': 'application/json' }, signal: AbortSignal.timeout(8000) });
  if (!res.ok) return [];
  const data = await res.json();
  return (data.data || []).slice(0, 20).map((c: any) => ({
    provider: 'scryfall',
    external_id: String(c.id),
    title: c.name,
    cover_url: c.image_uris?.normal || null,
    subtype: 'tcg',
    year: c.released_at ? Number(String(c.released_at).slice(0, 4)) : undefined,
    pieces: undefined,
    theme: c.set_name || c.set
  }));
}

// Pokemon TCG API — cartas pokemon (sin key; exige UA descriptivo, 403 sin el)
async function buscarPokemonTCG(query: string): Promise<any[]> {
  const url = `https://api.pokemontcg.io/v2/cards?q=name:*${encodeURIComponent(query)}*&pageSize=20`;
  const res = await fetch(url, {
    headers: { 'Accept': 'application/json', 'User-Agent': 'NexusLib/1.0 (https://github.com/angellrnzo/nexuslib)' }, signal: AbortSignal.timeout(8000)
  });
  if (!res.ok) return [];
  const data = await res.json();
  return (data.data || []).map((c: any) => ({
    provider: 'pokemontcg',
    external_id: String(c.id),
    title: c.name,
    cover_url: c.images?.large || c.images?.small || null,
    subtype: 'tcg',
    year: c.set?.releaseDate ? Number(String(c.set.releaseDate).slice(0, 4)) : undefined,
    pieces: undefined,
    theme: c.set?.name || c.setSeries
  }));
}

// Comic Vine — figuras, funko, comics (key requerida)
async function buscarComicVine(query: string): Promise<any[]> {
  if (!COMICVINE_KEY) return [];
  const url = `https://comicvine.gamespot.com/api/search/?api_key=${encodeURIComponent(COMICVINE_KEY)}&format=json&resources=volume&query=${encodeURIComponent(query)}&limit=20`;
  const res = await fetch(url, { headers: { 'Accept': 'application/json' }, signal: AbortSignal.timeout(8000) });
  if (!res.ok) return [];
  const data = await res.json();
  return (data.results || []).map((r: any) => ({
    provider: 'comicvine',
    external_id: String(r.id),
    title: r.name,
    cover_url: r.cover_image?.super_url || r.image?.super_url || null,
    subtype: 'figura',
    year: r.start_year ? Number(r.start_year) : undefined,
    pieces: undefined,
    theme: undefined
  }));
}

// Deezer — portada de album sin auth (el search de Discogs no devuelve images)
async function deezerCover(query: string): Promise<string | null> {
  try {
    const res = await fetch(`https://api.deezer.com/search/album?q=${encodeURIComponent(query)}`, {
      signal: AbortSignal.timeout(5000)
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data.data?.[0]?.cover_xl || data.data?.[0]?.cover_big || null;
  } catch { return null; }
}

// Discogs — vinilos, memorabilia musical (OAuth 1.0a PLAINTEXT)
async function buscarDiscogs(query: string): Promise<any[]> {
  if (!DISCOGS_KEY || !DISCOGS_SECRET) return [];
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const nonce = crypto.randomUUID();
  const url = `https://api.discogs.com/database/search?q=${encodeURIComponent(query)}&type=release&per_page=20`;
  const params = {
    oauth_consumer_key: DISCOGS_KEY,
    oauth_nonce: nonce,
    oauth_signature_method: 'PLAINTEXT',
    oauth_signature: `${DISCOGS_SECRET}&`,
    oauth_timestamp: timestamp,
    oauth_version: '1.0'
  };
  const authHeader = Object.entries(params)
    .map(([k, v]) => `${k}="${encodeURIComponent(v)}"`)
    .join(', ');
  const res = await fetch(url, {
    headers: { 'Authorization': `OAuth ${authHeader}`, 'Accept': 'application/json', 'User-Agent': 'NexusLib/1.0' },
    signal: AbortSignal.timeout(8000)
  });
  if (!res.ok) return [];
  const data = await res.json();
  const items = (data.results || []).map((r: any) => ({
    provider: 'discogs',
    external_id: String(r.id),
    title: r.title,
    cover_url: r.cover_image || null,
    subtype: 'vinilo',
    year: r.year ? Number(r.year) : undefined,
    pieces: undefined,
    theme: (r.format || [])[0] || undefined
  }));
  // Discogs search no devuelve portadas: enriquecer top 8 via Deezer
  // ('Artista - Album' -> 'Artista Album'). Si falla queda sin cover.
  await Promise.all(items.slice(0, 8).map(async (it: any) => {
    const q = String(it.title || '').replace(/\s+-\s+/g, ' ');
    it.cover_url = await deezerCover(q);
  }));
  return items;
}

// Vendor Tools — Funko Pop, Pokémon TCG, LEGO, Comics (key + secret)
async function buscarVendorTools(game: string, query: string, subtype: string): Promise<any[]> {
  if (!VT_KEY || !VT_SECRET) return [];
  const url = `https://api.vendortools.net/v1/${game}/cards?name=${encodeURIComponent(query)}`;
  const res = await fetch(url, {
    headers: { 'X-Vendor-Tools-Key': VT_KEY, 'X-Vendor-Tools-Secret': VT_SECRET, 'Accept': 'application/json' },
    signal: AbortSignal.timeout(8000)
  });
  if (!res.ok) return [];
  const data = await res.json();
  return (data.data?.items || []).slice(0, 20).map((c: any) => ({
    provider: 'vendortools',
    // external_id: 'game:expansionSlug:cardSlug' — el detalle VT exige
    // /{game}/expansions/{exp}/cards/{card}; sin expansion slug se usa el id
    external_id: `${game}:${c.expansion?.slug || c.expansionId || '_'}:${c.slug || c.id}`,
    title: c.name,
    cover_url: c.imageUrl || null,
    subtype,
    year: c.expansion?.releaseDate ? Number(String(c.expansion.releaseDate).slice(0, 4)) : undefined,
    pieces: c.attributes?.pieces ? Number(c.attributes.pieces) : undefined,
    theme: c.expansion?.name || c.attributes?.genre || undefined,
    // metadata completa para catalog-add
    meta: {
      slug: c.slug,
      collectorNumber: c.collectorNumber,
      rarity: c.rarity,
      attributes: c.attributes,
      expansion: c.expansion
    }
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

    // Degradacion por proveedor: cada API aporta lo que pueda; si ninguna
    // esta configurada se devuelve vacio (frontend usara fallback manual)
    const want = (s: string) => !subtype || subtype === s;

    if (want('lego')) {
      results.push(...await buscarRebrickable(query, lang));
      results.push(...await buscarVendorTools('lego', query, 'lego'));
    }
    if (want('juego_mesa') || want('boardgame')) {
      results.push(...await buscarBGG(query, lang));
      // bgdb solo como fallback: con BGG_TOKEN activo es redundante y
      // duplicaba resultados (mismo juego con provider distinto)
      if (!BGG_TOKEN) results.push(...await buscarBGDB(query));
    }
    if (want('tcg') || want('magic')) {
      results.push(...await buscarScryfall(query));
      results.push(...await buscarVendorTools('pokemon', query, 'tcg'));
    }
    if (want('tcg') || want('pokemon')) results.push(...await buscarPokemonTCG(query));
    if (want('figura') || want('funko')) {
      results.push(...await buscarComicVine(query));
      results.push(...await buscarVendorTools('funko-pop', query, 'funko'));
    }
    if (want('figura') || want('comic')) results.push(...await buscarVendorTools('comic-books', query, 'figura'));
    if (want('vinilo')) results.push(...await buscarDiscogs(query));

    return json({ results });
  } catch (e) {
    return json({ error: errMsg(e, 'error en búsqueda') }, 500);
  }
});
