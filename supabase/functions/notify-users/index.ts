import { json, options } from '../_shared/http.ts';
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { sendWebPush, isAllowedPushEndpoint } from '../_shared/webpush.ts';

// notify-users — la invoca pg_cron via pg_net (header x-cron-secret).
// Resume por usuario las notificaciones activadas en
// profiles.preferences.notifications y las envia a su webhook de Discord:
//
//   releases : sets de public.cached_releases (proximos RELEASE_DAYS) cuyo
//              titulo coincide con items en wishlist del usuario.
//   reminders: items in_progress sin tocar hace mas de STALE_DAYS
//              (max 1 mensaje por semana ISO).
//   partner  : actividad (updated_at < 25h) de perfiles de libraries
//              vinculadas (accepted), solo sobre items que el destinatario
//              tambien tiene y que el otro usuario comparte
//              (is_private=false y shared_with vacio o le incluye).
//
// Dedup en public.notification_log: un aviso no se repite.
// Entrega por webhook de Discord (embeds) y/o Web Push segun lo que el
// usuario tenga configurado. Un solo mensaje consolidado por usuario
// por ejecucion (una embed por seccion, max 3).

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const CRON_SECRET = Deno.env.get('CRON_SECRET') || '';
const RELEASE_DAYS = Number(Deno.env.get('NOTIFY_RELEASE_DAYS') || 14);
const STALE_DAYS = Number(Deno.env.get('NOTIFY_STALE_DAYS') || 14);
const MAX_LINES = 8;

const VAPID_PUBLIC_KEY = Deno.env.get('VAPID_PUBLIC_KEY') || '';
const VAPID_PRIVATE_KEY = Deno.env.get('VAPID_PRIVATE_KEY') || '';
const VAPID_SUBJECT = Deno.env.get('VAPID_SUBJECT') || 'mailto:nexuslib@users.noreply.github.com';
const VAPID_READY = !!(VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY);

const STATUS_ES: Record<string, string> = {
  backlog: 'pendiente', in_progress: 'en proceso', completed: 'completado',
};

interface NtfPrefs {
  enabled?: boolean;
  releases?: boolean;
  reminders?: boolean;
  partner?: boolean;
  prices?: boolean;
  discord_webhook?: string | null;
}

function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

function isoWeek(d: Date): string {
  // ISO-8601: semana del jueves; devuelve 'YYYY-Www'
  const date = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dayNum = (date.getUTCDay() + 6) % 7; // lun=0
  date.setUTCDate(date.getUTCDate() - dayNum + 3);
  const firstThu = new Date(Date.UTC(date.getUTCFullYear(), 0, 4));
  firstThu.setUTCDate(firstThu.getUTCDate() - ((firstThu.getUTCDay() + 6) % 7) + 3);
  const week = 1 + Math.round((date.getTime() - firstThu.getTime()) / (7 * 86400000));
  return `${date.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

// normaliza para matching de titulos: minusculas, sin acentos ni signos
function normTitle(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim();
}

function titlesMatch(a: string, b: string): boolean {
  const na = normTitle(a), nb = normTitle(b);
  if (na.length < 5 || nb.length < 5) return false;
  return na === nb || na.includes(nb) || nb.includes(na);
}

function fmtDate(iso: string): string {
  const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const [, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]}`;
}

function validWebhook(url: unknown): url is string {
  return typeof url === 'string' &&
    /^https:\/\/(canary\.|ptb\.)?discord(app)?\.com\/api\/webhooks\/\d+\/[\w-]+/.test(url);
}

async function itemTitles(
  // deno-lint-ignore no-explicit-any
  admin: any,
  ids: string[]
): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  if (!ids.length) return map;
  // en lotes de 200 para no superar limites de URL con bibliotecas grandes
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await admin.from('media_items').select('id, title').in('id', ids.slice(i, i + 200));
    for (const r of data || []) map.set(r.id as string, r.title as string);
  }
  return map;
}

const SITE_ICON = 'https://angellrnzo.github.io/nexuslib/icons/icon-192.png';

// Colores decimales por tipo de seccion (diseno Gemini):
// cyan NexusLib = novedades, violeta = recordatorios, coral = actividad social
const EMBED_COLORS = { release: 6734068, reminder: 12028927, partner: 16747683, price: 5763719 };

interface DiscordEmbed {
  title: string;
  description: string;
  color: number;
  footer?: { text: string };
  author?: { name: string; icon_url?: string };
  timestamp?: string;
}

async function postWebhook(url: string, payload: Record<string, unknown>): Promise<boolean> {
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return options();
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);
  if (!CRON_SECRET || req.headers.get('x-cron-secret') !== CRON_SECRET) {
    return json({ error: 'unauthorized' }, 401);
  }

  const admin = createClient(SUPABASE_URL, SERVICE_KEY);
  const now = Date.now();
  const staleBefore = new Date(now - STALE_DAYS * 86400000).toISOString();
  const partnerSince = new Date(now - 25 * 3600000).toISOString();
  const releaseTo = new Date(now + RELEASE_DAYS * 86400000).toISOString().slice(0, 10);
  const today = todayISO();
  const weekKey = isoWeek(new Date());

  // usuarios con algun canal: webhook valido o suscripcion push
  const { data: profiles, error: pErr } = await admin
    .from('profiles')
    .select('id, username, display_name, preferences')
    .limit(10000);
  if (pErr) return json({ error: pErr.message }, 500);

  const { data: pushRows } = await admin
    .from('push_subscriptions')
    .select('profile_id, endpoint, p256dh, auth')
    .limit(10000);
  const pushByUser = new Map<string, Array<{ endpoint: string; keys: { p256dh: string; auth: string } }>>();
  for (const s of pushRows || []) {
    const list = pushByUser.get(s.profile_id as string) || [];
    list.push({ endpoint: s.endpoint as string, keys: { p256dh: s.p256dh as string, auth: s.auth as string } });
    pushByUser.set(s.profile_id as string, list);
  }

  const recipients = (profiles || []).filter(p => {
    const ntf = (p.preferences as Record<string, unknown> | null)?.notifications as NtfPrefs | undefined;
    return (ntf && validWebhook(ntf.discord_webhook)) || pushByUser.has(p.id as string);
  });
  if (recipients.length === 0) return json({ ok: true, notified: 0 });

  // releases proximos (una sola consulta para todos)
  const { data: releases } = await admin
    .from('cached_releases')
    .select('source, external_key, title, release_date, url')
    .gte('release_date', today)
    .lte('release_date', releaseTo)
    .order('release_date', { ascending: true })
    .limit(10000);

  // ---- prefetch global: una consulta por tabla en vez de ~5 por usuario ----
  // (antes: N recipients x (tracking + log + libs + links + partners + acts))
  const uidList = recipients.map(p => p.id as string);

  const groupByKey = <T>(rows: T[], key: (r: T) => string) => {
    const m = new Map<string, T[]>();
    for (const r of rows) {
      const k = key(r);
      const l = m.get(k) || [];
      l.push(r);
      m.set(k, l);
    }
    return m;
  };

  // consulta por lotes de 200 ids (limite de URL de PostgREST)
  async function fetchByIds(table: string, cols: string, col: string, ids: string[], apply?: (q: unknown) => unknown) {
    const out: Array<Record<string, unknown>> = [];
    for (let i = 0; i < ids.length; i += 200) {
      // deno-lint-ignore no-explicit-any
      let q: any = (admin.from(table) as any).select(cols).in(col, ids.slice(i, i + 200)).limit(100000);
      if (apply) q = (apply as (x: any) => any)(q);
      const { data, error } = await q;
      if (error) throw new Error(`${table}: ${error.message}`);
      out.push(...((data || []) as Array<Record<string, unknown>>));
    }
    return out;
  }

  let trackingRows: Array<Record<string, unknown>> = [];
  let logRowsAll: Array<Record<string, unknown>> = [];
  let libsByUser = new Map<string, Array<Record<string, unknown>>>();
  let partnerLibsByUser = new Map<string, Set<string>>();
  let membByLib = new Map<string, Array<Record<string, unknown>>>();
  let nameByProfile = new Map<string, string>();
  let actsByProfile = new Map<string, Array<Record<string, unknown>>>();
  let titles = new Map<string, string>();
  let wishMetaById = new Map<string, Record<string, unknown>>();
  let linksAll: Array<Record<string, unknown>> = [];
  let catByMediaId = new Map<string, string>();
  let linkByPair = new Map<string, Record<string, unknown>>();
  let activeMediaByProfile = new Map<string, Set<string>>();
  try {
    trackingRows = await fetchByIds('user_media_tracking',
      'profile_id, media_item_id, status, is_wishlisted, is_private, shared_with, updated_at', 'profile_id', uidList);
    libsByUser = groupByKey(
      await fetchByIds('library_members', 'profile_id, library_id', 'profile_id', uidList),
      r => r.profile_id as string);
    logRowsAll = await fetchByIds('notification_log', 'profile_id, kind, dedup_key', 'profile_id', uidList);

    // links accepted (tabla pequena) -> partner libs por usuario
    const { data: allLinks, error: linksErr } = await admin
      .from('library_links')
      .select('owner_library_id, linked_library_id, link_type, visibility')
      .eq('status', 'accepted')
      .limit(10000);
    if (linksErr) throw new Error(`library_links: ${linksErr.message}`);
    linksAll = (allLinks || []) as Array<Record<string, unknown>>;

    const allPartnerLibIds = new Set<string>();
    for (const prof of recipients) {
      const uid = prof.id as string;
      const libIds = (libsByUser.get(uid) || []).map(m => m.library_id as string);
      const pls = new Set<string>();
      for (const l of allLinks || []) {
        for (const mine of libIds) {
          if (l.owner_library_id === mine) pls.add(l.linked_library_id as string);
          if (l.linked_library_id === mine) pls.add(l.owner_library_id as string);
        }
      }
      partnerLibsByUser.set(uid, pls);
      pls.forEach(x => allPartnerLibIds.add(x));
    }

    // miembros (con nombre) de todas las libraries pareja + su actividad reciente
    const partnerMembRows = allPartnerLibIds.size
      ? await fetchByIds('library_members', 'library_id, profile_id, profiles(display_name, username)', 'library_id', [...allPartnerLibIds])
      : [];
    membByLib = groupByKey(partnerMembRows, r => r.library_id as string);
    for (const p of partnerMembRows) {
      const pr = p.profiles as { display_name?: string; username?: string } | null;
      nameByProfile.set(p.profile_id as string, pr?.display_name || pr?.username || 'Pareja');
    }

    const partnerIdsAll = [...nameByProfile.keys()];
    const actsRows = partnerIdsAll.length
      ? await fetchByIds('user_media_tracking',
          'profile_id, media_item_id, status, rating, is_private, shared_with, updated_at',
          'profile_id', partnerIdsAll,
          // deno-lint-ignore no-explicit-any
          (q: any) => q.gte('updated_at', partnerSince).eq('is_private', false))
      : [];
    actsByProfile = groupByKey(actsRows, r => r.profile_id as string);

    // titulos + categoria de todos los items involucrados (tracking propio + actividad pareja)
    const allMediaIds = [...new Set([
      ...trackingRows.map(r => r.media_item_id as string),
      ...actsRows.map(r => r.media_item_id as string),
    ])];
    titles = await itemTitles(admin, allMediaIds);
    const catRows = allMediaIds.length
      ? await fetchByIds('media_items', 'id, category', 'id', allMediaIds)
      : [];
    catByMediaId = new Map(catRows.map(r => [r.id as string, r.category as string]));

    // items activos en las libraries personales de los partners:
    // la actividad solo notifica si el item sigue en SU biblioteca
    const { data: partnerLibRows } = allPartnerLibIds.size
      ? await admin.from('libraries').select('id, kind').in('id', [...allPartnerLibIds])
      : { data: [] };
    const personalPartnerLibs = new Set(
      (partnerLibRows || []).filter((r: any) => r.kind === 'personal').map((r: any) => r.id as string));
    const partnerItemRows = personalPartnerLibs.size
      ? await fetchByIds('library_items', 'library_id, media_item_id', 'library_id',
          [...personalPartnerLibs], (q: any) => q.is('deleted_at', null))
      : [];
    const itemsByLib = groupByKey(partnerItemRows, r => r.library_id as string);
    for (const [libId, rows] of itemsByLib) {
      for (const m of membByLib.get(libId) || []) {
        const pid = m.profile_id as string;
        const set = activeMediaByProfile.get(pid) || new Set<string>();
        for (const r of rows) set.add(r.media_item_id as string);
        activeMediaByProfile.set(pid, set);
      }
    }

    // link (tipo + matriz de visibilidad) por par destinatario|actor:
    // la actividad del partner se filtra por la misma matriz que
    // get_items_merged — un vínculo con status-only no filtra ★rating
    for (const prof of recipients) {
      const uid = prof.id as string;
      const libIds = (libsByUser.get(uid) || []).map(m => m.library_id as string);
      for (const l of linksAll) {
        const lo = l.owner_library_id as string, ll = l.linked_library_id as string;
        const otherLib = libIds.includes(lo) ? ll : (libIds.includes(ll) ? lo : null);
        if (!otherLib) continue;
        for (const m of membByLib.get(otherLib) || []) {
          const pid = m.profile_id as string;
          if (pid !== uid && !linkByPair.has(`${uid}|${pid}`)) {
            linkByPair.set(`${uid}|${pid}`, l);
          }
        }
      }
    }

    // metadata de items en wishlist (alerta de precio: solo Juegos)
    const wishIds = [...new Set(trackingRows
      .filter(r => r.is_wishlisted)
      .map(r => r.media_item_id as string))];
    const wishRows = wishIds.length
      ? await fetchByIds('media_items', 'id, category, metadata', 'id', wishIds)
      : [];
    wishMetaById = new Map(
      wishRows.filter(r => r.category === 'Juegos')
        .map(r => [r.id as string, (r.metadata || {}) as Record<string, unknown>])
    );
  } catch (e) {
    return json({ error: `prefetch: ${(e as Error).message}` }, 500);
  }

  // dedup keys por usuario
  const sentByUser = new Map<string, Set<string>>();
  for (const r of logRowsAll) {
    const k = `${r.kind}|${r.dedup_key}`;
    const s = sentByUser.get(r.profile_id as string) || new Set<string>();
    s.add(k);
    sentByUser.set(r.profile_id as string, s);
  }
  // tracking por usuario (re-indexado desde el fetch global)
  const trackingByUser = groupByKey(trackingRows, r => r.profile_id as string);

  let notified = 0;
  const errors: string[] = [];

  for (const prof of recipients) {
    try {
      const ntf = (((prof.preferences as Record<string, unknown> | null) || {}).notifications || {}) as NtfPrefs;
      if (ntf.enabled === false) continue; // interruptor maestro apagado
      const uid = prof.id as string;
      const webhook = validWebhook(ntf.discord_webhook) ? ntf.discord_webhook : null;

      // datos del prefetch global (sin consultas por usuario)
      const myItems = (trackingByUser.get(uid) || []) as Array<Record<string, unknown>>;
      const myItemIds = new Set(myItems.map(r => r.media_item_id as string));
      const itemTitle = (r: Record<string, unknown>) =>
        titles.get(r.media_item_id as string) || '?';

      const sentKeys = sentByUser.get(uid) || new Set<string>();
      const pendingLogs: Array<{ profile_id: string; kind: string; dedup_key: string }> = [];

      const sections: string[] = [];
      const embeds: DiscordEmbed[] = [];

      // ---- releases: wishlist ∩ cached_releases ----
      if (ntf.releases !== false && releases && releases.length) {
        const wishlist = myItems.filter(r => r.is_wishlisted);
        const hits: string[] = [];
        const hitKeys = new Set<string>();
        for (const rel of releases) {
          if (hits.length >= MAX_LINES) break;
          const key = `rel:${rel.source}:${rel.external_key}`;
          if (sentKeys.has(`release|${key}`) || hitKeys.has(key)) continue;
          const match = wishlist.find(w => titlesMatch(itemTitle(w), rel.title));
          if (match) {
            hitKeys.add(key);
            hits.push(`• [${rel.title}](${rel.url || '#'}) — estrena ${fmtDate(rel.release_date)}`);
            pendingLogs.push({ profile_id: uid, kind: 'release', dedup_key: key });
          }
        }
        if (hits.length) {
          sections.push(`**Novedades en tu lista de deseos**\n${hits.join('\n')}`);
          embeds.push({
            title: '✨ Novedades en tu lista de deseos',
            description: hits.join('\n').slice(0, 3900),
            color: EMBED_COLORS.release,
            footer: { text: 'Revisa tu lista de deseos en NexusLib' },
          });
        }
      }

      // ---- prices: wishlist Juegos en su minimo historico ----
      // condition: precio actual (Steam USD) <= minimo historico ITAD y el
      // minimo supuso un descuento real (cut >= 15%) — evita alertar juegos
      // cuyo "minimo" es simplemente su precio de lanzamiento
      if (ntf.prices !== false) {
        const wishlistJ = myItems.filter(r =>
          r.is_wishlisted && wishMetaById.has(r.media_item_id as string));
        const hits: string[] = [];
        const hitKeys = new Set<string>();
        for (const w of wishlistJ) {
          if (hits.length >= MAX_LINES) break;
          const mid = w.media_item_id as string;
          const md = wishMetaById.get(mid) || {};
          const cur = Number(md.price_amount);
          const lowAmt = Number(md.price_low_amount);
          const cut = Number(md.price_low_cut) || 0;
          if (!(cur > 0) || !(lowAmt > 0) || cut < 15 || cur > lowAmt + 0.005) continue;
          const key = `low:${mid}:${md.price_low_date || ''}:${lowAmt}`;
          if (sentKeys.has(`pricedrop|${key}`) || hitKeys.has(key)) continue;
          hitKeys.add(key);
          hits.push(`• **${itemTitle(w)}** — ${md.price_low || ''} (−${cut}% · mín. histórico${md.price_low_shop ? ' · ' + md.price_low_shop : ''})`);
          pendingLogs.push({ profile_id: uid, kind: 'pricedrop', dedup_key: key });
        }
        if (hits.length) {
          sections.push(`**En su mínimo histórico**\n${hits.join('\n')}`);
          embeds.push({
            title: '🏷️ En su mínimo histórico',
            description: hits.join('\n').slice(0, 3900),
            color: EMBED_COLORS.price,
            footer: { text: 'Ofertas en tu lista de deseos — NexusLib' },
          });
        }
      }

      // ---- reminders: in_progress stale (1/semana) ----
      if (ntf.reminders !== false) {
        const key = `rem:${weekKey}`;
        if (!sentKeys.has(`reminder|${key}`)) {
          const stale = myItems.filter(r =>
            r.status === 'in_progress' && (r.updated_at as string) < staleBefore);
          if (stale.length) {
            const days = Math.floor((now - Math.min(...stale.map(r => new Date(r.updated_at as string).getTime()))) / 86400000);
            const top = stale
              .sort((a, b) => String(a.updated_at).localeCompare(String(b.updated_at)))
              .slice(0, 5)
              .map(r => `• ${itemTitle(r)}`)
              .join('\n');
            const remDesc = `${stale.length} item(s) en proceso — el más antiguo hace ${days} días.\n${top}`;
            sections.push(`**Llevas tiempo sin avanzar**\n${remDesc}`);
            embeds.push({
              title: '⏳ Llevas tiempo sin avanzar',
              description: remDesc.slice(0, 3900),
              color: EMBED_COLORS.reminder,
              footer: { text: 'Ánimo, tú puedes retomarlos' },
            });
            pendingLogs.push({ profile_id: uid, kind: 'reminder', dedup_key: key });
          }
        }
      }

      // ---- partner: actividad reciente en items compartidos ----
      if (ntf.partner !== false) {
        // datos del prefetch: libs propias, links aceptados y miembros pareja
        const libIds = (libsByUser.get(uid) || []).map(m => m.library_id as string);
        const partnerLibIds = partnerLibsByUser.get(uid) || new Set<string>();

        if (partnerLibIds.size) {
          // partners = miembros de las libraries pareja (menos yo)
          const partnerIds = new Set<string>();
          for (const pl of partnerLibIds) {
            for (const m of membByLib.get(pl) || []) {
              if (m.profile_id !== uid) partnerIds.add(m.profile_id as string);
            }
          }

          if (partnerIds.size) {
            const acts = [...partnerIds].flatMap(pid => actsByProfile.get(pid) || []);

            const lines: string[] = [];
            const seen = new Set<string>();
            for (const a of acts) {
                const mid = a.media_item_id as string;
                if (!myItemIds.has(mid)) continue; // solo items que el destinatario tambien tiene
                // el item debe seguir ACTIVO en la biblioteca del actor
                if (!activeMediaByProfile.get(a.profile_id as string)?.has(mid)) continue;
                // link (tipo + matriz de visibilidad) por par destinatario|actor —
                // la actividad del partner se filtra por la misma matriz que
                // get_items_merged — un vínculo con status-only no filtra ★rating
                const link = linkByPair.get(`${uid}|${a.profile_id as string}`);
                if (!link) continue;
                const isPareja = link.link_type === 'pareja';
                // semantica mig 34 (igual que get_items_merged): para vinculos
                // NO-pareja shared_with NULL/vacio = NO compartido (opt-in por
                // item); pareja ignora shared_with por completo
                const sw = a.shared_with as string[] | null;
                if (!isPareja && (!sw || !sw.length || !sw.includes(uid))) continue;
                const catVis = (((link.visibility as Record<string, unknown>) || {})[catByMediaId.get(mid) || ''] || {}) as Record<string, unknown>;
                const canStatus = catVis.status !== undefined ? !!catVis.status : isPareja;
                const canRating = catVis.rating !== undefined ? !!catVis.rating : isPareja;
                const pkey = `${mid}:${a.profile_id}`;
                if (seen.has(pkey)) continue;
                seen.add(pkey);
                // dedup por fecha del updated_at del actor: la ventana de
                // actividad es 25h y la corrida es diaria — con la fecha de hoy
                // una misma actualizacion se notificaba dos veces
                const dkey = `act:${mid}:${a.profile_id}:${String(a.updated_at).slice(0, 10)}`;
                if (sentKeys.has(`partner|${dkey}`)) continue;
                const title = titles.get(mid) || '?';
                const who = nameByProfile.get(a.profile_id as string) || 'Pareja';
                const bits = [`${who} actualizó **${title}**`];
                if (canStatus && a.status) bits.push(`→ ${STATUS_ES[a.status as string] || a.status}`);
                if (canRating && a.rating != null) bits.push(`★${a.rating}`);
                if (bits.length === 1) continue; // nada compartible -> no notificar
                lines.push(`• ${bits.join(' ')}`);
                pendingLogs.push({ profile_id: uid, kind: 'partner', dedup_key: dkey });
                if (lines.length >= MAX_LINES) break;
              }
              if (lines.length) {
                sections.push(`**Actividad de tu pareja**\n${lines.join('\n')}`);
                embeds.push({
                  title: '👥 Actividad de tu pareja',
                  description: lines.join('\n').slice(0, 3900),
                  color: EMBED_COLORS.partner,
                  footer: { text: 'NexusLib • Biblioteca compartida' },
                });
              }
            }
          }
        }

      if (!sections.length) continue;

      const uname = (prof.username as string) || '';
      // cuerpo plano para la notificacion push (sin markdown)
      const pushBody = sections.join('\n')
        .replace(/\*\*/g, '')
        .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
        .slice(0, 280);

      let delivered = false;

      if (webhook && embeds.length) {
        // branding en la primera embed + timestamp (diseno: una embed por seccion)
        embeds[0].author = { name: 'NexusLib', icon_url: SITE_ICON };
        embeds[0].timestamp = new Date(now).toISOString();
        const payload = {
          username: 'NexusLib',
          avatar_url: SITE_ICON,
          embeds,
          allowed_mentions: { parse: [] as string[] },
        };
        if (await postWebhook(webhook, payload)) delivered = true;
        else errors.push(`${uname || uid}: webhook fail`);
      }

      const subs = pushByUser.get(uid) || [];
      if (subs.length) {
        if (!VAPID_READY) {
          errors.push('VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY no configurados');
        } else {
          for (const s of subs) {
            // defensa en profundidad: suscripciones guardadas antes del
            // filtro de push-subscribe (o insertadas por service role)
            if (!isAllowedPushEndpoint(s.endpoint)) continue;
            try {
              const r = await sendWebPush(
                { endpoint: s.endpoint, keys: s.keys },
                {
                  title: 'NexusLib',
                  body: pushBody,
                  icon: '/icons/icon-192.png',
                  badge: '/icons/icon-192.png',
                  url: '/',
                  tag: 'nexuslib-daily',
                },
                { publicKey: VAPID_PUBLIC_KEY, privateKey: VAPID_PRIVATE_KEY, subject: VAPID_SUBJECT },
                86400
              );
              if (r.ok) delivered = true;
              else if (r.gone) {
                // suscripcion muerta: limpiar
                await admin.from('push_subscriptions').delete().eq('endpoint', s.endpoint);
              } else {
                errors.push(`${uname || uid}: push ${r.status || 'fail'}`);
              }
            } catch (e) {
              errors.push(`${uname || uid}: push ${(e as Error).message.slice(0, 80)}`);
            }
          }
        }
      }

      if (!delivered) continue; // ningun canal ok: no loggear, reintenta manana
      if (pendingLogs.length) {
        const { error: lErr } = await admin.from('notification_log').upsert(pendingLogs, { onConflict: 'profile_id,kind,dedup_key', ignoreDuplicates: true });
        if (lErr) errors.push(`${uid}: log ${lErr.message}`);
      }
      notified++;
      await new Promise(r => setTimeout(r, 300)); // rate limit friendly
    } catch (e) {
      errors.push(`${prof.username || prof.id}: ${(e as Error).message}`);
    }
  }

  // ---- monitoreo client_errors: spike en 24h -> alerta a Discord ----
  // (canal dedicado DISCORD_ERRORS_CHANNEL_ID; sin él solo queda en logs)
  try {
    const dayAgo = new Date(Date.now() - 86400000).toISOString();
    const { count } = await admin
      .from('client_errors')
      .select('id', { count: 'exact', head: true })
      .gte('created_at', dayAgo);
    const n = count || 0;
    if (n >= 10) {
      const botToken = Deno.env.get('DISCORD_BOT_TOKEN') || '';
      const errChannel = Deno.env.get('DISCORD_ERRORS_CHANNEL_ID') || '';
      if (botToken && errChannel) {
        const { data: top } = await admin
          .from('client_errors')
          .select('message')
          .gte('created_at', dayAgo)
          .order('created_at', { ascending: false })
          .limit(3);
        const lines = (top || []).map((r: any) => `• ${String(r.message).slice(0, 120)}`).join('\n');
        await fetch(`https://discord.com/api/v10/channels/${errChannel}/messages`, {
          method: 'POST',
          headers: { 'Authorization': `Bot ${botToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            embeds: [{
              title: 'NexusLib — picos de errores cliente',
              description: `${n} errores en las últimas 24h.\n${lines}`,
              color: 15158332,
              timestamp: new Date().toISOString(),
            }],
          }),
          signal: AbortSignal.timeout(10000),
        });
      }
      console.log(`client_errors spike: ${n} en 24h`);
    }
  } catch (e) {
    console.log('client_errors check failed:', (e as Error).message);
  }

  return json({ ok: errors.length === 0, notified, errors });
});
