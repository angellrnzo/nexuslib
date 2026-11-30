import { json, options, requireUser, rateLimit } from '../_shared/http.ts';
import { createClient } from 'jsr:@supabase/supabase-js@2';

// releases-calendar — próximos sets de TCG (Magic vía Scryfall,
// Pokémon vía pokemontcg.io) cacheados en public.cached_releases.
//
// Dos modos:
//  - POST con JWT de usuario: lazy refresh — si max(fetched_at) > 24h
//    (o la tabla está vacía) baja las APIs externas, hace upsert y
//    devuelve los releases futuros.
//  - POST con x-cron-secret == CRON_SECRET: refresh forzado (pg_cron).
//
// La tabla tiene RLS select para authenticated: el frontend podría leerla
// directo, pero pasar por aquí garantiza cache caliente y una sola fuente.

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const CRON_SECRET = Deno.env.get('CRON_SECRET') || '';
const STALE_HOURS = Number(Deno.env.get('RELEASES_STALE_HOURS') || 24);

const FETCH_TIMEOUT = 15000;

function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

async function fetchJSON(url: string, attempts = 3): Promise<unknown> {
  let lastErr: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url, {
        headers: { 'Accept': 'application/json', 'User-Agent': 'NexusLib/1.0' },
        signal: AbortSignal.timeout(FETCH_TIMEOUT),
      });
      if (res.ok) return res.json();
      lastErr = new Error(`${url} -> HTTP ${res.status}`);
    } catch (e) {
      lastErr = e;
    }
    // backoff corto entre reintentos (la API de pokemontcg.io da 502s sueltos)
    await new Promise(r => setTimeout(r, 400 * (i + 1)));
  }
  throw lastErr;
}

interface ReleaseRow {
  source: 'magic' | 'pokemon';
  external_key: string;
  title: string;
  release_date: string;
  url: string | null;
  image_url: string | null;
  detail: Record<string, unknown>;
}

async function fetchScryfallSets(): Promise<ReleaseRow[]> {
  const data = await fetchJSON('https://api.scryfall.com/sets') as {
    data?: Array<Record<string, unknown>>;
  };
  const today = todayISO();
  const rows: ReleaseRow[] = [];
  for (const s of data.data || []) {
    const released = String(s.released_at || '');
    const code = String(s.code || '');
    if (!released || released <= today || !code) continue;
    rows.push({
      source: 'magic',
      external_key: code,
      title: String(s.name || code),
      release_date: released,
      url: `https://scryfall.com/sets/${code}`,
      image_url: typeof s.icon_svg_uri === 'string' ? s.icon_svg_uri : null,
      detail: {
        set_type: s.set_type ?? null,
        card_count: s.card_count ?? null,
      },
    });
  }
  return rows;
}

async function fetchPokemonSets(): Promise<ReleaseRow[]> {
  // la API es inestable y pagina (pageSize máx ~100-250); pedimos la
  // primera página, leemos totalCount y bajamos el resto en paralelo
  const PAGE = 100;
  const first = await fetchJSON(
    `https://api.pokemontcg.io/v2/sets?pageSize=${PAGE}&page=1`
  ) as { data?: Array<Record<string, unknown>>; totalCount?: number; count?: number };

  const total = first.totalCount || 0;
  const pages = Math.min(Math.ceil(total / PAGE), 10);
  const rest = await Promise.all(
    Array.from({ length: Math.max(0, pages - 1) }, (_, i) =>
      fetchJSON(`https://api.pokemontcg.io/v2/sets?pageSize=${PAGE}&page=${i + 2}`)
        .then(p => ((p as { data?: Array<Record<string, unknown>> }).data) || [])
        .catch(() => [] as Array<Record<string, unknown>>)
    )
  );
  const all = [...(first.data || []), ...rest.flat()];
  const today = todayISO();
  const rows: ReleaseRow[] = [];
  for (const s of all) {
    // releaseDate viene 'YYYY/MM/DD'
    const raw = String(s.releaseDate || '').replace(/\//g, '-');
    const id = String(s.id || '');
    if (!raw || raw <= today || !id) continue;
    const images = (s.images || {}) as Record<string, unknown>;
    rows.push({
      source: 'pokemon',
      external_key: id,
      title: String(s.name || id),
      release_date: raw,
      url: `https://www.pokemontcg.io/set/${id}`,
      image_url: typeof images.logo === 'string' ? images.logo : null,
      detail: { series: s.series ?? null },
    });
  }
  return rows;
}

async function refreshReleases(admin: ReturnType<typeof createClient>): Promise<{ upserted: number; errors: string[] }> {
  const [magic, pokemon] = await Promise.allSettled([
    fetchScryfallSets(),
    fetchPokemonSets(),
  ]);
  const errors: string[] = [];
  const rows: ReleaseRow[] = [];
  if (magic.status === 'fulfilled') rows.push(...magic.value);
  else errors.push(`scryfall: ${magic.reason}`);
  if (pokemon.status === 'fulfilled') rows.push(...pokemon.value);
  else errors.push(`pokemontcg: ${pokemon.reason}`);
  if (rows.length === 0) return { upserted: 0, errors };

  const now = new Date().toISOString();
  const { error } = await admin
    .from('cached_releases')
    .upsert(
      rows.map(r => ({ ...r, fetched_at: now })),
      { onConflict: 'source,external_key' }
    );
  if (error) errors.push(`upsert: ${error.message}`);

  // limpiar releases pasados hace más de 7 días para no inflar la tabla
  const pruneBefore = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
  await admin.from('cached_releases').delete().lt('release_date', pruneBefore);

  return { upserted: rows.length, errors };
}

async function serveReleases(admin: ReturnType<typeof createClient>) {
  const { data: latest } = await admin
    .from('cached_releases')
    .select('fetched_at')
    .order('fetched_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  const staleMs = STALE_HOURS * 3600000;
  const isStale = !latest?.fetched_at ||
    (Date.now() - new Date(latest.fetched_at).getTime()) > staleMs;

  let refreshed = false;
  let refreshErrors: string[] = [];
  if (isStale) {
    const r = await refreshReleases(admin);
    refreshed = r.upserted > 0 || r.errors.length === 0;
    refreshErrors = r.errors;
  }

  const today = todayISO();
  const { data, error } = await admin
    .from('cached_releases')
    .select('source, external_key, title, release_date, url, image_url, detail')
    .gte('release_date', today)
    .order('release_date', { ascending: true })
    .limit(300);
  if (error) return json({ error: error.message }, 500);

  return json({ ok: true, refreshed, refresh_errors: refreshErrors, count: (data || []).length, releases: data || [] });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return options();
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);

  const admin = createClient(SUPABASE_URL, SERVICE_KEY);

  // modo cron: refresh forzado sin JWT de usuario
  if (CRON_SECRET && req.headers.get('x-cron-secret') === CRON_SECRET) {
    const rl = rateLimit('cron:releases', 4, 3600000);
    if (rl) return rl;
    const r = await refreshReleases(admin);
    return json({ ok: true, ...r });
  }

  const ctx = await requireUser(req);
  if (ctx instanceof Response) return ctx;
  const rl = rateLimit(`user:${ctx.userId}:releases`, 10, 60000);
  if (rl) return rl;

  return serveReleases(admin);
});
