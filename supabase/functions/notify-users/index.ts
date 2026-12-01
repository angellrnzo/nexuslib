import { json, options } from '../_shared/http.ts';
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { sendWebPush } from '../_shared/webpush.ts';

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
  admin: ReturnType<typeof createClient>,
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
const EMBED_COLORS = { release: 6734068, reminder: 12028927, partner: 16747683 };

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

  let notified = 0;
  const errors: string[] = [];

  for (const prof of recipients) {
    try {
      const ntf = ((prof.preferences as Record<string, unknown>).notifications || {}) as NtfPrefs;
      if (ntf.enabled === false) continue; // interruptor maestro apagado
      const uid = prof.id as string;
      const webhook = validWebhook(ntf.discord_webhook) ? ntf.discord_webhook : null;

      // tracking propio + titulos (embed no fiable: consultas separadas)
      const { data: mine, error: tErr } = await admin
        .from('user_media_tracking')
        .select('media_item_id, status, is_wishlisted, is_private, shared_with, updated_at')
        .eq('profile_id', uid);
      if (tErr) throw new Error(`tracking: ${tErr.message}`);
      const myItems = (mine || []) as Array<Record<string, unknown>>;
      const titles = await itemTitles(admin, myItems.map(r => r.media_item_id as string));
      const myItemIds = new Set(myItems.map(r => r.media_item_id as string));
      const itemTitle = (r: Record<string, unknown>) =>
        titles.get(r.media_item_id as string) || '?';

      // dedup keys ya enviadas
      const { data: logRows, error: logErr } = await admin
        .from('notification_log')
        .select('kind, dedup_key')
        .eq('profile_id', uid)
        .limit(10000);
      if (logErr) errors.push(`${prof.username || uid}: dedup ${logErr.message.slice(0, 60)}`);
      const sentKeys = new Set((logRows || []).map(r => `${r.kind}|${r.dedup_key}`));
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
        // libraries del usuario
        const { data: memberships, error: mErr } = await admin
          .from('library_members')
          .select('library_id')
          .eq('profile_id', uid);
        if (mErr) errors.push(`${prof.username || uid}: partner libs ${mErr.message.slice(0, 60)}`);
        const libIds = (memberships || []).map(m => m.library_id as string);

        if (libIds.length) {
          // links accepted donde el usuario participa (en cualquier direccion)
          const { data: links, error: lErr2 } = await admin
            .from('library_links')
            .select('owner_library_id, linked_library_id')
            .eq('status', 'accepted')
            .or(`owner_library_id.in.(${libIds.join(',')}),linked_library_id.in.(${libIds.join(',')})`);
          if (lErr2) errors.push(`${prof.username || uid}: partner links ${lErr2.message.slice(0, 60)}`);

          const partnerLibIds = new Set<string>();
          for (const l of links || []) {
            for (const mine of libIds) {
              if (l.owner_library_id === mine) partnerLibIds.add(l.linked_library_id as string);
              if (l.linked_library_id === mine) partnerLibIds.add(l.owner_library_id as string);
            }
          }

          if (partnerLibIds.size) {
            const { data: partners, error: pErr2 } = await admin
              .from('library_members')
              .select('profile_id, profiles(display_name, username)')
              .in('library_id', [...partnerLibIds])
              .neq('profile_id', uid);
            if (pErr2) errors.push(`${prof.username || uid}: partner members ${pErr2.message.slice(0, 60)}`);

            const partnerIds = [...new Set((partners || []).map(p => p.profile_id as string))];
            if (partnerIds.length) {
              const nameOf = new Map<string, string>();
              for (const p of partners || []) {
                const pr = p.profiles as { display_name?: string; username?: string } | null;
                nameOf.set(p.profile_id as string, pr?.display_name || pr?.username || 'Pareja');
              }

              const { data: acts, error: aErr } = await admin
                .from('user_media_tracking')
                .select('profile_id, media_item_id, status, rating, is_private, shared_with, updated_at')
                .in('profile_id', partnerIds)
                .gte('updated_at', partnerSince)
                .eq('is_private', false);
              if (aErr) throw new Error(`partner: ${aErr.message}`);
              const actTitles = await itemTitles(admin,
                [...new Set((acts || []).map(a => a.media_item_id as string))]);

              const lines: string[] = [];
              const seen = new Set<string>();
              for (const a of acts || []) {
                const mid = a.media_item_id as string;
                if (!myItemIds.has(mid)) continue; // solo items que el destinatario tambien tiene
                const sw = a.shared_with as string[] | null;
                if (sw && sw.length && !sw.includes(uid)) continue; // opt-in por item
                const pkey = `${mid}:${a.profile_id}`;
                if (seen.has(pkey)) continue;
                seen.add(pkey);
                // dedup por fecha del updated_at del actor: la ventana de
                // actividad es 25h y la corrida es diaria — con la fecha de hoy
                // una misma actualizacion se notificaba dos veces
                const dkey = `act:${mid}:${a.profile_id}:${String(a.updated_at).slice(0, 10)}`;
                if (sentKeys.has(`partner|${dkey}`)) continue;
                const title = actTitles.get(mid) || '?';
                const who = nameOf.get(a.profile_id as string) || 'Pareja';
                const bits = [`${who} actualizó **${title}**`];
                if (a.status) bits.push(`→ ${STATUS_ES[a.status as string] || a.status}`);
                if (a.rating != null) bits.push(`★${a.rating}`);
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

  return json({ ok: errors.length === 0, notified, errors });
});
