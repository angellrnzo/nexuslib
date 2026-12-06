// Port de los fetchers de WebAPP.gs a Deno/Edge Functions.
// Misma lógica: búsqueda por categoría + metadata detallada por provider.
// Secrets: STEAMGRIDDB_API_KEY, TMDB_API_KEY (Deno.env)

export type Category = 'Juegos' | 'Peliculas_Series' | 'Libros' | 'Mangas' | 'Coleccionables';

export interface SearchResult {
  id: string;
  titulo: string;
  subtitulo: string;
  portada: string;
}

export interface FlatMeta {
  [key: string]: unknown;
  id: string;
  titulo: string;
}

const STEAMGRIDDB_API_KEY = (Deno.env.get('STEAMGRIDDB_API_KEY') || '').trim();
const TMDB_API_KEY = (Deno.env.get('TMDB_API_KEY') || '').trim();
const ITAD_API_KEY = (Deno.env.get('ITAD_API_KEY') || '').trim();

// IsThereAnyDeal: minimo historico de precio para juegos Steam.
// shop id 61 = Steam; el id externo es 'app/{appid}'. Devuelve
// {itadId, low:{price,regular,cut,timestamp,shop}} o null.
async function itadLowForApp(appId: string): Promise<{
  itadId?: string;
  low?: { price: string; regular: string; cut: number; date: string; shop: string; amount?: number };
  history?: [string, number][];
} | null> {
  if (!ITAD_API_KEY) return null;
  try {
    const shopId = 'app/' + appId;
    const lk = await fetch(
      'https://api.isthereanydeal.com/lookup/id/shop/61/v1',
      {
        method: 'POST',
        headers: { 'ITAD-API-Key': ITAD_API_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify([shopId]),
        signal: AbortSignal.timeout(8000),
      }
    );
    if (!lk.ok) return null;
    const lkJson: any = await lk.json();
    const itadId = lkJson && lkJson[shopId];
    if (!itadId) return null;

    const hl = await fetch(
      'https://api.isthereanydeal.com/games/historylow/v1?country=US',
      {
        method: 'POST',
        headers: { 'ITAD-API-Key': ITAD_API_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify([itadId]),
        signal: AbortSignal.timeout(8000),
      }
    );
    if (!hl.ok) return { itadId };
    const hlJson: any = await hl.json();
    const low = Array.isArray(hlJson) && hlJson[0] && hlJson[0].low ? hlJson[0].low : null;

    // historial de precios Steam (ultimos ~12 meses) para sparkline —
    // la API solo devuelve cambios de precio; se guarda [fecha, amount]
    let history: [string, number][] | undefined;
    try {
      // ITAD rechaza milisegundos en 'since' — formato YYYY-MM-DDTHH:MM:SSZ
      const since = new Date(Date.now() - 365 * 86400000).toISOString().slice(0, 19) + 'Z';
      const hh = await fetch(
        'https://api.isthereanydeal.com/games/history/v2?id=' + encodeURIComponent(itadId) +
        '&country=US&shops=61&since=' + encodeURIComponent(since),
        { headers: { 'ITAD-API-Key': ITAD_API_KEY }, signal: AbortSignal.timeout(8000) }
      );
      if (hh.ok) {
        const arr: any = await hh.json();
        if (Array.isArray(arr)) {
          history = arr
            .map((x: any) => [String(x && x.timestamp || '').slice(0, 10), Number(x && x.deal && x.deal.price && x.deal.price.amount)] as [string, number])
            .filter((p: [string, number]) => p[0] && isFinite(p[1]))
            .slice(0, 120)
            .reverse(); // la API devuelve mas reciente primero -> cronologico
        }
      }
    } catch { /* historial opcional */ }

    if (!low || !low.price) return history && history.length ? { itadId, history } : { itadId };
    const fmt = (p: any) => p && p.amount != null
      ? p.currency + ' ' + Number(p.amount).toFixed(2) : '';
    return {
      itadId,
      low: {
        price: fmt(low.price),
        regular: fmt(low.regular),
        cut: Number(low.cut) || 0,
        date: String(low.timestamp || '').slice(0, 10),
        shop: low.shop && low.shop.name ? String(low.shop.name) : '',
        amount: Number(low.price && low.price.amount) || undefined,
      },
      history,
    };
  } catch {
    return null;
  }
}

// OpenLibrary pide UA identificado (app + email) para rate limit 3x (3 req/s).
const OL_UA = 'NexusLib/1.0 (angellrnzo@gmail.com; https://github.com/angellrnzo/nexuslib)';

export type Lang = 'es' | 'en';
const steamL = (l: Lang) => l === 'en' ? 'english' : 'spanish';
const tmdbL = (l: Lang) => l === 'en' ? 'en-US' : 'es-ES';
const acceptL = (l: Lang) => l === 'en' ? 'en-US,en;q=0.9' : 'es-ES,es;q=0.9,en;q=0.8';
const UI: Record<string, Record<Lang, string>> = {
  autor: { es: 'Autor por definir', en: 'Author TBD' },
  sintitulo: { es: 'Sin título', en: 'Untitled' },
  serie: { es: 'Serie', en: 'TV Series' },
  pelicula: { es: 'Película', en: 'Movie' },
  caps: { es: 'caps', en: 'chs' },
  encurso: { es: 'En curso', en: 'Ongoing' },
  manga: { es: 'Manga', en: 'Manga' },
  catalogo: { es: 'Catálogo general', en: 'General catalog' },
  gratis: { es: 'Gratis', en: 'Free' },
  ninguno: { es: 'Ninguno', en: 'None' },
  temp: { es: 'temp.', en: 'seasons' },
  eps: { es: 'eps.', en: 'eps' },
  min: { es: 'min', en: 'min' },
};
const ui = (k: string, l: Lang) => (UI[k] && (UI[k][l] || UI[k].es)) || k;

// Campos de metadata que los providers localizan por idioma.
// Se duplican en metadata.i18n.{es,en} para que cada cliente elija el suyo.
const I18N_KEYS: Record<Category, string[]> = {
  Juegos: ['description', 'genres', 'modes', 'tags', 'price'],
  Peliculas_Series: ['description', 'genres', 'platforms', 'seasons_episodes'],
  Libros: [],   // OpenLibrary no localiza
  Mangas: [],   // AniList no localiza description por idioma
  Coleccionables: ['description'],
};

// Fetch en ambos idiomas (Steam/TMDB). null para providers sin localización
// o si ambas llamadas fallan. El caller usa pair[lang] como meta primaria.
export async function obtenerMetadataParIdiomas(
  category: Category, id: string,
): Promise<{ es?: FlatMeta; en?: FlatMeta } | null> {
  if (category === 'Libros' || category === 'Mangas') return null;
  const [es, en] = await Promise.all([
    obtenerMetadataDetallada(category, id, 'es'),
    obtenerMetadataDetallada(category, id, 'en'),
  ]);
  if (!es && !en) return null;
  return { es: es || undefined, en: en || undefined };
}

// fetch con timeout: una API externa colgada no debe tumbar la Edge Function.
// Si el caller ya pasa init.signal se respeta.
function fetchTO(url: string, init?: RequestInit): Promise<Response> {
  return fetch(url, { ...init, signal: init?.signal ?? AbortSignal.timeout(15000) });
}

async function getJson(url: string, init?: RequestInit): Promise<any> {
  try {
    const res = await fetchTO(url, init);
    if (!res.ok) return null;
    try { return await res.json(); } catch { return null; }
  } catch { return null; }
}

export function decodificarHtml(texto: unknown): string {
  return String(texto ?? '')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/<[^>]*>?/gm, '')
    .trim();
}

function isoDate(tsSeconds: number): string {
  const d = new Date(tsSeconds * 1000);
  return isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
}

// ---------------------------------------------------------------------------
// Búsquedas (shape v1: {id, titulo, subtitulo, portada})
// ---------------------------------------------------------------------------

async function buscarSteam(query: string, lang: Lang = 'es'): Promise<SearchResult[]> {
  if (/^\d+$/.test(query)) {
    const item = await obtenerMetadataSteam(query, lang);
    if (!item) return [];
    return [{
      id: String(item.id), titulo: String(item.titulo),
      subtitulo: String(item.creador || ''), portada: String(item.portada || ''),
    }];
  }

  const resultados: SearchResult[] = [];
  const vistos: Record<string, boolean> = {};

  const json: any = await getJson(
    'https://store.steampowered.com/api/storesearch/?term=' +
    encodeURIComponent(query) + '&l=' + steamL(lang) + '&cc=US'
  );
  if (json && Array.isArray(json.items)) {
    for (const it of json.items.slice(0, 8)) {
      const idStr = String(it.id);
      if (!vistos[idStr]) {
        vistos[idStr] = true;
        resultados.push({
          id: idStr, titulo: it.name,
          subtitulo: 'Steam AppID: ' + idStr,
          portada: it.tiny_image || ('https://cdn.cloudflare.steamstatic.com/steam/apps/' + idStr + '/header.jpg'),
        });
      }
    }
  }

  if (resultados.length < 8) {
    const lista: any = await getJson(
      'https://steamcommunity.com/actions/SearchApps/' + encodeURIComponent(query)
    );
    for (const item of (lista || [])) {
      if (resultados.length >= 8) break;
      const idStr2 = String(item.appid);
      if (!vistos[idStr2]) {
        vistos[idStr2] = true;
        resultados.push({
          id: idStr2, titulo: item.name,
          subtitulo: 'Steam AppID: ' + idStr2 + ' • ' + ui('catalogo', lang),
          portada: item.icon || ('https://cdn.cloudflare.steamstatic.com/steam/apps/' + idStr2 + '/header.jpg'),
        });
      }
    }
  }
  return resultados;
}

async function buscarTmdb(query: string, lang: Lang = 'es'): Promise<SearchResult[]> {
  if (!TMDB_API_KEY) return [];
  const url = 'https://api.themoviedb.org/3/search/multi?api_key=' +
    encodeURIComponent(TMDB_API_KEY) +
    '&language=' + tmdbL(lang) + '&include_adult=false&query=' + encodeURIComponent(query);
  const json: any = await getJson(url);
  const results = (json && json.results) ? json.results : [];

  return results
    .filter((r: any) => r.media_type === 'movie' || r.media_type === 'tv')
    .slice(0, 8)
    .map((r: any) => {
      const esSerie = r.media_type === 'tv';
      const fecha = esSerie ? (r.first_air_date || '') : (r.release_date || '');
      const year = fecha ? fecha.substring(0, 4) : 'N/A';
      return {
        id: r.media_type + '-' + r.id,
        titulo: esSerie ? (r.name || r.original_name) : (r.title || r.original_title),
        subtitulo: (esSerie ? ui('serie', lang) : ui('pelicula', lang)) + ' • ' + year,
        portada: r.poster_path ? ('https://image.tmdb.org/t/p/w342' + r.poster_path) : '',
      };
    });
}

async function buscarLibros(query: string, lang: Lang = 'es'): Promise<SearchResult[]> {
  const q = String(query || '').trim();
  if (!q) return [];
  const url = 'https://openlibrary.org/search.json?q=' + encodeURIComponent(q) +
    '&fields=key,title,author_name,first_publish_year,cover_i,isbn&limit=8';
  const res = await fetchTO(url, { headers: { 'User-Agent': OL_UA } });
  if (!res.ok) return [];
  const json: any = await res.json();
  const docs = (json && json.docs) ? json.docs : [];

  return docs.map((d: any) => {
    const workId = String(d.key || '').replace('/works/', '');
    const autores = (Array.isArray(d.author_name) && d.author_name.length > 0)
      ? d.author_name.slice(0, 3).join(', ')
      : ui('autor', lang);
    const year = d.first_publish_year ? String(d.first_publish_year) : '';
    const portada = d.cover_i ? ('https://covers.openlibrary.org/b/id/' + d.cover_i + '-M.jpg') : '';
    return {
      id: workId, titulo: d.title || ui('sintitulo', lang),
      subtitulo: autores + (year ? ' • ' + year : ''),
      portada,
    };
  }).filter((x: SearchResult) => Boolean(x.id));
}

async function buscarMangasAniList(query: string, lang: Lang = 'es'): Promise<SearchResult[]> {
  const gql = 'query ($search: String) { Page(page: 1, perPage: 8) { media(search: $search, type: MANGA, sort: POPULARITY_DESC) { id title { romaji english native } startDate { year } chapters status coverImage { medium large } } } }';
  const res = await fetchTO('https://graphql.anilist.co', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: gql, variables: { search: query } }),
  });
  const json: any = await res.json();
  const media = (json && json.data && json.data.Page && json.data.Page.media) ? json.data.Page.media : [];

  return media.map((m: any) => {
    const titulo = m.title.english || m.title.romaji || m.title.native || 'Sin título';
    const year = (m.startDate && m.startDate.year) ? m.startDate.year : '';
    const caps = m.chapters ? (m.chapters + ' ' + ui('caps', lang)) : ui('encurso', lang);
    return {
      id: 'al-' + m.id, titulo,
      subtitulo: ui('manga', lang) + (year ? ' • ' + year : '') + ' • ' + caps,
      portada: (m.coverImage && (m.coverImage.large || m.coverImage.medium)) || '',
    };
  });
}

// ---------------------------------------------------------------------------
// Fallbacks por categoría — solo se consultan si el provider primario
// devuelve vacío. Los ids van prefijados ('rawg-123') para que
// extraerIdDirecto/obtenerMetadataDetallada los enruten al provider real
// y flatMetaToRow guarde provider+external_id nativos (dedup seguro).
// ---------------------------------------------------------------------------

const RAWG_KEY = (Deno.env.get('RAWG_API_KEY') || '').trim();
const IGDB_ID = (Deno.env.get('IGDB_CLIENT_ID') || '').trim();
const IGDB_SECRET = (Deno.env.get('IGDB_CLIENT_SECRET') || '').trim();
const OMDB_KEY = (Deno.env.get('OMDB_API_KEY') || '').trim();
const GB_KEY = (Deno.env.get('GOOGLE_BOOKS_API_KEY') || '').trim();

async function buscarRawg(query: string): Promise<SearchResult[]> {
  if (!RAWG_KEY) return [];
  const json: any = await getJson('https://api.rawg.io/api/games?key=' + encodeURIComponent(RAWG_KEY) +
    '&page_size=8&search=' + encodeURIComponent(query), { signal: AbortSignal.timeout(8000) });
  return ((json && json.results) || []).map((g: any) => ({
    id: 'rawg-' + g.id,
    titulo: g.name,
    subtitulo: ui('catalogo', 'es') + (g.released ? ' • ' + String(g.released).slice(0, 4) : ''),
    portada: g.background_image || '',
  }));
}

let igdbTok: { token: string; exp: number } | null = null;
async function igdbToken(): Promise<string | null> {
  if (igdbTok && igdbTok.exp > Date.now() + 60000) return igdbTok.token;
  if (!IGDB_ID || !IGDB_SECRET) return null;
  // Twitch exige POST form-urlencoded — GET devuelve not_found
  const res = await fetchTO('https://id.twitch.tv/oauth2/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: IGDB_ID, client_secret: IGDB_SECRET, grant_type: 'client_credentials',
    }).toString(),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return null;
  const j: any = await res.json();
  if (!j.access_token) return null;
  igdbTok = { token: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 };
  return igdbTok.token;
}

async function igdbGames(body: string): Promise<any[]> {
  const token = await igdbToken();
  if (!token) return [];
  return igdbPost('games', body, token);
}

async function buscarIgdb(query: string): Promise<SearchResult[]> {
  const rows = await igdbGames('search "' + query.replace(/"/g, '') + '"; fields name,first_release_date,cover.url; limit 8;');
  return rows.map((g: any) => ({
    id: 'igdb-' + g.id,
    titulo: g.name,
    subtitulo: 'IGDB' + (g.first_release_date ? ' • ' + new Date(g.first_release_date * 1000).getFullYear() : ''),
    portada: g.cover?.url ? 'https:' + g.cover.url.replace('t_thumb', 't_cover_big') : '',
  }));
}

// Tiempo estimado de juego via IGDB (game_time_to_beats: hastily/normally/
// completely en segundos). Se busca el juego por titulo; devuelve horas o null.
async function igdbTtbForTitle(title: string): Promise<{
  main?: number; completionist?: number;
} | null> {
  if (!IGDB_ID || !IGDB_SECRET || !title) return null;
  try {
    const token = await igdbToken();
    if (!token) return null;
    const q = String(title).replace(/"/g, '').slice(0, 120);
    const games = await igdbPost('games', 'search "' + q + '"; fields id,name,first_release_date; limit 5;', token);
    if (!games.length) return null;
    const norm = (s: string) => String(s || '').toLowerCase().normalize('NFD')
      .replace(/\p{M}/gu, '').replace(/[^a-z0-9]+/g, ' ').trim();
    const nt = norm(title);
    const ntWords = nt.split(' ').filter(Boolean).length;
    // exacto > mínima diferencia de nº de palabras (evita ediciones/DLC:
    // "Baldur's Gate 3" no debe matchear "...Deluxe Edition") > primero
    const scored = games.map((g: any, i: number) => {
      const n = norm(g.name);
      const w = n.split(' ').filter(Boolean).length;
      const exact = n === nt ? 0 : 1;
      return { g, i, score: exact * 1000 + Math.abs(w - ntWords) * 10 + i };
    }).sort((a, b) => a.score - b.score);
    const pick = scored[0].g;
    const ttb = await igdbPost('game_time_to_beats',
      'fields game_id,hastily,normally,completely; where game_id = ' + pick.id + '; limit 1;', token);
    const row = ttb[0];
    if (!row) return null;
    const h = (sec: number) => sec ? Math.round(sec / 36) / 100 : undefined;
    const main = h(Number(row.normally)), completionist = h(Number(row.completely));
    if (main === undefined && completionist === undefined) return null;
    return { main, completionist };
  } catch {
    return null;
  }
}

async function igdbPost(endpoint: string, body: string, token: string): Promise<any[]> {
  const res = await fetchTO('https://api.igdb.com/v4/' + endpoint, {
    method: 'POST',
    headers: { 'Client-ID': IGDB_ID, 'Authorization': 'Bearer ' + token, 'Content-Type': 'text/plain' },
    body,
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return [];
  try { return await res.json(); } catch { return []; }
}

async function buscarOmdb(query: string): Promise<SearchResult[]> {
  if (!OMDB_KEY) return [];
  const json: any = await getJson('https://www.omdbapi.com/?apikey=' + encodeURIComponent(OMDB_KEY) +
    '&s=' + encodeURIComponent(query), { signal: AbortSignal.timeout(8000) });
  return ((json && json.Search) || []).slice(0, 8).map((m: any) => ({
    id: 'omdb-' + m.imdbID,
    titulo: m.Title,
    subtitulo: (m.Type === 'series' ? ui('serie', 'es') : ui('pelicula', 'es')) + ' • ' + (m.Year || ''),
    portada: m.Poster && m.Poster !== 'N/A' ? m.Poster : '',
  }));
}

async function buscarTvmaze(query: string): Promise<SearchResult[]> {
  const json: any = await getJson('https://api.tvmaze.com/search/shows?q=' + encodeURIComponent(query), { signal: AbortSignal.timeout(8000) });
  return ((json || [])).slice(0, 8).map((r: any) => ({
    id: 'tvmaze-' + r.show.id,
    titulo: r.show.name,
    subtitulo: ui('serie', 'es') + (r.show.premiered ? ' • ' + String(r.show.premiered).slice(0, 4) : ''),
    portada: r.show.image?.medium || '',
  }));
}

async function buscarGoogleBooks(query: string): Promise<SearchResult[]> {
  const keyPart = GB_KEY ? '&key=' + encodeURIComponent(GB_KEY) : '';
  const json: any = await getJson('https://www.googleapis.com/books/v1/volumes?q=' +
    encodeURIComponent(query) + '&maxResults=8&printType=books' + keyPart, { signal: AbortSignal.timeout(8000) });
  return ((json && json.items) || []).map((it: any) => {
    const v = it.volumeInfo || {};
    return {
      id: 'googlebooks-' + it.id,
      titulo: v.title || ui('sintitulo', 'es'),
      subtitulo: (v.authors || []).slice(0, 2).join(', ') +
        (v.publishedDate ? ' • ' + String(v.publishedDate).slice(0, 4) : ''),
      portada: v.imageLinks?.thumbnail?.replace('http://', 'https://') || '',
    };
  }).filter((x: SearchResult) => Boolean(x.id));
}

async function buscarJikan(query: string): Promise<SearchResult[]> {
  const json: any = await getJson('https://api.jikan.moe/v4/manga?q=' + encodeURIComponent(query) + '&limit=8',
    { headers: { 'User-Agent': 'NexusLib/1.0 (https://github.com/angellrnzo/nexuslib)' } });
  return ((json && json.data) || []).map((m: any) => ({
    id: 'jikan-' + m.mal_id,
    titulo: m.title,
    subtitulo: ui('manga', 'es') + (m.type ? ' • ' + m.type : '') +
      (m.score ? ' • ★' + Number(m.score).toFixed(1) : ''),
    portada: m.images?.jpg?.image_url || '',
  }));
}

export async function buscarCatalogoExterno(category: Category, query: string, lang: Lang = 'es'): Promise<SearchResult[]> {
  const q = String(query || '').trim();
  if (!q) return [];
  if (category === 'Juegos') {
    const r = await buscarSteam(q, lang);
    if (r.length) return r;
    const g = await buscarRawg(q);
    return g.length ? g : buscarIgdb(q);
  }
  if (category === 'Peliculas_Series') {
    const r = await buscarTmdb(q, lang);
    if (r.length) return r;
    const o = await buscarOmdb(q);
    return o.length ? o : buscarTvmaze(q);
  }
  if (category === 'Libros') {
    const r = await buscarLibros(q, lang);
    return r.length ? r : buscarGoogleBooks(q);
  }
  if (category === 'Mangas') {
    const r = await buscarMangasAniList(q, lang);
    return r.length ? r : buscarJikan(q);
  }
  if (category === 'Coleccionables') return buscarColeccionables(q, lang);
  return [];
}

async function buscarColeccionables(query: string, lang: Lang): Promise<SearchResult[]> {
  // Rebrickable (lego) + BoardGameGeek (juegos de mesa)
  // REBRICKABLE_API_KEY y BGG_TOKEN (Bearer de app registrada en
  // boardgamegeek.com/applications) — sin credenciales devuelve []
  const REBRICKABLE_KEY = (Deno.env.get('REBRICKABLE_API_KEY') || '').trim();
  const BGG_TOKEN = (Deno.env.get('BGG_TOKEN') || '').trim();
  const COMICVINE_KEY = (Deno.env.get('COMICVINE_API_KEY') || '').trim();
  const DISCOGS_TOKEN = (Deno.env.get('DISCOGS_TOKEN') || '').trim();
  const VT_KEY = (Deno.env.get('VENDOR_TOOLS_KEY') || '').trim();
  const VT_SECRET = (Deno.env.get('VENDOR_TOOLS_SECRET') || '').trim();
  const results: SearchResult[] = [];

  // Rebrickable
  if (REBRICKABLE_KEY) {
    try {
      const res = await fetchTO(`https://rebrickable.com/api/v3/lego/sets/?search=${encodeURIComponent(query)}&page_size=20`, {
        headers: { 'Authorization': `key ${REBRICKABLE_KEY}` }
      });
      if (res.ok) {
        const data = await res.json();
        for (const r of (data.results || [])) {
          results.push({
            id: `rebrickable-${r.set_num}`,
            titulo: r.name,
            subtitulo: `LEGO · ${r.theme_name || ''}`,
            portada: r.set_img_url || ''
          });
        }
      }
    } catch (e) { /* ignore */ }
  }

  // BoardGameGeek (XML — extraccion minima, sin dependencia de parser)
  if (BGG_TOKEN) {
    try {
      const res = await fetchTO(`https://boardgamegeek.com/xmlapi2/search?query=${encodeURIComponent(query)}&type=boardgame,videogame,rpgitem,boardgameaccessory,boardgameexpansion`, {
        headers: { 'Accept': 'application/xml', 'Authorization': `Bearer ${BGG_TOKEN}` }
      });
      if (res.ok) {
        const xml = await res.text();
        const itemRe = /<item\b([^>]*)>([\s\S]*?)<\/item>/g;
        let m: RegExpExecArray | null;
        let n = 0;
        while ((m = itemRe.exec(xml)) && n < 20) {
          n++;
          const attrs = m[1], body = m[2];
          const nameObj = body.match(/<name[^>]*value="([^"]*)"/);
          const idObj = attrs.match(/\bid="([^"]*)"/);
          const imgObj = body.match(/<(?:image|thumbnail)\b[^>]*>([^<]+)</);
          if (nameObj && idObj) {
            results.push({
              id: `bgg-${idObj[1]}`,
              titulo: nameObj[1],
              subtitulo: `BGG · boardgame`,
              portada: imgObj ? imgObj[1].trim().replace('http://', 'https://') : ''
            });
          }
        }
      }
    } catch (e) { /* ignore */ }
  }

  // Scryfall — Magic: The Gathering (sin key)
  try {
    const res = await fetchTO(`https://api.scryfall.com/cards/search?q=${encodeURIComponent(query)}&unique=prints`, {
      headers: { 'Accept': 'application/json' }
    });
    if (res.ok) {
      const data = await res.json();
      for (const c of (data.data || []).slice(0, 20)) {
        results.push({
          id: `scryfall-${c.id}`,
          titulo: c.name,
          subtitulo: `Magic · ${c.set_name || c.set || ''}`,
          portada: c.image_uris?.normal || ''
        });
      }
    }
  } catch (e) { /* ignore */ }

  // Pokemon TCG (sin key)
  try {
    const res = await fetchTO(`https://api.pokemontcg.io/v2/cards?q=name:*${encodeURIComponent(query)}*&pageSize=20`, {
      headers: { 'Accept': 'application/json', 'User-Agent': 'NexusLib/1.0 (https://github.com/angellrnzo/nexuslib)' }
    });
    if (res.ok) {
      const data = await res.json();
      for (const c of (data.data || [])) {
        results.push({
          id: `pokemontcg-${c.id}`,
          titulo: c.name,
          subtitulo: `Pokémon TCG · ${c.set?.name || ''}`,
          portada: c.images?.large || c.images?.small || ''
        });
      }
    }
  } catch (e) { /* ignore */ }

  // Comic Vine — figuras/funko/comics (key)
  if (COMICVINE_KEY) {
    try {
      const res = await fetchTO(`https://comicvine.gamespot.com/api/search/?api_key=${encodeURIComponent(COMICVINE_KEY)}&format=json&resources=volume&query=${encodeURIComponent(query)}&limit=20`, {
        headers: { 'Accept': 'application/json' }
      });
      if (res.ok) {
        const data = await res.json();
        for (const r of (data.results || [])) {
          results.push({
            id: `comicvine-${r.id}`,
            titulo: r.name,
            subtitulo: 'Comic Vine · figura',
            portada: r.cover_image?.super_url || r.image?.super_url || ''
          });
        }
      }
    } catch (e) { /* ignore */ }
  }

  // Discogs — vinilos (OAuth 1.0a)
  const DISCOGS_KEY = (Deno.env.get('DISCOGS_CONSUMER_KEY') || '').trim();
  const DISCOGS_SECRET = (Deno.env.get('DISCOGS_CONSUMER_SECRET') || '').trim();
  if (DISCOGS_KEY && DISCOGS_SECRET) {
    try {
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

      const res = await fetchTO(url, {
        headers: { 'Authorization': `OAuth ${authHeader}`, 'Accept': 'application/json', 'User-Agent': 'NexusLib/1.0' }
      });
      if (res.ok) {
        const data = await res.json();
        for (const r of (data.results || [])) {
          results.push({
            id: `discogs-${r.id}`,
            titulo: r.title,
            subtitulo: `Discogs · ${(r.format || [])[0] || 'release'}`,
            portada: r.cover_image || ''
          });
        }
      }
    } catch (e) { /* ignore */ }
  }

  // Vendor Tools — Funko Pop (key + secret)
  if (VT_KEY && VT_SECRET) {
    try {
      const res = await fetchTO(`https://api.vendortools.net/v1/funko-pop/cards?name=${encodeURIComponent(query)}`, {
        headers: {
          'X-Vendor-Tools-Key': VT_KEY,
          'X-Vendor-Tools-Secret': VT_SECRET,
          'Accept': 'application/json'
        }
      });
      if (res.ok) {
        const data = await res.json();
        for (const c of (data.data?.items || []).slice(0, 20)) {
          results.push({
            id: `vendortools-funko-pop:${c.expansion?.slug || c.expansionId || '_'}:${c.slug || c.id}`,
            titulo: c.name,
            subtitulo: `Funko Pop · ${c.attributes?.genre || c.expansion?.name || ''}`,
            portada: c.imageUrl || ''
          });
        }
      }
    } catch (e) { /* ignore */ }

    // Vendor Tools — Pokémon TCG (alternativa a pokemontcg.io deprecated)
    try {
      const res = await fetchTO(`https://api.vendortools.net/v1/pokemon/cards?name=${encodeURIComponent(query)}`, {
        headers: {
          'X-Vendor-Tools-Key': VT_KEY,
          'X-Vendor-Tools-Secret': VT_SECRET,
          'Accept': 'application/json'
        }
      });
      if (res.ok) {
        const data = await res.json();
        for (const c of (data.data?.items || []).slice(0, 20)) {
          results.push({
            id: `vendortools-pokemon:${c.expansion?.slug || c.expansionId || '_'}:${c.slug || c.id}`,
            titulo: c.name,
            subtitulo: `Pokémon TCG · ${c.attributes?.setCode || c.expansion?.name || ''}`,
            portada: c.imageUrl || ''
          });
        }
      }
    } catch (e) { /* ignore */ }

    // Vendor Tools — LEGO (complemento a Rebrickable)
    try {
      const res = await fetchTO(`https://api.vendortools.net/v1/lego/cards?name=${encodeURIComponent(query)}`, {
        headers: {
          'X-Vendor-Tools-Key': VT_KEY,
          'X-Vendor-Tools-Secret': VT_SECRET,
          'Accept': 'application/json'
        }
      });
      if (res.ok) {
        const data = await res.json();
        for (const c of (data.data?.items || []).slice(0, 20)) {
          results.push({
            id: `vendortools-lego:${c.expansion?.slug || c.expansionId || '_'}:${c.slug || c.id}`,
            titulo: c.name,
            subtitulo: `LEGO · ${c.expansion?.name || ''}`,
            portada: c.imageUrl || ''
          });
        }
      }
    } catch (e) { /* ignore */ }

    // Vendor Tools — Comic Books (complemento a Comic Vine)
    try {
      const res = await fetchTO(`https://api.vendortools.net/v1/comic-books/cards?name=${encodeURIComponent(query)}`, {
        headers: {
          'X-Vendor-Tools-Key': VT_KEY,
          'X-Vendor-Tools-Secret': VT_SECRET,
          'Accept': 'application/json'
        }
      });
      if (res.ok) {
        const data = await res.json();
        for (const c of (data.data?.items || []).slice(0, 20)) {
          results.push({
            id: `vendortools-comic-books:${c.expansion?.slug || c.expansionId || '_'}:${c.slug || c.id}`,
            titulo: c.name,
            subtitulo: `Comic · ${c.expansion?.name || ''}`,
            portada: c.imageUrl || ''
          });
        }
      }
    } catch (e) { /* ignore */ }
  }

  return results;
}

// ---------------------------------------------------------------------------
// ID directo desde URL/ID pegado (port de extraerIdDirecto_)
// ---------------------------------------------------------------------------

export function extraerIdDirecto(category: Category, input: string): string | null {
  const val = String(input || '').trim();
  if (!val) return null;

  if (category === 'Juegos') {
    if (val.indexOf('steampowered.com/app/') !== -1) {
      const m = val.match(/\/app\/(\d+)/);
      return m ? m[1] : null;
    }
    if (/^\d+$/.test(val)) return val;
  }

  if (category === 'Peliculas_Series') {
    if (val.indexOf('themoviedb.org/') !== -1) {
      const m = val.match(/\/(movie|tv)\/(\d+)/i);
      return m ? (m[1].toLowerCase() + '-' + m[2]) : null;
    }
    if (/^(movie|tv)-\d+$/i.test(val)) return val.toLowerCase();
  }

  if (category === 'Libros') {
    if (val.indexOf('openlibrary.org/') !== -1) {
      const m = val.match(/\/(works|books)\/(OL[0-9A-Z]+)/i);
      return m ? m[2].toUpperCase() : null;
    }
    if (/^OL\d+[WM]$/i.test(val)) return val.toUpperCase();
    const isbnLimpio = val.replace(/[-\s]/g, '');
    if (/^(\d{10}|\d{13})$/.test(isbnLimpio)) return 'isbn:' + isbnLimpio;
  }

  if (category === 'Mangas') {
    if (val.indexOf('anilist.co/manga/') !== -1) {
      const m = val.match(/\/manga\/(\d+)/);
      return m ? ('al-' + m[1]) : null;
    }
    if (val.indexOf('myanimelist.net/manga/') !== -1) {
      const m = val.match(/\/manga\/(\d+)/);
      return m ? ('mal-' + m[1]) : null;
    }
    if (/^jikan-\d+$/i.test(val)) return val.toLowerCase();
    if (/^al-\d+$/i.test(val)) return val.toLowerCase();
    if (/^\d+$/.test(val)) return 'al-' + val;
  }

  // ids prefijados de providers fallback (results del search alternativo)
  if (/^(rawg|igdb)-\d+$/i.test(val)) return val.toLowerCase();
  if (/^(omdb|tvmaze)-[a-z0-9]+$/i.test(val)) return val.toLowerCase();
  if (/^googlebooks-[\w-]+$/i.test(val)) return val;

  return null;
}

// ---------------------------------------------------------------------------
// Metadata detallada por provider (shape plano v1)
// ---------------------------------------------------------------------------

export async function obtenerMetadataSteam(appId: string, lang: Lang = 'es'): Promise<FlatMeta | null> {
  const cleanId = String(appId).replace(/\D/g, '');
  if (!cleanId) return null;

  const base: FlatMeta = {
    id: cleanId,
    titulo: 'Steam App #' + cleanId,
    creador: 'N/A', editorial: 'N/A', fecha: 'N/A',
    portada: 'https://cdn.cloudflare.steamstatic.com/steam/apps/' + cleanId + '/header.jpg',
    descripcion: 'Ficha obtenida mediante respaldo.',
    generos: 'N/A', precio: 'N/A', modos: 'N/A',
    steamdeck: 'Desconocido', dlcs: 'Ninguno', tags: '', dupli: '',
    versionPatch: '-', versionEstable: 'Actual', versionBeta: '-',
    buildEstable: '-', fechaEstable: '-', beta: '-', notaParche: '-',
    trailer: '', capturas: '', puntuacion: 'N/A',
  };

  let encontradoEnTienda = false;

  try {
    const json: any = await getJson(
      'https://store.steampowered.com/api/appdetails?appids=' + cleanId + '&cc=US&l=' + steamL(lang)
    );
    const d = json && json[cleanId] && json[cleanId].success ? json[cleanId].data : null;
    if (d) {
      const genres = (d.genres || []).map((g: any) => g.description).join(', ');
      const devs = (d.developers || []).join(', ');
      const price = d.is_free ? ui('gratis', lang) : (d.price_overview ? d.price_overview.final_formatted : 'N/A');
      let trailerUrl = '';
      if (d.movies && d.movies.length > 0) {
        const mv = d.movies[0];
        trailerUrl = (mv.mp4 && (mv.mp4['480'] || mv.mp4.max)) || (mv.webm && (mv.webm['480'] || mv.webm.max)) || mv.hls_h264 || '';
      }
      base.titulo = d.name || base.titulo;
      base.creador = devs || 'N/A';
      base.editorial = (d.publishers || []).join(', ') || 'N/A';
      base.fecha = (d.release_date && d.release_date.date) ? String(d.release_date.date) : 'N/A';
      base.portada = d.header_image || base.portada;
      base.descripcion = decodificarHtml(d.short_description) || base.descripcion;
      base.generos = genres || 'N/A';
      base.precio = price;
      if (d.price_overview && d.price_overview.final != null) {
        base.precioAmount = Number(d.price_overview.final) / 100;
        base.precioCurrency = d.price_overview.currency || 'USD';
      }
      base.modos = d.categories ? d.categories.map((c: any) => c.description).join(', ') : 'N/A';
      base.dlcs = d.dlc ? (d.dlc.length + ' DLCs') : ui('ninguno', lang);
      base.trailer = trailerUrl;
      base.capturas = (d.screenshots && d.screenshots.length > 0)
        ? d.screenshots.slice(0, 6).map((s: any) => s.path_full).join(',')
        : '';
      base.puntuacion = (d.metacritic && d.metacritic.score) ? (d.metacritic.score / 10).toFixed(1) : 'N/A';
      encontradoEnTienda = true;
    }
  } catch { /* sigue con fallbacks */ }

  if (!encontradoEnTienda) {
    try {
      const res = await fetchTO('https://store.steampowered.com/app/' + cleanId + '/?l=' + steamL(lang) + '&cc=US', {
        headers: {
          'Cookie': 'birthtime=283993201; wants_mature_content=1; lastagecheckage=1-0-1979; mature_content=1',
          'Accept-Language': acceptL(lang),
        },
        redirect: 'follow',
      });
      const html = await res.text();
      if (html.indexOf('apphub_AppName') !== -1) {
        const mTitle = html.match(/<div[^>]*class="apphub_AppName"[^>]*>([\s\S]*?)<\/div>/i);
        const mDesc = html.match(/<div[^>]*class="game_description_snippet"[^>]*>([\s\S]*?)<\/div>/i);
        const mImg = html.match(/<img[^>]*class="game_header_image_full"[^>]*src="([^"]+)"/i);
        const mDate = html.match(/<div[^>]*class="date"[^>]*>([\s\S]*?)<\/div>/i);
        const mTags = html.match(/class="app_tag"[^>]*>([\s\S]*?)<\/a>/gi);

        if (mTitle && mTitle[1]) base.titulo = decodificarHtml(mTitle[1]);
        if (mDesc && mDesc[1]) base.descripcion = decodificarHtml(mDesc[1]);
        if (mImg && mImg[1]) base.portada = mImg[1].trim();
        if (mDate && mDate[1]) base.fecha = decodificarHtml(mDate[1]);

        if (mTags && mTags.length > 0) {
          const tagsLimpias = mTags.slice(0, 6).map((t: string) =>
            decodificarHtml(t.replace(/^[^>]+>/, '').replace(/<\/a>$/i, ''))
          ).filter(Boolean);
          if (tagsLimpias.length > 0) {
            base.tags = tagsLimpias.join(', ');
            base.generos = tagsLimpias.slice(0, 3).join(', ');
          }
        }
        encontradoEnTienda = true;
      }
    } catch { /* PICS fallback abajo */ }
  }

  try {
    const cmdJson: any = await getJson('https://api.steamcmd.net/v1/info/' + cleanId);
    const appInfo = cmdJson && cmdJson.data && cmdJson.data[cleanId] ? cmdJson.data[cleanId] : null;
    const common = appInfo && appInfo.common ? appInfo.common : null;

    if (common) {
      if (common.name && (String(base.titulo).indexOf('Steam App #') === 0 || !encontradoEnTienda)) {
        base.titulo = String(common.name).trim();
      }

      if (common.associations) {
        const devsList: string[] = [];
        const pubsList: string[] = [];
        for (const k of Object.keys(common.associations)) {
          const assoc = common.associations[k];
          if (!assoc || !assoc.name) continue;
          if (assoc.type === 'developer') devsList.push(assoc.name);
          if (assoc.type === 'publisher') pubsList.push(assoc.name);
        }
        if (base.creador === 'N/A' && devsList.length > 0) base.creador = devsList.join(', ');
        if (base.editorial === 'N/A' && pubsList.length > 0) base.editorial = pubsList.join(', ');
      }

      if (base.fecha === 'N/A' && common.steam_release_date) {
        const f = isoDate(Number(common.steam_release_date));
        if (f) base.fecha = f;
      }

      if (common.steam_deck_compatibility && common.steam_deck_compatibility.category !== undefined) {
        const deckMap: Record<string, string> = { '3': 'Verificado', '2': 'Jugable', '1': 'No compatible' };
        base.steamdeck = deckMap[String(common.steam_deck_compatibility.category)] || 'Desconocido';
      }

      if (base.puntuacion === 'N/A') {
        if (common.metacritic_score) {
          base.puntuacion = (Number(common.metacritic_score) / 10).toFixed(1);
        } else if (common.review_percentage) {
          base.puntuacion = common.review_percentage + '% Steam';
        }
      }

      const branches = (appInfo && appInfo.depots && appInfo.depots.branches) ? appInfo.depots.branches : null;
      if (branches) {
        if (branches.public) {
          if (branches.public.buildid) base.buildEstable = String(branches.public.buildid).trim();
          if (branches.public.timeupdated) {
            const f = isoDate(Number(branches.public.timeupdated));
            if (f) base.fechaEstable = f;
          }
        }
        const betaList: string[] = [];
        for (const bName of Object.keys(branches)) {
          if (bName === 'public') continue;
          const bInfo = branches[bName] || {};
          betaList.push(bInfo.buildid ? (bName + ' #' + bInfo.buildid) : bName);
        }
        if (betaList.length > 0) base.beta = betaList.join(', ');
      }

      if (!encontradoEnTienda) {
        base.precio = 'Fuera de tienda';
        if (base.descripcion === 'Ficha obtenida mediante respaldo.') {
          base.descripcion = 'Juego retirado de la tienda de Steam o restringido por clasificación; metadata recuperada desde archivo PICS.';
        }
      }
    }
  } catch { /* news debajo */ }

  try {
    const newsJson: any = await getJson(
      'https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=' + cleanId + '&count=1&maxlength=180'
    );
    const firstNews = (newsJson && newsJson.appnews && Array.isArray(newsJson.appnews.newsitems) && newsJson.appnews.newsitems[0])
      ? newsJson.appnews.newsitems[0] : null;
    if (firstNews && firstNews.title) {
      const fDate = firstNews.date ? isoDate(Number(firstNews.date)) : '';
      base.notaParche = (fDate ? '[' + fDate + '] ' : '') + decodificarHtml(firstNews.title);
    }
  } catch { /* fin steam */ }

  if (STEAMGRIDDB_API_KEY) {
    try {
      const headersSgdb = { Authorization: 'Bearer ' + STEAMGRIDDB_API_KEY };

      if (String(base.titulo).indexOf('Steam App #') === 0) {
        const gameJson: any = await getJson(
          'https://www.steamgriddb.com/api/v2/games/steam/' + cleanId, { headers: headersSgdb }
        );
        if (gameJson && gameJson.success && gameJson.data && gameJson.data.name) {
          base.titulo = gameJson.data.name;
        }
      }

      if (!encontradoEnTienda) {
        const gridJson: any = await getJson(
          'https://www.steamgriddb.com/api/v2/grids/steam/' + cleanId + '?dimensions=460x215,920x430',
          { headers: headersSgdb }
        );
        if (gridJson && gridJson.success && Array.isArray(gridJson.data) && gridJson.data.length > 0) {
          base.portada = gridJson.data[0].url;
        }
      }
    } catch { /* sgdb opcional */ }
  }

  // precio minimo historico via IsThereAnyDeal (solo si el juego esta en tienda)
  if (encontradoEnTienda) {
    const itad = await itadLowForApp(cleanId);
    if (itad) {
      base.itadId = itad.itadId;
      if (itad.low) base.itadLow = itad.low;
      if (itad.history && itad.history.length) base.priceHistory = itad.history;
    }
  }

  // tiempo estimado de juego via IGDB (opcional, nunca bloquea)
  const ttb = await igdbTtbForTitle(String(base.titulo || ''));
  if (ttb) {
    if (ttb.main !== undefined) base.ttbMain = ttb.main;
    if (ttb.completionist !== undefined) base.ttbCompletionist = ttb.completionist;
  }

  return base;
}

export async function obtenerMetadataTmdb(compositeId: string, lang: Lang = 'es'): Promise<FlatMeta | null> {
  if (!TMDB_API_KEY) return null;
  const parts = String(compositeId).split('-');
  const mediaType = parts[0] === 'tv' ? 'tv' : 'movie';
  const numId = parts[1] || parts[0];

  const url = 'https://api.themoviedb.org/3/' + mediaType + '/' + numId +
    '?api_key=' + encodeURIComponent(TMDB_API_KEY) +
    '&language=' + tmdbL(lang) + '&append_to_response=videos,watch/providers,credits';
  const d: any = await getJson(url);
  if (!d || d.success === false) return null;

  const esSerie = mediaType === 'tv';
  const titulo = esSerie ? (d.name || d.original_name) : (d.title || d.original_title);
  let creador = 'N/A';
  if (esSerie && d.created_by && d.created_by.length > 0) {
    creador = d.created_by.map((c: any) => c.name).join(', ');
  } else if (d.credits && d.credits.crew) {
    const dirs = d.credits.crew.filter((c: any) => c.job === 'Director').map((c: any) => c.name);
    if (dirs.length > 0) creador = dirs.join(', ');
  }

  const editorial = (d.production_companies && d.production_companies.length > 0)
    ? d.production_companies.slice(0, 2).map((p: any) => p.name).join(', ')
    : 'N/A';

  let extension = 'N/A';
  if (esSerie) {
    const temps = d.number_of_seasons ? (d.number_of_seasons + ' ' + ui('temp', lang)) : '';
    const eps = d.number_of_episodes ? (d.number_of_episodes + ' ' + ui('eps', lang)) : '';
    extension = [temps, eps].filter(Boolean).join(' • ') || 'N/A';
  } else if (d.runtime) {
    extension = d.runtime + ' ' + ui('min', lang);
  }

  let plataformas: string[] = [];
  const wp = (d['watch/providers'] && d['watch/providers'].results) ? d['watch/providers'].results : {};
  const region = wp.ES || wp.MX || wp.US || wp.VE || {};
  if (region.flatrate) {
    plataformas = region.flatrate.map((p: any) => p.provider_name);
  }

  let trailerUrl = '';
  if (d.videos && Array.isArray(d.videos.results)) {
    const yt = d.videos.results.filter((v: any) => v.site === 'YouTube' && (v.type === 'Trailer' || v.type === 'Teaser'))[0];
    if (yt && yt.key) trailerUrl = 'https://www.youtube.com/watch?v=' + yt.key;
  }

  const estadoMap: Record<string, string> = {
    'Returning Series': 'En emisión', 'In Production': 'En emisión',
    'Ended': 'Finalizada', 'Canceled': 'Cancelada', 'Released': 'Estrenada',
  };

  return {
    id: mediaType + '-' + numId,
    titulo: titulo || 'Sin título',
    creador, editorial,
    fecha: String(esSerie ? (d.first_air_date || 'N/A') : (d.release_date || 'N/A')),
    portada: d.poster_path ? ('https://image.tmdb.org/t/p/w500' + d.poster_path) : '',
    descripcion: d.overview || 'Sin sinopsis disponible.',
    generos: (d.genres || []).map((g: any) => g.name).join(', ') || 'N/A',
    tipo: esSerie ? 'Serie' : 'Película',
    extension,
    plataformas: plataformas.length > 0 ? plataformas.join(', ') : 'N/A',
    estadoEmision: estadoMap[d.status] || d.status || 'N/A',
    trailer: trailerUrl,
    puntuacion: d.vote_average ? Number(d.vote_average).toFixed(1) : 'N/A',
  };
}

async function resolverAutoresOpenLibrary(authorsArr: any, fallbackTitulo?: string): Promise<string> {
  const nombres: string[] = [];
  const vistos: Record<string, boolean> = {};

  if (Array.isArray(authorsArr) && authorsArr.length > 0) {
    // fetchAll: resolver las keys primero, luego fetch paralelo (Promise.all)
    // — antes eran hasta 4 fetches secuenciales (~4x latencia).
    const direct: string[] = [];
    const fetches: Promise<string>[] = [];
    for (let i = 0; i < Math.min(authorsArr.length, 4); i++) {
      let entry = authorsArr[i];
      if (!entry) continue;
      if (typeof entry === 'string') {
        const cleanStr = entry.trim();
        if (cleanStr && cleanStr.indexOf('/authors/') !== 0 && !vistos[cleanStr.toLowerCase()]) {
          vistos[cleanStr.toLowerCase()] = true;
          direct.push(cleanStr);
          continue;
        }
        entry = { key: cleanStr };
      }
      const aKey = (entry.author && entry.author.key) ? entry.author.key : (entry.key || '');
      if (!aKey) continue;
      const pathKey = aKey.indexOf('/') === 0 ? aKey : ('/authors/' + aKey);
      fetches.push((async () => {
        try {
          const aRes = await fetchTO('https://openlibrary.org' + pathKey + '.json', { headers: { 'User-Agent': OL_UA } });
          if (!aRes.ok) return '';
          const aJson: any = await aRes.json();
          return (aJson && (aJson.name || aJson.personal_name)) ? String(aJson.name || aJson.personal_name).trim() : '';
        } catch { return ''; }
      })());
    }
    // nombres directos primero (orden de entrada), luego los resueltos en paralelo
    for (const n of direct) { if (!vistos[n.toLowerCase()]) { vistos[n.toLowerCase()] = true; nombres.push(n); } }
    const resueltos = await Promise.all(fetches);
    for (const aName of resueltos) {
      if (aName && !vistos[aName.toLowerCase()]) {
        vistos[aName.toLowerCase()] = true;
        nombres.push(aName);
      }
    }
  }

  if (nombres.length > 0) return nombres.join(', ');

  if (fallbackTitulo) {
    try {
      const sUrl = 'https://openlibrary.org/search.json?title=' + encodeURIComponent(fallbackTitulo) + '&fields=author_name&limit=3';
      const sRes = await fetchTO(sUrl, { headers: { 'User-Agent': OL_UA } });
      if (sRes.ok) {
        const sJson: any = await sRes.json();
        const docs = (sJson && sJson.docs) ? sJson.docs : [];
        for (const doc of docs) {
          if (Array.isArray(doc.author_name) && doc.author_name.length > 0) {
            return doc.author_name.slice(0, 3).join(', ');
          }
        }
      }
    } catch { /* fin */ }
  }

  return 'Autor por definir';
}

export async function obtenerMetadataLibro(idOIsbn: string, _lang: Lang = 'es'): Promise<FlatMeta | null> {
  const clean = String(idOIsbn || '').trim().replace(/^ol-(?=OL\d+[WM]$)/i, '');
  if (!clean) return null;

  const isIsbn = clean.toLowerCase().indexOf('isbn:') === 0;
  const isbnClean = isIsbn ? clean.replace(/^isbn:/i, '').replace(/[-\s]/g, '') : '';
  let endpoint = '';

  if (isIsbn) {
    endpoint = 'https://openlibrary.org/isbn/' + encodeURIComponent(isbnClean) + '.json';
  } else if (/^OL\d+M$/i.test(clean)) {
    endpoint = 'https://openlibrary.org/books/' + clean.toUpperCase() + '.json';
  } else {
    const workClean = clean.replace(/^\/works\//i, '').toUpperCase();
    endpoint = 'https://openlibrary.org/works/' + encodeURIComponent(workClean) + '.json';
  }

  const res = await fetchTO(endpoint, { headers: { 'User-Agent': OL_UA } });
  if (!res.ok) return null;
  const d: any = await res.json();
  if (!d) return null;

  let workData: any = null;
  if (Array.isArray(d.works) && d.works.length > 0 && d.works[0].key) {
    try {
      const wRes = await fetchTO('https://openlibrary.org' + d.works[0].key + '.json', { headers: { 'User-Agent': OL_UA } });
      if (wRes.ok) workData = await wRes.json();
    } catch { /* sin work data */ }
  }

  let desc = '';
  if (typeof d.description === 'string') desc = d.description;
  else if (d.description && d.description.value) desc = d.description.value;
  if (!desc && workData) {
    if (typeof workData.description === 'string') desc = workData.description;
    else if (workData.description && workData.description.value) desc = workData.description.value;
  }

  const titulo = d.title || (workData && workData.title) || 'Sin título';
  const authorsSource = (d.authors && d.authors.length > 0) ? d.authors : ((workData && workData.authors) || []);
  const autor = await resolverAutoresOpenLibrary(authorsSource, titulo);

  const coverId = (d.covers && d.covers.length > 0)
    ? d.covers[0]
    : ((workData && workData.covers && workData.covers.length > 0) ? workData.covers[0] : null);

  const workId = String((workData && workData.key) || d.key || clean)
    .replace('/works/', '').replace('/books/', '');

  const numPages = d.number_of_pages || d.pagination || (workData && workData.number_of_pages) || '';
  const pags = numPages ? (String(numPages).indexOf('pág') !== -1 ? String(numPages) : (numPages + ' págs.')) : 'N/A';

  const isbnVal = (Array.isArray(d.isbn_13) && d.isbn_13[0]) ||
    (Array.isArray(d.isbn_10) && d.isbn_10[0]) ||
    (isbnClean || 'N/A');

  const subjectsArr = (Array.isArray(d.subjects) && d.subjects.length > 0)
    ? d.subjects
    : ((workData && Array.isArray(workData.subjects)) ? workData.subjects : []);
  const generosStr = subjectsArr.slice(0, 5).map((s: any) =>
    typeof s === 'string' ? s : (s && s.name ? s.name : '')
  ).filter(Boolean).join(', ') || 'N/A';

  return {
    id: workId, titulo, creador: autor, autor,
    editorial: (Array.isArray(d.publishers) && d.publishers[0]) || 'Open Library',
    fecha: String(d.publish_date || (workData && workData.first_publish_date) || 'N/A'),
    portada: coverId ? ('https://covers.openlibrary.org/b/id/' + coverId + '-L.jpg') : '',
    descripcion: decodificarHtml(desc) || 'Sin sinopsis disponible.',
    generos: generosStr,
    extension: pags,
    isbn: isbnVal,
    puntuacion: 'N/A',
  };
}

export async function obtenerMetadataManga(idStr: string, _lang: Lang = 'es'): Promise<FlatMeta | null> {
  const raw = String(idStr || '').trim().toLowerCase();
  const isMal = raw.indexOf('mal-') === 0;
  const numId = parseInt(raw.replace(/^(al-|mal-)/, ''), 10);
  if (!numId) return null;

  const gql = isMal
    ? 'query ($id: Int) { Media(idMal: $id, type: MANGA) { id title { romaji english native } description(asHtml: false) chapters volumes status genres averageScore startDate { year month day } coverImage { extraLarge large } staff(perPage: 3) { edges { role node { name { full } } } } tags { name rank } } }'
    : 'query ($id: Int) { Media(id: $id, type: MANGA) { id title { romaji english native } description(asHtml: false) chapters volumes status genres averageScore startDate { year month day } coverImage { extraLarge large } staff(perPage: 3) { edges { role node { name { full } } } } tags { name rank } } }';

  const res = await fetchTO('https://graphql.anilist.co', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: gql, variables: { id: numId } }),
  });
  const json: any = await res.json();
  const m = (json && json.data && json.data.Media) ? json.data.Media : null;
  if (!m) return null;

  const titulo = m.title.english || m.title.romaji || m.title.native || 'Sin título';
  let mangaka = 'N/A';
  if (m.staff && m.staff.edges && m.staff.edges.length > 0) {
    mangaka = m.staff.edges.map((e: any) => e.node.name.full).join(', ');
  }

  const extParts: string[] = [];
  if (m.volumes) extParts.push(m.volumes + ' tomos');
  if (m.chapters) extParts.push(m.chapters + ' caps');

  let demografia = 'N/A';
  if (m.tags && m.tags.length > 0) {
    const demos = ['Shounen', 'Seinen', 'Shoujo', 'Josei'];
    const foundDemo = m.tags.filter((t: any) => demos.indexOf(t.name) !== -1)[0];
    if (foundDemo) demografia = foundDemo.name;
  }

  const statusMap: Record<string, string> = {
    'RELEASING': 'En emisión', 'FINISHED': 'Finalizado',
    'NOT_YET_RELEASED': 'Próximamente', 'CANCELLED': 'Cancelado', 'HIATUS': 'En pausa',
  };

  const fecha = (m.startDate && m.startDate.year)
    ? [m.startDate.year, m.startDate.month, m.startDate.day].filter(Boolean).join('-')
    : 'N/A';

  return {
    id: 'al-' + m.id,
    titulo, creador: mangaka, editorial: 'AniList',
    fecha: String(fecha),
    portada: (m.coverImage && (m.coverImage.extraLarge || m.coverImage.large)) || '',
    descripcion: (m.description || '').replace(/<[^>]*>?/gm, '') || 'Sin sinopsis disponible.',
    generos: (m.genres || []).join(', ') || 'N/A',
    extension: extParts.join(' • ') || 'N/A',
    demografia,
    estadoEmision: statusMap[m.status] || m.status || 'N/A',
    capitulosTotales: Number(m.chapters) || 0,
    puntuacion: m.averageScore ? (m.averageScore / 10).toFixed(1) : 'N/A',
  };
}

// Metadata de providers fallback — devuelven FlatMeta con id prefijado
// ('rawg-123') y provider nativo para que flatMetaToRow guarde ambos.

function stripHtml(s: unknown): string {
  return decodificarHtml(s).replace(/\s+/g, ' ').trim();
}

async function obtenerMetadataRawg(prefixedId: string, _lang: Lang): Promise<FlatMeta | null> {
  if (!RAWG_KEY) return null;
  const id = prefixedId.replace(/^rawg-/i, '');
  const j: any = await getJson('https://api.rawg.io/api/games/' + encodeURIComponent(id) +
    '?key=' + encodeURIComponent(RAWG_KEY), { signal: AbortSignal.timeout(8000) });
  if (!j || !j.name) return null;
  return {
    id: 'rawg-' + j.id, provider: 'rawg', titulo: j.name,
    subtitulo: 'RAWG' + (j.released ? ' • ' + String(j.released).slice(0, 4) : ''),
    portada: j.background_image || '',
    descripcion: stripHtml(j.description_raw || j.description) || undefined,
    generos: (j.genres || []).map((g: any) => g.name).join(', ') || undefined,
    fecha: j.released || undefined,
    puntuacion: j.rating ? String(Math.round(j.rating)) + '/5' : undefined,
  };
}

async function obtenerMetadataIgdb(prefixedId: string, _lang: Lang): Promise<FlatMeta | null> {
  const id = prefixedId.replace(/^igdb-/i, '');
  const rows = await igdbGames('fields name,summary,first_release_date,cover.url,genres.name,platforms.name,aggregated_rating,total_rating_count; where id = ' + id + '; limit 1;');
  const g = rows[0];
  if (!g) return null;
  return {
    id: 'igdb-' + g.id, provider: 'igdb', titulo: g.name,
    subtitulo: 'IGDB' + (g.first_release_date ? ' • ' + new Date(g.first_release_date * 1000).getFullYear() : ''),
    portada: g.cover?.url ? 'https:' + g.cover.url.replace('t_thumb', 't_cover_big') : '',
    descripcion: stripHtml(g.summary) || undefined,
    generos: (g.genres || []).map((x: any) => x.name).join(', ') || undefined,
    fecha: g.first_release_date ? new Date(g.first_release_date * 1000).toISOString().slice(0, 10) : undefined,
    puntuacion: g.aggregated_rating ? String(Math.round(g.aggregated_rating * 10)) + '/100' : undefined,
  };
}

async function obtenerMetadataOmdb(prefixedId: string, _lang: Lang): Promise<FlatMeta | null> {
  if (!OMDB_KEY) return null;
  const id = prefixedId.replace(/^omdb-/i, '');
  const j: any = await getJson('https://www.omdbapi.com/?apikey=' + encodeURIComponent(OMDB_KEY) +
    '&i=' + encodeURIComponent(id) + '&plot=full', { signal: AbortSignal.timeout(8000) });
  if (!j || j.Response === 'False' || !j.Title) return null;
  const esSerie = j.Type === 'series';
  return {
    id: 'omdb-' + j.imdbID, provider: 'omdb', titulo: j.Title,
    subtitulo: (esSerie ? ui('serie', 'es') : ui('pelicula', 'es')) + ' • ' + (j.Year || ''),
    portada: j.Poster && j.Poster !== 'N/A' ? j.Poster : '',
    tipo: esSerie ? 'Serie' : 'Película',
    creador: j.Director && j.Director !== 'N/A' ? j.Director : undefined,
    extension: j.Runtime && j.Runtime !== 'N/A' ? j.Runtime : undefined,
    generos: j.Genre && j.Genre !== 'N/A' ? j.Genre : undefined,
    puntuacion: j.imdbRating && j.imdbRating !== 'N/A' ? j.imdbRating + ' IMDb' : undefined,
    descripcion: j.Plot && j.Plot !== 'N/A' ? j.Plot : undefined,
    fecha: j.Released && j.Released !== 'N/A' ? j.Released : undefined,
  };
}

async function obtenerMetadataTvmaze(prefixedId: string, _lang: Lang): Promise<FlatMeta | null> {
  const id = prefixedId.replace(/^tvmaze-/i, '');
  const j: any = await getJson('https://api.tvmaze.com/shows/' + encodeURIComponent(id), { signal: AbortSignal.timeout(8000) });
  if (!j || !j.name) return null;
  return {
    id: 'tvmaze-' + j.id, provider: 'tvmaze', titulo: j.name,
    subtitulo: ui('serie', 'es') + (j.premiered ? ' • ' + String(j.premiered).slice(0, 4) : ''),
    portada: j.image?.original || j.image?.medium || '',
    tipo: 'Serie',
    estadoEmision: j.status || undefined,
    plataformas: [j.network?.name, j.webChannel?.name].filter(Boolean).join(', ') || undefined,
    generos: (j.genres || []).join(', ') || undefined,
    puntuacion: j.rating?.average ? String(j.rating.average) + '/10' : undefined,
    descripcion: stripHtml(j.summary) || undefined,
    fecha: j.premiered || undefined,
  };
}

async function obtenerMetadataGoogleBook(prefixedId: string, _lang: Lang): Promise<FlatMeta | null> {
  const id = prefixedId.replace(/^googlebooks-/i, '');
  const keyPart = GB_KEY ? '?key=' + encodeURIComponent(GB_KEY) : '';
  const j: any = await getJson('https://www.googleapis.com/books/v1/volumes/' +
    encodeURIComponent(id) + keyPart, { signal: AbortSignal.timeout(8000) });
  const v = j && j.volumeInfo;
  if (!v || !v.title) return null;
  const isbn = (v.industryIdentifiers || []).find((x: any) => x.type === 'ISBN_13')?.identifier
    || (v.industryIdentifiers || []).find((x: any) => x.type === 'ISBN_10')?.identifier;
  return {
    id: 'googlebooks-' + j.id, provider: 'googlebooks', titulo: v.title,
    subtitulo: (v.authors || []).slice(0, 2).join(', '),
    portada: v.imageLinks?.thumbnail?.replace('http://', 'https://') || '',
    autor: (v.authors || []).join(', ') || undefined,
    editorial: v.publisher || undefined,
    isbn: isbn || undefined,
    extension: v.pageCount ? String(v.pageCount) + ' pgs' : undefined,
    generos: (v.categories || []).slice(0, 3).join(', ') || undefined,
    descripcion: stripHtml(v.description) || undefined,
    fecha: v.publishedDate || undefined,
  };
}

async function obtenerMetadataJikan(prefixedId: string, _lang: Lang): Promise<FlatMeta | null> {
  const id = prefixedId.replace(/^jikan-/i, '');
  const j: any = await getJson('https://api.jikan.moe/v4/manga/' + encodeURIComponent(id),
    { headers: { 'User-Agent': 'NexusLib/1.0 (https://github.com/angellrnzo/nexuslib)' } });
  const d = j && j.data;
  if (!d || !d.title) return null;
  return {
    id: 'jikan-' + d.mal_id, provider: 'jikan', titulo: d.title,
    subtitulo: 'Manga • ' + (d.type || ''),
    portada: d.images?.jpg?.image_url || d.images?.jpg?.small_image_url || '',
    creador: (d.authors || []).map((a: any) => a.name).join(', ') || undefined,
    estadoEmision: d.status || undefined,
    extension: [d.volumes ? d.volumes + ' vols' : '', d.chapters ? d.chapters + ' caps' : ''].filter(Boolean).join(', ') || undefined,
    capitulosTotales: d.chapters || undefined,
    demografia: (d.demographics || [])[0]?.name || undefined,
    generos: (d.genres || []).map((g: any) => g.name).join(', ') || undefined,
    puntuacion: d.score ? String(d.score) + '/10' : undefined,
    descripcion: stripHtml(d.synopsis) || undefined,
    fecha: d.start_date || d.published?.from || undefined,
  };
}

export async function obtenerMetadataDetallada(category: Category, id: string, lang: Lang = 'es'): Promise<FlatMeta | null> {
  const prov = /^([a-z]+)-/i.exec(String(id))?.[1].toLowerCase() || '';
  if (prov === 'rawg') return obtenerMetadataRawg(id, lang);
  if (prov === 'igdb') return obtenerMetadataIgdb(id, lang);
  if (prov === 'omdb') return obtenerMetadataOmdb(id, lang);
  if (prov === 'tvmaze') return obtenerMetadataTvmaze(id, lang);
  if (prov === 'googlebooks') return obtenerMetadataGoogleBook(id, lang);
  if (prov === 'jikan') return obtenerMetadataJikan(id, lang);
  if (category === 'Juegos') return obtenerMetadataSteam(id, lang);
  if (category === 'Peliculas_Series') return obtenerMetadataTmdb(id, lang);
  if (category === 'Libros') return obtenerMetadataLibro(id, lang);
  if (category === 'Mangas') return obtenerMetadataManga(id, lang);
  if (category === 'Coleccionables') return obtenerMetadataColeccionable(id, lang);
  return null;
}

async function obtenerMetadataColeccionable(id: string, lang: Lang): Promise<FlatMeta | null> {
  // Para coleccionables, el id puede ser 'rebrickable-123', 'scryfall-<uuid>',
  // 'pokemontcg-base1-4', 'comicvine-123', 'discogs-123' o 'manual-xxx'.
  // OJO: split en el PRIMER guion — scryfall usa UUIDs y pokemontcg ids con guion.
  const sep = id.indexOf('-');
  const provider = sep === -1 ? id : id.slice(0, sep);
  const extId = sep === -1 ? '' : id.slice(sep + 1);
  
  if (provider === 'rebrickable') {
    const REBRICKABLE_KEY = (Deno.env.get('REBRICKABLE_API_KEY') || '').trim();
    if (!REBRICKABLE_KEY) return null;
    const res = await fetchTO(`https://rebrickable.com/api/v3/lego/sets/${extId}/`, {
      headers: { 'Authorization': `key ${REBRICKABLE_KEY}` }
    });
    if (!res.ok) return null;
    const data = await res.json();
    return {
      id: `rebrickable-${extId}`,
      titulo: data.name,
      subtitulo: `LEGO · ${data.theme_name || ''}`,
      portada: data.set_img_url,
      year: data.year,
      pieces: data.num_parts,
      theme: data.theme_name
    };
  }
  
  if (provider === 'bgg' || provider === 'boardgamegeek') {
    const BGG_TOKEN = (Deno.env.get('BGG_TOKEN') || '').trim();
    if (!BGG_TOKEN) return null;
    const res = await fetchTO(`https://boardgamegeek.com/xmlapi2/thing?id=${extId}&type=boardgame,videogame,rpgitem,boardgameaccessory,boardgameexpansion&stats=1`, {
      headers: { 'Accept': 'application/xml', 'Authorization': `Bearer ${BGG_TOKEN}` }
    });
    if (!res.ok) return null;
    const xml = await res.text();
    const body = (xml.match(/<item\b[^>]*>([\s\S]*?)<\/item>/) || [])[1] || '';
    if (!body) return null;
    const nameObj = body.match(/<name[^>]*value="([^"]*)"/);
    const yearObj = body.match(/<yearpublished[^>]*value="([^"]*)"/);
    if (!nameObj) return null;

    // imagen: <image> full / <thumbnail> small (http -> https)
    const imgObj = body.match(/<image\b[^>]*>([^<]+)</) || body.match(/<thumbnail\b[^>]*>([^<]+)</);
    const portada = imgObj ? imgObj[1].trim().replace('http://', 'https://') : null;

    // descripcion: texto plano (viene con entidades HTML y tags)
    const descRaw = (body.match(/<description\b[^>]*>([\s\S]*?)<\/description>/) || [])[1] || '';
    const descripcion = descRaw
      ? descRaw.replace(/<[^>]+>/g, ' ')
        .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, ' ')
        .replace(/\s+/g, ' ').trim().slice(0, 1200) || undefined
      : undefined;

    // links tipados: disenadores, editorial, artistas, mecanicas, categorias, nº jugadores
    const linkVals = (type: string) => {
      const out: string[] = [];
      const re = new RegExp('<link\\b[^>]*type="' + type + '"[^>]*>', 'g');
      let lm: RegExpExecArray | null;
      while ((lm = re.exec(body))) {
        const v = (lm[0].match(/\bvalue="([^"]*)"/) || [])[1];
        if (v && !out.includes(v)) out.push(v);
      }
      return out;
    };
    const designers = linkVals('boardgamedesigner').slice(0, 6);
    const publishers = linkVals('boardgamepublisher').slice(0, 6);
    const artists = linkVals('boardgameartist').slice(0, 8);
    const mechanics = linkVals('boardgamemechanic').slice(0, 10);
    const categories = linkVals('boardgamecategory').slice(0, 10);

    // rango de jugadores: links boardgameplayercount (values '2'..'10','10+')
    const pc = linkVals('boardgameplayercount').map(v => parseInt(v, 10)).filter(n => !isNaN(n));
    const players = pc.length ? `${Math.min(...pc)}-${Math.max(...pc)}` : undefined;

    // ratings con stats=1: <statistics><ratings> — BGG usa <tag value="N" />
    const statNum = (tag: string) => {
      const t = body.match(new RegExp('<' + tag + '\\b[^>]*value="([^"]+)"'))
        || body.match(new RegExp('<' + tag + '\\b[^>]*>([^<]+)</' + tag + '>'));
      const n = t ? parseFloat(t[1]) : NaN;
      return isNaN(n) ? undefined : n;
    };
    const avg = statNum('average'), bayes = statNum('bayesaverage');
    const voters = statNum('usersrated');
    const weight = statNum('averageweight');
    const rating = avg !== undefined
      ? `${avg.toFixed(1)}/10${voters ? ` (${Math.round(voters)})` : ''}`
      : undefined;
    // rank BGG (boardgame rank) si viene en <statistics><ratings><ranks>
    const rankM = body.match(/<rank\b[^>]*friendlyname="Board Game Rank"[^>]*value="(\d+)"/)
      || body.match(/<rank\b[^>]*value="(\d+)"[^>]*friendlyname="Board Game Rank"/);

    const meta: Record<string, unknown> = {};
    if (players) meta.players = players;
    if (designers.length) meta.designers = designers;
    if (artists.length) meta.artists = artists;
    if (publishers.length) meta.publishers = publishers;
    if (mechanics.length) meta.mechanics = mechanics;
    if (categories.length) meta.categories = categories;
    if (rating) meta.rating = rating;
    if (bayes !== undefined) meta.bayes_average = bayes;
    if (weight !== undefined) meta.complexity = `${weight.toFixed(1)}/5`;
    if (rankM) meta.rank = `#${rankM[1]}`;

    return {
      id: `bgg-${extId}`,
      titulo: nameObj[1],
      subtitulo: `BGG · boardgame`,
      portada,
      subtype: 'juego_mesa',
      year: yearObj ? Number(yearObj[1]) || undefined : undefined,
      descripcion,
      metadata: Object.keys(meta).length ? meta : undefined
    };
  }

  // The Board Game DB — provisional sin key (ver collectibles-search)
  if (provider === 'bgdb') {
    const res = await fetchTO(`https://api.theboardgamedb.com/v1/games/${encodeURIComponent(extId)}`);
    if (!res.ok) return null;
    const g: any = (await res.json()).data;
    if (!g || !g.name) return null;
    const base = 'https://api.theboardgamedb.com';
    const cr = g.credits || {};
    const names = (arr: any, cap = 12) => {
      const ns = (arr || []).map((x: any) => x.name).filter(Boolean);
      return ns.length > cap ? ns.slice(0, cap).concat([`+${ns.length - cap} más`]) : ns;
    };
    return {
      id: `bgdb-${extId}`,
      titulo: g.name,
      subtitulo: `BGDB · ${g.kind || 'game'}`,
      portada: g.image ? base + g.image : null,
      subtype: 'juego_mesa',
      year: g.yearPublished,
      descripcion: g.summary || (g.description ? String(g.description).slice(0, 600) : g.tagline) || undefined,
      metadata: {
        players: g.players ? `${g.players.min}-${g.players.max}` : undefined,
        playtime: g.playtime ? `${g.playtime.min}-${g.playtime.max} min` : undefined,
        minAge: g.minAge,
        designers: names(cr.designers, 6),
        artists: names(cr.artists, 8),
        publishers: names(cr.publishers, 8),
        rating: g.rating ? `${g.rating.average}/10 (${g.rating.count})` : undefined,
        complexity: g.complexity ? `${g.complexity.average}/5` : undefined,
        rank: g.overallRank,
        awards: names(g.awards)
      }
    };
  }

  if (provider === 'scryfall') {
    const res = await fetchTO(`https://api.scryfall.com/cards/${encodeURIComponent(extId)}`);
    if (!res.ok) return null;
    const c: any = await res.json();
    return {
      id: `scryfall-${extId}`,
      titulo: c.name,
      subtitulo: `Magic · ${c.set_name || c.set || ''}`,
      portada: c.image_uris?.normal || null,
      subtype: 'tcg',
      year: c.released_at ? Number(String(c.released_at).slice(0, 4)) : undefined,
      theme: c.set_name || c.set,
      descripcion: c.oracle_text || c.flavor_text
        || (c.card_faces || []).map((f: any) => f.oracle_text || f.flavor_text).filter(Boolean).join('\n//\n')
        || undefined,
      metadata: {
        rarity: c.rarity,
        colors: c.colors,
        colorIdentity: c.color_identity,
        collectorNumber: c.collector_number,
        finishes: c.finishes,
        lang: c.lang,
        setCode: c.set,
        scryfallUri: c.uri,
        prices: c.prices
      }
    };
  }

  if (provider === 'pokemontcg') {
    const res = await fetchTO(`https://api.pokemontcg.io/v2/cards/${encodeURIComponent(extId)}`);
    if (!res.ok) return null;
    const c: any = await res.json();
    const d = c.data || c;
    return {
      id: `pokemontcg-${extId}`,
      titulo: d.name,
      subtitulo: `Pokémon TCG · ${d.set?.name || ''}`,
      portada: d.images?.large || d.images?.small || null,
      subtype: 'tcg',
      year: d.set?.releaseDate ? Number(String(d.set.releaseDate).slice(0, 4)) : undefined,
      theme: d.set?.name || d.setSeries,
      descripcion: d.flavorText || undefined,
      metadata: {
        rarity: d.rarity,
        hp: d.hp,
        types: d.types,
        supertype: d.supertype,
        subtypes: d.subtypes,
        number: d.number,
        setCode: d.set?.id
      }
    };
  }

  if (provider === 'comicvine') {
    const CV_KEY = (Deno.env.get('COMICVINE_API_KEY') || '').trim();
    if (!CV_KEY) return null;
    const res = await fetchTO(`https://comicvine.gamespot.com/api/volume/${encodeURIComponent(extId)}/?api_key=${encodeURIComponent(CV_KEY)}&format=json&field_list=name,cover_image,start_year,deck`);
    if (!res.ok) return null;
    const r: any = (await res.json())?.results;
    if (!r) return null;
    return {
      id: `comicvine-${extId}`,
      titulo: r.name,
      subtitulo: 'Comic Vine',
      portada: r.cover_image?.super_url || null,
      subtype: 'figura',
      year: r.start_year ? Number(r.start_year) : undefined,
      theme: r.deck ? String(r.deck).slice(0, 120) : undefined
    };
  }

  if (provider === 'discogs') {
    const DISCOGS_KEY = (Deno.env.get('DISCOGS_CONSUMER_KEY') || '').trim();
    const DISCOGS_SECRET = (Deno.env.get('DISCOGS_CONSUMER_SECRET') || '').trim();
    if (!DISCOGS_KEY || !DISCOGS_SECRET) return null;

    // OAuth 1.0a signature simple para Discogs
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const nonce = crypto.randomUUID();
    const url = `https://api.discogs.com/releases/${encodeURIComponent(extId)}`;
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

    const res = await fetchTO(url, {
      headers: { 'Authorization': `OAuth ${authHeader}`, 'Accept': 'application/json', 'User-Agent': 'NexusLib/1.0' }
    });
    if (!res.ok) return null;
    const r: any = await res.json();
    // notes de Discogs: notas de coleccionista largas con markup [a=..]/[r=..]/[l=..].
    // Van ÍNTEGRAS a metadata.notes (sección Datos de la ficha); description recibe
    // una versión limpia y acotada para el modal.
    const rawNotes = typeof r.notes === 'string' ? r.notes : '';
    const cleanNotes = rawNotes
      .replace(/\[a=([^\]]*)\]/g, '$1')
      .replace(/\[\/?(?:b|i|u|s|url|img)[^\]]*\]/gi, '')
      .replace(/\[(?:r|l|ly|da|release|master|label|artist|url)=[^\]]*\]/gi, '')
      .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    const descripcion = cleanNotes.length > 700
      ? cleanNotes.slice(0, 700).replace(/\s+\S*$/, '') + '…'
      : (cleanNotes || undefined);
    return {
      id: `discogs-${extId}`,
      titulo: r.title,
      subtitulo: 'Discogs',
      portada: r.cover_image || r.images?.[0]?.uri || null,
      subtype: 'vinilo',
      year: r.year ? Number(r.year) : undefined,
      theme: (r.genres || [])[0] || (r.styles || [])[0] || undefined,
      descripcion,
      metadata: {
        notes: rawNotes || undefined,
        genres: (r.genres || []).map((g: any) => (typeof g === 'string' ? g : g?.name)).filter(Boolean),
        styles: (r.styles || []).map((s: any) => (typeof s === 'string' ? s : s?.name)).filter(Boolean),
        labels: (r.labels || []).map((l: any) => l?.name).filter(Boolean),
        identifiers: (r.identifiers || []).map((i: any) => ({ type: i.type, value: i.value })),
        masterId: r.master_id,
        tracklist: (r.tracklist || []).slice(0, 40).map((tr: any) => {
          const artists = (tr.extraartists || tr.artists || []).map((a: any) => a.name).filter(Boolean).join(', ');
          return `${tr.position}. ${tr.title}${artists ? ' — ' + artists : ''}${tr.duration ? ' (' + tr.duration + ')' : ''}`;
        })
      }
    };
  }
  
  if (provider === 'vendortools') {
    const VT_KEY = (Deno.env.get('VENDOR_TOOLS_KEY') || '').trim();
    const VT_SECRET = (Deno.env.get('VENDOR_TOOLS_SECRET') || '').trim();
    if (!VT_KEY || !VT_SECRET) return null;
    // extId formato: 'game:expansionSlug:cardSlug' (ej. 'funko-pop:funko-pop-art-series:spider-man-35').
    // Vendor Tools no tiene GET /cards/{id}: el detalle es /{game}/expansions/{exp}/cards/{card}
    const p1 = extId.indexOf(':');
    const game = p1 === -1 ? 'funko-pop' : extId.slice(0, p1);
    const rest = p1 === -1 ? '' : extId.slice(p1 + 1);
    const p2 = rest.indexOf(':');
    const expSlug = p2 === -1 ? '' : rest.slice(0, p2);
    const cardSlug = p2 === -1 ? rest : rest.slice(p2 + 1);
    const path = expSlug && expSlug !== '_'
      ? `/${encodeURIComponent(game)}/expansions/${encodeURIComponent(expSlug)}/cards/${encodeURIComponent(cardSlug)}`
      : `/${encodeURIComponent(game)}/cards?name=${encodeURIComponent(cardSlug.replace(/-/g, ' '))}`;
    const res = await fetchTO(`https://api.vendortools.net/v1${path}`, {
      headers: {
        'X-Vendor-Tools-Key': VT_KEY,
        'X-Vendor-Tools-Secret': VT_SECRET,
        'Accept': 'application/json'
      }
    });
    if (!res.ok) return null;
    const body: any = await res.json();
    const r: any = body?.data?.items?.[0] || body?.data;
    if (!r || !r.name) return null;
    const subtypeMap: Record<string, string> = {
      'funko-pop': 'funko', 'pokemon': 'tcg', 'lego': 'lego', 'comic-books': 'figura'
    };
    const labelMap: Record<string, string> = {
      'funko-pop': 'Funko Pop', 'pokemon': 'Pokémon TCG', 'lego': 'LEGO', 'comic-books': 'Comic'
    };
    return {
      id: `vendortools-${extId}`,
      titulo: r.name,
      subtitulo: `${labelMap[game] || game} · ${r.attributes?.genre || r.expansion?.name || ''}`,
      portada: r.imageUrl || null,
      subtype: subtypeMap[game] || 'figura',
      year: r.expansion?.releaseDate ? Number(String(r.expansion.releaseDate).slice(0, 4)) : undefined,
      theme: r.expansion?.name,
      descripcion: r.attributes?.flavor_text || undefined,
      metadata: {
        game,
        slug: r.slug,
        collectorNumber: r.collectorNumber,
        rarity: r.rarity,
        attributes: r.attributes,
        expansion: r.expansion
      }
    };
  }

  // Manual: no hay metadata externa
  return null;
}

// ---------------------------------------------------------------------------
// FlatMeta (shape v1) -> fila media_items (provider/external_id/metadata jsonb)
// external_id SIN prefijo según convención ETL:
//   Libros 'OL267096W'->'267096W' | Mangas 'al-147'->'147' | resto igual
// ---------------------------------------------------------------------------

const PROVIDER: Record<Category, string> = {
  Juegos: 'steam', Peliculas_Series: 'tmdb', Libros: 'openlibrary', Mangas: 'anilist',
  Coleccionables: 'manual', // se sobrescribe según el provider real del item
};

function csvToArray(v: unknown): string[] | undefined {
  if (typeof v !== 'string') return undefined;
  const arr = v.split(',').map(s => s.trim()).filter(Boolean);
  return arr.length ? arr : undefined;
}

function strOrUndef(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined;
  const s = v.trim();
  return (s && s !== 'N/A' && s !== 'Ninguno' && s !== '-') ? s : undefined;
}

function numOrUndef(v: unknown): number | undefined {
  const n = Number(v);
  return isFinite(n) && n > 0 ? n : undefined;
}

function parseIsoOrRaw(v: unknown): { iso?: string; raw?: string } {
  const s = strOrUndef(v);
  if (!s) return {};
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return { iso: s.slice(0, 10) };
  const t = Date.parse(s);
  if (!isNaN(t)) return { iso: new Date(t).toISOString().slice(0, 10) };
  return { raw: s };
}

export function flatMetaToRow(category: Category, meta: FlatMeta,
  i18nPair?: { es?: FlatMeta; en?: FlatMeta } | null,
): {
  provider: string; external_id: string; title: string;
  cover_url: string | null; trailer_url: string | null; metadata: Record<string, unknown>;
} {
  let externalId = String(meta.id || '');
  if (category === 'Mangas') externalId = externalId.replace(/^al-/i, '');
  // Coleccionables: mantener prefijo provider- en external_id para identificar origen

  const m: Record<string, unknown> = {};
  const set = (k: string, v: unknown) => { if (v !== undefined && v !== null && v !== '') m[k] = v; };

  if (category === 'Juegos') {
    set('developer', strOrUndef(meta.creador));
    set('publisher', strOrUndef(meta.editorial));
    set('price', strOrUndef(meta.precio));
    const itadLow = meta.itadLow as { price?: string; regular?: string; cut?: number; date?: string; shop?: string; amount?: number } | undefined;
    if (itadLow && itadLow.price) {
      set('price_low', itadLow.price);
      set('price_low_regular', itadLow.regular);
      set('price_low_cut', itadLow.cut);
      set('price_low_date', itadLow.date);
      set('price_low_shop', itadLow.shop);
      set('price_low_amount', itadLow.amount);
    }
    set('price_amount', numOrUndef(meta.precioAmount));
    set('price_currency', strOrUndef(meta.precioCurrency));
    set('itad_id', strOrUndef(meta.itadId));
    set('time_to_beat_main', numOrUndef(meta.ttbMain));
    set('time_to_beat_completionist', numOrUndef(meta.ttbCompletionist));
    if (Array.isArray(meta.priceHistory) && meta.priceHistory.length) {
      m.price_history = meta.priceHistory;
    }
    set('steam_deck', strOrUndef(meta.steamdeck));
    set('screenshots', strOrUndef(meta.capturas));
    set('modes', strOrUndef(meta.modos));
    set('tags', strOrUndef(meta.tags));
    set('description', strOrUndef(meta.descripcion));
    set('last_patch_note', strOrUndef(meta.notaParche));
    set('build_estable', numOrUndef(meta.buildEstable));
    set('build_date', strOrUndef(meta.fechaEstable));
    const dlcsN = Number(String(meta.dlcs || '').match(/\d+/)?.[0]);
    if (dlcsN > 0) m.dlcs = dlcsN;
    set('genres', csvToArray(meta.generos));
    const rel = parseIsoOrRaw(meta.fecha);
    set('release_date', rel.iso); set('release_date_raw', rel.raw);
    set('beta_branches', csvToArray(meta.beta));
    const score = strOrUndef(meta.puntuacion);
    if (score) {
      if (score.endsWith('% Steam')) m.catalog_score = score;
      else m.metacritic = score;
    }
  } else if (category === 'Peliculas_Series') {
    set('creator', strOrUndef(meta.creador));
    set('emission_status', strOrUndef(meta.estadoEmision));
    set('platforms', strOrUndef(meta.plataformas));
    set('media_type', meta.tipo === 'Serie' ? 'series' : 'movie');
    const dur = Number(String(meta.extension || '').match(/(\d+)/)?.[1]);
    if (dur) m.duration_min = dur;
    set('genres', csvToArray(meta.generos));
    set('catalog_score', strOrUndef(meta.puntuacion));
    set('description', strOrUndef(meta.descripcion));
    const rel = parseIsoOrRaw(meta.fecha);
    set('release_date', rel.iso); set('release_date_raw', rel.raw);
    if (meta.tipo === 'Serie' && typeof meta.extension === 'string' && meta.extension !== 'N/A') {
      m.seasons_episodes = meta.extension;
    }
  } else if (category === 'Libros') {
    set('author', strOrUndef(meta.creador) || strOrUndef(meta.autor));
    set('publisher', strOrUndef(meta.editorial));
    set('isbn', strOrUndef(meta.isbn));
    const pags = Number(String(meta.extension || '').match(/(\d+)/)?.[1]);
    if (pags) m.pages = pags;
    set('genres', csvToArray(meta.generos));
    set('description', strOrUndef(meta.descripcion));
    const rel = parseIsoOrRaw(meta.fecha);
    set('release_date', rel.iso); set('release_date_raw', rel.raw);
  } else if (category === 'Mangas') {
    set('author', strOrUndef(meta.creador));
    set('publisher', strOrUndef(meta.editorial));
    set('emission_status', strOrUndef(meta.estadoEmision));
    set('volumes_chapters', strOrUndef(meta.extension));
    set('demographic', strOrUndef(meta.demografia));
    set('total_chapters', numOrUndef(meta.capitulosTotales));
    set('genres', csvToArray(meta.generos));
    set('catalog_score', strOrUndef(meta.puntuacion));
    set('description', strOrUndef(meta.descripcion));
    const rel = parseIsoOrRaw(meta.fecha);
    set('release_date', rel.iso); set('release_date_raw', rel.raw);
  } else if (category === 'Coleccionables') {
    set('subtype', strOrUndef(meta.subtype));
    set('year', numOrUndef(meta.year));
    set('pieces', numOrUndef(meta.pieces));
    set('theme', strOrUndef(meta.theme));
    set('description', strOrUndef(meta.descripcion));
    // providers que devuelven bloque metadata propio (Vendor Tools:
    // slug/collectorNumber/rarity/attributes/expansion) — se fusiona tal cual
    const extra = meta.metadata;
    if (extra && typeof extra === 'object' && !Array.isArray(extra)) {
      for (const [k, v] of Object.entries(extra as Record<string, unknown>)) {
        if (v !== undefined && v !== null && v !== '') m[k] = v;
      }
    }
  }

  // metadata.i18n: subconjunto localizado por idioma (sin recursión: sin i18nPair)
  if (i18nPair) {
    const keys = I18N_KEYS[category] || [];
    const pick = (mm?: FlatMeta) => {
      if (!mm) return undefined;
      const row = flatMetaToRow(category, mm);
      const out: Record<string, unknown> = {};
      for (const k of keys) {
        const v = row.metadata[k];
        if (v !== undefined && v !== null && v !== '') out[k] = v;
      }
      return Object.keys(out).length ? out : undefined;
    };
    const i18nObj: Record<string, unknown> = {};
    const esPick = pick(i18nPair.es); if (esPick) i18nObj.es = esPick;
    const enPick = pick(i18nPair.en); if (enPick) i18nObj.en = enPick;
    if (Object.keys(i18nObj).length) m.i18n = i18nObj;
  }

  const metaProvider = strOrUndef(meta.provider);
  return {
    provider: metaProvider || (category === 'Coleccionables' ? externalId.split('-')[0] : PROVIDER[category]),
    external_id: externalId,
    title: String(meta.titulo || 'Sin título'),
    cover_url: strOrUndef(meta.portada) || null,
    trailer_url: strOrUndef(meta.trailer) || null,
    metadata: m,
  };
}
