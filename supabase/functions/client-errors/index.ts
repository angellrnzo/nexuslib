import { json, options, requireUser, rateLimit } from '../_shared/http.ts';

// Recibe errores JS del cliente (window.onerror / unhandledrejection)
// y los persiste en client_errors para monitoreo en prod.
Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return options();
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);

  const ctx = await requireUser(req);
  if (ctx instanceof Response) return ctx;
  const _rl = rateLimit(ctx.userId + ':client-errors', 30, 60000);
  if (_rl) return _rl;

  try {
    const body = await req.json();
    const message = String(body.message || '').slice(0, 1000);
    if (!message) return json({ error: 'message requerido' }, 400);

    const { error } = await ctx.admin.from('client_errors').insert({
      user_id: ctx.userId,
      message,
      source: String(body.source || '').slice(0, 500) || null,
      stack: String(body.stack || '').slice(0, 8000) || null,
      user_agent: String(body.userAgent || req.headers.get('user-agent') || '').slice(0, 500) || null,
      path: String(body.path || '').slice(0, 500) || null,
    });
    if (error) return json({ error: error.message }, 500);
    return json({ ok: true });
  } catch (e) {
    return json({ error: (e as Error).message || 'error' }, 500);
  }
});
