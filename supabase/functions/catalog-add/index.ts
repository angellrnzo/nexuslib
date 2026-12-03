import {
  buscarCatalogoExterno, extraerIdDirecto, obtenerMetadataDetallada,
  obtenerMetadataParIdiomas, flatMetaToRow, Category, Lang,
} from '../_shared/providers.ts';
import { json, options, requireUser, rateLimit, errMsg } from '../_shared/http.ts';

const CATEGORIES: Category[] = ['Juegos', 'Peliculas_Series', 'Libros', 'Mangas', 'Coleccionables'];
const COLLECTIBLE_PROVIDERS = new Set([
  'bgg', 'boardgamegeek', 'bgdb', 'scryfall', 'pokemontcg', 'comicvine',
  'discogs', 'vendortools', 'rebrickable'
]);

// libraries personales donde se inserta el item:
//   - la mía
//   - las de vínculos 'pareja' aceptados (paridad con el Sheet compartido de v1)
// Devuelve { mine, all }: `mine` = solo las mías (para el check "ya existe" —
// si la pareja lo tiene y yo no, el alta debe proceder y crear MI fila);
// `all` = destino de inserción (mías + parejas).
async function targetLibraries(admin: any, userId: string): Promise<{ mine: string[]; all: string[] }> {
  const { data: mem } = await admin
    .from('library_members').select('library_id, libraries!inner(kind)')
    .eq('profile_id', userId);
  const myLibs = (mem || []).filter((m: any) => m.libraries?.kind === 'personal')
    .map((m: any) => m.library_id);
  if (!myLibs.length) return { mine: [], all: [] };

  const libs = new Set<string>(myLibs);
  const { data: links } = await admin
    .from('library_links').select('owner_library_id, linked_library_id')
    .eq('status', 'accepted').eq('link_type', 'pareja')
    .in('owner_library_id', myLibs);
  for (const l of links || []) {
    const candidate = myLibs.includes(l.owner_library_id) ? l.linked_library_id : l.owner_library_id;
    libs.add(candidate);
  }
  // también links donde yo soy el linked_library_id
  const { data: links2 } = await admin
    .from('library_links').select('owner_library_id, linked_library_id')
    .eq('status', 'accepted').eq('link_type', 'pareja')
    .in('linked_library_id', myLibs);
  for (const l of links2 || []) libs.add(l.owner_library_id);

  // filtrar: solo libraries kind='personal'
  const { data: libRows } = await admin
    .from('libraries').select('id, kind').in('id', [...libs]);
  const all = (libRows || []).filter((r: any) => r.kind === 'personal').map((r: any) => r.id);
  return { mine: myLibs, all };
}

async function ensureLibraryItem(admin: any, libraryId: string, mediaItemId: string, userId: string) {
  const { data: existing } = await admin
    .from('library_items').select('id, deleted_at')
    .eq('library_id', libraryId).eq('media_item_id', mediaItemId)
    .maybeSingle();
  if (!existing) {
    const ins = await admin.from('library_items').insert({
      library_id: libraryId, media_item_id: mediaItemId, added_by: userId,
    });
    if (ins.error) {
      // race: otro add concurrente creó la fila (índice único parcial) —
      // verificar que existe y seguir; solo propagar si de verdad falló
      const { data: chk } = await admin
        .from('library_items').select('id, deleted_at')
        .eq('library_id', libraryId).eq('media_item_id', mediaItemId)
        .maybeSingle();
      if (!chk) throw new Error(ins.error.message);
      if (chk.deleted_at) {
        await admin.from('library_items')
          .update({ deleted_at: null }).eq('id', chk.id);
      }
    }
  } else if (existing.deleted_at) {
    await admin.from('library_items')
      .update({ deleted_at: null }).eq('id', existing.id);
  }
}

async function findMediaItem(admin: any, category: Category, provider: string, externalId: string) {
  const { data } = await admin
    .from('media_items').select('id, title, metadata')
    .eq('category', category).eq('provider', provider).eq('external_id', externalId)
    .maybeSingle();
  return data;
}

// metadata "vieja" = sin catalog_lang, o sin i18n en categorías que sí localizan.
// En ese caso el add refresca la ficha compartida (auto-reparación del catálogo).
function metadataStale(category: Category, item: any): boolean {
  const m = item && item.metadata;
  if (!m || !m.catalog_lang) return true;
  if ((category === 'Juegos' || category === 'Peliculas_Series') && !m.i18n) return true;
  return false;
}

async function refreshExisting(admin: any, item: any, row: any) {
  await admin.from('media_items').update({
    title: row.title, cover_url: row.cover_url, trailer_url: row.trailer_url,
    metadata: row.metadata, metadata_updated_at: new Date().toISOString(),
  }).eq('id', item.id);
}

async function alreadyInLibrary(admin: any, libraryIds: string[], externalId: string, category: Category): Promise<boolean> {
  const { data } = await admin
    .from('library_items')
    .select('id, media_items!inner(category, external_id)')
    .in('library_id', libraryIds).is('deleted_at', null)
    .eq('media_items.category', category).eq('media_items.external_id', externalId)
    .limit(1);
  return (data || []).length > 0;
}

// Para coleccionables: si no hay metadata detallada, usar datos del search
async function handleCollectible(admin: any, userId: string, targets: { mine: string[]; all: string[] }, input: string, lang: Lang, authHeader: string) {
  // Si es manual-full:{json}, crear con metadata completa
  if (input.startsWith('manual-full:')) {
    try {
      const meta = JSON.parse(input.slice(12)); // quitar 'manual-full:'
      return await addManualCollectibleFull(admin, userId, targets.all, meta);
    } catch (e) {
      return json({ success: false, msg: 'Error parseando datos manuales.' }, 400);
    }
  }

  // Si es manual-edit:{json}, actualizar un coleccionable manual existente
  if (input.startsWith('manual-edit:')) {
    try {
      const meta = JSON.parse(input.slice(12)); // quitar 'manual-edit:'
      return await editManualCollectible(admin, userId, targets.mine, meta);
    } catch (e) {
      return json({ success: false, msg: 'Error parseando datos manuales.' }, 400);
    }
  }
  
  // Si es manual:título, crear directamente sin buscar en APIs
  if (input.startsWith('manual:')) {
    const title = input.slice(7); // quitar 'manual:'
    return await addManualCollectible(admin, userId, targets.all, title);
  }

  // external_id 'manual-xxx' ya almacenado: no es resoluble por APIs —
  // crear otro manual-* con el id como título sería basura duplicada
  if (/^manual-[a-z0-9]+$/i.test(input)) {
    return json({ success: false, msg: 'Este elemento manual ya existe en el catálogo.' });
  }

  // Id directo 'provider-extid' (resultado de búsqueda clicado en la UI):
  // resolver metadata del provider sin re-buscar — si no, el composite
  // caería como query de texto y terminaría en un item manual basura.
  const directMeta = await obtenerMetadataDetallada('Coleccionables', input, lang).catch(() => null);
  if (directMeta) {
    const row = flatMetaToRow('Coleccionables', directMeta);
    row.metadata.catalog_lang = lang;
    if (await alreadyInLibrary(admin, targets.mine, row.external_id, 'Coleccionables')) {
      return json({ success: false, msg: 'Este elemento ya está en tu biblioteca.' });
    }
    let item = await findMediaItem(admin, 'Coleccionables', row.provider, row.external_id);
    if (!item) {
      const ins = await admin.from('media_items').insert({
        category: 'Coleccionables', provider: row.provider, external_id: row.external_id,
        title: row.title, cover_url: row.cover_url, trailer_url: row.trailer_url,
        metadata: row.metadata, metadata_updated_at: new Date().toISOString(),
      }).select('id, title').single();
      if (ins.error) {
        item = await findMediaItem(admin, 'Coleccionables', row.provider, row.external_id);
        if (!item) throw new Error(ins.error.message);
      } else {
        item = ins.data;
      }
    }
    for (const libId of targets.all) await ensureLibraryItem(admin, libId, item.id, userId);
    return json({ success: true, msg: '¡Añadido: ' + item.title + '!', media_id: item.id, title: item.title });
  }

  // Id de provider conocido que NO resolvió (429/red/provider caído):
  // no seguir como query de texto — terminaría en item manual basura
  // titulado 'bgdb-catan'. Devolver error para que el usuario reintente.
  const provPref = input.match(/^([a-z][a-z0-9]*)-/i);
  if (provPref && COLLECTIBLE_PROVIDERS.has(provPref[1].toLowerCase())) {
    return json({ success: false, msg: 'No se pudo cargar la ficha del proveedor. Inténtalo de nuevo.' }, 502);
  }

  // Llamar a collectibles-search Edge Function.
  // OJO: requiere JWT de USUARIO (requireUser) — el service_role daría 401
  // y todo alta por texto caería al fallback manual silenciosamente.
  const res = await fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/collectibles-search`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': authHeader || `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}` },
    body: JSON.stringify({ query: input, lang })
  });
  
  if (!res.ok) {
    // Si la Edge Function falla, usar fallback manual
    return await addManualCollectible(admin, userId, targets.all, input);
  }
  
  const data = await res.json();
  const results = data.results || [];
  
  if (!results.length) {
    // Fallback manual: crear item con provider='manual'
    return await addManualCollectible(admin, userId, targets.all, input);
  }
  
  // Usar el primer resultado
  const primero = results[0];
  const externalId = primero.provider + '-' + primero.external_id;
  
  if (await alreadyInLibrary(admin, targets.mine, externalId, 'Coleccionables')) {
    return json({ success: false, msg: 'Ya existe en tu lista: ' + primero.title });
  }
  
  const mediaItem = {
    category: 'Coleccionables',
    provider: primero.provider,
    external_id: externalId,
    title: primero.title,
    cover_url: primero.cover_url,
    metadata: { subtype: primero.subtype, year: primero.year, pieces: primero.pieces, theme: primero.theme }
  };
  
  // Dedup interno: si el item ya existe en media_items (lo añadió otro
  // usuario o una importación), reutilizar la fila en vez de duplicar.
  let item = await findMediaItem(admin, 'Coleccionables', primero.provider, externalId);
  if (!item) {
    const ins = await admin.from('media_items').insert(mediaItem).select('id, title').single();
    if (ins.error) {
      // Race condition: re-leer
      item = await findMediaItem(admin, 'Coleccionables', primero.provider, externalId);
      if (!item) throw new Error(ins.error.message);
    } else {
      item = ins.data;
    }
  }
  
  for (const libId of targets.all) {
    await ensureLibraryItem(admin, libId, item.id, userId);
  }
  
  return json({ success: true, msg: '¡Añadido: ' + item.title + '!', media_id: item.id, title: item.title });
}

async function addManualCollectible(admin: any, userId: string, libIds: string[], input: string) {
  const externalId = 'manual-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  const mediaItem = {
    category: 'Coleccionables',
    provider: 'manual',
    external_id: externalId,
    title: input,
    cover_url: null,
    metadata: { subtype: 'otro', manual: true }
  };
  
  const ins = await admin.from('media_items').insert(mediaItem).select('id, title').single();
  if (ins.error) throw new Error(ins.error.message);
  
  for (const libId of libIds) {
    await ensureLibraryItem(admin, libId, ins.data.id, userId);
  }
  
  return json({ success: true, msg: '¡Añadido manualmente: ' + input + '!', media_id: ins.data.id, title: input });
}

async function addManualCollectibleFull(admin: any, userId: string, libIds: string[], meta: any) {
  if (!meta || typeof meta !== 'object' || typeof meta.title !== 'string' || !meta.title.trim()) {
    return json({ success: false, msg: 'Datos manuales inválidos.' }, 400);
  }
  const externalId = 'manual-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  // Campos de ficha manual -> metadata jsonb (paridad con providers:
  // subtype/year/theme/collectorNumber/rarity/pieces/barcode/publisher/
  // description los lee la ficha técnica por fuente del frontend)
  const m: Record<string, unknown> = { manual: true, subtype: meta.subtype || 'otro' };
  for (const k of ['year', 'theme', 'collectorNumber', 'rarity', 'pieces', 'barcode', 'publisher', 'description'] as const) {
    const v = meta[k];
    if (v !== undefined && v !== null && v !== '') m[k] = v;
  }
  const coverUrl = typeof meta.coverUrl === 'string' && /^https?:\/\//.test(meta.coverUrl) ? meta.coverUrl : null;
  const mediaItem = {
    category: 'Coleccionables',
    provider: 'manual',
    external_id: externalId,
    title: meta.title,
    cover_url: coverUrl,
    metadata: m
  };
  
  const ins = await admin.from('media_items').insert(mediaItem).select('id, title').single();
  if (ins.error) throw new Error(ins.error.message);
  
  for (const libId of libIds) {
    await ensureLibraryItem(admin, libId, ins.data.id, userId);
  }
  
  // Upsert user_media_tracking con ownership fields
  // userId es el profile_id (profiles.id = auth.users.id)
  const { data: existing } = await admin.from('user_media_tracking')
    .select('id')
    .eq('media_item_id', ins.data.id)
    .eq('profile_id', userId)
    .maybeSingle();
  
  const trackingData = {
    status: 'backlog',
    ownership_status: meta.ownership_status || 'tengo',
    condition: meta.condition || null,
    value: meta.value != null && isFinite(Number(meta.value)) ? Number(meta.value) : null,
    personal_notes: meta.notes || null
  };
  
  if (existing) {
    await admin.from('user_media_tracking')
      .update(trackingData)
      .eq('id', existing.id);
  } else {
    await admin.from('user_media_tracking').insert({
      profile_id: userId,
      media_item_id: ins.data.id,
      ...trackingData
    });
  }
  
  return json({ success: true, msg: '¡Añadido: ' + meta.title + '!', media_id: ins.data.id, title: meta.title });
}

// Edición de un coleccionable manual existente: actualiza la ficha
// (media_items) y el tracking del usuario (ownership/condicion/valor/notas).
// Solo procede si el item está en alguna biblioteca personal del usuario.
async function editManualCollectible(admin: any, userId: string, libIds: string[], meta: any) {
  const extId = String(meta?.external_id || '');
  if (!/^manual-[a-z0-9-]+$/i.test(extId)) {
    return json({ success: false, msg: 'ID de elemento inválido.' }, 400);
  }
  if (!meta || typeof meta !== 'object' || typeof meta.title !== 'string' || !meta.title.trim()) {
    return json({ success: false, msg: 'Datos manuales inválidos.' }, 400);
  }

  const { data: item } = await admin.from('media_items')
    .select('id, title, metadata')
    .eq('category', 'Coleccionables').eq('provider', 'manual').eq('external_id', extId)
    .maybeSingle();
  if (!item) return json({ success: false, msg: 'Elemento no encontrado.' }, 404);

  // El item debe estar en alguna biblioteca del usuario (evita editar ajenos)
  const { data: owned } = await admin.from('library_items')
    .select('id')
    .eq('media_item_id', item.id).in('library_id', libIds).is('deleted_at', null).limit(1);
  if (!owned || !owned.length) {
    return json({ success: false, msg: 'Este elemento no está en tu biblioteca.' }, 403);
  }

  // metadata: conserva claves no-manuales (catalog_lang, i18n) y reescribe
  // las claves de ficha manual — las ausentes se eliminan (permite limpiar)
  const MANUAL_KEYS = ['subtype', 'year', 'theme', 'collectorNumber', 'rarity', 'pieces', 'barcode', 'publisher', 'description'];
  const m: Record<string, unknown> = { ...(item.metadata || {}), manual: true };
  for (const k of MANUAL_KEYS) delete m[k];
  for (const k of MANUAL_KEYS) {
    const v = meta[k];
    if (v !== undefined && v !== null && v !== '') m[k] = v;
  }
  m.subtype = meta.subtype || 'otro';

  const coverUrl = typeof meta.coverUrl === 'string' && /^https?:\/\//.test(meta.coverUrl) ? meta.coverUrl : null;
  const upd = await admin.from('media_items')
    .update({
      title: meta.title.trim(),
      cover_url: coverUrl,
      metadata: m,
      metadata_updated_at: new Date().toISOString(),
    })
    .eq('id', item.id);
  if (upd.error) throw new Error(upd.error.message);

  // Upsert tracking propio (mismo shape que el alta manual)
  const { data: existing } = await admin.from('user_media_tracking')
    .select('id')
    .eq('media_item_id', item.id)
    .eq('profile_id', userId)
    .maybeSingle();

  // status NO se toca en edición — solo campos de posesión de la ficha.
  // ownership '—' (vacío) limpia a null en vez de forzar 'tengo'
  const trackingData = {
    ownership_status: meta.ownership_status || null,
    condition: meta.condition || null,
    value: meta.value != null && isFinite(Number(meta.value)) ? Number(meta.value) : null,
    personal_notes: meta.notes || null
  };

  if (existing) {
    await admin.from('user_media_tracking').update(trackingData).eq('id', existing.id);
  } else {
    await admin.from('user_media_tracking').insert({
      profile_id: userId,
      media_item_id: item.id,
      status: 'backlog',
      ...trackingData
    });
  }

  return json({ success: true, msg: '¡Ficha actualizada: ' + meta.title.trim() + '!', media_id: item.id, title: meta.title.trim() });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return options();
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);

  const ctx = await requireUser(req);
  if (ctx instanceof Response) return ctx;
  const _rl = rateLimit(ctx.userId + ':catalog-add', 10, 60000);
  if (_rl) return _rl;
  const { userId, admin } = ctx;

  try {
    const body = await req.json();
    const category = String(body.category || '') as Category;
    const rawInput = String(body.idOrUrlOrName || '').trim();
    // manual-full:{json} lleva la ficha completa — el cap de 300 la rompería a la mitad
    const isManualPayload = rawInput.startsWith('manual-full:') || rawInput.startsWith('manual-edit:');
    const input = isManualPayload ? rawInput.slice(0, 20000) : rawInput.slice(0, 300);
    const lang = body.lang === 'en' ? 'en' : 'es';
    if (!CATEGORIES.includes(category)) return json({ success: false, msg: 'Categoría inválida.' }, 400);
    if (!input) return json({ success: false, msg: 'Introduce un valor válido.' });

    const targets = await targetLibraries(admin, userId);
    if (!targets.all.length) return json({ success: false, msg: 'No tienes biblioteca personal.' });

    // 0) Coleccionables: manejo especial con APIs + fallback manual
    if (category === 'Coleccionables') {
      return await handleCollectible(admin, userId, targets, input, lang, req.headers.get('Authorization') || '');
    }

    // 1) ID/URL directo
    const idDirecto = extraerIdDirecto(category, input);
    if (idDirecto) {
      // normalizar a external_id de almacenamiento para el check "ya existe"
      let probeId = idDirecto;
      if (category === 'Libros' && !/^isbn:/i.test(probeId)) probeId = probeId; // mantener formato OL completo
      if (category === 'Mangas') probeId = probeId.replace(/^al-/i, '');
      if (await alreadyInLibrary(admin, targets.mine, probeId, category)) {
        return json({ success: false, msg: 'Este elemento ya está en tu biblioteca.' });
      }

      const pair = await obtenerMetadataParIdiomas(category, idDirecto);
      const meta = pair ? (pair[lang] || pair.es || pair.en) : await obtenerMetadataDetallada(category, idDirecto, lang);
      if (!meta) return json({ success: false, msg: 'No se encontraron datos para el ID indicado.' });
      const row = flatMetaToRow(category, meta, pair);
      row.metadata.catalog_lang = lang;
      // check autoritativo: el probe anterior usa el ID crudo (isbn:/mal- no
      // coinciden con el external_id almacenado); aqui ya es canonico
      if (await alreadyInLibrary(admin, targets.mine, row.external_id, category)) {
        return json({ success: false, msg: 'Este elemento ya está en tu biblioteca.' });
      }

      let item = await findMediaItem(admin, category, row.provider, row.external_id);
      if (!item) {
        const ins = await admin.from('media_items').insert({
          category, provider: row.provider, external_id: row.external_id,
          title: row.title, cover_url: row.cover_url, trailer_url: row.trailer_url,
          metadata: row.metadata, metadata_updated_at: new Date().toISOString(),
        }).select('id, title').single();
        if (ins.error) {
          // race: otro usuario lo insertó antes -> re-leer
          item = await findMediaItem(admin, category, row.provider, row.external_id);
          if (!item) throw new Error(ins.error.message);
        } else {
          item = ins.data;
        }
      } else if (metadataStale(category, item)) {
        await refreshExisting(admin, item, row);
      }
      for (const libId of targets.all) await ensureLibraryItem(admin, libId, item.id, userId);
      return json({ success: true, msg: '¡Añadido: ' + item.title + '!', media_id: item.id, title: item.title });
    }

    // 2) Búsqueda -> primer resultado
    const resultados = await buscarCatalogoExterno(category, input, lang);
    if (resultados && resultados.length > 0) {
      const primero = resultados[0];
      let probeId = primero.id;
      if (category === 'Mangas') probeId = probeId.replace(/^al-/i, '');
      if (await alreadyInLibrary(admin, targets.mine, probeId, category)) {
        return json({ success: false, msg: 'Ya existe en tu lista: ' + primero.titulo });
      }

      const pair = await obtenerMetadataParIdiomas(category, primero.id);
      const meta = pair ? (pair[lang] || pair.es || pair.en) : await obtenerMetadataDetallada(category, primero.id, lang);
      if (meta) {
        const row = flatMetaToRow(category, meta, pair);
        row.metadata.catalog_lang = lang;
        if (await alreadyInLibrary(admin, targets.mine, row.external_id, category)) {
          return json({ success: false, msg: 'Ya existe en tu lista: ' + (meta.titulo || primero.titulo) });
        }
        let item = await findMediaItem(admin, category, row.provider, row.external_id);
        if (!item) {
          const ins = await admin.from('media_items').insert({
            category, provider: row.provider, external_id: row.external_id,
            title: row.title, cover_url: row.cover_url, trailer_url: row.trailer_url,
            metadata: row.metadata, metadata_updated_at: new Date().toISOString(),
          }).select('id, title').single();
          if (ins.error) {
            item = await findMediaItem(admin, category, row.provider, row.external_id);
            if (!item) throw new Error(ins.error.message);
          } else {
            item = ins.data;
          }
        } else if (metadataStale(category, item)) {
          await refreshExisting(admin, item, row);
        }
        for (const libId of targets.all) await ensureLibraryItem(admin, libId, item.id, userId);
        return json({ success: true, msg: '¡Añadido: ' + item.title + '!', media_id: item.id, title: item.title });
      }
    }

    return json({ success: false, msg: 'No se encontraron coincidencias.' });
  } catch (e) {
    return json({ success: false, msg: errMsg(e, 'Error al añadir elemento.') }, 500);
  }
});
