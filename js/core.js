
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
    window.scrollTo(0, 0);
    const NEXUS_ENVS = {
      prod:    { url: 'https://vkmgnwnlceycauleluwl.supabase.co',        key: 'sb_publishable_nLhtLiQ7uZ0I2noqeZMNcg_c0sKq9nO' },
      standby: { url: 'https://uxixiwrvobkulkjkicjm.supabase.co',        key: 'sb_publishable_LcupPbgAVA6KuWTItC52IA_Qe12q9Ja' }
    };
    // Selector de entorno SOLO en localhost: ?env=standby persiste en localStorage.
    // En hosts públicos siempre prod — la beta no puede redirigir usuarios a standby.
    (function() {
      var isLocal = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
      var q = new URLSearchParams(location.search).get('env');
      var e = 'prod';
      if (isLocal) {
        if (q && NEXUS_ENVS[q]) { localStorage.setItem('nexus_env', q); e = q; }
        else { e = localStorage.getItem('nexus_env') || 'prod'; }
        if (!NEXUS_ENVS[e]) e = 'prod';
      }
      window.NEXUS_ENV = e;
    })();
    const NEXUS_URL = NEXUS_ENVS[window.NEXUS_ENV].url;
    const NEXUS_KEY = NEXUS_ENVS[window.NEXUS_ENV].key;
    if (window.NEXUS_ENV === 'standby' && document.body) {
      var _envBadge = document.createElement('div');
      _envBadge.textContent = 'STANDBY';
      _envBadge.style.cssText = 'position:fixed;top:6px;right:6px;z-index:var(--layer-top);font-size:9px;font-weight:800;letter-spacing:1px;padding:2px 7px;border-radius:10px;background:color-mix(in srgb,var(--warning) 18%,transparent);color:var(--warning-text);border:1px solid color-mix(in srgb,var(--warning) 50%,transparent);pointer-events:none;';
      document.body.appendChild(_envBadge);
    }

    const NEXUS = { state: {} };
    NEXUS.state._nexusSb = null; NEXUS.state._nexusUser = null; NEXUS.state._nexusProfile = null; NEXUS.state._nexusLibId = null;

    // timeout global para requests supabase-js: sin él una red caída
    // dejaba las llamadas colgadas indefinidamente (sin toast ni error).
    // 60s: item-refresh/catalog-add encadenan providers externos que
    // pueden tardar; REST/RPC responden en ms así que el timeout solo
    // muerde cuando algo está realmente colgado.
    function nexusFetchTimeout(input, init) {
      var ctrl = new AbortController();
      var timer = setTimeout(function() { ctrl.abort(); }, 60000);
      var opts = Object.assign({}, init || {});
      // respetar un signal propio si el caller ya pasó uno
      if (!opts.signal) opts.signal = ctrl.signal;
      return fetch(input, opts).finally(function() { clearTimeout(timer); });
    }

    NEXUS.state._nexusSbPromise = null;
    async function nexusSb() {
      if (NEXUS.state._nexusSb) return NEXUS.state._nexusSb;
      // llamadas concurrentes comparten la misma promesa: sin esto la segunda
      // retornaba el cliente antes de que getSession() resolviera y
      // _nexusUser quedaba null
      if (NEXUS.state._nexusSbPromise) return NEXUS.state._nexusSbPromise;
      NEXUS.state._nexusSbPromise = (async function() {
        var sb = window.supabase.createClient(NEXUS_URL, NEXUS_KEY, {
          global: { fetch: nexusFetchTimeout }
        });
        var s = await sb.auth.getSession();
        NEXUS.state._nexusUser = (s.data && s.data.session) ? s.data.session.user : null;
        NEXUS.state._nexusSb = sb;
        return sb;
      })().finally(function() { NEXUS.state._nexusSbPromise = null; });
      return NEXUS.state._nexusSbPromise;
    }

    NEXUS.state._nexusEnsureProfilePromise = null;
    // PRE-INIT DE ESTADO — todo NEXUS.state._x se crea arriba (junto a los
    // demás): si el eval aborta a mitad, las funciones hoisteadas no rompen.
    NEXUS.state._vinculosLinks = [];
    // cache local de vinculos: con items en cache el primer paint ya sabe
    // quien es la pareja -> su icono sale con su color real (genero) en
    // vez del fallback verde "sin vinculo". Mismo tratamiento que
    // nexus_persona_key para "yo" (commit 28b8b77). Se re-escribe en cada
    // nexusMisVinculos y se borra al cerrar sesion.
    try {
      var _vl = JSON.parse(localStorage.getItem('nexus_vinculos_links') || '[]');
      if (Array.isArray(_vl)) NEXUS.state._vinculosLinks = _vl;
    } catch (e) {}
    NEXUS.state._socialBadgeSeq = 0;
    NEXUS.state._shareCtx = null; // {cat, id, k} k = 'angel'|'talmai' (mi sección)
    NEXUS.state._shareUiSeq = 0;
    NEXUS.state._touchInboxOpen = false;
    NEXUS.state._touchTab = 'act';
    NEXUS.state._touchInboxData = null;
    NEXUS.state._inboxSeq = 0;
    NEXUS.state._fuenteCtx = null;
    NEXUS.state._fuenteAllowed = null;
    NEXUS.state._catMark = false;
    NEXUS.state._offlineQueue = [];

    // ---- COLA DE SINCRONIZACIÓN OFFLINE ----
    // Guarda operaciones de tracking pendientes en localStorage y las
    // procesa al volver online. Cada entrada: {type, cat, id, persona, data, ts}
    const OFFLINE_QUEUE_KEY = 'nexus_offline_queue';
    function nexusLoadOfflineQueue() {
      try {
        var raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
        if (raw) NEXUS.state._offlineQueue = JSON.parse(raw);
      } catch (e) { NEXUS.state._offlineQueue = []; }
    }
    function nexusSaveOfflineQueue() {
      try { localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(NEXUS.state._offlineQueue)); } catch (e) {}
    }
    function nexusQueueOfflineWrite(type, cat, id, persona, data) {
      NEXUS.state._offlineQueue.push({ type: type, cat: cat, id: id, persona: persona, data: data, ts: Date.now() });
      nexusSaveOfflineQueue();
    }
    async function nexusProcessOfflineQueue() {
      if (!navigator.onLine || NEXUS.state._offlineQueue.length === 0) return;
      var queue = NEXUS.state._offlineQueue.slice();
      NEXUS.state._offlineQueue = [];
      nexusSaveOfflineQueue();
      for (var i = 0; i < queue.length; i++) {
        var op = queue[i];
        try {
          switch (op.type) {
            case 'guardarProgresoItem':
              await nexusApi.guardarProgresoItem(op.cat, op.id, op.persona, op.data.estado, op.data.estrellas, op.data.progreso);
              break;
            case 'guardarHorasItem':
              await nexusApi.guardarHorasItem(op.cat, op.id, op.persona, op.data.horas);
              break;
            case 'guardarDeseadoItem':
              await nexusApi.guardarDeseadoItem(op.cat, op.id, op.persona, op.data.deseado);
              break;
            case 'guardarNotaItem':
              await nexusApi.guardarNotaItem(op.cat, op.id, op.persona, op.data.nota);
              break;
            case 'guardarTotalCapitulos':
              await nexusApi.guardarTotalCapitulos(op.cat, op.id, op.data.total);
              break;
          }
        } catch (err) {
          // Si falla, re-encolar al principio para reintentar luego
          NEXUS.state._offlineQueue.unshift(op);
          nexusSaveOfflineQueue();
          break;
        }
      }
      if (NEXUS.state._offlineQueue.length === 0 && typeof showToast === 'function') {
        showToast(t('toast.synced'), 'success');
      }
    }
    // Procesar cola al volver online
    window.addEventListener('online', nexusProcessOfflineQueue);
    // Cargar cola al inicio
    nexusLoadOfflineQueue();

    // ---- REGISTRO DE CATEGORÍAS (orden/visibilidad por usuario) ----
    // NEXUS.CATS = metadatos canónicos (orden por defecto + color --pc + icono).
    // El usuario puede reordenar y ocultar del nav; prefs en
    // profiles.preferences.categories {order, hidden, presets} con cache
    // localStorage 'nexus_cat_prefs' para paint instantáneo.
    NEXUS.CATS = [
      { id: 'Juegos',           icon: 'i-gamepad', pc: '#66c0f4' },
      { id: 'Peliculas_Series', icon: 'i-film',    pc: '#a78bfa' },
      { id: 'Libros',           icon: 'i-book',    pc: '#34d399' },
      { id: 'Mangas',           icon: 'i-manga',   pc: '#fb7185' },
      { id: 'Coleccionables',   icon: 'i-star',    pc: '#ffd700' }
    ];
    function nexusCatDefaultIds() { return NEXUS.CATS.map(function(c) { return c.id; }); }
    function nexusCatPrefs() {
      var remote = (NEXUS.state._nexusProfile && NEXUS.state._nexusProfile.preferences && NEXUS.state._nexusProfile.preferences.categories) || null;
      var local = null;
      try { local = JSON.parse(localStorage.getItem('nexus_cat_prefs') || 'null'); } catch (e) {}
      // dirty='1' = el último write remoto falló -> el local es la
      // intención más reciente y debe ganar al remoto (que está viejo)
      var dirty = false;
      try { dirty = localStorage.getItem('nexus_cat_prefs_dirty') === '1'; } catch (e) {}
      var p = (dirty ? (local || remote) : (remote || local)) || {};
      var valid = {};
      NEXUS.CATS.forEach(function(c) { valid[c.id] = true; });
      var order = Array.isArray(p.order) ? p.order.filter(function(id) { return valid[id]; }) : [];
      NEXUS.CATS.forEach(function(c) { if (order.indexOf(c.id) === -1) order.push(c.id); });
      return {
        order: order,
        hidden: Array.isArray(p.hidden) ? p.hidden.filter(function(id) { return valid[id]; }) : [],
        presets: (p.presets && typeof p.presets === 'object') ? p.presets : {}
      };
    }
    // ids en orden efectivo (incluye ocultas — para superficies de datos)
    function nexusCatIds() { return nexusCatPrefs().order; }
    // ids visibles en el nav (respeta hidden)
    function nexusCatVisibleIds() {
      var p = nexusCatPrefs();
      return p.order.filter(function(id) { return p.hidden.indexOf(id) === -1; });
    }
    // objetos completos {id,icon,pc,...CAT_CONFIG[id]} en orden efectivo
    function nexusCategories(onlyVisible) {
      var ids = onlyVisible ? nexusCatVisibleIds() : nexusCatIds();
      return ids.map(function(id) {
        var meta = null;
        for (var i = 0; i < NEXUS.CATS.length; i++) if (NEXUS.CATS[i].id === id) { meta = NEXUS.CATS[i]; break; }
        var cfg = (typeof CAT_CONFIG !== 'undefined') ? CAT_CONFIG[id] : null;
        return meta ? Object.assign({}, meta, cfg || {}) : null;
      }).filter(function(c) { return !!c; });
    }
    // guarda prefs: localStorage inmediato + merge en profiles.preferences
    // (mismo patrón merge-write que notifications/challenges)
    function nexusSetCatPrefs(patch) {
      var cur = nexusCatPrefs();
      var next = {
        order: patch.order || cur.order,
        hidden: patch.hidden !== undefined ? patch.hidden : cur.hidden,
        presets: patch.presets || cur.presets
      };
      try {
        localStorage.setItem('nexus_cat_prefs', JSON.stringify(next));
        localStorage.setItem('nexus_cat_prefs_dirty', '1');
      } catch (e) {}
      var prof = NEXUS.state._nexusProfile;
      var user = NEXUS.state._nexusUser;
      if (prof && user && prof.id === user.id) {
        var prefs = Object.assign({}, prof.preferences || {}, { categories: next });
        // optimista: prof.preferences se actualiza YA — si no, nexusCatPrefs
        // lee el remoto viejo y el modal muestra el estado anterior hasta
        // que resuelve el fetch (bug: reset/hide parecían no hacer nada)
        prof.preferences = prefs;
        nexusSb().then(function(sb) {
          sb.from('profiles').update({ preferences: prefs }).eq('id', user.id)
            .then(function(r) {
              try { if (!r || !r.error) localStorage.removeItem('nexus_cat_prefs_dirty'); } catch (e) {}
            }).catch(function() {});
        });
      }
      if (typeof nexusRenderCatTabs === 'function') nexusRenderCatTabs();
    }
    async function nexusEnsureProfile() {
      if (NEXUS.state._nexusEnsureProfilePromise) return NEXUS.state._nexusEnsureProfilePromise;
      NEXUS.state._nexusEnsureProfilePromise = (async function() {
      var sb = await nexusSb();
      if (!NEXUS.state._nexusUser) {
        var u = await sb.auth.getUser();
        NEXUS.state._nexusUser = u.data.user;
      }
      if (!NEXUS.state._nexusProfile && NEXUS.state._nexusUser) {
        var p = await sb.from('profiles').select('id,display_name,username,preferences').eq('id', NEXUS.state._nexusUser.id).single();
        NEXUS.state._nexusProfile = p.data || null;
        if (!p.data) {
          // error transitorio de red/RLS: no cachear — la próxima llamada
          // reintenta (el guard de arriba exige _nexusProfile null)
        } else {
        // cache del handle: nexusPersona() lo usa antes de que el perfil
        // llegue (evita el flash verde en iconos de persona con cache local)
        try { if (p.data.username) localStorage.setItem('nexus_persona_key', p.data.username); } catch (e) {}
        // reconciliación: si el remoto no tiene categories pero localStorage
        // sí (cambio hecho antes de cargar el perfil o write remoto fallido),
        // el local es la intención más reciente -> subirlo al perfil
        try {
          var _rc = p.data && p.data.preferences && p.data.preferences.categories;
          var _lc = JSON.parse(localStorage.getItem('nexus_cat_prefs') || 'null');
          var _dirty = false;
          try { _dirty = localStorage.getItem('nexus_cat_prefs_dirty') === '1'; } catch (e) {}
          if ((!_rc || _dirty) && _lc && NEXUS.state._nexusUser) {
            var _prefs = Object.assign({}, p.data.preferences || {}, { categories: _lc });
            p.data.preferences = _prefs;
            sb.from('profiles').update({ preferences: _prefs }).eq('id', NEXUS.state._nexusUser.id)
              .then(function(r) {
                try { if (!r || !r.error) localStorage.removeItem('nexus_cat_prefs_dirty'); } catch (e) {}
              });
          }
        } catch (e) {}
        // tour "siempre": sync flag localStorage ↔ profiles.preferences.tourAlways.
        // nexus_tour_own='1' = decisión explícita en este navegador (?tour=always/0)
        // -> se sube al perfil. Sin own, el '1' local es heredado del perfil y el
        // perfil manda (así un "always" apagado en otro dispositivo no resucita).
        // El tour programado cubre el caso en que el perfil llega después del init.
        try {
          var _tl = localStorage.getItem('nexus_tour_always');
          var _own = localStorage.getItem('nexus_tour_own') === '1';
          var _tp = !!(p.data.preferences && p.data.preferences.tourAlways);
          var _tourWrite = null;
          if (_own) {
            if (_tl === '1' && !_tp) _tourWrite = true;
            else if (_tl === '0' && _tp) _tourWrite = false;
          } else if (_tp) {
            var _adopt = _tl !== '1';
            if (_adopt) localStorage.setItem('nexus_tour_always', '1');
            if (_adopt) setTimeout(function() {
              if (!NEXUS.state._nexusTourRan && typeof nexusTourStart === 'function') nexusTourStart();
            }, 400);
          } else if (_tl === '1') {
            // '1' heredado que el perfil ya no respalda -> alinear a '0'
            localStorage.setItem('nexus_tour_always', '0');
          }
          if (_tourWrite !== null) {
            var _prefsT = Object.assign({}, p.data.preferences || {}, { tourAlways: _tourWrite });
            p.data.preferences = _prefsT;
            sb.from('profiles').update({ preferences: _prefsT }).eq('id', NEXUS.state._nexusUser.id).then(function() {}).catch(function() {});
          }
        } catch (e) {}
        // prefs de categorías remotas: refrescar tabs si llegaron después del init
        if (p.data && p.data.preferences && p.data.preferences.categories &&
            typeof nexusRenderCatTabs === 'function') nexusRenderCatTabs();
        }
        var lm = await sb.from('library_members').select('library_id').eq('profile_id', NEXUS.state._nexusUser.id).limit(1);
        NEXUS.state._nexusLibId = (lm.data && lm.data[0]) ? lm.data[0].library_id : null;
        // si los items en cache ya pintaron personas con el fallback verde
        // (perfil aun sin resolver), recolorearlas en cuanto llega
        if (typeof nexusRecolorPersonasByLink === 'function') nexusRecolorPersonasByLink();
      }
      return NEXUS.state._nexusProfile;
      })().finally(function() { NEXUS.state._nexusEnsureProfilePromise = null; });
      return NEXUS.state._nexusEnsureProfilePromise;
    }

    function nexusPersona() {
      // el handle visible es username; fallback al primer nombre del display_name
      if (NEXUS.state._nexusProfile && NEXUS.state._nexusProfile.username) return NEXUS.state._nexusProfile.username;
      // sin perfil resuelto (primer paint con items en cache): el handle
      // cacheado del ultimo login evita tratar a "ti" como desconocido
      try {
        var ck = localStorage.getItem('nexus_persona_key');
        if (ck) return ck;
      } catch (e) {}
      return (NEXUS.state._nexusProfile && NEXUS.state._nexusProfile.display_name ? NEXUS.state._nexusProfile.display_name.trim() : 'Yo').split(/\s+/)[0];
    }

    function nexusPersonaOk(persona) {
      var yo = nexusPersona().toLowerCase();
      var p = String(persona || '').toLowerCase();
      // persona llega como sufijo: resolver al username real vía el mapa
      // (inmune al dedup _xxxx); sin mapa, fallback al match directo
      var un = (NEXUS.state._sufUser || {})[p];
      return un ? un === yo : yo === p;
    }

    async function nexusMediaId(category, externalId) {
      var sb = await nexusSb();
      var r = await sb.from('media_items').select('id')
        .eq('category', category).eq('external_id', String(externalId)).maybeSingle();
      if (r.error) throw new Error(r.error.message);
      return r.data ? r.data.id : null;
    }

    async function nexusTrackingUpsert(category, externalId, fields) {
      var sb = await nexusSb();
      await nexusEnsureProfile();
      var mediaId = await nexusMediaId(category, externalId);
      if (!mediaId) return { success: false, msg: t('err.itemnf') };
      var payload = { profile_id: NEXUS.state._nexusUser.id, media_item_id: mediaId };
      Object.keys(fields).forEach(function(k) { payload[k] = fields[k]; });
      var r = await sb.from('user_media_tracking')
        .upsert(payload, { onConflict: 'profile_id,media_item_id' });
      if (r.error) throw new Error(r.error.message);
      return { success: true };
    }

    var NEXUS_STATUS_MAP = { 'No jugado': 'backlog', 'En proceso': 'in_progress', 'Completado': 'completed' };

    // API de datos: promesas puras. Cada metodo resuelve el dato o rechaza
    // con Error. {success:false,msg} (edge functions/RPCs) se convierte en
    // excepcion para que .catch lo capture igual que un fallo de red.
    // Uso: nexusApi.metodo(args).then(ok).catch(err) — sin handlers globales.
    var nexusApi = {
      _exec: function(p) {
        return Promise.resolve(p).then(function(r) {
          if (r && typeof r === 'object' && r.success === false) {
            throw new Error(r.msg || r.message || 'error');
          }
          return r;
        });
      },
      getItems: function(cat) {
        return this._exec((async function() {
          var sb = await nexusSb();
          await nexusEnsureProfile();
          var r = await sb.rpc('get_items_merged', { p_category: cat });
          if (r.error) throw new Error(r.error.message);
          return r.data || [];
        })());
      },
      guardarProgresoItem: function(cat, id, persona, estado, estrellas, progreso) {
        return this._exec((async function() {
          await nexusSb(); await nexusEnsureProfile();
          if (!nexusPersonaOk(persona)) return { success: false, msg: t('err.owntrack') };
          return nexusTrackingUpsert(cat, id, {
            status: NEXUS_STATUS_MAP[estado] || null,
            rating: (Number(estrellas) > 0) ? Number(estrellas) : null,
            progress: progreso || null
          });
        })());
      },
      guardarHorasItem: function(cat, id, persona, horas) {
        return this._exec((async function() {
          await nexusSb(); await nexusEnsureProfile();
          if (!nexusPersonaOk(persona)) return { success: false, msg: t('err.owntrack') };
          var v = null;
          if (horas !== null && horas !== undefined && horas !== '') {
            v = Math.round(Number(horas) * 10) / 10;
            if (isNaN(v) || v < 0) v = null;
            else if (v > 9999) v = 9999;
          }
          return nexusTrackingUpsert(cat, id, { playtime_hours: v });
        })());
      },
      guardarDeseadoItem: function(cat, id, persona, deseado) {
        return this._exec((async function() {
          await nexusSb(); await nexusEnsureProfile();
          if (!nexusPersonaOk(persona)) return { success: false, msg: t('err.owntrack') };
          return nexusTrackingUpsert(cat, id, { is_wishlisted: Boolean(deseado) });
        })());
      },
      guardarNotaItem: function(cat, id, persona, nota) {
        return this._exec((async function() {
          await nexusSb(); await nexusEnsureProfile();
          if (!nexusPersonaOk(persona)) return { success: false, msg: t('err.owntrack') };
          return nexusTrackingUpsert(cat, id, { personal_notes: nota || null });
        })());
      },
      guardarTotalCapitulos: function(cat, id, total) {
        return this._exec((async function() {
          var sb = await nexusSb();
          var r = await sb.from('media_items').select('id')
            .eq('category', cat).eq('external_id', String(id)).single();
          if (r.error || !r.data) return { success: false, msg: t('err.itemnf2') };
          var u = await sb.rpc('set_media_total_chapters', { p_media_id: r.data.id, p_total: Number(total) || 0 });
          if (u.error) throw new Error(u.error.message);
          return { success: true };
        })());
      },
      eliminarItem: function(cat, id) {
        return this._exec((async function() {
          var sb = await nexusSb(); await nexusEnsureProfile();
          var mediaId = await nexusMediaId(cat, id);
          if (!mediaId || !NEXUS.state._nexusLibId) return { success: false, msg: t('err.elemnf') };
          var r = await sb.from('library_items')
            .update({ deleted_at: new Date().toISOString() })
            .eq('library_id', NEXUS.state._nexusLibId).eq('media_item_id', mediaId).is('deleted_at', null);
          if (r.error) throw new Error(r.error.message);
          return { success: true };
        })());
      },
      restaurarItem: function(cat, id) {
        return this._exec((async function() {
          var sb = await nexusSb(); await nexusEnsureProfile();
          var mediaId = await nexusMediaId(cat, id);
          if (!mediaId || !NEXUS.state._nexusLibId) return { success: false };
          var r = await sb.from('library_items')
            .update({ deleted_at: null })
            .eq('library_id', NEXUS.state._nexusLibId).eq('media_item_id', mediaId).not('deleted_at', 'is', null);
          if (r.error) throw new Error(r.error.message);
          return { success: true };
        })());
      },
      getItemsEliminados: function() {
        return this._exec((async function() {
          var sb = await nexusSb(); await nexusEnsureProfile();
          if (!NEXUS.state._nexusLibId) return [];
          var r = await sb.from('library_items')
            .select('media_items(category,title,external_id)')
            .eq('library_id', NEXUS.state._nexusLibId).not('deleted_at', 'is', null);
          if (r.error) throw new Error(r.error.message);
          return (r.data || []).map(function(x) {
            var mi = x.media_items || {};
            return { categoria: mi.category || '', id: String(mi.external_id || ''), titulo: mi.title || t('md.sintitulo') };
          });
        })());
      },
      buscarCatalogoExterno: function(cat, query) {
        return this._exec((async function() {
          var sb = await nexusSb(); await nexusEnsureProfile();
          if (cat === 'Coleccionables') {
            var rc = await sb.functions.invoke('collectibles-search', { body: { query: query, lang: NEXUS_LANG } });
            if (rc.error) throw new Error(rc.error.message);
            var results = (rc.data && rc.data.results) || [];
            // Si no hay resultados de API, devolver opción manual
            if (!results.length) {
              return [{
                id: 'manual:' + query,
                titulo: query,
                subtitulo: t('res.manualnf'),
                portada: ''
              }];
            }
            return results.map(function(r) {
              var isManual = r.provider === 'manual' || !r.external_id;
              var sub = String(r.subtype || '');
              var subLbl = sub ? (t('cm.st.' + sub) !== 'cm.st.' + sub ? t('cm.st.' + sub) : sub) : '';
              return {
                id: isManual ? 'manual:' + query : r.provider + '-' + r.external_id,
                titulo: r.title,
                subtitulo: isManual ? t('res.manualnf') : subLbl,
                portada: r.cover_url || ''
              };
            });
          }
          var r = await sb.functions.invoke('catalog-search', { body: { category: cat, query: query, lang: NEXUS_LANG } });
          if (r.error) throw new Error(r.error.message);
          return r.data || [];
        })());
      },
      agregarItem: function(cat, idOUrlOrName) {
        return this._exec((async function() {
          var sb = await nexusSb(); await nexusEnsureProfile();
          var r = await sb.functions.invoke('catalog-add', { body: { category: cat, idOrUrlOrName: idOUrlOrName, lang: NEXUS_LANG } });
          if (r.error) {
            var ctx = r.error.context;
            if (ctx && typeof ctx.json === 'function') {
              try { var j = await ctx.json(); if (j && j.msg) return { success: false, msg: j.msg }; } catch (_) {}
            }
            throw new Error(r.error.message);
          }
          return r.data;
        })());
      },
      repararItemIndividual: function(cat, id) {
        return this._exec((async function() {
          var sb = await nexusSb(); await nexusEnsureProfile();
          var r = await sb.functions.invoke('item-refresh', { body: { category: cat, id: id, lang: NEXUS_LANG } });
          if (r.error) {
            var ctx = r.error.context;
            if (ctx && typeof ctx.json === 'function') {
              try { var j = await ctx.json(); if (j && j.msg) return { success: false, msg: j.msg }; } catch (_) {}
            }
            throw new Error(r.error.message);
          }
          return r.data;
        })());
      }
    };


    // ---- auth gate ----
    // ---- PERFIL (modales) ----
    // Rellena los campos de identidad + abre el modal. Las notificaciones
    // viven en modal-ajustes (abrirAjustesModal) — guardarPerfil ya no
    // las toca para no pisar preferencias con defaults del HTML.
    // rellena identidad desde el perfil cacheado (sincrono — el modal abre
    // ya con datos, sin flash vacio) y refresca tras ensureProfile
    function nexusPerfilFillFields(p) {
      p = p || {};
      var d = document.getElementById('pf-display');
      var u = document.getElementById('pf-username');
      if (d) d.value = p.display_name || '';
      if (u) u.value = p.username || '';
    }
    async function abrirPerfilModal() {
      var ov = document.getElementById('modal-perfil');
      if (!ov) return;
      nexusPerfilFillFields(NEXUS.state._nexusProfile);
      nexusOverlayOpen('modal-perfil');
      try {
        await nexusEnsureProfile();
        nexusPerfilFillFields(NEXUS.state._nexusProfile);
        var sb = await nexusSb();
        var lib = await sb.from('libraries').select('invite_code').eq('created_by', NEXUS.state._nexusUser.id).eq('kind', 'personal').maybeSingle();
        document.getElementById('pf-invite').value = (lib.data && lib.data.invite_code) || '';
      } catch (e) {
        document.getElementById('pf-invite').value = '';
      }
    }

    // idem ajustes: toggles desde preferences cacheadas, sync al abrir
    function nexusAjustesFillFields(p) {
      p = p || {};
      var ntf = (p.preferences && p.preferences.notifications) || {};
      ['nt-enabled', 'nt-releases', 'nt-reminders', 'nt-partner', 'nt-prices', 'nt-push', 'nt-webhook'].forEach(function(id) {
        var el = document.getElementById(id); if (el) el.disabled = false;
      });
      var map = { 'nt-enabled': 'enabled', 'nt-releases': 'releases', 'nt-reminders': 'reminders', 'nt-partner': 'partner', 'nt-prices': 'prices' };
      Object.keys(map).forEach(function(id) {
        var el = document.getElementById(id);
        if (el) el.checked = ntf[map[id]] !== false;
      });
      var wh = document.getElementById('nt-webhook');
      if (wh) wh.value = ntf.discord_webhook || '';
      // Privacidad: reportar errores
      var pr = (p.preferences && p.preferences.privacy) || {};
      var er = document.getElementById('pr-error-reporting');
      if (er) er.checked = pr.errorReporting === true;
    }
    async function abrirAjustesModal() {
      var ov = document.getElementById('modal-ajustes');
      if (!ov) return;
      var lbl = document.getElementById('aj-lang-label');
      if (lbl) lbl.textContent = NEXUS_LANG === 'en' ? 'English' : 'Español';
      nexusAjustesFillFields(NEXUS.state._nexusProfile);
      nexusOverlayOpen('modal-ajustes');
      try {
        await nexusEnsureProfile();
        nexusAjustesFillFields(NEXUS.state._nexusProfile);
        var ntp = document.getElementById('nt-push');
        if (ntp && !ntp._bound) { ntp._bound = true; ntp.addEventListener('change', nexusPushToggle); }
        var nte = document.getElementById('nt-enabled');
        if (nte && !nte._bound) { nte._bound = true; nte.addEventListener('change', nexusNtSync); }
        var er = document.getElementById('pr-error-reporting');
        if (er && !er._bound) { er._bound = true; er.addEventListener('change', function() { guardarAjustes(); }); }
        nexusNtSync();
        nexusPushRefresh();
      } catch (e) {
        // sin datos no se puede confiar en los defaults del HTML (checked)
        // — desactivar los toggles para no persistir preferencias erroneas
        ['nt-enabled', 'nt-releases', 'nt-reminders', 'nt-partner', 'nt-prices', 'nt-push', 'nt-webhook', 'pr-error-reporting'].forEach(function(id) {
          var el = document.getElementById(id); if (el) el.disabled = true;
        });
      }
    }

    function cerrarPerfilModal() {
      var ov = document.getElementById('modal-perfil');
      if (!ov) return;
      ov.style.opacity = '0';
      setTimeout(function() { if (ov.style.opacity === '0') ov.style.display = 'none'; }, 350);
    }
    function cerrarAjustesModal() {
      var ov = document.getElementById('modal-ajustes');
      if (!ov) return;
      ov.style.opacity = '0';
      setTimeout(function() { if (ov.style.opacity === '0') ov.style.display = 'none'; }, 350);
    }
    // alias de compatibilidad (referencias viejas a 'perfil-edit')
    function togglePerfilEdit() { abrirPerfilModal(); }
    function cerrarPerfilEdit() { cerrarPerfilModal(); cerrarAjustesModal(); }

    function nexusNtSync() {
      var nte = document.getElementById('nt-enabled');
      var on = !nte || nte.checked;
      var grp = document.querySelector('.nt-group');
      if (grp) grp.classList.toggle('nt-off', !on);
      ['nt-releases', 'nt-reminders', 'nt-partner', 'nt-prices', 'nt-webhook'].forEach(function(id) {
        var el = document.getElementById(id); if (el) el.disabled = !on;
      });
      var ntp = document.getElementById('nt-push');
      if (ntp) { if (!on) ntp.disabled = true; else nexusPushRefresh(); }
    }
    // ---- Web Push (notificaciones del navegador) ----
    function nexusPushSupported() {
      return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
    }
    function nexusB64uToUint8(buf) {
      var pad = '='.repeat((4 - buf.length % 4) % 4);
      var raw = atob((buf + pad).replace(/-/g, '+').replace(/_/g, '/'));
      return Uint8Array.from(raw, function(c) { return c.charCodeAt(0); });
    }
    async function nexusPushSub() {
      if (!nexusPushSupported()) return null;
      var reg = await navigator.serviceWorker.ready;
      return reg.pushManager.getSubscription();
    }
    async function nexusPushRefresh() {
      var cb = document.getElementById('nt-push');
      var hint = document.getElementById('nt-push-hint');
      if (!cb) return;
      var seq = (nexusPushRefresh._seq = (nexusPushRefresh._seq || 0) + 1);
      cb.checked = false;
      if (hint) {
        hint.textContent = t('nt.pushhint');
        hint.removeAttribute('data-i18n');
      }
      if (!nexusPushSupported()) {
        cb.disabled = true;
        if (hint) hint.textContent = t('nt.pushunsupported');
        return;
      }
      cb.disabled = false;
      try {
        var sub = await nexusPushSub();
        if (nexusPushRefresh._seq !== seq) return; // el usuario toco el toggle mientras tanto
        cb.checked = !!sub;
        if (sub && hint) hint.textContent = t('nt.pushon');
      } catch (e) {}
    }
    async function nexusPushToggle() {
      var cb = document.getElementById('nt-push');
      if (!cb) return;
      var hint = document.getElementById('nt-push-hint');
      var sb = await nexusSb();
      if (cb.checked) {
        // activar: permiso -> subscribe -> registrar en push-subscribe
        try {
          var perm = await Notification.requestPermission();
          if (perm !== 'granted') {
            cb.checked = false;
            if (hint) { hint.textContent = t('nt.pushdenied'); hint.removeAttribute('data-i18n'); }
            return;
          }
          var reg = await navigator.serviceWorker.ready;
          var cfg = await sb.functions.invoke('push-subscribe', { method: 'GET' });
          var vapid = cfg && cfg.data && cfg.data.vapid_public_key;
          if (!vapid) throw new Error('no vapid key');
          var sub = await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: nexusB64uToUint8(vapid)
          });
          var r = await sb.functions.invoke('push-subscribe', { body: sub.toJSON() });
          if (r.error) throw new Error(r.error.message || 'subscribe failed');
          if (hint) { hint.textContent = t('nt.pushon'); hint.removeAttribute('data-i18n'); }
          showToast && showToast(t('nt.pushok'), 'success');
        } catch (e) {
          cb.checked = false;
          if (hint) { hint.textContent = t('nt.pushfail'); hint.removeAttribute('data-i18n'); }
        }
      } else {
        // desactivar: borrar suscripcion local + servidor
        try {
          var sub2 = await nexusPushSub();
          if (sub2) {
            var ep = sub2.endpoint;
            await sub2.unsubscribe();
            await sb.functions.invoke('push-subscribe', { body: { action: 'remove', endpoint: ep } });
          }
        } catch (e) {}
        if (hint) { hint.textContent = t('nt.pushhint'); hint.setAttribute('data-i18n', 'nt.pushhint'); }
      }
    }
    // guarda SOLO notificaciones (modal-ajustes) — merge sobre preferences
    async function guardarAjustes() {
      if (guardarAjustes._pending) return;
      // si el perfil no cargo al abrir, los toggles quedaron disabled pero
      // .checked sigue leyendose con defaults del HTML — no persistir eso
      var nte = document.getElementById('nt-enabled');
      if (nte && nte.disabled) {
        showToast && showToast(t('auth.err.generic'), 'error');
        return;
      }
      guardarAjustes._pending = true;
      try {
        var sb = await nexusSb();
        await nexusEnsureProfile();
        var ntf = {
          enabled: document.getElementById('nt-enabled').checked,
          releases: document.getElementById('nt-releases').checked,
          reminders: document.getElementById('nt-reminders').checked,
          partner: document.getElementById('nt-partner').checked,
          prices: document.getElementById('nt-prices').checked,
          discord_webhook: (document.getElementById('nt-webhook').value || '').trim() || null
        };
        var pr = {
          errorReporting: document.getElementById('pr-error-reporting').checked
        };
        var prefs = Object.assign({}, (NEXUS.state._nexusProfile && NEXUS.state._nexusProfile.preferences) || {}, { notifications: ntf, privacy: pr });
        var r = await sb.from('profiles').update({ preferences: prefs }).eq('id', NEXUS.state._nexusUser.id);
        if (r.error) throw new Error(r.error.message);
        NEXUS.state._nexusProfile.preferences = prefs;
        showToast && showToast(t('toast.profile'), 'success');
        cerrarAjustesModal();
      } catch (e) {
        showToast && showToast(t('err.prefix') + (e.message || ''), 'error');
      } finally {
        guardarAjustes._pending = false;
      }
    }
    async function guardarPerfil() {
      if (guardarPerfil._pending) return;
      guardarPerfil._pending = true;
      try {
        var nombre = document.getElementById('pf-display').value.trim();
        if (!nombre) { showToast && showToast(t('err.noname'), 'error'); return; }
        var oldUname = (NEXUS.state._nexusProfile && NEXUS.state._nexusProfile.username) || '';
        var uname = document.getElementById('pf-username').value.trim().toLowerCase()
          .replace(/[^a-z0-9_]/g, '').slice(0, 30);
        if (!uname) { showToast && showToast(t('err.nouser'), 'error'); return; }
        var sb = await nexusSb();
        var prefs = Object.assign({}, (NEXUS.state._nexusProfile && NEXUS.state._nexusProfile.preferences) || {});
        var r = await sb.from('profiles').update({ display_name: nombre, username: uname, preferences: prefs }).eq('id', NEXUS.state._nexusUser.id);
        if (r.error) {
          if (/duplicate|unique|already/i.test(r.error.message || '')) {
            showToast && showToast(t('prof.userused'), 'error'); return;
          }
          throw new Error(r.error.message);
        }
        NEXUS.state._nexusProfile.display_name = nombre;
        NEXUS.state._nexusProfile.username = uname;
        NEXUS.state._nexusProfile.preferences = prefs;
        nexusRenderProfileHeader();
        // el username genera los sufijos persona{Sufijo} del RPC — si cambio,
        // los items cacheados en localStorage llevan sufijos viejos: limpiar y recargar
        if (uname !== oldUname) {
          try {
            // solo las claves del usuario actual (media_lib_*_<uid>_<cat>):
            // no tocar el cache de otras cuentas en el mismo navegador
            var uid = NEXUS.state._nexusUser && NEXUS.state._nexusUser.id;
            if (uid) {
              Object.keys(localStorage)
                .filter(function(k) { return k.indexOf('media_lib_') === 0 && k.indexOf(uid) !== -1; })
                .forEach(function(k) { localStorage.removeItem(k); });
            }
          } catch (e) {}
          showToast && showToast(t('prof.reload'), 'success');
          setTimeout(function() { location.reload(); }, 1400);
          return;
        }
        showToast && showToast(t('toast.profile'), 'success');
        cerrarPerfilEdit();
      } catch (e) {
        showToast && showToast(t('err.prefix') + (e.message || ''), 'error');
      } finally {
        guardarPerfil._pending = false;
      }
    }
    function copiarInvitePerfil() {
      var v = document.getElementById('pf-invite').value;
      if (!v) return;
      navigator.clipboard.writeText(v).then(function() {
        showToast && showToast(t('toast.copied'), 'success');
      }).catch(function() {});
    }
    async function nexusSignOut() {
      try {
        var sb = await nexusSb();
        try { await sb.auth.signOut(); }
        catch (e) { await sb.auth.signOut({ scope: 'local' }); }
      } catch (e) {}
      // purgar cache local de la biblioteca: media_lib_* guarda la biblioteca
      // completa (incl. campos de vinculos/pareja) con TTL 12h — en equipo
      // compartido no debe sobrevivir al cierre de sesion
      try {
        Object.keys(localStorage)
          .filter(function(k) { return k.indexOf('media_lib_') === 0; })
          .forEach(function(k) { localStorage.removeItem(k); });
      } catch (e) {}
      try { localStorage.removeItem('nexus_persona_key'); localStorage.removeItem('nexus_vinculos_links'); } catch (e) {}
      nexusFadeReload();
    }

    // ---- auth gate: landing + Entrar / Crear cuenta / Recuperar ----
    function nexusAuthCSS() {
      if (document.getElementById('nexus-auth-css')) return;
      var st = document.createElement('style');
      st.id = 'nexus-auth-css';
      st.textContent =
        '.na-wrap{width:100%;max-width:380px;text-align:center;}' +
        '.na-page{width:100%;max-width:460px;margin:0 auto;text-align:center;position:relative;z-index:1;animation:naRise var(--t-slow) var(--ease-out) both;}' +
        '.na-hero{margin-bottom:14px;}' +
        '.na-logo{font-size:30px;font-weight:900;color:var(--text);letter-spacing:-0.5px;}' +
        '.na-logo b{color:var(--accent);text-shadow:0 0 18px color-mix(in srgb, var(--accent) 45%, transparent);}' +
        '.na-tag{color:var(--muted);font-size:13px;margin-top:6px;line-height:1.5;}' +
        '.na-tagline{color:var(--muted);font-size:clamp(14px,3.8vw,18px);font-weight:600;letter-spacing:0;line-height:1.3;margin-top:6px;}' +
        '.na-tagline b{color:var(--text);}' +
        '.na-emblem{width:64px;height:64px;color:var(--accent);margin:0 auto 8px;display:block;animation:naRise var(--t-slow) var(--ease-out) .1s both;filter:drop-shadow(0 0 18px color-mix(in srgb, var(--accent) 25%, transparent));}' +
        '.na-lang{position:absolute;top:14px;right:16px;z-index:2;padding:7px 14px;border:1px solid var(--border);border-radius:20px;background:color-mix(in srgb, var(--ink) 30%, transparent);color:var(--muted);font-size:11px;font-weight:700;letter-spacing:.5px;cursor:pointer;font-family:inherit;transition:color var(--t-fast) var(--ease-out),border-color var(--t-fast) var(--ease-out);}' +
        '.na-lang:hover{color:var(--accent);border-color:var(--accent);}' +
        '.na-features{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-top:14px;}' +
        '.na-fcard{background:var(--panel);border:1px solid var(--border);border-radius:12px;padding:9px 6px;display:flex;flex-direction:column;align-items:center;gap:6px;animation:naRise var(--t-slow) var(--ease-out) both;animation-delay:calc(.15s + var(--i,0)*60ms);transition:transform var(--t-fast) var(--ease-out),border-color var(--t-fast) var(--ease-out);}' +
        '@media (hover:hover) and (pointer:fine){.na-fcard:hover{transform:translateY(-2px);border-color:color-mix(in srgb, var(--accent) 35%, transparent);}}' +
        '.na-fcard .fi{width:26px;height:26px;border-radius:8px;background:color-mix(in srgb, var(--accent) 10%, transparent);color:var(--accent);display:flex;align-items:center;justify-content:center;flex-shrink:0;}' +
        '.na-ft{font-size:10px;font-weight:700;color:var(--text);line-height:1.2;text-align:center;}' +
        '.na-card{background:linear-gradient(145deg,color-mix(in srgb, var(--panel) 92%, transparent),color-mix(in srgb, var(--panel-deep) 96%, transparent));border:1px solid var(--border);border-radius:20px;padding:20px 18px;text-align:left;box-shadow:0 24px 48px -12px color-mix(in srgb, var(--ink) 60%, transparent),0 0 0 1px color-mix(in srgb, var(--accent) 5%, transparent) inset;position:relative;overflow:hidden;}' +
        '.na-orb{position:absolute;border-radius:50%;filter:blur(46px);pointer-events:none;z-index:0;animation:naFade var(--t-slow) var(--ease-out) both;}' +
        '.na-orb-a{width:170px;height:170px;background:color-mix(in srgb, var(--accent) 14%, transparent);top:-60px;left:-50px;}' +
        '.na-orb-b{width:150px;height:150px;background:color-mix(in srgb, var(--mods) 9%, transparent);bottom:-55px;right:-45px;animation-delay:.08s;}' +
        '.na-tabs{display:flex;background:color-mix(in srgb, var(--ink) 28%, transparent);border:1px solid var(--border);border-radius:12px;padding:4px;margin-bottom:18px;position:relative;}' +
        '.na-tab-ind{position:absolute;top:4px;bottom:4px;left:4px;width:calc((100% - 8px)/3);background:color-mix(in srgb, var(--accent) 16%, transparent);border-radius:9px;box-shadow:inset 0 0 0 1px color-mix(in srgb, var(--accent) 55%, transparent),0 2px 10px color-mix(in srgb, var(--accent) 18%, transparent);transition:transform var(--t-base) var(--ease-out);}' +
        '.na-tab{position:relative;z-index:1;flex:1;padding:9px;border:none;border-radius:9px;background:transparent;color:var(--muted);font-size:12px;font-weight:700;cursor:pointer;font-family:inherit;transition:color var(--t-base) var(--ease-out);}' +
        '.na-tab.active{color:var(--bright);}' +
        '.na-pane{animation:naPane var(--t-base) var(--ease-out) both;}' +
        '.na-in{width:100%;height:48px;padding:0 14px;border-radius:10px;border:1px solid var(--border);background:color-mix(in srgb, var(--bg) 60%, transparent);color:var(--text);margin-bottom:10px;font-size:16px;box-sizing:border-box;font-family:inherit;transition:border-color var(--t-fast) var(--ease-out),box-shadow var(--t-fast) var(--ease-out);}' +
        '.na-in::placeholder{color:var(--muted);opacity:.9;}' +
        '.na-in:focus{outline:none;border-color:var(--accent);box-shadow:0 0 0 3px color-mix(in srgb, var(--accent) 15%, transparent);}' +
        '.na-btn{width:100%;height:48px;padding:0;border:none;border-radius:10px;background:linear-gradient(135deg,var(--accent),var(--mods));color:var(--on-accent);font-weight:700;font-size:14px;cursor:pointer;font-family:inherit;box-shadow:0 4px 16px color-mix(in srgb, var(--accent) 22%, transparent);transition:transform var(--t-fast) var(--ease-out),box-shadow var(--t-fast) var(--ease-out),opacity var(--t-fast) var(--ease-out),filter var(--t-fast) var(--ease-out);}' +
        '.na-btn:hover{filter:brightness(1.08);box-shadow:0 6px 20px color-mix(in srgb, var(--accent) 35%, transparent);}' +
        '.na-btn:active{transform:scale(.98);}' +
        '.na-btn:disabled{opacity:.6;cursor:default;transform:none;box-shadow:none;}' +
        '.na-alt{width:100%;height:44px;padding:0;margin-top:10px;border:1px solid var(--border);border-radius:10px;background:transparent;color:var(--text);font-size:13px;cursor:pointer;font-family:inherit;transition:background var(--t-fast) var(--ease-out),border-color var(--t-fast) var(--ease-out);}' +
        '.na-alt:hover{background:color-mix(in srgb, var(--bright) 4%, transparent);border-color:var(--text);}' +
        '.na-msg{margin-top:12px;font-size:12px;text-align:center;min-height:16px;}' +
        '.na-msg:empty{display:none;}' +
        '.na-feats{text-align:center;margin-top:22px;padding-top:16px;border-top:1px solid var(--border);animation:naFade var(--t-slow) var(--ease-out) .15s both;}' +
        '.na-feat{display:inline-flex;align-items:center;gap:6px;font-size:11px;color:var(--muted);margin:0 8px;}' +
        '.na-feat .ico{color:var(--accent);}' +
        '@keyframes naRise{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}' +
        '@keyframes naFade{from{opacity:0}to{opacity:1}}' +
        '@keyframes naPane{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}' +
        '@keyframes naShake{0%,100%{transform:translateX(0)}20%,60%{transform:translateX(-6px)}40%,80%{transform:translateX(6px)}}' +
        '.na-card.na-shake{animation:naShake .3s var(--ease-inout);}' +
        '@media (prefers-reduced-motion:reduce){.na-page,.na-wrap,.na-pane,.na-orb,.na-feats,.na-fcard,.na-emblem,.na-card.na-shake{animation:none!important}.na-tab-ind,.na-tab,.na-in,.na-btn,.na-alt,.na-fcard{transition-duration:var(--t-fast)!important}}' +
        '@media(max-width:400px){.na-features{grid-template-columns:repeat(2,1fr);}.na-logo{font-size:28px;}}' +
        '@media(min-width:960px){.na-page{max-width:560px;}.na-tagline{font-size:20px;}.na-features{max-width:480px;margin-left:auto;margin-right:auto;}}';
      document.head.appendChild(st);
    }

    var NEXUS_EMBLEM_SVG =
      '<svg class="na-emblem" viewBox="0 0 96 96" stroke="currentColor" stroke-width="2.5" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<ellipse cx="48" cy="48" rx="38" ry="16" transform="rotate(-30 48 48)"/>' +
      '<ellipse cx="48" cy="48" rx="38" ry="16" transform="rotate(30 48 48)"/>' +
      '<line x1="48" y1="20" x2="48" y2="30"/><line x1="48" y1="66" x2="48" y2="76"/>' +
      '<line x1="22" y1="48" x2="32" y2="48"/><line x1="64" y1="48" x2="74" y2="48"/>' +
      '<circle cx="48" cy="48" r="16" fill="#0b0e14"/>' +
      '<path d="M42 42 L48 45 L54 42 M42 48 L48 51 L54 48 M42 54 L48 57 L54 54"/>' +
      '<circle cx="48" cy="14" r="5" fill="#0b0e14"/><circle cx="48" cy="82" r="5" fill="#0b0e14"/>' +
      '<circle cx="16" cy="48" r="5" fill="#0b0e14"/><circle cx="80" cy="48" r="5" fill="#0b0e14"/>' +
      '<polygon points="48,11 50.5,15 45.5,15" fill="currentColor" stroke="none"/>' +
      '<rect x="45.5" y="79.5" width="5" height="5" rx="1"/>' +
      '<circle cx="16" cy="48" r="2" fill="currentColor" stroke="none"/>' +
      '<path d="M77 46 h6 v4 h-6 z"/></svg>';

    function nexusShowLogin(onReady) {
      nexusHideBoot();
      if (document.getElementById('nexus-login')) return;
      nexusAuthCSS();
      var ov = document.createElement('div');
      ov.id = 'nexus-login';
      ov.style.cssText = 'position:fixed;inset:0;z-index:var(--layer-top);background:radial-gradient(60% 50% at 50% -10%,color-mix(in srgb, var(--accent) 13%, transparent),transparent 70%),var(--bg,#0b0e14);display:flex;align-items:center;justify-content:center;padding:20px;overflow-y:auto;';
      ov.innerHTML =
        '<div class="na-orb na-orb-a"></div><div class="na-orb na-orb-b"></div>' +
        '<button class="na-lang" id="na-lang">' + (NEXUS_LANG === 'en' ? 'ES' : 'EN') + '</button>' +
        '<div class="na-page">' +
        '<div class="na-hero">' + NEXUS_EMBLEM_SVG + '<div class="na-logo">Nexus<b>Lib</b></div>' +
        '<div class="na-tagline">' + t('land.tagline') + '</div></div>' +
        '<div class="na-card">' +
        '<div class="na-tabs">' +
        '<div class="na-tab-ind"></div>' +
        '<button class="na-tab active" data-na="login">' + t('auth.login') + '</button>' +
        '<button class="na-tab" data-na="signup">' + t('auth.signup') + '</button>' +
        '<button class="na-tab" data-na="recover">' + t('auth.recover') + '</button>' +
        '</div>' +
        '<div class="na-pane" id="na-pane-login">' +
        '<input class="na-in" id="na-email" type="email" placeholder="Email" autocomplete="username">' +
        '<input class="na-in" id="na-pass" type="password" placeholder="' + t('auth.pass') + '" autocomplete="current-password">' +
        '<button class="na-btn" id="na-btn-login">' + t('auth.login') + '</button>' +
        '<button class="na-alt" id="na-btn-magic">' + t('auth.magic') + '</button>' +
        '</div>' +
        '<div class="na-pane" id="na-pane-signup" style="display:none;">' +
        '<input class="na-in" id="na-sname" type="text" placeholder="' + t('auth.yourname') + '" autocomplete="name" maxlength="60">' +
        '<input class="na-in" id="na-sem" type="email" placeholder="Email" autocomplete="email">' +
        '<input class="na-in" id="na-spass" type="password" placeholder="' + t('auth.pass6') + '" autocomplete="new-password">' +
        '<button class="na-btn" id="na-btn-signup">' + t('auth.signup') + '</button>' +
        '</div>' +
        '<div class="na-pane" id="na-pane-recover" style="display:none;">' +
        '<div style="font-size:12px;color:var(--muted);margin-bottom:12px;">' + t('auth.recoverdesc') + '</div>' +
        '<input class="na-in" id="na-rem" type="email" placeholder="Email" autocomplete="email">' +
        '<button class="na-btn" id="na-btn-recover">' + t('auth.sendlink') + '</button>' +
        '</div>' +
        '<div class="na-msg" id="na-msg"></div>' +
        '</div>' +
        '<div class="na-features">' +
        '<div class="na-fcard" style="--i:0"><div class="fi"><svg class="ico ico-sm"><use href="#i-users"/></svg></div><div class="na-ft">' + t('land.f1t') + '</div></div>' +
        '<div class="na-fcard" style="--i:1"><div class="fi"><svg class="ico ico-sm"><use href="#i-star"/></svg></div><div class="na-ft">' + t('land.f2t') + '</div></div>' +
        '<div class="na-fcard" style="--i:2"><div class="fi"><svg class="ico ico-sm"><use href="#i-trophy"/></svg></div><div class="na-ft">' + t('land.f3t') + '</div></div>' +
        '<div class="na-fcard" style="--i:3"><div class="fi"><svg class="ico ico-sm"><use href="#i-download"/></svg></div><div class="na-ft">' + t('land.f4t') + '</div></div>' +
        '</div>' +
        '<div class="na-feats">' +
        '<span class="na-feat"><svg class="ico ico-sm"><use href="#i-gamepad"/></svg> ' + t('cat.Juegos') + '</span>' +
        '<span class="na-feat"><svg class="ico ico-sm"><use href="#i-film"/></svg> ' + t('cat.Peliculas_Series') + '</span>' +
        '<span class="na-feat"><svg class="ico ico-sm"><use href="#i-book"/></svg> ' + t('cat.Libros') + '</span>' +
        '<span class="na-feat"><svg class="ico ico-sm"><use href="#i-manga"/></svg> ' + t('cat.Mangas') + '</span>' +
        '<span class="na-feat"><svg class="ico ico-sm"><use href="#i-users"/></svg> ' + t('menu.vinculos') + '</span>' +
        '</div>' +
        '</div>';
      document.body.appendChild(ov);
      ov.querySelector('#na-lang').onclick = function() { cambiarIdioma(); };

      var msg = ov.querySelector('#na-msg');
      var card = ov.querySelector('.na-card');
      var tabInd = ov.querySelector('.na-tab-ind');
      var naOrder = { login: 0, signup: 1, recover: 2 };
      function setMsg(t, ok) {
        msg.textContent = t || ''; msg.style.color = ok ? 'var(--positive)' : 'var(--danger-text)';
        if (t && !ok) { card.classList.remove('na-shake'); void card.offsetWidth; card.classList.add('na-shake'); }
      }
      function val(id) { return ov.querySelector(id).value.trim(); }

      ov.querySelectorAll('.na-tab').forEach(function(tab) {
        tab.onclick = function() {
          ov.querySelectorAll('.na-tab').forEach(function(t) { t.classList.toggle('active', t === tab); });
          tabInd.style.transform = 'translateX(' + (naOrder[tab.dataset.na] * 100) + '%)';
          ['login', 'signup', 'recover'].forEach(function(k) {
            var p = ov.querySelector('#na-pane-' + k);
            p.style.display = (tab.dataset.na === k) ? 'block' : 'none';
            if (tab.dataset.na === k) { p.classList.remove('na-pane'); void p.offsetWidth; p.classList.add('na-pane'); }
          });
          setMsg('');
        };
      });

      async function finishLogin(user) {
        var sb = await nexusSb();
        if (await nexusSyncLocale(sb, user)) return; // reload con idioma del perfil
        NEXUS.state._nexusUser = user;
        ov.remove();
        if (window.location.hash) history.replaceState(null, '', window.location.pathname + window.location.search);
        if (onReady) onReady();
      }

      async function doLogin() {
        var email = val('#na-email'), pass = ov.querySelector('#na-pass').value;
        setMsg('');
        if (!email || !pass) { setMsg(t('auth.err.emailpass')); return; }
        var sb = await nexusSb();
        var r = await sb.auth.signInWithPassword({ email: email, password: pass });
        if (r.error) { setMsg(r.error.message); return; }
        await finishLogin(r.data.user);
      }

      async function doSignup() {
        var name = val('#na-sname'), email = val('#na-sem'), pass = ov.querySelector('#na-spass').value;
        setMsg('');
        if (!email || !pass) { setMsg(t('auth.err.req')); return; }
        if (pass.length < 6) { setMsg(t('auth.err.pass6')); return; }
        var sb = await nexusSb();
        var r = await sb.auth.signUp({
          email: email, password: pass,
          options: { data: { display_name: name || email.split('@')[0], locale: NEXUS_LANG } }
        });
        if (r.error) { setMsg(r.error.message); return; }
        if (r.data.session && r.data.session.user) { await finishLogin(r.data.session.user); return; }
        setMsg(t('auth.msg.created'), true);
        ov.querySelector('.na-tab[data-na="login"]').click();
      }

      async function doMagic() {
        var email = val('#na-email');
        setMsg('');
        if (!email) { setMsg(t('auth.err.email')); return; }
        var sb = await nexusSb();
        var r = await sb.auth.signInWithOtp({ email: email });
        setMsg(r.error ? r.error.message : t('auth.msg.magic'), !r.error);
      }

      async function doRecover() {
        var email = val('#na-rem');
        setMsg('');
        if (!email) { setMsg(t('auth.err.email')); return; }
        var sb = await nexusSb();
        var r = await sb.auth.resetPasswordForEmail(email, {
          redirectTo: window.location.origin + window.location.pathname
        });
        setMsg(r.error ? r.error.message : t('auth.msg.recover'), !r.error);
      }

      function busy(btn, fn) {
        return async function() {
          if (btn.disabled) return;
          btn.disabled = true;
          try { await fn(); } catch (err) { setMsg(t('auth.err.generic')); } finally { btn.disabled = false; }
        };
      }
      ov.querySelector('#na-btn-login').onclick = busy(ov.querySelector('#na-btn-login'), doLogin);
      ov.querySelector('#na-btn-signup').onclick = busy(ov.querySelector('#na-btn-signup'), doSignup);
      ov.querySelector('#na-btn-recover').onclick = busy(ov.querySelector('#na-btn-recover'), doRecover);
      ov.querySelector('#na-btn-magic').onclick = busy(ov.querySelector('#na-btn-magic'), doMagic);
      ov.querySelector('#na-pass').addEventListener('keydown', function(e) { if (e.key === 'Enter') doLogin(); });
      ov.querySelector('#na-spass').addEventListener('keydown', function(e) { if (e.key === 'Enter') doSignup(); });
    }

    // ---- RECOVERY: el enlace de reset llega con #access_token&type=recovery ----
    function nexusIsRecovery() {
      return /type=recovery/.test(window.location.hash) || /type=recovery/.test(window.location.search);
    }

    function nexusShowPasswordReset(onDone) {
      nexusHideBoot();
      if (document.getElementById('nexus-reset')) return;
      nexusAuthCSS();
      var ov = document.createElement('div');
      ov.id = 'nexus-reset';
      ov.style.cssText = 'position:fixed;inset:0;z-index:var(--layer-top);background:radial-gradient(60% 50% at 50% -10%,color-mix(in srgb, var(--accent) 13%, transparent),transparent 70%),var(--bg,#0b0e14);display:flex;align-items:center;justify-content:center;padding:20px;';
      ov.innerHTML =
        '<div class="na-orb na-orb-a"></div><div class="na-orb na-orb-b"></div>' +
        '<div class="na-wrap"><div class="na-hero">' + NEXUS_EMBLEM_SVG + '<div class="na-logo">Nexus<b>Lib</b></div>' +
        '<div class="na-tag">' + t('auth.reset.title') + '</div></div>' +
        '<div class="na-card">' +
        '<input class="na-in" id="nr-pass1" type="password" placeholder="' + t('auth.reset.pass1') + '" autocomplete="new-password">' +
        '<input class="na-in" id="nr-pass2" type="password" placeholder="' + t('auth.reset.pass2') + '" autocomplete="new-password">' +
        '<button class="na-btn" id="nr-btn">' + t('auth.reset.save') + '</button>' +
        '<div class="na-msg" id="nr-msg"></div>' +
        '</div></div>';
      document.body.appendChild(ov);
      var msg = ov.querySelector('#nr-msg');
      var nrBtn = ov.querySelector('#nr-btn');
      nrBtn.onclick = async function() {
        if (nrBtn.disabled) return;
        nrBtn.disabled = true;
        try {
          var p1 = ov.querySelector('#nr-pass1').value, p2 = ov.querySelector('#nr-pass2').value;
          msg.textContent = ''; msg.style.color = 'var(--danger-text)';
          if (p1.length < 6) { msg.textContent = t('auth.err.min6'); return; }
          if (p1 !== p2) { msg.textContent = t('auth.err.mismatch'); return; }
          var sb = await nexusSb();
          var r = await sb.auth.updateUser({ password: p1 });
          if (r.error) { msg.textContent = r.error.message; return; }
          history.replaceState(null, '', window.location.pathname);
          ov.remove();
          if (onDone) onDone();
        } finally { nrBtn.disabled = false; }
      };
    }

    async function nexusBoot(onReady) {
      var readyOnce = false;
      function boot() {
        if (readyOnce) return;
        readyOnce = true;
        if (window.location.hash) history.replaceState(null, '', window.location.pathname + window.location.search);
        try {
          onReady();
        } catch (e) {
          console.error('nexusInitApp', e);
          nexusReportError('init: ' + (e && e.message ? e.message : String(e)), null, e && e.stack);
        }
      }
      try {
        nexusAuthCSS();
        var sb = await nexusSb();
        // Recovery: el email de reset llega con ?token=&email=&type=recovery (o token_hash en PKCE)
        var _sp = new URLSearchParams(window.location.search);
        var _isRec = _sp.get('type') === 'recovery';
        var _vr = null;
        if (_isRec && _sp.get('token_hash')) {
          _vr = await sb.auth.verifyOtp({ token_hash: _sp.get('token_hash'), type: 'recovery' });
        } else if (_isRec && _sp.get('token') && _sp.get('email')) {
          _vr = await sb.auth.verifyOtp({ email: _sp.get('email'), token: _sp.get('token'), type: 'recovery' });
        }
        if (_vr && !_vr.error && _vr.data && _vr.data.session) {
          // solo limpiar los params si el token verificó — si falla,
          // nexusIsRecovery() debe seguir detectando type=recovery
          history.replaceState(null, '', window.location.pathname);
          nexusShowPasswordReset(function() {
            NEXUS.state._nexusUser = _vr.data.session.user;
            boot();
          });
          return;
        }
        var s = await sb.auth.getSession();
        if (nexusIsRecovery()) {
          nexusShowPasswordReset(function() {
            if (s.data && s.data.session) {
              NEXUS.state._nexusUser = s.data.session.user;
              boot();
            } else {
              nexusShowLogin(boot);
            }
          });
          return;
        }
        if (s.data && s.data.session) {
          if (await nexusSyncLocale(sb, s.data.session.user)) return;
          NEXUS.state._nexusUser = s.data.session.user;
          boot();
        } else {
          nexusShowLogin(boot);
          // race: magic link / session que llega despues del primer getSession
          sb.auth.onAuthStateChange(async function(ev, sess) {
            if ((ev === 'SIGNED_IN' || ev === 'INITIAL_SESSION') && sess && sess.session) {
              if (await nexusSyncLocale(sb, sess.session.user)) return;
              NEXUS.state._nexusUser = sess.session.user;
              var ov = document.getElementById('nexus-login');
              if (ov) ov.remove();
              boot();
            }
          });
        }
      } catch (e) {
        console.error('nexusBoot', e);
        nexusShowLogin(boot);
      }
    }

    // ---- vínculos (Phase 5, solo Nexus mode) ----
    var VINCULOS_LINK_TYPES = {
      pareja: 'lt.pareja', familia: 'lt.familia', amigo: 'lt.amigo', custom: 'lt.custom'
    };

    async function nexusMisVinculos() {
      var sb = await nexusSb();
      await nexusEnsureProfile();
      var out = { invite_code: null, links: [], rpcError: null };
      if (NEXUS.state._nexusLibId) {
        var l = await sb.from('libraries').select('invite_code').eq('id', NEXUS.state._nexusLibId).single();
        if (l.data) out.invite_code = l.data.invite_code;
      }
      var r = await sb.rpc('get_my_library_links');
      if (r.error) out.rpcError = r.error.message;
      else out.links = r.data || [];
      try {
        var rs = await sb.rpc('get_my_item_shares');
        if (!rs.error) out.shares = rs.data || [];
      } catch (e) {}
      NEXUS.state._vinculosLinks = out.links || [];
      try { localStorage.setItem('nexus_vinculos_links', JSON.stringify(out.links || [])); } catch (e) {}
      nexusRecolorPersonasByLink();
      return out;
    }

    // vínculos aceptados cacheados — el color de cada persona se deriva
    // del vínculo + género (ver nexusPersonaColorFor)
    // color de persona: perfil principal y pareja aceptada toman color por
    // genero (hombre azul / mujer rojo); el resto siempre verde
    var PERSONA_GENDER_COLORS = { m: '#66c0f4', f: '#ff8fa3' };
    function nexusPersonaGender(p) {
      return String((p && (p.gender || p.sexo)) || NEXUS_PROF_GENDER[p && p.key] || 'u').toLowerCase();
    }
    function nexusPersonaIsPareja(key) {
      var k = String(key || '').toLowerCase();
      for (var i = 0; i < NEXUS.state._vinculosLinks.length; i++) {
        var x = NEXUS.state._vinculosLinks[i];
        if (!x || x.status !== 'accepted' || x.link_type !== 'pareja') continue;
        var o = x.other || {};
        var names = [o.username, o.display_name, x.link_label]
          .filter(Boolean).map(function(s) { return String(s).toLowerCase(); });
        if (names.indexOf(k) !== -1) return true;
      }
      return false;
    }
    function nexusPersonaColorFor(p) {
      var yo = String(nexusPersona() || '').toLowerCase();
      var isCore = p && (p.key === yo || nexusPersonaIsPareja(p.key));
      if (!isCore) return PERSONA_DEFAULT_COLOR;
      return PERSONA_GENDER_COLORS[nexusPersonaGender(p)] || PERSONA_DEFAULT_COLOR;
    }
    // orden de personas: yo -> pareja -> resto (para barras/pills)
    function nexusPersonasOrdered() {
      var yo = String(nexusPersona() || '').toLowerCase();
      return (NEXUS.state._personas || []).slice().sort(function(a, b) {
        var ra = a.key === yo ? 0 : (nexusPersonaIsPareja(a.key) ? 1 : 2);
        var rb = b.key === yo ? 0 : (nexusPersonaIsPareja(b.key) ? 1 : 2);
        return ra - rb;
      });
    }
    function nexusRecolorPersonasByLink() {
      if (!(NEXUS.state._personas || []).length) return;
      var changed = false;
      NEXUS.state._personas.forEach(function(p) {
        var nc = nexusPersonaColorFor(p);
        if (p.color !== nc) { p.color = nc; changed = true; }
      });
      if (!changed) return;
      nexusRenderFilterPersonas();
      if (typeof NEXUS.state.currentCategory !== 'undefined' && NEXUS.state.currentCategory !== 'Estadisticas') filtrarItems();
    }

    // nombre visible de un vínculo: username (handle) > display_name > t('vinc.user')
    function vinculosNombre(other) {
      return (other && (other.username || other.display_name)) || t('vinc.user');
    }

    function vinculosEsc(s) {
      return String(s == null ? '' : s).replace(/[&<>"']/g, function(c) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
      });
    }

    // URL segura para href: solo http(s) — un valor javascript:/data: en un
    // campo compartido (fuente de pareja, mods, releases) no debe ser clicable
    function nexusSafeHttpUrl(u) {
      u = String(u || '').trim();
      return /^https?:\/\//i.test(u) ? u : '';
    }

    function abrirVinculosModal() {
      var ov = document.getElementById('modal-vinculos');
      if (!ov) return;
      var body = document.getElementById('vinculos-body');
      body.innerHTML = '<p class="vinc-note" style="font-size:13px;">' + t('vinc.loading') + '</p>';
      nexusOverlayOpen('modal-vinculos');
      nexusMisVinculos().then(function(d) { renderVinculos(d); }).catch(function(e) {
        body.innerHTML = '<p class="vinc-note" style="color:var(--danger-text);font-size:13px;">' + t('err.prefix') + vinculosEsc(e.message) + '</p>';
      });
    }

    function cerrarVinculosModal() {
      var ov = document.getElementById('modal-vinculos');
      if (!ov) return;
      ov.style.opacity = '0';
      setTimeout(function() { if (ov.style.opacity === '0') ov.style.display = 'none'; }, 350);
    }

    function renderVinculos(d) {
      var body = document.getElementById('vinculos-body');
      var h = '';

      // --- mi código ---
      h += '<div class="vinc-code-row">';
      h += '<div class="sec-lbl">' + t('vinc.mycode') + '</div>';
      if (d.invite_code) {
        h += '<div class="vinc-code-line">' +
             '<code class="vinc-code-val">' + vinculosEsc(d.invite_code) + '</code>' +
             '<button class="btn btn-circle" data-act="vinculosCopiar" title="' + t('pf.copy') + '"><svg class="ico"><use href="#i-copy"/></svg></button></div>';
        h += '<div class="vinc-note" style="font-size:11px;margin-top:6px;">' + t('vinc.mycodedesc') + '</div>';
      } else {
        h += '<div class="vinc-note">' + t('vinc.nodisp') + '</div>';
      }
      h += '</div>';

      // --- solicitar vínculo ---
      h += '<div class="mb-14">';
      h += '<div class="sec-lbl">' + t('vinc.addlink') + '</div>';
      h += '<div class="vinc-form-row">' +
           '<input id="vinc-codigo" type="text" placeholder="' + t('vinc.codeph') + '" class="vinc-field vinc-field-code">' +
           '<span id="vinc-tipo-slot" class="vinc-slot"></span>' +
           '<button class="btn btn-text" data-act="vinculosSolicitar">' + t('btn.send') + '</button></div>' +
           '<input id="vinc-label" type="text" placeholder="' + t('vinc.nameph') + '" class="vinc-field vinc-field-label">';
      h += '<div id="vinc-msg" class="vinc-msg"></div></div>';

      // --- matriz por tipo de vinculo (plantilla personal) ---
      h += '<div class="mb-14"><div class="sec-lbl">' + t('vis.typesec') + '</div>' +
           '<div class="vinc-note" style="font-size:11px;margin-bottom:8px;">' + t('vis.typehint') + '</div>';
      Object.keys(VINCULOS_LINK_TYPES).forEach(function(lt) {
        h += '<div class="vis-type">' +
             '<button type="button" class="vis-type-hdr" data-act="visTypeToggle" data-args="[&quot;' + lt + '&quot;]">' +
               '<span class="vis-type-name">' + vinculosEsc(t(VINCULOS_LINK_TYPES[lt])) + '</span>' +
               '<svg class="ico ico-sm vis-type-chev"><use href="#i-chevron-down"/></svg>' +
             '</button>' +
             '<div class="vis-type-body" id="vis-type-' + lt + '" style="display:none;">' +
               nexusVisMatrixHTML(nexusVisTemplate(lt), 'vis-t-' + lt + '-') +
               '<div class="sp-actions" style="margin-top:10px;">' +
                 '<button class="sp-btn sp-btn-primary" data-act="visTypeGuardar" data-args="[&quot;' + lt + '&quot;]">' + t('btn.guardar') + '</button>' +
               '</div>' +
             '</div></div>';
      });
      h += '</div>';

      var links = d.links || [];
      var pendientesIn = links.filter(function(x) { return x.direction === 'incoming' && x.status === 'pending'; });
      var pendientesOut = links.filter(function(x) { return x.direction === 'outgoing' && x.status === 'pending'; });
      // dedupe por persona: la fila inversa del link (respond_library_link)
      // comparte el mismo other.profile_id -> mostrar una sola entrada
      var vistos = {};
      var aceptados = links.filter(function(x) {
        if (x.status !== 'accepted') return false;
        var pid = x.other && x.other.profile_id;
        if (pid && vistos[pid]) return false;
        if (pid) vistos[pid] = true;
        return true;
      });
      // agrupar TODAS las filas accepted por persona: out = lo que YO expongo,
      // in = lo que EL/ELLA me expone (filas inversas de respond_library_link)
      var porPid = {};
      links.forEach(function(x) {
        if (x.status !== 'accepted' || !x.other || !x.other.profile_id) return;
        var pid = x.other.profile_id;
        if (!porPid[pid]) porPid[pid] = { name: vinculosNombre(x.other), type: x.link_type, rows: {} };
        // RPC devuelve 'incoming'/'outgoing'; el editor de visibilidad usa 'in'/'out'
        porPid[pid].rows[x.direction === 'outgoing' ? 'out' : 'in'] = x;
      });
      window._vincPorPid = porPid;
      // pendientes entrantes por link_id: _vincPorPid solo tiene accepted,
      // asi que al aceptar hace falta este mapa para hallar al otro perfil
      var _pendPorLink = {};
      pendientesIn.forEach(function(x) {
        if (x.other && x.other.profile_id) _pendPorLink[x.link_id] = x.other.profile_id;
      });
      window._vincPendPorLink = _pendPorLink;

      // --- pendientes entrantes ---
      if (pendientesIn.length) {
        h += '<div class="mb-14"><div class="sec-lbl-warn">' + t('vinc.requests') + '</div>';
        pendientesIn.forEach(function(x) {
          var nombre = vinculosNombre(x.other);
          h += '<div class="vinc-row vinc-row-req">' +
               '<span class="vinc-row-name">' + vinculosEsc(nombre) +
               ' <span class="txt-muted-11">(' + vinculosEsc(vinculosTypeLabel(x)) + ')</span></span>' +
               '<button class="btn btn-text btn-text-sm" data-act="vinculosResponder" data-args="[&quot;' + x.link_id + '&quot;,true]">' + t('vinc.accept') + '</button>' +
               '<button class="btn btn-circle txt-danger" data-act="vinculosResponder" data-args="[&quot;' + x.link_id + '&quot;,false]" title="' + t('vinc.reject') + '"><svg class="ico"><use href="#i-x"/></svg></button></div>';
        });
        h += '</div>';
      }

      // --- pendientes salientes ---
      if (pendientesOut.length) {
        h += '<div class="mb-14"><div class="sec-lbl">' + t('vinc.sentwait') + '</div>';
        pendientesOut.forEach(function(x) {
          var nombre = vinculosNombre(x.other);
          h += '<div class="vinc-row-sub">' +
               vinculosEsc(nombre) + ' <span class="txt-muted-11">(' + vinculosEsc(vinculosTypeLabel(x)) + ')</span></div>';
        });
        h += '</div>';
      }

      // --- aceptados ---
      h += '<div><div class="sec-lbl-links">' + t('vinc.linked') + '</div>';
      if (!aceptados.length) {
        h += '<div class="vinc-note">' + t('vinc.nolink') + '</div>';
      }
      aceptados.forEach(function(x) {
        var nombre = vinculosNombre(x.other);
        var pid = x.other ? x.other.profile_id : '';
        h += '<div class="vinc-row vinc-row-ok">' +
             '<div class="vinc-row-in">' +
             '<span class="vinc-row-name">' + vinculosEsc(nombre) + '</span>' +
             nexusLinkBadge(x.link_type, x.link_label) +
             (pid ? '<button class="btn btn-circle" style="width:26px;height:26px;" data-act="toggleVisPanel" data-args="[&quot;' + pid + '&quot;]" title="' + t('vinc.visib') + '"><svg class="ico ico-sm"><use href="#i-settings"/></svg></button>' : '') +
             '</div>' +
             (pid ? '<div id="vis-panel-' + pid + '" class="vis-panel"></div>' : '') +
             '</div>';
      });
      h += '</div>';

      // --- items compartidos (Phase 5d) ---
      var shares = d.shares || [];
      var sharesIn = shares.filter(function(x) { return x.direction === 'incoming' && x.status === 'pending'; });
      var sharesOut = shares.filter(function(x) { return x.direction === 'outgoing' && x.status === 'pending'; });
      if (sharesIn.length || sharesOut.length) {
        h += '<div style="margin-top:14px;"><div class="sec-lbl-links">' + t('vinc.shared') + '</div>';
        sharesIn.forEach(function(x) {
          var it = x.item || {};
          h += '<div class="vinc-row vinc-row-share">' +
               '<span class="vinc-row-name">' + vinculosEsc(it.titulo || t('vinc.item')) +
               ' <span class="txt-muted-11">' + t('vinc.de') + ' ' + vinculosEsc(x.other_name || t('vinc.someone')) + '</span></span>' +
               '<button class="btn btn-text btn-text-sm" data-act="vinculosItemResponder" data-args="[&quot;' + x.request_id + '&quot;,true]">' + t('vinc.accept') + '</button>' +
               '<button class="btn btn-circle txt-danger" data-act="vinculosItemResponder" data-args="[&quot;' + x.request_id + '&quot;,false]" title="' + t('vinc.reject') + '"><svg class="ico"><use href="#i-x"/></svg></button></div>';
        });
        sharesOut.forEach(function(x) {
          var it = x.item || {};
          h += '<div class="vinc-row-sub">' +
               vinculosEsc(it.titulo || 'Item') + ' <span class="txt-muted-11">→ ' + vinculosEsc(x.other_name || '') + ' ' + t('vinc.waiting') + '</span></div>';
        });
        h += '</div>';
      }

      if (d.rpcError) {
        h += '<div style="font-size:11px;color:var(--danger-text);margin-top:10px;">RPC no disponible: ' + vinculosEsc(d.rpcError) + ' — corre phase4_5.sql sec.3 / phase5b_links_rpc.sql</div>';
      }

      body.innerHTML = h;
      var tipoSlot = document.getElementById('vinc-tipo-slot');
      if (tipoSlot) {
        var tipoOpts = Object.keys(VINCULOS_LINK_TYPES).map(function(k) {
          return { v: k, text: t(VINCULOS_LINK_TYPES[k]) };
        });
        tipoSlot.innerHTML = nexusCustomSelectWrap('vinc-tipo', tipoOpts, 'pareja');
        initCustomSelect('vinc-tipo-dropdown', vinculosToggleLabel);
      }
      nexusRefreshSocialBadges();
    }

    // badges sociales unificados:
    //  - vinc-badge (menu Vínculos) = solicitudes de vínculo + items
    //    compartidos pendientes de aceptar
    //  - FAB badge (inbox actividad) = lo anterior + toques no leidos
    async function nexusRefreshSocialBadges() {
      var seq = ++NEXUS.state._socialBadgeSeq;
      var pending = 0, unread = 0;
      try {
        var d = await nexusMisVinculos();
        pending = (d.links || []).filter(function(x) {
          return x.direction === 'incoming' && x.status === 'pending';
        }).length;
        pending += (d.shares || []).filter(function(x) {
          return x.direction === 'incoming' && x.status === 'pending';
        }).length;
        var vb = document.getElementById('vinc-badge');
        if (vb) {
          vb.style.display = pending > 0 ? 'block' : 'none';
          vb.textContent = pending > 9 ? '9+' : String(pending);
        }
      } catch (e) {}
      try {
        var sb = await nexusSb();
        var r = await sb.rpc('get_unread_touches_count');
        if (!r.error && typeof r.data === 'number') unread = r.data;
      } catch (e) {}
      if (seq !== NEXUS.state._socialBadgeSeq) return; // un refresh mas nuevo ya corre
      var n = pending + unread;
      var b = document.getElementById('touch-fab-badge');
      if (b) {
        b.style.display = n > 0 ? 'flex' : 'none';
        b.textContent = n > 9 ? '9+' : String(n);
      }
      // el FAB se oculta en movil (dock): el contador pasa al item
      // "Actividad" del menu-panel
      var tmb = document.getElementById('touch-menu-badge');
      if (tmb) {
        tmb.style.display = n > 0 ? 'block' : 'none';
        tmb.textContent = n > 9 ? '9+' : String(n);
      }
      // badge del propio boton hamburguesa del dock: mismo total n
      // (antes solo contaba vinculos pendientes — las notificaciones
      // de actividad eran invisibles hasta abrir el menu)
      var dmb = document.getElementById('dock-menu-badge');
      if (dmb) {
        dmb.style.display = n > 0 ? 'block' : 'none';
        dmb.textContent = n > 9 ? '9+' : String(n);
      }
      // badge del icono de la PWA instalada (Badging API, como Gmail/Drive)
      try {
        if (navigator.setAppBadge) {
          if (n > 0) navigator.setAppBadge(n).catch(function(){});
          else navigator.clearAppBadge().catch(function(){});
        }
      } catch (e) {}
      // badges por pestana del inbox
      var ta = document.getElementById('touch-tab-n-act');
      var tv = document.getElementById('touch-tab-n-vinc');
      if (ta) { ta.textContent = unread > 9 ? '9+' : String(unread); ta.classList.toggle('on', unread > 0); }
      if (tv) { tv.textContent = pending > 9 ? '9+' : String(pending); tv.classList.toggle('on', pending > 0); }
    }

    function vinculosCopiar() {
      var code = document.querySelector('#vinculos-body code');
      if (code && navigator.clipboard) navigator.clipboard.writeText(code.textContent.trim());
      showToast && showToast(t('toast.copied'), 'success');
    }

    function vinculosToggleLabel() {
      var sel = document.getElementById('vinc-tipo');
      var inp = document.getElementById('vinc-label');
      if (sel && inp) inp.style.display = (sel.value === 'custom') ? 'block' : 'none';
    }

    async function vinculosSolicitar() {
      var inp = document.getElementById('vinc-codigo');
      var sel = document.getElementById('vinc-tipo');
      var lbl = document.getElementById('vinc-label');
      var msg = document.getElementById('vinc-msg');
      var code = (inp.value || '').trim();
      if (!code) { msg.textContent = t('vinc.errcode'); msg.style.color = 'var(--danger-text)'; return; }
      msg.textContent = t('vinc.sending'); msg.style.color = 'var(--muted)';
      try {
        var sb = await nexusSb();
        var r = await sb.rpc('request_library_link', {
          p_invite_code: code,
          p_link_type: sel.value,
          p_link_label: (lbl && sel.value === 'custom') ? (lbl.value || '').trim() : null
        });
        if (r.error) throw new Error(r.error.message);
        // aplicar MI plantilla del tipo encima del default_visibility del RPC
        if (r.data) {
          var up = await sb.from('library_links').update({ visibility: nexusVisTemplate(sel.value) }).eq('id', r.data);
          if (up.error) showToast && showToast(t('err.prefix') + (up.error.message || ''), 'error');
        }
        msg.textContent = t('vinc.sentok'); msg.style.color = 'var(--positive)';
        inp.value = '';
        setTimeout(function() { abrirVinculosModal(); }, 800);
      } catch (e) {
        msg.textContent = e.message || t('err.generic'); msg.style.color = 'var(--danger-text)';
      }
    }

    async function vinculosItemResponder(requestId, accept) {
      try {
        var sb = await nexusSb();
        var r = await sb.rpc('respond_item_share', { p_request_id: requestId, p_accept: accept });
        if (r.error) throw new Error(r.error.message);
        showToast && showToast(accept ? t('toast.itemadded') : t('toast.rechazada'), accept ? 'success' : 'warning');
        abrirVinculosModal();
      } catch (e) {
        showToast && showToast(t('err.prefix') + (e.message || ''), 'error');
      }
    }

    async function vinculosResponder(linkId, accept) {
      // pid del vínculo que estoy aceptando (para aplicar mi plantilla a
      // mi fila 'out' que crea respond_library_link con defaults del RPC)
      var pid = accept ? ((window._vincPendPorLink || {})[linkId] || null) : null;
      try {
        var sb = await nexusSb();
        var r = await sb.rpc('respond_library_link', { p_link_id: linkId, p_accept: accept });
        if (r.error) throw new Error(r.error.message);
        if (accept && pid) {
          var d2 = await nexusMisVinculos();
          var myOut = (d2.links || []).filter(function(x) {
            return x.direction === 'outgoing' && x.status === 'accepted' &&
                   x.other && x.other.profile_id === pid;
          })[0];
          if (myOut) {
            var up2 = await sb.from('library_links').update({ visibility: nexusVisTemplate(myOut.link_type) })
              .eq('id', myOut.link_id);
            if (up2.error) showToast && showToast(t('err.prefix') + (up2.error.message || ''), 'error');
          }
        }
        showToast && showToast(accept ? t('toast.vincacept') : t('toast.rechazada'), accept ? 'success' : 'warning');
        abrirVinculosModal();
      } catch (e) {
        showToast && showToast(t('err.prefix') + (e.message || ''), 'error');
      }
    }

    // ---- editor matriz visibility por vínculo (Phase 5A) ----
    // categorías desde el registro (orden del usuario; incluye ocultas — es
    // matriz de datos, no nav)
    function vinculosCats() {
      return nexusCatIds().map(function(id) { return [id, 'cfg.' + id + '.label']; });
    }
    var VINCULOS_FIELDS = [
      ['status', 'vf.status'], ['rating', 'vf.rating'], ['wishlist', 'vf.wishlist'],
      ['progress', 'vf.progress'], ['notes', 'vf.notes'], ['edition', 'vf.edition'],
      ['mods', 'vf.mods']
    ];

    // defaults por tipo de vinculo — espejo JS de default_visibility()
    // (database/35_visibilidad_defaults.sql). La plantilla editable del
    // usuario vive en profiles.preferences.visDefaults y gana sobre esto.
    function nexusVisTypeFallback(lt) {
      var campos = {
        pareja:  ['status','rating','wishlist','progress','notes','edition','mods'],
        amigo:   ['status','rating','wishlist'],
        familia: ['status','rating'],
        custom:  []
      }[lt] || [];
      var o = {};
      vinculosCats().forEach(function(cc) {
        o[cc[0]] = {};
        VINCULOS_FIELDS.forEach(function(f) {
          o[cc[0]][f[0]] = campos.indexOf(f[0]) !== -1;
        });
      });
      return o;
    }

    // matriz efectiva de un tipo: preferences.visDefaults[lt] mergeada
    // sobre el fallback (campo/categoria ausente -> default del tipo)
    function nexusVisTemplate(lt) {
      var fb = nexusVisTypeFallback(lt);
      var prefs = (NEXUS.state._nexusProfile && NEXUS.state._nexusProfile.preferences) || {};
      var stored = (prefs.visDefaults || {})[lt];
      if (!stored) return fb;
      var out = {};
      vinculosCats().forEach(function(cc) {
        var cat = cc[0];
        out[cat] = {};
        VINCULOS_FIELDS.forEach(function(f) {
          var v = stored[cat] && stored[cat][f[0]];
          out[cat][f[0]] = (typeof v === 'boolean') ? v : fb[cat][f[0]];
        });
      });
      return out;
    }

    // HTML de la matriz completa: 5+ categorias x 7 campos con checks.
    // idPfx = prefijo de ids de checkbox; parejaSemantics = clave ausente
    // cuenta como activada (espejo del merge pareja de get_items_merged).
    function nexusVisMatrixHTML(vis, idPfx, opts) {
      opts = opts || {};
      var h = '';
      vinculosCats().forEach(function(cc) {
        var catVis = (vis && vis[cc[0]]) || {};
        h += '<div class="vis-cat"><div class="vis-cat-lbl">' + t(cc[1]) + '</div>' +
             '<div class="vis-cat-fields">';
        VINCULOS_FIELDS.forEach(function(f) {
          var on = opts.parejaSemantics ? catVis[f[0]] !== false : catVis[f[0]] === true;
          h += '<label class="vis-cell' + (opts.disabled ? ' vis-cell-ro' : '') + '">' +
               '<input type="checkbox" class="sp-check" id="' + idPfx + cc[0] + '-' + f[0] + '"' +
               (on ? ' checked' : '') + (opts.disabled ? ' disabled' : '') + '>' +
               '<span>' + t(f[1]) + '</span></label>';
        });
        h += '</div></div>';
      });
      return h;
    }

    // lee los checks de una matriz renderizada sobre un objeto existente
    // (preserva categorias que ya no estan en el registro de categorias)
    function nexusVisReadMatrixInto(idPfx, vis) {
      vinculosCats().forEach(function(cc) {
        if (!vis[cc[0]]) vis[cc[0]] = {};
        VINCULOS_FIELDS.forEach(function(f) {
          var el = document.getElementById(idPfx + cc[0] + '-' + f[0]);
          if (el) vis[cc[0]][f[0]] = el.checked;
        });
      });
    }

    // persiste preferences.visDefaults[lt] en profiles.preferences
    async function visTypeGuardar(lt) {
      var prof = NEXUS.state._nexusProfile;
      if (!prof || !NEXUS.state._nexusUser) {
        showToast && showToast(t('err.generic'), 'error');
        return;
      }
      try {
        // base = lo guardado (preserva categorias/campos fuera del registro)
        // + lo editado en pantalla via ReadMatrixInto
        var prefs = Object.assign({}, prof.preferences || {});
        var vd = Object.assign({}, prefs.visDefaults || {});
        var ltStored = vd[lt];
        var vis = {};
        if (ltStored && typeof ltStored === 'object') {
          Object.keys(ltStored).forEach(function(c) {
            vis[c] = Object.assign({}, ltStored[c]);
          });
        }
        nexusVisReadMatrixInto('vis-t-' + lt + '-', vis);
        vd[lt] = vis;
        prefs.visDefaults = vd;
        var sb = await nexusSb();
        var r = await sb.from('profiles').update({ preferences: prefs }).eq('id', NEXUS.state._nexusUser.id);
        if (r.error) throw new Error(r.error.message);
        if (prof) prof.preferences = prefs;
        showToast && showToast(t('toast.visupd'), 'success');
      } catch (e) {
        showToast && showToast(t('err.prefix') + (e.message || ''), 'error');
      }
    }

    function visTypeToggle(lt) {
      var b = document.getElementById('vis-type-' + lt);
      if (!b) return;
      var abierto = !(b.style.display === 'none' || !b.innerHTML);
      b.style.display = abierto ? 'none' : 'block';
      // rotar el chevron del header correspondiente
      var hdr = b.previousElementSibling;
      if (hdr) {
        var c = hdr.querySelector('.vis-type-chev');
        if (c) c.classList.toggle('open', !abierto);
      }
    }

    function visSel(pid) {
      window._visSel = window._visSel || {};
      if (!window._visSel[pid]) window._visSel[pid] = { dir: 'out' };
      return window._visSel[pid];
    }

    function toggleVisPanel(pid) {
      var p = document.getElementById('vis-panel-' + pid);
      if (!p) return;
      if (p.style.display === 'none' || !p.innerHTML) {
        p.style.display = 'block';
        renderVisPanel(pid);
      } else {
        p.style.display = 'none';
      }
    }

    function visSetDir(pid, dir) { visSel(pid).dir = dir; renderVisPanel(pid); }

    function renderVisPanel(pid) {
      var p = document.getElementById('vis-panel-' + pid);
      var info = (window._vincPorPid || {})[pid];
      if (!p || !info) return;
      var sel = visSel(pid);
      var dirs = [];
      if (info.rows.out) dirs.push({ k: 'out', label: tf('vis.you_to', { n: info.name }) });
      if (info.rows.in)  dirs.push({ k: 'in',  label: tf('vis.them_to', { n: info.name }) });
      if (!dirs.length) { p.innerHTML = '<div class="sp-empty">' + t('vis.none') + '</div>'; return; }
      if (!info.rows[sel.dir]) sel.dir = dirs[0].k;
      var row = info.rows[sel.dir];

      var h = '<div class="sp-panel" style="padding:10px;">';
      h += '<div class="sp-label mb-6">' + t('vis.dir') + '</div>' +
           '<div style="display:flex;gap:6px;margin-bottom:10px;">';
      dirs.forEach(function(dd) {
        var on = dd.k === sel.dir;
        h += '<button class="sp-btn" style="flex:1;padding:6px;font-size:11px;' +
             (on ? 'background:var(--accent);color:var(--on-accent);border-color:transparent;' : '') +
             '" data-act="visSetDir" data-args="[&quot;' + pid + '&quot;,&quot;' + dd.k + '&quot;]">' + vinculosEsc(dd.label) + '</button>';
      });
      h += '</div>';
      // 'in' = la fila es del OTRO (el owner decide su exposicion) -> solo lectura.
      // El UPDATE de library_links ahora exige ser miembro del owner_library_id.
      var canEdit = sel.dir === 'out';
      // pareja: el catalogo ya es compartido -> los campos defaultean a
      // compartido (solo un false explicito guardado los apaga). Espejo
      // del default all-true de get_items_merged (migracion 31).
      var isPareja = row.link_type === 'pareja' || info.type === 'pareja';
      h += '<div class="sp-label mb-6">' + t('vis.fields') + ' — ' +
           vinculosEsc(sel.dir === 'out' ? t('vis.you') : t('vis.them')) + '</div>';
      h += nexusVisMatrixHTML(row.visibility, 'vis-f-' + pid + '-',
                              { disabled: !canEdit, parejaSemantics: isPareja });
      h += '<div class="sp-hint">' + (canEdit ? t('vis.hint') : tf('vis.owneronly', { n: vinculosEsc(info.name) })) + '</div>';
      if (canEdit) {
        h += '<div class="sp-actions" style="margin-top:10px;">' +
             '<button class="sp-btn sp-btn-primary" data-act="vinculosGuardarVisibilidad" data-args="[&quot;' + pid + '&quot;]">' + t('btn.guardar') + '</button></div>';
      }
      h += '</div>';
      p.innerHTML = h;
    }

    async function vinculosGuardarVisibilidad(pid) {
      var info = (window._vincPorPid || {})[pid];
      var sel = visSel(pid);
      if (!info || !info.rows[sel.dir] || sel.dir !== 'out') return;
      var row = info.rows[sel.dir];
      var vis = JSON.parse(JSON.stringify(row.visibility || {}));
      nexusVisReadMatrixInto('vis-f-' + pid + '-', vis);
      try {
        var sb = await nexusSb();
        var r = await sb.from('library_links').update({ visibility: vis }).eq('id', row.link_id);
        if (r.error) throw new Error(r.error.message);
        row.visibility = vis;
        showToast && showToast(t('toast.visupd'), 'success');
        renderVisPanel(pid);
      } catch (e) {
        showToast && showToast(t('err.prefix') + (e.message || ''), 'error');
      }
    }

    // ---- compartir tracking por item (Phase 5: is_private + shared_with) ----
    async function nexusFetchMyPrivacy(category, externalId) {
      var sb = await nexusSb();
      await nexusEnsureProfile();
      var mediaId = await nexusMediaId(category, externalId);
      if (!mediaId) return { is_private: false, shared_with: null };
      var r = await sb.from('user_media_tracking')
        .select('is_private,shared_with')
        .eq('profile_id', NEXUS.state._nexusUser.id).eq('media_item_id', mediaId).maybeSingle();
      if (r.error) throw new Error(r.error.message);
      return r.data || { is_private: false, shared_with: null };
    }

    // muestra el botón "Compartir" solo en la sección del usuario logueado
    async function nexusSyncShareUI(it) {
      if (!it) return;
      var seq = ++NEXUS.state._shareUiSeq;
      // sin perfil cargado nexusPersona() devuelve 'Yo' -> todas las secciones
      // quedarian como solo-lectura; esperar a que cargue primero
      try { await nexusEnsureProfile(); } catch (e) {}
      if (seq !== NEXUS.state._shareUiSeq) return; // se abrio otro item mientras cargaba
      nexusItemPersonas(it).forEach(function(p) {
        var k = p.key;
        var box = document.getElementById('share-box-' + k);
        var btn = document.getElementById('btn-share-' + k);
        if (!box || !btn) return;
        if (!p.mine) {
          box.style.display = 'none';
          // Phase 5: la sección del vinculado es solo lectura
          var accR = document.getElementById('acc-' + k);
          if (accR) accR.classList.add('is-remote');
          return;
        }
        box.style.display = 'block';
        var accS = document.getElementById('acc-' + k);
        if (accS) accS.classList.remove('is-remote');
        btn.innerHTML = svgIcon('i-users', 'ico-sm') + ' ' + t('sh.links');
        nexusFetchMyPrivacy(NEXUS.state.currentCategory, it.id).then(function(st) {
          if (seq !== NEXUS.state._shareUiSeq) return;
          var sw = st.shared_with;
          var n = Array.isArray(sw) ? sw.length : 0;
          if (st.is_private) {
            btn.innerHTML = svgIcon('i-lock', 'ico-sm') + ' ' + t('sh.privatebtn');
            btn.style.background = 'color-mix(in srgb, var(--danger-text) 10%, transparent)';
            btn.style.color = 'var(--danger-text)'; btn.style.borderColor = 'color-mix(in srgb, var(--danger-text) 40%, transparent)';
            btn.style.boxShadow = '0 0 10px color-mix(in srgb, var(--danger-text) 12%, transparent)';
          } else if (n > 0) {
            btn.innerHTML = svgIcon('i-users', 'ico-sm') + ' ' + tf('sh.withn', { n: n, w: n === 1 ? t('sh.person') : t('sh.people') });
            btn.style.background = 'color-mix(in srgb, var(--links) 10%, transparent)';
            btn.style.color = 'var(--links)'; btn.style.borderColor = 'color-mix(in srgb, var(--links) 40%, transparent)';
            btn.style.boxShadow = '0 0 10px color-mix(in srgb, var(--links) 12%, transparent)';
          } else {
            btn.innerHTML = svgIcon('i-users', 'ico-sm') + ' ' + t('sh.links');
            btn.style.background = 'color-mix(in srgb, var(--links) 10%, transparent)';
            btn.style.color = 'var(--links)';
            btn.style.borderColor = 'color-mix(in srgb, var(--links) 40%, transparent)';
            btn.style.boxShadow = '0 0 10px color-mix(in srgb, var(--links) 14%, transparent)';
          }
        }).catch(function() {});
      });
    }

    function nexusSharePanel(k) { return document.getElementById('share-panel-' + k); }

    async function toggleSharePanel(k) {
      if (!NEXUS.state.currentItemId) return;
      var panel = nexusSharePanel(k);
      if (!panel) return;
      var sendPanel = nexusSendPanel(k);
      if (sendPanel) sendPanel.style.display = 'none';
      var touchPanel = nexusTouchPanel(k);
      if (touchPanel) touchPanel.style.display = 'none';
      if (panel.style.display !== 'none' && panel.innerHTML) {
        panel.style.display = 'none';
        return;
      }
      panel.style.display = 'block';
      panel.innerHTML = '<div class="sp-empty">' + t('vinc.loading') + '</div>';
      NEXUS.state._shareCtx = { cat: NEXUS.state.currentCategory, id: NEXUS.state.currentItemId, k: k };
      try {
        var d = await nexusMisVinculos();
        if (!NEXUS.state._shareCtx || NEXUS.state._shareCtx.k !== k) return; // usuario cambió de sección
        var st = await nexusFetchMyPrivacy(NEXUS.state._shareCtx.cat, NEXUS.state._shareCtx.id);
        renderSharePanel(st, d.links || []);
      } catch (e) {
        panel.innerHTML = '<div class="sp-empty txt-danger">' + t('err.prefix') + vinculosEsc(e.message) + '</div>';
      }
    }

    var VINCULOS_BADGE_COLORS = {
      pareja:  { bg: '#ff8fa3', fg: '#2a0f16' },
      familia: { bg: '#ffd479', fg: '#2a1f08' },
      amigo:   { bg: '#66c0f4', fg: '#0b2436' },
      custom:  { bg: '#b39ddb', fg: '#1c1430' }
    };
    function vinculosTypeLabel(x) {
      if (x && x.link_type === 'custom' && x.link_label) return x.link_label;
      return t(VINCULOS_LINK_TYPES[x && x.link_type]) || (x && x.link_type) || '';
    }

    function nexusLinkBadge(linkType, linkLabel) {
      var c = VINCULOS_BADGE_COLORS[linkType] || VINCULOS_BADGE_COLORS.custom;
      var label = (linkType === 'custom' && linkLabel) ? linkLabel
                : t(VINCULOS_LINK_TYPES[linkType] || linkType || '');
      return '<span class="sp-badge" style="background:' + c.bg + '22;color:' + c.bg + ';border:1px solid ' + c.bg + '55;">' + vinculosEsc(label) + '</span>';
    }
    function nexusAvatar(name, color) {
      // resuelve persona por label/key para icono de genero; fallback neutro
      var p = null;
      var nm = (name || '').toLowerCase();
      (NEXUS.state._personas || []).forEach(function(x) {
        if (!p && ((x.label || '').toLowerCase() === nm || (x.key || '').toLowerCase() === nm)) p = x;
      });
      var gid = nexusProfGenderId(p || { key: nm });
      return '<span class="sp-avatar" style="background:' + color + ';"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><use href="#' + gid + '"/></svg></span>';
    }

    function renderSharePanel(st, links) {
      var k = NEXUS.state._shareCtx.k;
      var panel = nexusSharePanel(k);
      var aceptados = (links || []).filter(function(x) {
        return x.status === 'accepted' && x.other && x.other.profile_id;
      });
      var vistos = {}, personas = [];
      aceptados.forEach(function(x) {
        var pid = x.other.profile_id;
        if (!vistos[pid]) { vistos[pid] = true; personas.push(x); }
      });

      var sw = Array.isArray(st.shared_with) ? st.shared_with : [];
      var swSet = {};
      sw.forEach(function(id) { swSet[id] = true; });
      // pareja comparte siempre (migracion 34): su casilla va marcada y
      // deshabilitada; los demas vinculos requieren seleccion explicita.
      // Si TODOS los vinculos son pareja la seccion de audiencia no aporta.
      var soloPareja = personas.length > 0 && personas.every(function(x) { return x.link_type === 'pareja'; });
      var h = '';

      h += '<div class="sp-label txt-danger">' + svgIcon('i-lock', 'ico-sm') + ' ' + t('sh.privacy') + '</div>';

      // toggle privado
      h += '<label class="sp-row' + (st.is_private ? ' sp-row-danger' : '') + '">' +
           '<input type="checkbox" class="sp-check" id="share-privado-' + k + '"' + (st.is_private ? ' checked' : '') + '> ' +
           svgIcon('i-lock', 'ico-sm') + ' <span class="sp-name txt-12">' + t('sh.private') + '</span></label>';

      // audiencia (solo si no está privado y hay algo que elegir)
      h += '<div id="share-aud-' + k + '" style="' + (st.is_private || soloPareja ? 'display:none;' : '') + 'margin-top:10px;">';
      h += '<div class="sp-label">' + t('sh.visible') + '</div>';
      var allPids = personas.map(function(x) { return x.other.profile_id; });
      var todosOn = allPids.length > 0 && allPids.every(function(id) { return swSet[id]; });
      h += '<label class="sp-row" style="padding:8px 10px;"><input type="radio" class="sp-check" id="share-mode-all-' + k + '" name="share-mode-' + k + '"' + (todosOn ? ' checked' : '') + '> ' +
           '<span class="sp-name txt-12">' + t('sh.all') + '</span></label>';
      personas.forEach(function(x) {
        var pid = x.other.profile_id;
        var isPareja = x.link_type === 'pareja';
        var sel = isPareja || swSet[pid];
        var col = VINCULOS_BADGE_COLORS[x.link_type] ? VINCULOS_BADGE_COLORS[x.link_type].bg : '#66c0f4';
        h += '<label class="sp-row" style="padding:8px 10px;' + (isPareja ? 'opacity:.75;' : '') + '"><input type="checkbox" class="sp-check share-person-' + k + '" value="' + pid + '"' + (sel ? ' checked' : '') + (isPareja ? ' disabled' : '') + '> ' +
             nexusAvatar(vinculosNombre(x.other), col) +
             '<span class="sp-name txt-12">' + vinculosEsc(vinculosNombre(x.other)) + '</span>' +
             nexusLinkBadge(x.link_type, x.link_label) +
             (isPareja ? ' <span class="sp-hint">(' + t('sh.always') + ')</span>' : '') + '</label>';
      });
      if (!personas.length) {
        h += '<div class="sp-empty">' + t('sh.nolink') + '</div>';
      }
      h += '</div>';
      h += '<div class="sp-hint">' + t('sh.hint') + '</div>';
      h += '<div class="sp-actions">' +
           '<button class="sp-btn sp-btn-primary" data-act="guardarSharePanel" data-args="[&quot;' + k + '&quot;]">' + t('btn.guardar') + '</button>' +
           '<button class="sp-btn" data-act="nexusSharePanelHide" data-args="[&quot;' + k + '&quot;]">' + t('btn.cerrar') + '</button></div>';

      panel.innerHTML = h;
      var priv = document.getElementById('share-privado-' + k);
      priv.addEventListener('change', function() {
        var row = priv.closest('.sp-row');
        if (row) row.classList.toggle('sp-row-danger', priv.checked);
        document.getElementById('share-aud-' + k).style.display = priv.checked ? 'none' : 'block';
      });
      // "Visible para: Todos" = seleccion explicita de todas las personas
      // (los disabled de pareja quedan checked igualmente). Al destildar
      // una persona el radio se apaga; al activarlo se marcan todas.
      var modeAll = document.getElementById('share-mode-all-' + k);
      var selectable = function() {
        return Array.prototype.filter.call(
          document.querySelectorAll('.share-person-' + k),
          function(c) { return !c.disabled; });
      };
      if (modeAll) {
        modeAll.addEventListener('change', function() {
          if (modeAll.checked) selectable().forEach(function(c) { c.checked = true; });
        });
        selectable().forEach(function(c) {
          c.addEventListener('change', function() {
            var sel = selectable();
            modeAll.checked = sel.length > 0 && sel.every(function(x) { return x.checked; });
          });
        });
      }
    }

    // muestra/oculta acordeones por persona segun visible{Persona} y
    // colapsa el grid a 1 columna cuando solo queda una seccion
    function nexusSetAccordionVisibility(it) {
      var wrap = document.getElementById('tracking-personas');
      if (!wrap) return;
      var visibles = 0;
      var primeraVisible = null;
      nexusItemPersonas(it).forEach(function(p) {
        var acc = document.getElementById('acc-' + p.key);
        var tab = document.querySelector('#personas-tabbar .persona-tab[data-ptab="' + p.key + '"]');
        // visible{suf}=false solo oculta si tampoco esta 'presente' (item
        // activo en su biblioteca sin veto de privacidad): asi el tab de
        // la persona sale siempre en items del catalogo compartido, aunque
        // aun no tenga tracking -> datos vacios, no seccion invisible.
        var oculto = it['visible' + p.suffix] === false && it['presente' + p.suffix] !== true;
        if (acc) acc.style.display = oculto ? 'none' : '';
        if (tab) tab.style.display = oculto ? 'none' : '';
        if (!oculto) { visibles++; if (!primeraVisible) primeraVisible = p; }
      });
      // si el tab activo quedo oculto, saltar al primero visible
      var tabActivo = document.querySelector('#personas-tabbar .persona-tab.active');
      if (tabActivo && tabActivo.style.display === 'none' && primeraVisible) {
        nexusPersonaSwitch(primeraVisible.key);
      }
      if (!wrap.classList.contains('tabs-mode')) {
        wrap.style.gridTemplateColumns = visibles > 1 ? '' : '1fr';
      }
    }

    // refresca campos de personas/privacidad del item desde la DB al abrir el
    // modal — el cache local puede tener visible{Persona} viejo (TTL 12h)
    async function nexusRefreshItemPrivacy(it) {
      if (!it) return;
      try {
        var sb = await nexusSb();
        var r = await sb.rpc('get_item_merged', {
          p_category: NEXUS.state.currentCategory, p_external_id: String(it.id)
        });
        if (r.error || !r.data || typeof r.data !== 'object') return;
        var fresh = r.data;
        var changed = false;
        Object.keys(fresh).forEach(function(k) {
          if (/^(visible|presente|estado|estrellas|deseado|progreso|nota)/.test(k) && fresh[k] !== it[k]) {
            it[k] = fresh[k]; changed = true;
          }
        });
        if (changed) {
          // re-render completo del bloque de personas: los inputs del modal
          // mostraban valores viejos y un guardado posterior los pisaba
          var wrapEl = document.getElementById('tracking-personas');
          if (wrapEl && wrapEl._paArgs && typeof nexusRenderPersonasModal === 'function') {
            nexusRenderPersonasModal(it, wrapEl._paArgs[1], wrapEl._paArgs[2]);
          } else {
            nexusSetAccordionVisibility(it);
          }
          try {
            (typeof nexusLsSet === 'function' ? nexusLsSet : localStorage.setItem.bind(localStorage))(
              nexusMediaKey(NEXUS.state.currentCategory),
              JSON.stringify(NEXUS.state.itemsByCategory[NEXUS.state.currentCategory]));
          } catch (e) {}
        }
      } catch (e) {}
    }

    // ---- enviar item a un vínculo (Phase 5d: item_share_requests) ----
    function nexusSendPanel(k) { return document.getElementById('send-panel-' + k); }

    async function toggleSendPanel(k) {
      if (!NEXUS.state.currentItemId) return;
      var panel = nexusSendPanel(k);
      var sharePanel = nexusSharePanel(k);
      if (sharePanel) sharePanel.style.display = 'none';
      var touchPanel = nexusTouchPanel(k);
      if (touchPanel) touchPanel.style.display = 'none';
      if (panel.style.display !== 'none' && panel.innerHTML) {
        panel.style.display = 'none';
        return;
      }
      panel.style.display = 'block';
      panel.innerHTML = '<div class="sp-empty">' + t('vinc.loading') + '</div>';
      try {
        var d = await nexusMisVinculos();
        if (!nexusSendPanel(k) || nexusSendPanel(k).style.display === 'none') return;
        var vistos = {}, personas = [];
        (d.links || []).forEach(function(x) {
          if (x.status !== 'accepted' || !x.other || !x.other.profile_id) return;
          var pid = x.other.profile_id;
          if (!vistos[pid]) { vistos[pid] = true; personas.push(x); }
        });
        window._sendPersonas = window._sendPersonas || {};
        window._sendPersonas[k] = {};
        personas.forEach(function(x) { window._sendPersonas[k][x.other.profile_id] = vinculosNombre(x.other); });
        var h = '<div class="sp-label">' + svgIcon('i-send', 'ico-sm') + ' ' + t('send.to') + '</div>';
        if (!personas.length) {
          h += '<div class="sp-empty">' + t('send.nolink') + '</div>';
        }
        personas.forEach(function(x) {
          var col = VINCULOS_BADGE_COLORS[x.link_type] ? VINCULOS_BADGE_COLORS[x.link_type].bg : '#66c0f4';
          h += '<button class="sp-row" data-act="nexusSendItem" data-args="[&quot;' + k + '&quot;,&quot;' + x.other.profile_id + '&quot;]">' +
               nexusAvatar(vinculosNombre(x.other), col) +
               '<span class="sp-name">' + vinculosEsc(vinculosNombre(x.other)) + '</span>' +
               nexusLinkBadge(x.link_type, x.link_label) +
               svgIcon('i-chevron-down', 'ico-sm') + '</button>';
        });
        h += '<div class="sp-hint">' + t('send.hint') + '</div>';
        h += '<div id="send-msg-' + k + '" class="sp-msg"></div>';
        panel.innerHTML = h;
      } catch (e) {
        panel.innerHTML = '<div class="sp-empty txt-danger">' + t('err.prefix') + vinculosEsc(e.message) + '</div>';
      }
    }

    async function nexusSendItem(k, profileId) {
      var nombre = (window._sendPersonas && window._sendPersonas[k] && window._sendPersonas[k][profileId]) || t('send.person');
      var msg = document.getElementById('send-msg-' + k);
      if (msg) { msg.textContent = t('vinc.sending'); msg.style.color = 'var(--muted)'; }
      try {
        var sb = await nexusSb();
        var r = await sb.rpc('send_item_share', {
          p_category: NEXUS.state.currentCategory,
          p_external_id: String(NEXUS.state.currentItemId),
          p_to_profile_id: profileId
        });
        if (r.error) throw new Error(r.error.message);
        if (msg) { msg.textContent = tf('send.sent', { n: nombre }); msg.style.color = 'var(--links)'; }
        showToast && showToast(tf('send.toast', { n: nombre }), 'success');
      } catch (e) {
        if (msg) { msg.textContent = e.message || t('err.generic'); msg.style.color = 'var(--danger-text)'; }
      }
    }

    // ---- toques sobre items (Phase 5D: item_touches) ----
    // Espejo del allowlist de send_item_touch (13_phase5d_touches.sql) — el
    // servidor es la fuente de verdad; esto solo decide qué chips se pintan.
    var TOUCH_TYPES = {
      interested:    { icon: 'i-heart',      key: 'touch.t.interested',    needNote: false },
      save:          { icon: 'i-save',       key: 'touch.t.save',          needNote: false },
      note:          { icon: 'i-note',       key: 'touch.t.note',          needNote: true },
      later:         { icon: 'i-star',       key: 'touch.t.later',         needNote: false },
      react_good:    { icon: 'i-check',      key: 'touch.t.react_good',    needNote: false },
      react_funny:   { icon: 'i-dice',       key: 'touch.t.react_funny',   needNote: false },
      react_love:    { icon: 'i-heart-fill', key: 'touch.t.react_love',    needNote: false },
      watching_now:  { icon: 'i-play',       key: 'touch.t.watching_now',  needNote: false },
      date_night:    { icon: 'i-camera',     key: 'touch.t.date_night',    needNote: false },
      inside:        { icon: 'i-lock',       key: 'touch.t.inside',        needNote: false },
      miss_you_note: { icon: 'i-chat',       key: 'touch.t.miss_you_note', needNote: true }
    };
    var TOUCH_ALLOWED = {
      pareja:  ['interested','save','note','later','react_good','react_funny','react_love','watching_now','date_night','inside','miss_you_note'],
      amigo:   ['interested','save','note','later','react_good','react_funny'],
      familia: ['save','note'],
      custom:  ['interested','save','note','later','react_good']
    };

    function nexusTouchPanel(k) { return document.getElementById('touch-panel-' + k); }

    async function toggleTouchPanel(k) {
      if (!NEXUS.state.currentItemId) return;
      var panel = nexusTouchPanel(k);
      if (!panel) return;
      var sp1 = nexusSharePanel(k), sp2 = nexusSendPanel(k);
      if (sp1) sp1.style.display = 'none';
      if (sp2) sp2.style.display = 'none';
      if (panel.style.display !== 'none' && panel.innerHTML) {
        panel.style.display = 'none';
        return;
      }
      panel.style.display = 'block';
      panel.innerHTML = '<div class="sp-empty">' + t('vinc.loading') + '</div>';
      try {
        var d = await nexusMisVinculos();
        if (!nexusTouchPanel(k) || nexusTouchPanel(k).style.display === 'none') return;
        renderTouchPanel(k, d.links || []);
      } catch (e) {
        panel.innerHTML = '<div class="sp-empty txt-danger">' + t('err.prefix') + vinculosEsc(e.message) + '</div>';
      }
    }

    function renderTouchPanel(k, links) {
      var panel = nexusTouchPanel(k);
      var vistos = {}, personas = [];
      (links || []).forEach(function(x) {
        if (x.status !== 'accepted' || !x.other || !x.other.profile_id) return;
        var pid = x.other.profile_id;
        if (!vistos[pid]) { vistos[pid] = true; personas.push(x); }
      });
      var h = '<div class="sp-label">' + svgIcon('i-zap', 'ico-sm') + ' ' + t('touch.sendto') + '</div>';
      if (!personas.length) {
        h += '<div class="sp-empty">' + t('send.nolink') + '</div>';
      }
      personas.forEach(function(x) {
        var pid = x.other.profile_id;
        var allowed = TOUCH_ALLOWED[x.link_type] || TOUCH_ALLOWED.custom;
        var col = VINCULOS_BADGE_COLORS[x.link_type] ? VINCULOS_BADGE_COLORS[x.link_type].bg : '#66c0f4';
        var needNote = allowed.some(function(tt) { return TOUCH_TYPES[tt] && TOUCH_TYPES[tt].needNote; });
        h += '<div class="sp-row" style="flex-direction:column;align-items:stretch;padding:8px 10px;">' +
             '<div style="display:flex;align-items:center;gap:8px;">' +
               nexusAvatar(vinculosNombre(x.other), col) +
               '<span class="sp-name" style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + vinculosEsc(vinculosNombre(x.other)) + '</span>' +
               nexusLinkBadge(x.link_type, x.link_label) +
             '</div>' +
             '<div class="touch-chips">' +
               allowed.map(function(tt) {
                 var d = TOUCH_TYPES[tt];
                 if (!d) return '';
                 return '<button type="button" class="touch-chip" data-act="nexusSendTouch" data-args="[&quot;' + k + '&quot;,&quot;' + pid + '&quot;,&quot;' + tt + '&quot;]">' +
                        svgIcon(d.icon, 'ico-sm') + vinculosEsc(t(d.key)) + '</button>';
               }).join('') +
             '</div>' +
             (needNote ? '<input type="text" id="touch-note-' + k + '-' + pid + '" class="touch-note-input" placeholder="' + t('touch.noteph') + '" maxlength="280">' : '') +
             '</div>';
      });
      h += '<div class="sp-hint">' + t('touch.hint') + '</div>';
      h += '<div id="touch-msg-' + k + '" class="sp-msg"></div>';
      panel.innerHTML = h;
    }

    async function nexusSendTouch(k, pid, tt) {
      var d = TOUCH_TYPES[tt];
      if (!d || !NEXUS.state.currentItemId) return;
      var note = null;
      if (d.needNote) {
        var inp = document.getElementById('touch-note-' + k + '-' + pid);
        note = inp ? (inp.value || '').trim() : null;
        if (!note) {
          showToast && showToast(t('touch.neednote'), 'warning');
          if (inp) inp.focus();
          return;
        }
      }
      var msg = document.getElementById('touch-msg-' + k);
      if (msg) { msg.textContent = t('vinc.sending'); msg.style.color = 'var(--muted)'; }
      try {
        var sb = await nexusSb();
        var r = await sb.rpc('send_item_touch', {
          p_category: NEXUS.state.currentCategory,
          p_external_id: String(NEXUS.state.currentItemId),
          p_to_profile_id: pid,
          p_touch_type: tt,
          p_note: note
        });
        if (r.error) throw new Error(r.error.message);
        if (msg) { msg.textContent = t('touch.sent'); msg.style.color = 'var(--links)'; }
        showToast && showToast(t('touch.toast'), 'success');
        if (inp) inp.value = '';
        nexusRefreshSocialBadges();
      } catch (e) {
        if (msg) { msg.textContent = e.message || t('err.generic'); msg.style.color = 'var(--danger-text)'; }
      }
    }

    // ---- inbox global de actividad (FAB) ----
    // overlay modal: cierre con fade-out (mismo patron que cerrarModal —
    // opacity 0 -> display none tras la transicion)
    function cerrarTouchInbox() {
      var box = document.getElementById('touch-inbox');
      NEXUS.state._touchInboxOpen = false;
      if (!box || box.style.display === 'none') return;
      box.style.opacity = '0';
      setTimeout(function() {
        if (box.style.opacity === '0') box.style.display = 'none';
      }, 220);
    }

    async function toggleTouchInbox() {
      var box = document.getElementById('touch-inbox');
      if (!box) return;
      if (NEXUS.state._touchInboxOpen) { cerrarTouchInbox(); return; }
      NEXUS.state._touchInboxOpen = true;
      box.style.display = 'flex';
      requestAnimationFrame(function() {
        requestAnimationFrame(function() { box.style.opacity = '1'; });
      });
      // reciproco: abrir notificaciones cierra los demas paneles
      cerrarMenuPanel();
      var fp = document.getElementById('panel-filtros');
      if (fp) { fp.classList.remove('open'); var fb = document.getElementById('btn-toggle-filtros'); if (fb) fb.classList.remove('active'); }
      cerrarBusquedaAgregar();
      nexusRefreshInbox();
      nexusBindInboxDrag();
      history.pushState(null, '', window.location.href);
    }

    // gesto pull-down para cerrar (usa nexusAttachPullDownClose de nexus-helpers.js
// para animación fluida 1:1 con el dedo y muelle al soltar/snap-back)
    function nexusBindInboxDrag() {
      var card = document.querySelector('.touch-inbox-card');
      if (!card || card._pullDownAttached) return;
      if (typeof window.nexusAttachPullDownClose === 'function') {
        window.nexusAttachPullDownClose(card, cerrarTouchInbox, { threshold: 80, maxDrag: 180 });
      } else {
        // fallback: implementación antigua si nexus-helpers no ha cargado aún
        card._dragBound = true;
        var list = card.querySelector('.touch-inbox-list');
        var sy = 0, dragging = false;
        function resetDrag() {
          dragging = false;
          card.style.transition = '';
          card.style.transform = '';
        }
        card.addEventListener('touchstart', function(e) {
          dragging = false;
          if (!window.matchMedia('(max-width: 768px)').matches) return;
          if (e.touches.length === 1 && (!list || list.scrollTop <= 0)) {
            sy = e.touches[0].clientY; dragging = true;
            card.style.transition = 'none';
          }
        }, { passive: true });
        card.addEventListener('touchmove', function(e) {
          if (!dragging || e.touches.length !== 1) return;
          var dy = e.touches[0].clientY - sy;
          if (dy > 0) card.style.transform = 'translateY(' + Math.min(dy, 220) + 'px)';
        }, { passive: true });
        card.addEventListener('touchend', function() {
          if (!dragging) return;
          var m = (card.style.transform || '').match(/translateY\((\d+)px\)/);
          resetDrag();
          if (m && Number(m[1]) > 90) cerrarTouchInbox();
        }, { passive: true });
        card.addEventListener('touchcancel', function() { if (dragging) resetDrag(); }, { passive: true });
      }
    }

    async function nexusRefreshInbox() {
      var seq = ++NEXUS.state._inboxSeq;
      var list = document.getElementById('touch-inbox-list');
      if (!list) return;
      list.innerHTML = '<div class="touch-empty">' + t('vinc.loading') + '</div>';
      try {
        var sb = await nexusSb();
        // get antes de mark: si no, read_at llega siempre seteado y los
        // puntos de "no leido" nunca se pintan
        var rt = await sb.rpc('get_my_touches');
        await sb.rpc('mark_touches_read');
        var d = await nexusMisVinculos();
        if (!NEXUS.state._touchInboxOpen || seq !== NEXUS.state._inboxSeq) return;
        NEXUS.state._touchInboxData = { touches: rt.data || [], social: d };
        nexusRefreshSocialBadges();
        renderTouchInboxTab();
      } catch (e) {
        NEXUS.state._touchInboxData = null;
        list.innerHTML = '<div class="touch-empty txt-danger">' + t('err.prefix') + vinculosEsc(e.message) + '</div>';
      }
    }

    function touchSetTab(tab) {
      NEXUS.state._touchTab = tab;
      document.querySelectorAll('.touch-tab').forEach(function(b) {
        b.classList.toggle('active', b.getAttribute('data-args').indexOf('"' + tab + '"') !== -1);
      });
      if (NEXUS.state._touchInboxData) renderTouchInboxTab(); else nexusRefreshInbox();
    }

    function renderTouchInboxTab() {
      var d = NEXUS.state._touchInboxData || {};
      if (NEXUS.state._touchTab === 'vinc') renderTouchVinculos(d.social || {});
      else renderTouchInbox(d.touches || []);
    }

    function renderTouchVinculos(d) {
      var list = document.getElementById('touch-inbox-list');
      if (!list) return;
      var links = (d.links || []).filter(function(x) { return x.direction === 'incoming' && x.status === 'pending'; });
      var shares = (d.shares || []).filter(function(x) { return x.direction === 'incoming' && x.status === 'pending'; });
      var h = '';
      if (!links.length && !shares.length) {
        h += '<div class="touch-empty">' + t('touch.vinc.empty') + '</div>';
      } else {
        if (links.length) {
          h += '<div class="touch-sec">' + t('touch.vinc.links') + '</div>';
          links.forEach(function(x) {
            h += '<div class="touch-row">' +
                 '<span class="touch-ico"><svg class="ico ico-sm"><use href="#i-users"/></svg></span>' +
                 '<span class="touch-main">' +
                   '<span class="touch-title">' + vinculosEsc(vinculosNombre(x.other)) + '</span>' +
                   '<span class="touch-sub">' + vinculosEsc(vinculosTypeLabel(x)) + '</span>' +
                 '</span>' +
                 '<span style="display:flex;gap:6px;flex-shrink:0;align-items:center;">' +
                   '<button class="touch-chip" data-act="touchLinkResp" data-args="[&quot;' + x.link_id + '&quot;,true]">' + t('vinc.accept') + '</button>' +
                   '<button class="touch-chip" style="color:var(--danger-text);border-color:color-mix(in srgb, var(--danger) 35%, transparent);" data-act="touchLinkResp" data-args="[&quot;' + x.link_id + '&quot;,false]">' + t('vinc.reject') + '</button>' +
                 '</span></div>';
          });
        }
        if (shares.length) {
          h += '<div class="touch-sec">' + t('vinc.shared') + '</div>';
          shares.forEach(function(x) {
            var it = x.item || {};
            h += '<div class="touch-row">' +
                 '<span class="touch-ico"><svg class="ico ico-sm"><use href="#i-send"/></svg></span>' +
                 '<span class="touch-main">' +
                   '<span class="touch-title">' + vinculosEsc(it.titulo || t('vinc.item')) + '</span>' +
                   '<span class="touch-sub">' + vinculosEsc(x.other_name || t('vinc.someone')) + ' · ' + t('vinc.shared') + '</span>' +
                 '</span>' +
                 '<span style="display:flex;gap:6px;flex-shrink:0;align-items:center;">' +
                   '<button class="touch-chip" data-act="touchShareResp" data-args="[&quot;' + x.request_id + '&quot;,true]">' + t('vinc.accept') + '</button>' +
                   '<button class="touch-chip" style="color:var(--danger-text);border-color:color-mix(in srgb, var(--danger) 35%, transparent);" data-act="touchShareResp" data-args="[&quot;' + x.request_id + '&quot;,false]">' + t('vinc.reject') + '</button>' +
                 '</span></div>';
          });
        }
      }
      h += '<div class="touch-vinc-foot">' +
           '<button class="touch-chip" data-act="touchOpenVinculos">' + svgIcon('i-settings', 'ico-sm') + vinculosEsc(t('touch.vinc.manage')) + '</button>' +
           '</div>';
      list.innerHTML = h;
    }

    function touchOpenVinculos() {
      cerrarTouchInbox();
      abrirVinculosModal();
    }

    async function touchLinkResp(linkId, accept) {
      try {
        var sb = await nexusSb();
        var r = await sb.rpc('respond_library_link', { p_link_id: linkId, p_accept: accept });
        if (r.error) throw new Error(r.error.message);
        showToast && showToast(accept ? t('toast.vincacept') : t('toast.rechazada'), accept ? 'success' : 'warning');
        nexusRefreshInbox();
        nexusRefreshSocialBadges();
      } catch (e) {
        showToast && showToast(t('err.prefix') + (e.message || ''), 'error');
      }
    }

    async function touchShareResp(requestId, accept) {
      try {
        var sb = await nexusSb();
        var r = await sb.rpc('respond_item_share', { p_request_id: requestId, p_accept: accept });
        if (r.error) throw new Error(r.error.message);
        showToast && showToast(accept ? t('toast.itemadded') : t('toast.rechazada'), accept ? 'success' : 'warning');
        nexusRefreshInbox();
        nexusRefreshSocialBadges();
      } catch (e) {
        showToast && showToast(t('err.prefix') + (e.message || ''), 'error');
      }
    }

    function nexusTimeAgo(ts) {
      var s = (Date.now() - new Date(ts).getTime()) / 1000;
      if (s < 60) return t('touch.now');
      if (s < 3600) return tf('touch.min', { n: Math.floor(s / 60) });
      if (s < 86400) return tf('touch.hours', { n: Math.floor(s / 3600) });
      return tf('touch.days', { n: Math.floor(s / 86400) });
    }

    function renderTouchInbox(rows) {
      var list = document.getElementById('touch-inbox-list');
      if (!list) return;
      if (!rows.length) {
        list.innerHTML = '<div class="touch-empty">' + t('touch.empty') + '</div>';
        return;
      }
      var h = '';
      rows.forEach(function(x) {
        var d = TOUCH_TYPES[x.touch_type] || { icon: 'i-zap', key: 'touch.t.' + x.touch_type };
        var quien = x.dir === 'in' ? (x.from_name || t('vinc.someone')) : (x.to_names || t('vinc.someone'));
        var unread = x.dir === 'in' && !x.read_at;
        h += '<div class="touch-row' + (x.dir === 'out' ? ' out' : '') + (unread ? ' unread' : '') + '" ' +
             'data-act="nexusTouchOpen" data-args="[&quot;' + vinculosEsc(x.category) + '&quot;,&quot;' + vinculosEsc(String(x.external_id)) + '&quot;]">' +
             '<span class="touch-ico"><svg class="ico ico-sm"><use href="#' + d.icon + '"/></svg></span>' +
             '<span class="touch-main">' +
               '<span class="touch-title">' + vinculosEsc(x.title || t('vinc.item')) + '</span>' +
               '<span class="touch-sub">' + vinculosEsc(quien) + ' · ' + vinculosEsc(t(d.key)) + '</span>' +
               (x.note ? '<span class="touch-note">' + vinculosEsc(x.note) + '</span>' : '') +
             '</span>' +
             '<span class="touch-time">' + nexusTimeAgo(x.created_at) + '</span>' +
             (unread ? '<span class="touch-dot"></span>' : '') +
             '</div>';
      });
      list.innerHTML = h;
    }

    function nexusTouchOpen(cat, extId) {
      cerrarTouchInbox();
      if (nexusCatIds().indexOf(cat) === -1) {
        showToast && showToast(t('touch.noitem'), 'warning');
        return;
      }
      // Primero buscar en caché local (localStorage) para respuesta instantánea
      var cached = NEXUS.state.itemsByCategory[cat] || [];
      if (!cached.length) {
        try {
          var raw = localStorage.getItem(nexusMediaKey(cat));
          if (raw) cached = JSON.parse(raw);
        } catch (e) {}
      }
      var it = cached.find(function(x) { return String(x.id) === String(extId); });
      if (it) {
        abrirModal(extId);
        return;
      }
      // Si no está en caché y no es la categoría actual, esperar a que cargue
      if (NEXUS.state.currentCategory !== cat) {
        cambiarCategoria(cat);
        // esperar a que cargarCategoria resuelva (usa nexusApi.getItems que actualiza itemsByCategory)
        var waitLoad = setInterval(function() {
          var arr = NEXUS.state.itemsByCategory[cat] || [];
          var found = arr.find(function(x) { return String(x.id) === String(extId); });
          if (found) {
            clearInterval(waitLoad);
            abrirModal(extId);
          }
        }, 200);
        setTimeout(function() { clearInterval(waitLoad); showToast && showToast(t('touch.noitem'), 'warning'); }, 5000);
        return;
      }
      // Categoría actual pero item no en caché: esperar fetch en curso (máx 3s)
      var tries = 0;
      var iv = setInterval(function() {
        tries++;
        var arr = NEXUS.state.itemsByCategory[cat] || [];
        var found = arr.find(function(x) { return String(x.id) === String(extId); });
        if (found) {
          clearInterval(iv);
          abrirModal(extId);
        } else if (tries > 15) { // 15 * 200ms = 3s máx
          clearInterval(iv);
          showToast && showToast(t('touch.noitem'), 'warning');
        }
      }, 200);
    }

    async function guardarSharePanel(k) {
      if (!NEXUS.state._shareCtx || NEXUS.state._shareCtx.k !== k || !NEXUS.state.currentItemId) return;
      var priv = document.getElementById('share-privado-' + k);
      var isPrivate = priv && priv.checked;
      var sw = [];
      if (!isPrivate) {
        // "Todos" = array explicito con todas las personas (incluye la de
        // pareja, que va disabled+checked); si no, solo las marcadas.
        var modeAllEl = document.getElementById('share-mode-all-' + k);
        var sel = modeAllEl && modeAllEl.checked
          ? document.querySelectorAll('.share-person-' + k)
          : document.querySelectorAll('.share-person-' + k + ':checked');
        sel.forEach(function(c) { sw.push(c.value); });
      }
      try {
        await nexusTrackingUpsert(NEXUS.state._shareCtx.cat, NEXUS.state._shareCtx.id, {
          is_private: isPrivate,
          shared_with: (isPrivate || sw.length === 0) ? null : sw
        });
        var ctx = NEXUS.state._shareCtx;
        // actualizar el modelo en memoria + persistencia ANTES de refrescar la UI
        // (nexusSyncShareUI necesita las personas reales del item para ubicar las secciones)
        var arr = NEXUS.state.itemsByCategory[ctx.cat] || [];
        var realIt = arr.filter(function(x) { return String(x.id) === String(ctx.id); })[0];
        if (realIt) {
          realIt.is_private = isPrivate;
          realIt.shared_with = (isPrivate || sw.length === 0) ? null : sw;
          // el upsert solo afecta MI tracking row -> solo mi sufijo cambia
          nexusItemPersonas(realIt).forEach(function(p) {
            if (p.mine) realIt['privado' + p.suffix] = isPrivate;
          });
          try {
            (typeof nexusLsSet === 'function' ? nexusLsSet : localStorage.setItem.bind(localStorage))(
              nexusMediaKey(ctx.cat), JSON.stringify(arr));
          } catch (e) {}
        }
        nexusSharePanel(k).style.display = 'none';
        nexusSyncShareUI(realIt || { id: ctx.id });
        if (typeof filtrarItems === 'function') filtrarItems();
        showToast && showToast(t('toast.privupd'), 'success');
      } catch (e) {
        showToast && showToast(t('err.prefix') + (e.message || ''), 'error');
      }
    }
  