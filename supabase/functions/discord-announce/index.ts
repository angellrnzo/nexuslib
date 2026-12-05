import { json, options } from '../_shared/http.ts';
import { createClient } from 'jsr:@supabase/supabase-js@2';

// discord-announce — la invoca pg_cron via pg_net (header x-cron-secret).
// Publica en el canal de Discord los sets de TCG que estrenan en los
// proximos ANNOUNCE_DAYS dias (default 7), leidos de public.cached_releases
// (la misma cache que alimenta releases-calendar).
// Auth: bot token de Discord en secret DISCORD_BOT_TOKEN (Send Messages).

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const CRON_SECRET = Deno.env.get('CRON_SECRET') || '';
const DISCORD_BOT_TOKEN = Deno.env.get('DISCORD_BOT_TOKEN') || '';
const DISCORD_CHANNEL_ID = Deno.env.get('DISCORD_CHANNEL_ID') || '';
const ANNOUNCE_DAYS = Number(Deno.env.get('ANNOUNCE_DAYS') || 7);

const SOURCE_LABEL: Record<string, string> = { magic: 'Magic: The Gathering', pokemon: 'Pokémon TCG' };

function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

function fmtDate(iso: string): string {
  // 'YYYY-MM-DD' -> 'DD Mon' legible sin dependencias
  const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]}`;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return options();
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);
  if (!CRON_SECRET || req.headers.get('x-cron-secret') !== CRON_SECRET) {
    return json({ error: 'unauthorized' }, 401);
  }
  if (!DISCORD_BOT_TOKEN) return json({ error: 'DISCORD_BOT_TOKEN no configurado' }, 503);
  if (!DISCORD_CHANNEL_ID) return json({ error: 'DISCORD_CHANNEL_ID no configurado' }, 503);

  const admin = createClient(SUPABASE_URL, SERVICE_KEY);
  const from = todayISO();
  const to = new Date(Date.now() + ANNOUNCE_DAYS * 86400000).toISOString().slice(0, 10);

  // solo sets no anunciados aún — announced_at es el dedup persistente
  // (un re-run manual o un cambio de ventana no re-anuncia lo ya enviado)
  const { data: rows, error } = await admin
    .from('cached_releases')
    .select('source, external_key, title, release_date, url, detail')
    .gte('release_date', from)
    .lt('release_date', to)
    .is('announced_at', null)
    .order('release_date', { ascending: true });
  if (error) return json({ error: error.message }, 500);
  if (!rows || rows.length === 0) return json({ ok: true, announced: 0 });

  // agrupar por fecha -> un mensaje por dia (max ~1900 chars por mensaje)
  const byDay = new Map<string, typeof rows>();
  for (const r of rows) {
    const list = byDay.get(r.release_date) || [];
    list.push(r);
    byDay.set(r.release_date, list);
  }

  let sent = 0;
  const errors: string[] = [];
  const markAnnounced = async (items: typeof rows) => {
    for (const it of items) {
      await admin.from('cached_releases')
        .update({ announced_at: new Date().toISOString() })
        .eq('source', it.source).eq('external_key', it.external_key);
    }
  };
  for (const [day, items] of [...byDay.entries()].sort()) {
    // partir el dia en bloques que quepan en 2000 chars
    let chunk: string[] = [];
    let chunkItems: typeof items = [];
    let len = 0;
    const flush = async () => {
      if (!chunk.length) return;
      const content = `**Estrenos TCG — ${fmtDate(day)}**\n` + chunk.join('\n');
      const res = await fetch(`https://discord.com/api/v10/channels/${DISCORD_CHANNEL_ID}/messages`, {
        method: 'POST',
        headers: { 'Authorization': `Bot ${DISCORD_BOT_TOKEN}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: content.slice(0, 2000), allowed_mentions: { parse: [] } }),
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) errors.push(`${day}: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
      else { sent++; await markAnnounced(chunkItems); }
      chunk = []; chunkItems = []; len = 0;
    };
    for (const it of items) {
      const label = SOURCE_LABEL[it.source] || it.source;
      const line = it.url ? `• [${it.title}](${it.url}) — ${label}` : `• **${it.title}** — ${label}`;
      if (len + line.length + 1 > 1900) await flush();
      chunk.push(line); chunkItems.push(it); len += line.length + 1;
    }
    await flush();
    await new Promise(r => setTimeout(r, 400)); // rate limit friendly
  }

  return json({ ok: errors.length === 0, announced: sent, errors });
});
