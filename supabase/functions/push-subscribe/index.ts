import { json, options, requireUser, errMsg } from '../_shared/http.ts';
import { isAllowedPushEndpoint } from '../_shared/webpush.ts';

// push-subscribe — gestiona las suscripciones Web Push del usuario.
//
//  GET  (JWT): devuelve { vapid_public_key } para pushManager.subscribe.
//  POST (JWT): body = PushSubscription.toJSON() -> upsert en
//               push_subscriptions (endpoint unico; si el mismo navegador
//               cambia de cuenta, la suscripcion pasa al usuario actual).
//               body = { action:'remove', endpoint } -> borra la suscripcion.
//               (DELETE con body no pasa limpio por functions.invoke)
//
// La clave privada VAPID vive solo en secrets (VAPID_PRIVATE_KEY);
// aqui solo se expone la publica, que por diseno es publica.

const VAPID_PUBLIC_KEY = Deno.env.get('VAPID_PUBLIC_KEY') || '';

function sanitizeSub(body: Record<string, unknown>) {
  const keys = (body.keys || {}) as Record<string, unknown>;
  const endpoint = typeof body.endpoint === 'string' ? body.endpoint : '';
  const p256dh = typeof keys.p256dh === 'string' ? keys.p256dh : '';
  const auth = typeof keys.auth === 'string' ? keys.auth : '';
  if (!endpoint.startsWith('https://') || !p256dh || !auth) return null;
  // SSRF guard: solo endpoints de push services conocidos
  if (!isAllowedPushEndpoint(endpoint)) return null;
  return { endpoint, p256dh, auth };
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return options();
  if (!['GET', 'POST'].includes(req.method)) {
    return json({ error: 'method not allowed' }, 405);
  }

  const ctx = await requireUser(req);
  if (ctx instanceof Response) return ctx;
  const admin = ctx.admin;

  if (req.method === 'GET') {
    return json({ ok: true, vapid_public_key: VAPID_PUBLIC_KEY });
  }

  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { return json({ error: 'bad json' }, 400); }

  // POST — upsert por endpoint, o baja con { action:'remove', endpoint }
  if (body.action === 'remove') {
    const endpoint = typeof body.endpoint === 'string' ? body.endpoint : '';
    if (!endpoint) return json({ error: 'endpoint required' }, 400);
    const { error } = await admin
      .from('push_subscriptions')
      .delete()
      .eq('profile_id', ctx.userId)
      .eq('endpoint', endpoint);
    if (error) return json({ error: errMsg(error, 'delete failed') }, 500);
    return json({ ok: true });
  }

  const sub = sanitizeSub(body);
  if (!sub) return json({ error: 'invalid subscription' }, 400);
  const ua = req.headers.get('user-agent')?.slice(0, 300) || null;
  const { error } = await admin
    .from('push_subscriptions')
    .upsert({
      profile_id: ctx.userId,
      endpoint: sub.endpoint,
      p256dh: sub.p256dh,
      auth: sub.auth,
      user_agent: ua,
    }, { onConflict: 'endpoint' });
  if (error) return json({ error: errMsg(error, 'upsert failed') }, 500);
  return json({ ok: true });
});
