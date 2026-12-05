
    // orden/visibilidad de categorías: registry en core.js (nexusCatIds/nexusCatVisibleIds)
    NEXUS.state.currentCategory = (typeof nexusCatVisibleIds === 'function' ? nexusCatVisibleIds()[0] : null) || 'Juegos';
    NEXUS.state.elementosPorPagina = 36;
    NEXUS.state.paginaActual = 1;
    NEXUS.state.observer = null;
    NEXUS.state.itemsByCategory = { Juegos: [], Peliculas_Series: [], Libros: [], Mangas: [], Coleccionables: [] };
    NEXUS.state.filteredItems = [];

    // ---- personas dinámicas (Phase 5: multi-vínculo) ----
    // get_items_merged emite campos sufijados por persona: estado{Sufijo},
    // visible{Sufijo}, etc. Sufijo = initcap(username) — ver phase5h_username.sql.
    // 'estadoEmision'/'notaParche' son campos de catálogo — se excluyen.
    var PERSONA_PALETTE = ['#66c0f4', '#ff4d6d', '#7ee0a3', '#ffd479', '#b48cff', '#ff9f43', '#54e0c7', '#f368e0'];
    // personas sin vínculo aceptado -> verde neutro (el color codifica la relación)
    var PERSONA_DEFAULT_COLOR = '#7ee0a3';
    NEXUS.state._personas = []; // registro global [{suffix,key,color}] ordenado alfabético
    NEXUS.state._sufUser = {};  // sufijo(lower) -> username(lower): self-detection inmune al dedup _xxxx
    // PRE-INIT DE ESTADO — todo NEXUS.state._x se crea aquí arriba. Si la
    // evaluación del script aborta a mitad (entorno raro), las funciones
    // hoisteadas siguen vivas y ningún consumidor rompe por un _x undefined.
    NEXUS.state._nexusCSCallbacks = {}; // callbacks de custom-selects por id
    NEXUS.state._nexusCSGlobalBound = false;
    NEXUS.state._ovStack = [];
    NEXUS.state._ovClose = {
      'nexus-lightbox': function() { nexusCloseLightbox(); },
      'modal-confirm': function() { cerrarConfirmModal(); },
      'modal': function() { cerrarModal(); },
      'modal-papelera': function() { cerrarPapelera(); },
      'modal-match': function() { cerrarMatchModal(); },
      'modal-calendario': function() { cerrarCalendario(); },
      'modal-vinculos': function() { cerrarVinculosModal(); },
      'modal-import': function() { cerrarModalImport(); },
      'modal-collectible-manual': function() { cerrarModalCollectibleManual(); },
      'modal-install': function() { cerrarModalInstall(); },
      'modal-cats': function() { cerrarCatsModal(); },
      'modal-ayuda': function() { cerrarAyudaModal(); },
      'modal-perfil': function() { cerrarPerfilModal(); },
      'modal-ajustes': function() { cerrarAjustesModal(); },
      'search-sheet': function() { nexusCloseTopSheet('search'); },
      'add-sheet': function() { nexusCloseTopSheet('add'); },
    };
    NEXUS.state._modalCloseMap = [
      ['search-sheet', function() { nexusCloseTopSheet('search'); }],
      ['add-sheet', function() { nexusCloseTopSheet('add'); }],
      // panel-filtros es bottom-sheet en movil (clase .open, no display):
      // Esc = back — debe cerrarlo igual que el resto de overlays
      ['panel-filtros', function() {
        var p = document.getElementById('panel-filtros');
        if (p) p.classList.remove('open');
        var b = document.getElementById('btn-toggle-filtros');
        if (b) b.classList.remove('active');
      }],
      ['modal-perfil', cerrarPerfilModal],
      ['modal-ajustes', cerrarAjustesModal],
      ['modal-vinculos', cerrarVinculosModal],
      ['modal-match', cerrarMatchModal],
      ['modal-papelera', cerrarPapelera],
      ['modal-calendario', function() { cerrarCalendario(); }],
      // window.* asignaciones no son hoisted: resolver perezoso al pulsar Escape
      ['modal-import', function() { cerrarModalImport(); }],
      ['modal-collectible-manual', function() { cerrarModalCollectibleManual(); }],
      ['modal-install', function() { cerrarModalInstall(); }],
      ['modal-cats', function() { cerrarCatsModal(); }],
      ['modal-ayuda', function() { cerrarAyudaModal(); }],
      ['modal-confirm', cerrarConfirmModal],
      ['modal', cerrarModal]
    ];
    NEXUS.state._nexusLastTouchTs = 0;
    NEXUS.state._scrollPauseT = null;
    NEXUS.state._gridRendered = null; // {items, count} — para paginación incremental (append, no replaceChildren)
    NEXUS.state._modsCtx = null;   // {cat, extId, mediaId}
    NEXUS.state._modsList = [];
    NEXUS.state._modsOpenVersion = null;
    NEXUS.state._confirmResolve = null;
    NEXUS.state._catsDragging = false; // guard anti doble-drag en modal categorías
    NEXUS.state._updatesLoaded = false;
    NEXUS.state._editionsLoaded = false;
    NEXUS.state._resenasLoaded = false;
    NEXUS.state._lbUrls = []; NEXUS.state._lbIdx = 0;
    NEXUS.state._nexusForceTour = false;
    NEXUS.state._nexusTourRan = false; // tour.js lo marca al iniciar
    // overrides del tour a top-level: corren aunque no haya sesión (el flag
    // ?tour=always debe persistir antes del login, no dentro de nexusInitApp).
    // nexus_tour_always: '1' = siempre · '0' = nunca (explícito) · ausente =
    // seguir profiles.preferences.tourAlways (sync en nexusEnsureProfile)
    try {
      var _tq = new URLSearchParams(location.search).get('tour');
      // nexus_tour_own marca decisión EXPLÍCITA en este navegador — sin ella
      // un '1' heredado del perfil no debe re-subirse (ver nexusEnsureProfile)
      if (_tq === 'always') { localStorage.setItem('nexus_tour_always', '1'); localStorage.setItem('nexus_tour_own', '1'); NEXUS.state._nexusForceTour = true; }
      else if (_tq === '0' || _tq === 'off') { localStorage.setItem('nexus_tour_always', '0'); localStorage.setItem('nexus_tour_own', '1'); }
      else if (_tq) { NEXUS.state._nexusForceTour = true; }
      if (!NEXUS.state._nexusForceTour) NEXUS.state._nexusForceTour = localStorage.getItem('nexus_tour_always') === '1';
    } catch (e) {}

    function nexusScanItemPersonas(it, set) {
      Object.keys(it || {}).forEach(function(k) {
        var m = k.match(/^(?:estado|visible|username)([A-Z][A-Za-zÀ-ÿ0-9_]*)$/);
        if (!m || m[1] === 'Emision') return;
        set[m[1]] = true;
        // mapa sufijo->username real: con dedup _xxxx el sufijo ya no es
        // el username, pero username{suf} sigue trayendo el handle exacto
        if (k.indexOf('username') === 0 && it[k]) {
          NEXUS.state._sufUser[m[1].toLowerCase()] = String(it[k]).toLowerCase();
        }
      });
    }

    // ¿este sufijo soy yo? sufijo==username (caso normal) O el username
    // emitido en username{suf} coincide (caso dedup Base_xxxx)
    function nexusSufIsMine(it, suf, yo) {
      if (suf.toLowerCase() === yo) return true;
      var un = it && it['username' + suf];
      return !!un && String(un).toLowerCase() === yo;
    }

    function nexusRebuildPersonas() {
      var set = {}, labels = {};
      Object.keys(NEXUS.state.itemsByCategory).forEach(function(c) {
        var arr = NEXUS.state.itemsByCategory[c] || [];
        // escaneo íntegro: una persona puede aparecer solo en items tardíos
        for (var i = 0; i < arr.length; i++) {
          var it = arr[i];
          nexusScanItemPersonas(it, set);
          Object.keys(it || {}).forEach(function(k) {
            var m = k.match(/^username([A-Z][A-Za-zÀ-ÿ0-9_]*)$/);
            if (m && it[k] && !labels[m[1]]) labels[m[1]] = String(it[k]);
          });
        }
      });
      var sufs = Object.keys(set).sort(function(a, b) { return a.localeCompare(b); });
      NEXUS.state._personas = sufs.map(function(suf, i) {
        return { suffix: suf, key: suf.toLowerCase(), color: PERSONA_DEFAULT_COLOR,
                 label: nexusPersonaDisplay(labels[suf]) || suf.toLowerCase() };
      });
      nexusRecolorPersonasByLink();
    }

    // handle visible de persona: siempre con inicial minúscula (norma username)
    function nexusPersonaDisplay(v) {
      v = String(v || '');
      if (!v) return v;
      var norm = v.charAt(0).toLowerCase() + v.slice(1);
      return norm;
    }

    // nombre visible de una persona: username{Suf} del item > label global > sufijo
    function nexusPersonaLabel(it, suf) {
      var v = it && it['username' + suf];
      if (v) return nexusPersonaDisplay(v);
      var g = (NEXUS.state._personas || []).filter(function(p) { return p.suffix === suf; })[0];
      return g ? g.label : suf.toLowerCase();
    }

    // personas de UN item concreto (modal): mi persona primero, resto alfabético
    function nexusItemPersonas(it) {
      var set = {};
      nexusScanItemPersonas(it, set);
      var yo = String(nexusPersona() || '').toLowerCase();
      var sufs = Object.keys(set).sort(function(a, b) {
        var am = nexusSufIsMine(it, a, yo), bm = nexusSufIsMine(it, b, yo);
        if (am !== bm) return am ? -1 : 1;
        return a.localeCompare(b);
      });
      var cmap = {};
      (NEXUS.state._personas || []).forEach(function(p) { cmap[p.suffix] = p; });
      return sufs.map(function(suf) {
        var g = cmap[suf];
        return { suffix: suf, key: suf.toLowerCase(), mine: nexusSufIsMine(it, suf, yo),
                 color: (g && g.color) || PERSONA_DEFAULT_COLOR,
                 label: nexusPersonaLabel(it, suf) };
      });
    }

    // icono SVG de perfil por género — m=masculino, f=femenino, u=generico/neutro
    // mapa temporal para las 2 personas conocidas; escala con p.gender/p.sexo
    // cuando el registro guarde sexo (muchos usuarios)
    var NEXUS_PROF_GENDER = { angellrnzo: 'm', talbetancourt: 'f' };
    function nexusProfGenderId(p) {
      var g = nexusPersonaGender(p);
      return g === 'f' ? 'i-prof-female' : (g === 'm' ? 'i-prof-male' : 'i-user');
    }
    function nexusProfIcon(p, cls) {
      var color = (p && p.color) || 'var(--accent)';
      return '<svg class="' + (cls || 'ico ico-sm') + '" style="color:' + color + ';flex-shrink:0;"><use href="#' + nexusProfGenderId(p) + '"/></svg>';
    }

    // icono de persona: glyph SVG plano con el color del vinculo
    // (sin circulo contenedor — aplica a chips, badges y vinculos en toda la app)
    function nexusPersonaDot(p, size) {
      var s = size || 14;
      var col = (p && p.color) ? p.color : 'var(--muted)';
      return '<svg width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="' + col + '" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="display:block;flex-shrink:0;"><use href="#' + nexusProfGenderId(p) + '"/></svg>';
    }

    // chip de persona: expone --pc (color de vínculo) para que .status-none
    // tome el tinte de la persona; done/playing conservan su fondo de estado
    function nexusPersonaChipStyle(p) {
      var c = (p && p.color) ? p.color : PERSONA_DEFAULT_COLOR;
      return '--pc:' + c + ';display:inline-flex;align-items:center;gap:5px;';
    }

    // reconstruye los controles de filtro por persona (estado, nota mín.,
    // deseados, orden) — preserva selecciones actuales
    function nexusRenderFilterPersonas() {
      var wrap = document.getElementById('filter-personas');
      var prevEst = {}, prevNota = {};
      (NEXUS.state._personas || []).forEach(function(p) {
        var e = document.getElementById('filter-est-' + p.key);
        var n = document.getElementById('filter-nota-' + p.key);
        if (e) prevEst[p.key] = e.value;
        if (n) prevNota[p.key] = n.value;
      });

      var h = '';
      (NEXUS.state._personas || []).forEach(function(p) {
        h += '<div class="filter-group"><label>' + nexusPersonaDot(p, 12) + ' ' + vinculosEsc(p.label || p.key) + ' (' + t('fl.estado') + ')</label>' +
             nexusCustomSelectWrap('filter-est-' + p.key, [
               { v: 'todos', text: t('fl.todos') },
               { v: 'No jugado', text: t('st.nojugado') },
               { v: 'En proceso', text: t('st.enproceso') },
               { v: 'Completado', text: t('st.completado') }
             ], prevEst[p.key] || 'todos') + '</div>';
        h += '<div class="filter-group"><label><svg class="ico ico-sm ico-gold"><use href="#i-star"/></svg>' + t('fl.nota_min') + '' + vinculosEsc(p.label || p.key) + '</label>' +
             nexusCustomSelectWrap('filter-nota-' + p.key, [
               { v: '0', text: t('fl.todasnotas') },
               { v: '5', text: t('fl.nota5') },
               { v: '7', text: t('fl.nota7') },
               { v: '9', text: t('fl.nota9') }
             ], prevNota[p.key] || '0') + '</div>';
      });
      if (wrap) wrap.innerHTML = h;
      (NEXUS.state._personas || []).forEach(function(p) {
        initCustomSelect('filter-est-' + p.key + '-dropdown', filtrarItems);
        initCustomSelect('filter-nota-' + p.key + '-dropdown', filtrarItems);
      });

      // deseados: todos / cualquiera / ninguno / solo:{key} / all
      var dopts = [
        { v: 'todos', text: t('fl.todos') },
        { v: 'cualquiera', text: t('fl.cualquiera') },
        { v: 'ninguno', text: t('fl.ninguno') }
      ];
      (NEXUS.state._personas || []).forEach(function(p) {
        dopts.push({ v: 'solo:' + p.key, text: tf('fl.solo', { n: p.label || p.key }) });
      });
      if ((NEXUS.state._personas || []).length > 1) dopts.push({ v: 'all', text: t('fl.todosigual') });
      nexusCSRebuildMenu('filter-deseado', dopts);

      // orden por nota de cada persona
      var oopts = [
        { v: 'az', text: t('sort.az') },
        { v: 'za', text: t('sort.za') },
        { v: 'recientes', text: t('sort.recientes') }
      ];
      (NEXUS.state._personas || []).forEach(function(p) {
        oopts.push({ v: 'nota:' + p.key, text: tf('fl.nota', { n: p.label || p.key }) });
      });
      oopts.push({ v: 'puntuacion', text: t('sort.puntuacion') });
      nexusCSRebuildMenu('filter-orden', oopts);
    }
    NEXUS.state.currentItemId = '';
    NEXUS.state.currentTrailerUrl = '';
    NEXUS.state.busquedaFiltroActiva = false;
    NEXUS.state.hlsInstance = null;
    var MAX_CACHE_AGE = 12 * 60 * 60 * 1000;
    const CACHE_VERSION = 'v25';
    // Cache namespaced por usuario: sin el uid, dos cuentas en el mismo
    // navegador compartian items cacheados hasta 12h (fuga entre usuarios)
    function nexusCacheUid() { return (NEXUS.state._nexusUser && NEXUS.state._nexusUser.id) || 'anon'; }
    function nexusMediaKey(cat) { return 'media_lib_' + CACHE_VERSION + '_' + nexusCacheUid() + '_' + cat; }
    function nexusMediaTimeKey(cat) { return 'media_lib_time_' + CACHE_VERSION + '_' + nexusCacheUid() + '_' + cat; }
    // purga unica de claves con formato viejo (sin uid) — quedan huerfanas si no
    try {
      if (!localStorage.getItem('nexus_cache_uid_purge')) {
        Object.keys(localStorage).filter(function(k) { return k.indexOf('media_lib_') === 0; })
          .forEach(function(k) { localStorage.removeItem(k); });
        localStorage.setItem('nexus_cache_uid_purge', '1');
      }
    } catch (e) {}
    NEXUS.state.currentStatsProfile = 'ambos';
    NEXUS.state.currentStatsCategory = 'todas';

    // ---- i18n (Phase 2.5): ES por defecto, EN opcional — diccionario manual ----
    // Prioridad: elección guardada > idioma del dispositivo > 'es'.
    // Tras login, profiles.locale (fuente de verdad cross-device) puede
    // sobreescribir — ver nexusSyncIdioma más abajo.
    var NEXUS_LANG = (function () {
      try {
        var saved = localStorage.getItem('nexus_lang');
        if (saved === 'en' || saved === 'es') return saved;
      } catch (e) {}
      try {
        var nav = (navigator.language || navigator.userLanguage || 'es').toLowerCase();
        return nav.indexOf('en') === 0 ? 'en' : 'es';
      } catch (e) { return 'es'; }
    })();
    function t(k) {
      var d = STR[NEXUS_LANG] || STR.es;
      if (d[k] !== undefined) return d[k];
      return STR.es[k] !== undefined ? STR.es[k] : k;
    }
    function tf(k, vars) {
      var str = t(k);
      if (vars) for (var key in vars) str = str.split('{' + key + '}').join(vars[key]);
      return str;
    }

    // vocabulario de metadata proveniente de APIs (generos, plataformas, etc.)
    // traducido al vuelo cuando la UI esta en ingles — la DB guarda ES
    var META_TR = {
      'Acción': 'Action', 'Aventura': 'Adventure', 'RPG': 'RPG', 'Rol': 'Role-playing',
      'Estrategia': 'Strategy', 'Simulación': 'Simulation', 'Deportes': 'Sports',
      'Carreras': 'Racing', 'Indie': 'Indie', 'Terror': 'Horror', 'Suspense': 'Thriller',
      'Animación': 'Animation', 'Comedia': 'Comedy', 'Drama': 'Drama', 'Ciencia ficción': 'Sci-Fi',
      'Fantasía': 'Fantasy', 'Romance': 'Romance', 'Documental': 'Documentary', 'Biografía': 'Biography',
      'Musical': 'Musical', 'Guerra': 'War', 'Western': 'Western', 'Crimen': 'Crime',
      'Misterio': 'Mystery', 'Familia': 'Family', 'Kids': 'Kids', 'Reality': 'Reality',
      'Talk': 'Talk', 'Noticias': 'News', 'Anime': 'Anime', 'Shounen': 'Shonen',
      'Seinen': 'Seinen', 'Shoujo': 'Shojo', 'Josei': 'Josei', 'Isekai': 'Isekai',
      'Mecha': 'Mecha', 'Slice of Life': 'Slice of Life', 'Harem': 'Harem', 'Ecchi': 'Ecchi',
      'Yaoi': 'Yaoi', 'Yuri': 'Yuri', 'Shounen Ai': 'Shounen Ai', 'Shojo Ai': 'Shojo Ai',
      'Netflix': 'Netflix', 'Crunchyroll': 'Crunchyroll', 'Max': 'Max', 'Prime Video': 'Prime Video',
      'Disney+': 'Disney+', 'HBO': 'HBO', 'Hulu': 'Hulu', 'Apple TV+': 'Apple TV+',
      'En emisión': 'Airing', 'Finalizada': 'Completed', 'Finalizado': 'Completed',
      'Post Production': 'Post-production',
      'En proceso': 'In progress', 'Completado': 'Completed', 'Pendiente': 'Pending', 'No jugado': 'Not started',
      'Película': 'Movie', 'Serie': 'TV Series', 'Corto': 'Short', 'Novela': 'Novel', 'Cómic': 'Comic',
      'Verificado': 'Verified', 'Jugable': 'Playable', 'No compatible': 'Unsupported',
      'Desconocido': 'Unknown', 'Fuera de tienda': 'Delisted', 'Ninguno': 'None',
      'Próximamente': 'Coming soon', 'Cancelado': 'Cancelled', 'Cancelada': 'Cancelled',
      'En pausa': 'On hiatus', 'Estrenada': 'Released',
      'Sin sinopsis disponible.': 'No synopsis available.', 'Sin título': 'Untitled',
      // generos de libros (Open Library)
      'Ficción': 'Fiction', 'No ficción': 'Non-fiction', 'Poesía': 'Poetry', 'Ensayo': 'Essay',
      'Autoayuda': 'Self-help', 'Juvenil': 'Young adult', 'Infantil': 'Children', 'Antología': 'Anthology',
      'Relatos': 'Short stories', 'Humor': 'Humor', 'Ciencia': 'Science', 'Historia': 'History',
      'Filosofía': 'Philosophy', 'Psicología': 'Psychology', 'Política': 'Politics', 'Economía': 'Economics',
      'Negocios': 'Business', 'Salud': 'Health', 'Cocina': 'Cooking', 'Viajes': 'Travel', 'Arte': 'Art',
      'Música': 'Music', 'Cine': 'Film', 'Teatro': 'Theater', 'Tecnología': 'Technology', 'Referencias': 'Reference',
      'Religión': 'Religion', 'Autoayuda y superación personal': 'Self-help',
      // tags de Steam / estados / demografias extra
      'Multijugador': 'Multiplayer', 'Un jugador': 'Singleplayer', 'Cooperativo': 'Co-op',
      'Acceso anticipado': 'Early Access', 'En línea': 'Online', 'Logros': 'Achievements',
      'Capturas de pantalla': 'Screenshots', 'Estadísticas': 'Statistics', 'Comentarios de la comunidad': 'Community',
      'En desarrollo': 'In development', 'En pruebas': 'In beta', 'Postergado': 'Postponed', 'Completada': 'Completed',
      'Kodomo': 'Kodomo', 'Otome': 'Otome', 'Gekiga': 'Gekiga',
      'Autor por definir': 'Author TBD', 'Ficha obtenida mediante respaldo.': 'Entry fetched via fallback source.',
      'Juego retirado de la tienda de Steam o restringido por clasificación; metadata recuperada desde archivo PICS.': 'Delisted or region-restricted Steam game; metadata recovered from PICS archive.'
    };
    function metaTr(s) {
      if (NEXUS_LANG !== 'en' || s == null) return s;
      var key = String(s).trim();
      return META_TR[key] !== undefined ? META_TR[key] : s;
    }
    function metaTrList(s) {
      if (!s) return s;
      return String(s).split(/[,;|]/).map(function(x) { return metaTr(x.trim()); }).join(', ');
    }

    // metadata.i18n.{es,en}: valores localizados por el provider; cae al campo plano
    var NEXUS_I18N_KEY = {
      descripcion: 'description', generos: 'genres', modos: 'modes',
      plataformas: 'platforms', tags: 'tags', precio: 'price',
      extension: 'seasons_episodes'
    };
    function nexusIT(it, flatKey) {
      var ik = NEXUS_I18N_KEY[flatKey];
      var v;
      if (ik && it && it.i18n && it.i18n[NEXUS_LANG]) v = it.i18n[NEXUS_LANG][ik];
      if (v === undefined || v === null || v === '') v = it ? it[flatKey] : undefined;
      if (Array.isArray(v)) v = v.join(', ');
      return v;
    }

    function catText(cat, field) { // label/searchPlaceholder/addPlaceholder por idioma
      if (NEXUS_LANG === 'en') {
        var k = 'cfg.' + cat + '.' + ({ label: 'label', searchPlaceholder: 'search', addPlaceholder: 'add' }[field] || field);
        if (STR.en[k] !== undefined) return STR.en[k];
      }
      var cfg = CAT_CONFIG[cat];
      return cfg ? (cfg[field] || '') : '';
    }

    // Renderiza los 4 grupos de tabs de categoría desde el registro
    // (nexusCategories en core.js): nav (solo visibles), stats, match e
    // import (todas, en orden efectivo del usuario).
    function nexusRenderCatTabs() {
      var cur = NEXUS.state.currentCategory;
      var curStats = NEXUS.state.currentStatsCategory || 'todas';
      var curMatch = NEXUS.state.currentMatchCategory || 'Juegos';
      var curImport = (NEXUS.state._importCategory) || 'Juegos';

      var nav = document.getElementById('cat-tabs-nav');
      if (nav) {
        nav.innerHTML = nexusCategories(true).map(function(c) {
          var label = t('cat.' + c.id);
          return '<button class="tab-btn' + (c.id === cur ? ' active' : '') + '" style="--pc:' + c.pc + '" data-cat="' + c.id + '" title="' + escaparHTML(label) + '" data-act="cambiarCategoria" data-args=\'["' + c.id + '"]\'>' +
            '<svg class="ico"><use href="#' + c.icon + '"/></svg> <span class="tab-text">' + label + '</span></button>';
        }).join('');
      }

      var st = document.getElementById('stats-cat-tabs');
      if (st) {
        st.innerHTML =
          '<button class="stats-cat-btn' + (curStats === 'todas' ? ' active' : '') + '" data-statcat="todas" data-act="cambiarCategoriaStats" data-args=\'["todas"]\'>' +
          '<svg class="ico ico-sm"><use href="#i-globe"/></svg> <span>' + t('st.global') + '</span></button>' +
          nexusCategories().map(function(c) {
            var label = t('cat.' + c.id);
            return '<button class="stats-cat-btn' + (c.id === curStats ? ' active' : '') + '" style="--pc:' + c.pc + '" data-statcat="' + c.id + '" data-act="cambiarCategoriaStats" data-args=\'["' + c.id + '"]\'>' +
              '<svg class="ico ico-sm"><use href="#' + c.icon + '"/></svg> <span>' + label + '</span></button>';
          }).join('');
      }

      var mt = document.getElementById('match-tabs');
      if (mt) {
        mt.innerHTML = nexusCategories().map(function(c) {
          var label = t('cat.' + c.id);
          return '<button class="match-tab' + (c.id === curMatch ? ' active' : '') + '" style="--pc:' + c.pc + '" data-matchcat="' + c.id + '" data-act="cambiarMatchCat" data-args=\'["' + c.id + '"]\'>' +
            '<svg class="ico ico-sm"><use href="#' + c.icon + '"/></svg> <span>' + label + '</span></button>';
        }).join('');
      }

      var it = document.getElementById('import-tabs');
      if (it) {
        it.innerHTML = nexusCategories().map(function(c) {
          var label = catText(c.id, 'label');
          var sel = c.id === curImport;
          return '<button type="button" class="import-tab' + (sel ? ' active' : '') + '" style="--pc:' + c.pc + '" data-cat="' + c.id + '" role="tab" aria-selected="' + sel + '" data-act="importSetCat" data-args=\'["' + c.id + '"]\'>' +
            '<svg class="ico"><use href="#' + c.icon + '"/></svg> <span>' + label + '</span></button>';
        }).join('');
      }
    }
    // ==================== MODAL CATEGORÍAS (orden/visibilidad/presets) ====================
    function nexusCatsMeta() {
      var m = {};
      NEXUS.CATS.forEach(function(c) { m[c.id] = c; });
      return m;
    }
    function nexusCatsSave(patch) {
      nexusSetCatPrefs(patch);
      // si la categoría activa quedó oculta, saltar a la primera visible
      var vis = nexusCatVisibleIds();
      if (vis.indexOf(NEXUS.state.currentCategory) === -1 && vis.length) {
        cambiarCategoria(vis[0]);
      }
      if (typeof nexusRenderCatsModal === 'function') nexusRenderCatsModal();
      // reorder/visibilidad tambien afectan nav, stats, match e import tabs
      if (typeof nexusRenderCatTabs === 'function') nexusRenderCatTabs();
    }
    function nexusRenderCatsModal() {
      var body = document.getElementById('cats-body');
      if (!body) return;
      var p = nexusCatPrefs();
      var meta = nexusCatsMeta();
      body.innerHTML = p.order.map(function(id, i) {
        var c = meta[id];
        if (!c) return '';
        var hidden = p.hidden.indexOf(id) !== -1;
        return '<div class="cat-row' + (hidden ? ' hidden-cat' : '') + '" style="--pc:' + c.pc + '" data-catrow="' + id + '">' +
          '<svg class="ico cat-grip"><use href="#i-sort"/></svg>' +
          '<span class="cat-label"><svg class="ico"><use href="#' + c.icon + '"/></svg>' + escaparHTML(t('cat.' + id)) + '</span>' +
          '<span class="cat-actions">' +
          '<button type="button" class="btn btn-circle" data-act="catsMove" data-args=\'["' + id + '",-1]\' ' + (i === 0 ? 'disabled' : '') + ' title="' + escaparHTML(t('cats.up')) + '" aria-label="' + escaparHTML(t('cats.up')) + '"><svg class="ico ico-sm" style="transform:rotate(180deg)"><use href="#i-chevron-down"/></svg></button>' +
          '<button type="button" class="btn btn-circle" data-act="catsMove" data-args=\'["' + id + '",1]\' ' + (i === p.order.length - 1 ? 'disabled' : '') + ' title="' + escaparHTML(t('cats.down')) + '" aria-label="' + escaparHTML(t('cats.down')) + '"><svg class="ico ico-sm"><use href="#i-chevron-down"/></svg></button>' +
          '</span></div>';
      }).join('');
      // presets
      var row = document.getElementById('cats-presets-row');
      if (row) {
        var names = Object.keys(p.presets || {});
        row.innerHTML = names.length ? names.map(function(nm) {
          return '<span class="cat-preset-wrap"><button type="button" class="cat-preset-chip" data-act="catsApplyPreset" data-args=\'' + nexusJQ([nm]) + '\'>' + escaparHTML(nm) + '</button>' +
            '<button type="button" class="cat-preset-del" data-act="catsDeletePreset" data-args=\'' + nexusJQ([nm]) + '\' title="' + escaparHTML(t('cats.preset.del')) + '" aria-label="' + escaparHTML(t('cats.preset.del')) + '">×</button></span>';
        }).join('') : '<span class="cats-presets-empty">' + escaparHTML(t('cats.presets.empty')) + '</span>';
      }
      catsBindDrag();
    }
    function abrirCatsModal() {
      nexusRenderCatsModal();
      nexusOverlayOpen('modal-cats');
    }
    function cerrarCatsModal() {
      NEXUS.state._catsDragging = false; // por si se perdió el pointerup
      var m = document.getElementById('modal-cats');
      if (!m) return;
      m.style.opacity = '0';
      setTimeout(function() { if (m.style.opacity === '0') m.style.display = 'none'; }, 220);
    }
    function nexusCatsRefocusRow(id) {
      setTimeout(function() {
        var row = document.querySelector('#cats-body [data-catrow="' + id + '"]');
        var btn = row && row.querySelector('.cat-actions button:not([disabled])');
        if (btn) btn.focus();
      }, 0);
    }
    function catsMove(id, dir) {
      var p = nexusCatPrefs();
      var i = p.order.indexOf(id);
      var j = i + dir;
      if (i === -1 || j < 0 || j >= p.order.length) return;
      var order = p.order.slice();
      var tmp = order[i]; order[i] = order[j]; order[j] = tmp;
      nexusCatsSave({ order: order });
      nexusCatsRefocusRow(id);
    }
    async function catsReset() {
      var ok = await nexusConfirm({
        title: t('cats.reset.title'),
        message: t('cats.reset.msg'),
        confirmText: t('cats.reset.yes'),
        danger: true
      });
      if (!ok) return;
      // estado base: orden por defecto + todas visibles; los presets se conservan
      nexusCatsSave({ order: nexusCatDefaultIds(), hidden: [] });
      setTimeout(function() {
        var b = document.querySelector('#modal-cats .filter-reset');
        if (b) b.focus();
      }, 0);
    }
    function catsApplyPreset(name) {
      var p = nexusCatPrefs();
      var pr = p.presets && p.presets[name];
      if (!pr) return;
      var vis = (pr.order || p.order).filter(function(x) { return (pr.hidden || []).indexOf(x) === -1; });
      if (!vis.length) { showToast && showToast(t('cats.lastone'), 'warning'); return; }
      nexusCatsSave({ order: pr.order || p.order, hidden: pr.hidden || [] });
    }
    function catsDeletePreset(name) {
      var p = nexusCatPrefs();
      var presets = Object.assign({}, p.presets || {});
      delete presets[name];
      nexusCatsSave({ presets: presets });
    }
    function catsSavePreset() {
      var inp = document.getElementById('cats-preset-name');
      var name = (inp && inp.value || '').trim();
      if (!name) { showToast && showToast(t('cats.preset.need'), 'warning'); return; }
      var p = nexusCatPrefs();
      var presets = Object.assign({}, p.presets || {});
      presets[name] = { order: p.order.slice(), hidden: p.hidden.slice() };
      nexusCatsSave({ presets: presets });
      if (inp) inp.value = '';
      showToast && showToast(t('cats.preset.saved'), 'success');
    }
    // drag & drop táctil/mouse en el grip de cada fila (pointer events)
    function catsBindDrag() {
      var body = document.getElementById('cats-body');
      if (!body) return;
      body.querySelectorAll('.cat-grip').forEach(function(grip) {
        grip.addEventListener('pointerdown', function(e) {
          if (NEXUS.state._catsDragging) return; // un solo drag a la vez (multi-toque)
          var row = grip.closest('.cat-row');
          var rows = Array.prototype.slice.call(body.querySelectorAll('.cat-row'));
          var idx = rows.indexOf(row);
          if (idx === -1 || e.button > 0) return;
          e.preventDefault();
          NEXUS.state._catsDragging = true;
          var p0 = nexusCatPrefs();
          var startY = e.clientY, dy = 0, target = idx, moved = false;
          var rh = row.offsetHeight + 6; // alto + margin-bottom de .cat-row
          var tops = rows.map(function(r) { return r.offsetTop; });
          row.classList.add('cat-dragging');
          document.body.classList.add('cat-dragging-body');
          try { row.setPointerCapture(e.pointerId); } catch (err) {}
          function paint() {
            rows.forEach(function(r, i) {
              if (i === idx) { r.style.transform = 'translateY(' + dy + 'px)'; return; }
              var shift = 0;
              if (target > idx && i > idx && i <= target) shift = -rh;
              else if (target < idx && i >= target && i < idx) shift = rh;
              r.style.transform = shift ? 'translateY(' + shift + 'px)' : '';
            });
          }
          function onMove(ev) {
            dy = ev.clientY - startY;
            if (Math.abs(dy) > 4) moved = true;
            var y = tops[idx] + dy + rh / 2 - 3;
            var nt = 0;
            for (var i = 0; i < rows.length; i++) {
              if (tops[i] + rows[i].offsetHeight / 2 < y) nt = i + 1; else break;
            }
            nt = Math.max(0, Math.min(rows.length - 1, nt));
            if (nt !== target) { target = nt; paint(); }
          }
          function onUp() {
            document.removeEventListener('pointermove', onMove);
            document.removeEventListener('pointerup', onUp);
            document.removeEventListener('pointercancel', onUp);
            row.classList.remove('cat-dragging');
            document.body.classList.remove('cat-dragging-body');
            NEXUS.state._catsDragging = false;
            rows.forEach(function(r) { r.style.transform = ''; });
            if (moved && target !== idx) {
              var order = p0.order.slice();
              var id = order.splice(idx, 1)[0];
              order.splice(target, 0, id);
              nexusCatsSave({ order: order });
            } else if (typeof nexusRenderCatsModal === 'function') {
              nexusRenderCatsModal(); // restaurar clases sin guardar
            }
          }
          document.addEventListener('pointermove', onMove);
          document.addEventListener('pointerup', onUp);
          document.addEventListener('pointercancel', onUp);
        });
      });
    }

    // ==================== AYUDA / NOVEDADES ====================
    // contenido dinámico por idioma (es/en) — las claves de chrome están en STR
    var NEXUS_AYUDA_GUIA = [
      { es: 'Toca una categoría arriba para cambiar de sección; desliza horizontalmente en móvil.', en: 'Tap a category on top to switch sections; swipe horizontally on mobile.' },
      { es: 'El botón + abre el asistente para añadir items a tu biblioteca.', en: 'The + button opens the wizard to add items to your library.' },
      { es: 'Busca por título en la lupa; los filtros afinan por estado, persona y más.', en: 'Search by title in the magnifier; filters narrow by status, person and more.' },
      { es: 'Estadísticas y retos están en el menú lateral (icono de menú).', en: 'Stats and challenges are in the side menu (menu icon).' },
      { es: 'Personaliza el orden de categorías y guarda presets en Menú → Categorías.', en: 'Customize category order and save presets in Menu → Categories.' },
      { es: 'Importa tu biblioteca desde CSV/JSON en Menú → Importar.', en: 'Import your library from CSV/JSON in Menu → Import.' }
    ];
    // novedades: {v: versión, f: fecha, es, en} — añadir una entrada por release
    var NEXUS_NOVEDADES = [
      { v: 'Categorías a medida', f: '2026-12', es: 'Reordena categorías y guarda presets desde Menú → Categorías.', en: 'Reorder categories and save presets from Menu → Categories.' },
      { v: 'Guía y ayuda', f: '2026-12', es: 'Nuevo centro de Ayuda y Novedades permanente en el menú.', en: 'New permanent Help and Changelog center in the menu.' }
    ];
    function nexusLangPick(arr) {
      for (var i = 0; i < arr.length; i++) {
        if (NEXUS_LANG === 'en' && arr[i].en) return arr[i].en;
        if (NEXUS_LANG !== 'en' && arr[i].es) return arr[i].es;
      }
      return arr[0] ? (arr[0].es || arr[0].en || '') : '';
    }
    function nexusRenderAyuda() {
      var g = document.getElementById('ayuda-guia');
      if (g) g.innerHTML = NEXUS_AYUDA_GUIA.map(function(x) { return '<li>' + escaparHTML(nexusLangPick([x])) + '</li>'; }).join('');
      var n = document.getElementById('ayuda-novedades');
      if (n) {
        n.innerHTML = NEXUS_NOVEDADES.map(function(x) {
          return '<li><span class="nv-ver">' + escaparHTML(x.v) + '</span><span class="nv-fecha">' + escaparHTML(x.f) + '</span><br>' + escaparHTML(nexusLangPick([x])) + '</li>';
        }).join('');
      }
    }
    function abrirAyudaModal() {
      nexusRenderAyuda();
      nexusOverlayOpen('modal-ayuda');
    }
    function cerrarAyudaModal() {
      var m = document.getElementById('modal-ayuda');
      if (!m) return;
      m.style.opacity = '0';
      setTimeout(function() { if (m.style.opacity === '0') m.style.display = 'none'; }, 220);
    }

    // ---- BIENVENIDA (primera vez) + tooltips contextuales de una sola vez ----
    function nexusOnboardSeen() {
      try { if (localStorage.getItem('nexus_onboarded') === '1') return true; } catch (e) {}
      var prof = NEXUS.state._nexusProfile;
      return !!(prof && prof.preferences && prof.preferences.onboarded);
    }
    function nexusMarkOnboarded() {
      try { localStorage.setItem('nexus_onboarded', '1'); } catch (e) {}
      var prof = NEXUS.state._nexusProfile;
      var user = NEXUS.state._nexusUser;
      if (prof && user && prof.id === user.id) {
        var prefs = Object.assign({}, prof.preferences || {}, { onboarded: true });
        prof.preferences = prefs;
        nexusSb().then(function(sb) {
          sb.from('profiles').update({ preferences: prefs }).eq('id', user.id).then(function() {});
        });
      }
    }
    function nexusHideBoot() {
      var b = document.getElementById('nexus-boot');
      if (!b) return;
      b.classList.add('nb-hide');
      setTimeout(function() { if (b.parentNode) b.parentNode.removeChild(b); }, 240);
    }
    function nexusFadeReload() {
      document.documentElement.classList.add('na-lang-fade');
      // red de seguridad: si el reload se bloquea, devolver la página a visible
      setTimeout(function() { document.documentElement.classList.remove('na-lang-fade'); }, 3000);
      setTimeout(function() { location.reload(); }, 200);
    }
    async function cambiarIdioma() {
      NEXUS_LANG = NEXUS_LANG === 'en' ? 'es' : 'en';
      try { localStorage.setItem('nexus_lang', NEXUS_LANG); } catch (e) {}
      // Esperar a que profiles.locale aterrice antes del reload — si no,
      // nexusSyncLocale lo revierte en el boot y se produce un doble reload.
      try {
        var sb = await nexusSb();
        var ru = await sb.auth.getUser();
        if (ru.data && ru.data.user) {
          await Promise.race([
            sb.from('profiles').update({ locale: NEXUS_LANG }).eq('id', ru.data.user.id),
            new Promise(function(res) { setTimeout(res, 2000); })
          ]);
        }
      } catch (e) {}
      nexusFadeReload();
    }

    // Sincroniza idioma: profiles.locale es la fuente de verdad (cross-device).
    // Devuelve true si disparó reload (el caller debe abortar el boot).
    async function nexusSyncLocale(sb, user) {
      try {
        var r = await sb.from('profiles').select('locale').eq('id', user.id).maybeSingle();
        var pl = r.data && r.data.locale;
        if (pl === 'es' || pl === 'en') {
          if (pl !== NEXUS_LANG) {
            NEXUS_LANG = pl;
            try { localStorage.setItem('nexus_lang', pl); } catch (e) {}
            nexusFadeReload();
            return true;
          }
        } else {
          await sb.from('profiles').update({ locale: NEXUS_LANG }).eq('id', user.id);
        }
      } catch (e) {}
      return false;
    }
    function applyStaticI18nTitles() {
      document.querySelectorAll('[data-i18n-title]').forEach(function(el) {
        var txt = t(el.getAttribute('data-i18n-title'));
        el.setAttribute('title', txt);
        // botones solo-icono: el title no lo anuncian los lectores de pantalla
        if (!el.hasAttribute('aria-label') && !(el.textContent || '').trim()) {
          el.setAttribute('aria-label', txt);
        }
      });
    }
    function applyStaticI18n() {
      document.documentElement.lang = NEXUS_LANG;
      document.querySelectorAll('[data-i18n]').forEach(function(el) { el.textContent = t(el.getAttribute('data-i18n')); });
      document.querySelectorAll('[data-i18n-ph]').forEach(function(el) { el.setAttribute('placeholder', t(el.getAttribute('data-i18n-ph'))); });
      document.querySelectorAll('[data-i18n-aria]').forEach(function(el) { el.setAttribute('aria-label', t(el.getAttribute('data-i18n-aria'))); });
      applyStaticI18nTitles();
    }

    const CAT_CONFIG = {
      Juegos: { label: 'Juegos', icon: 'i-gamepad', searchPlaceholder: 'Filtrar juegos por título, dev, género o tag...', addPlaceholder: 'AppID, URL o nombre...', poster: false },
      Peliculas_Series: { label: 'Cine y Series', icon: 'i-film', searchPlaceholder: 'Filtrar películas, series y animes...', addPlaceholder: 'Buscar película, serie o URL...', poster: true },
      Libros: { label: 'Libros', icon: 'i-book', searchPlaceholder: 'Filtrar libros por título, autor o género...', addPlaceholder: 'Buscar libro, autor o ISBN...', poster: true },
      Mangas: { label: 'Mangas', icon: 'i-manga', searchPlaceholder: 'Filtrar mangas por título, mangaka o género...', addPlaceholder: 'Buscar manga o URL...', poster: true },
      Coleccionables: { label: 'Coleccionables', icon: 'i-star', searchPlaceholder: 'Filtrar coleccionables por título, tipo o colección...', addPlaceholder: 'Nombre, barcode o URL...', poster: true },
      Estadisticas: { label: 'Perfil', icon: 'i-user', searchPlaceholder: '', addPlaceholder: '', poster: false }
    };

    function svgIcon(id, cls) {
      return `<svg class="ico${cls ? ' ' + cls : ''}"><use href="#${id}"/></svg>`;
    }

    function debounce(fn, ms) {
      let t;
      return function(...args) { clearTimeout(t); t = setTimeout(() => fn.apply(this, args), ms); };
    }
    const filtrarItemsDebounced = debounce(() => filtrarItems(), 220);

    // wrapper de localStorage.setItem: avisa UNA vez si la cuota (~5MB)
    // está llena en vez de fallar en silencio (try/catch vacíos)
    var _nexusLsWarned = false;
    var _nexusLsBatch = {};
    var _nexusLsTimer = null;
    function nexusLsSet(k, v, immediate) {
      // Batching: acumula escrituras y flushea en el próximo tick
      // a menos que immediate=true (para datos críticos como time keys)
      if (!immediate) {
        _nexusLsBatch[k] = v;
        if (!_nexusLsTimer) {
          _nexusLsTimer = setTimeout(function() {
            _nexusLsTimer = null;
            var batch = _nexusLsBatch;
            _nexusLsBatch = {};
            for (var key in batch) {
              if (batch.hasOwnProperty(key)) _nexusLsSetRaw(key, batch[key]);
            }
          }, 0);
        }
        return;
      }
      _nexusLsSetRaw(k, v);
    }
    function _nexusLsSetRaw(k, v) {
      try { localStorage.setItem(k, v); }
      catch (e) {
        if (e && (e.name === 'QuotaExceededError' || e.code === 22 || e.code === 1014)) {
          // Intentar liberar espacio borrando cachés viejas (excepto la actual)
          try {
            var prefix = 'media_lib_';
            var keys = Object.keys(localStorage);
            for (var i = 0; i < keys.length; i++) {
              if (keys[i].startsWith(prefix) && keys[i] !== k) {
                localStorage.removeItem(keys[i]);
                var timeKey = keys[i].replace('media_lib_', 'media_lib_time_');
                localStorage.removeItem(timeKey);
              }
            }
            localStorage.setItem(k, v); // reintentar
            return;
          } catch (e2) {}
        }
        if (!_nexusLsWarned && e && (e.name === 'QuotaExceededError' || e.code === 22 || e.code === 1014)) {
          _nexusLsWarned = true;
          showToast(t('toast.lsquota'), 'warning');
        }
      }
    }

    function showToast(msg, type) {
      var c = document.getElementById('toast-container');
      var t = document.createElement('div');
      t.className = 'toast' + (type ? ' ' + type : '');
      t.innerText = msg;
      c.appendChild(t);
      requestAnimationFrame(() => requestAnimationFrame(() => t.classList.add('show')));
      setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 220); }, 3000);
    }

    /* NAVEGACIÓN POR DESLIZAMIENTO HORIZONTAL (SWIPE) ENTRE PESTAÑAS */
    function inicializarGestosSwipe() {
      let touchStartX = 0;
      let touchStartY = 0;
      let touchStartTime = 0;
      let swipeIgnorado = false;

      document.addEventListener('touchstart', function(e) {
        if (e.touches.length !== 1) { swipeIgnorado = true; return; }
        const t = e.target;
        // nexus-lightbox se crea on-demand: puede no existir aun en el DOM
        var _lbEl = document.getElementById('nexus-lightbox');
        const hayModal =
          document.getElementById('modal').style.display === 'flex' ||
          document.getElementById('modal-papelera').style.display === 'flex' ||
          document.getElementById('modal-match').style.display === 'flex' ||
          document.getElementById('modal-calendario').style.display === 'flex' ||
          document.getElementById('modal-vinculos').style.display === 'flex' ||
          document.getElementById('modal-import').style.display === 'flex' ||
          document.getElementById('modal-collectible-manual').style.display === 'flex' ||
          document.getElementById('modal-install').style.display === 'flex' ||
          document.getElementById('modal-confirm').style.display === 'flex' ||
          document.getElementById('modal-cats').style.display === 'flex' ||
          document.getElementById('modal-ayuda').style.display === 'flex' ||
          document.getElementById('modal-perfil').style.display === 'flex' ||
          document.getElementById('modal-ajustes').style.display === 'flex' ||
          document.body.classList.contains('nexus-tour-lock') ||
          document.getElementById('panel-filtros').classList.contains('open') ||
          document.getElementById('touch-inbox').style.display === 'flex' ||
          document.getElementById('search-sheet').style.display === 'flex' ||
          document.getElementById('add-sheet').style.display === 'flex' ||
          (_lbEl && _lbEl.style.display === 'flex') ||
          (document.getElementById('menu-panel') && document.getElementById('menu-panel').classList.contains('open'));

        if (hayModal || t.closest('.carousel, .category-tabs, .stats-selectors-row, input, textarea, select')) {
          swipeIgnorado = true;
          return;
        }
        swipeIgnorado = false;
        touchStartX = e.touches[0].clientX;
        touchStartY = e.touches[0].clientY;
        touchStartTime = Date.now();
      }, { passive: true });

      document.addEventListener('touchend', function(e) {
        if (swipeIgnorado || e.changedTouches.length !== 1) return;
        const dx = e.changedTouches[0].clientX - touchStartX;
        const dy = e.changedTouches[0].clientY - touchStartY;
        const dt = Date.now() - touchStartTime;

        if (dt < 550 && Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.8) {
          var _swipeOrder = nexusCatVisibleIds();
          const idx = _swipeOrder.indexOf(NEXUS.state.currentCategory);
          if (idx === -1) return;
          if (dx < 0 && idx < _swipeOrder.length - 1) {
            cambiarCategoria(_swipeOrder[idx + 1]);
          } else if (dx > 0 && idx > 0) {
            cambiarCategoria(_swipeOrder[idx - 1]);
          }
        }
      }, { passive: true });
    }

    window.onload = function() {
      nexusBoot(nexusInitApp);
    };

    function nexusInitApp() {
      nexusHideBoot();
      var fab = document.getElementById('touch-fab');
      if (fab) fab.title = t('touch.title');
      nexusRefreshSocialBadges();
      setInterval(nexusRefreshSocialBadges, 30000);
      document.addEventListener('visibilitychange', function() {
        if (!document.hidden) nexusRefreshSocialBadges();
      });
      window.addEventListener('focus', nexusRefreshSocialBadges);
      var _homeCat = nexusCatVisibleIds()[0] || 'Juegos';
      configurarFiltrosCategoria(_homeCat);
      applyStaticI18n();
      nexusRenderCatTabs();
      nexusSyncChromeLayout();
      nexusSyncCatColor();
      nexusSyncAddSheetMode();
      cargarCategoria(_homeCat, false);
      // sin ancla de historial: home no necesita entrada propia — el back
      // desde home debe salir de la app. Fuera de home hay UN marcador
      // {nexusAway} (ver nexusHistAwayMark / popstate)
      setTimeout(nexusSyncHeaderSpace, 50);
      // guía inicial: tour spotlight primera vez (tour.js); flag
      // profiles.preferences.onboarded + localStorage nexus_onboarded.
      // Overrides: ?tour=1 fuerza una vez · ?tour=always persiste en
      // localStorage (siempre al iniciar sesión — testing/demo) ·
      // ?tour=0 lo desactiva
      if (!nexusOnboardSeen() || NEXUS.state._nexusForceTour) setTimeout(function() { if (typeof nexusTourStart === 'function') nexusTourStart(); }, 900);
      // precarga silenciosa: categorías visibles ligeras (sin la de inicio ya
      // cargada ni Coleccionables, que es pesada — misma regla de antes)
      nexusCatVisibleIds().filter(function(c) { return c !== _homeCat && c !== 'Coleccionables'; })
        .forEach(c => precargarCategoriaSilenciosa(c));
      inicializarGestosSwipe();
      var inputBuscarEl = document.getElementById('inputBuscar');
      if (inputBuscarEl) {
        inputBuscarEl.addEventListener('focus', function() {
          cerrarBusquedaAgregar();
          if (!NEXUS.state.busquedaFiltroActiva) {
            NEXUS.state.busquedaFiltroActiva = true;
            history.pushState({ sf: true }, '', window.location.href);
          }
        });
        inputBuscarEl.addEventListener('click', function() { cerrarBusquedaAgregar(); });
      }
      // popstate/pointerdown/Escape globales viven a top-level (ver tras nexusInitApp)
      // — nexusInitApp podia abortar antes de registrarlos y el back no cerraba modales
    };

    // ---- pila de overlays (modales) ----
    // nexusOverlayOpen(id) = display flex + fade-in + pushState + apilar.
    // El popstate cierra la cima de la pila (LIFO = orden real de apertura,
    // mejor que la cadena de prioridades hardcodeada que habia antes).
    // Para anadir un modal nuevo: registrar su cerrador aqui y abrir con
    // nexusOverlayOpen('su-id') — no hace falta tocar el popstate.
    function nexusOverlayOpen(id) {
      var el = document.getElementById(id);
      if (!el) return;
      // un modal real abierto encima cierra cualquier top-sheet vivo
      // (los sheets abren via nexusOverlayOpen pero nunca coexisten con modales)
      if (id !== 'search-sheet' && id !== 'add-sheet') {
        nexusCloseTopSheet('search');
        nexusCloseTopSheet('add');
      }
      var i = NEXUS.state._ovStack.indexOf(id);
      if (i !== -1) NEXUS.state._ovStack.splice(i, 1); // re-apertura: una sola entrada
      NEXUS.state._ovStack.push(id);
      el.style.display = 'flex';
      // scroll del sheet a 0 en cada apertura — el contenido no se desmonta
      // al cerrar y sin esto el scroll persistia entre aperturas
      var mc = el.querySelector('.modal-content');
      if (mc) mc.scrollTop = 0;
      requestAnimationFrame(function() { requestAnimationFrame(function() { el.style.opacity = '1'; }); });
      history.pushState(null, '', window.location.href);
    }
    // popstate: cierra el overlay abierto mas recientemente; false si no habia
    function nexusOverlayCloseTop() {
      while (NEXUS.state._ovStack.length) {
        var id = NEXUS.state._ovStack.pop();
        var el = document.getElementById(id);
        if (el && el.style.display === 'flex' && NEXUS.state._ovClose[id]) {
          NEXUS.state._ovClose[id]();
          return true;
        }
      }
      return false;
    }

    // ---- listeners globales de navegacion/UI (top-level: no dependen del init) ----
    window.addEventListener('popstate', function(event) {
      var dropdown = document.getElementById('search-dropdown');
      var panelFiltros = document.getElementById('panel-filtros');

      // Los cierres de UI por back CONSUMEN la entrada (sin pushState):
      // re-empujar duplicaba el estado y el back posterior quedaba "atascado"
      // un paso detras (habia que pulsar back dos veces para cambiar de vista)
      if (nexusOverlayCloseTop()) {
        // overlay cerrado — la entrada ya se consumio con el pop
      }
      else if (NEXUS.state._touchInboxOpen) {
          cerrarTouchInbox();
        }
        else if (document.getElementById('menu-panel') && document.getElementById('menu-panel').classList.contains('open')) {
          cerrarMenuPanel();
        }
        else if (panelFiltros.classList.contains('open')) {
          panelFiltros.classList.remove('open');
          document.getElementById('btn-toggle-filtros').classList.remove('active');
        }
        else if (NEXUS.state.busquedaFiltroActiva || document.activeElement === document.getElementById('inputBuscar')) {
          NEXUS.state.busquedaFiltroActiva = false;
          document.getElementById('inputBuscar').blur();
        }
        else if (dropdown.classList.contains('open') || document.activeElement === document.getElementById('inputAgregar') || document.getElementById('add-wrapper-box').classList.contains('expanded')) {
          cerrarBusquedaAgregar();
        }
        else if (event.state && event.state.nexusAway) {
          // aterrizamos SOBRE el marcador {nexusAway} (quedan entradas
          // stale/transitorias encima de el): consumirlo con un back extra
          // — el siguiente popstate cae en nexusCat/else y resuelve la vista.
          // El flag se limpia aqui porque la entrada marcada ya no estara.
          NEXUS.state._catMark = false;
          history.back();
        }
        else if (event.state && (event.state.nexusCat || event.state.nexusStats)) {
          // entradas de categoria/stats legacy (ya no se apilan nuevas):
          // retroceder a la vista que la entrada describe
          NEXUS.state._catMark = false;
          var _st = event.state.nexusStats ? 'Estadisticas' : event.state.nexusCat;
          if (_st !== NEXUS.state.currentCategory) cambiarCategoria(_st, true);
        }
        else {
          // back sin transitorios ni marcador: desde cualquier vista que no
          // sea home -> home; ya en home NO se re-empuja nada, el back sigue
          // su curso y sale de la app (comportamiento nativo)
          NEXUS.state._catMark = false;
          var _homeCat = nexusHistHomeCat();
          if (NEXUS.state.currentCategory !== _homeCat) cambiarCategoria(_homeCat, true);
        }
      });

      // bottom-sheets (menu hamburguesa / panel de filtros) en movil: el
      // primer tap fuera solo debe DESCARTARLOS — sin esto el mismo tap
      // atravesaba y abria la card/el input que quedaba debajo. Se marca
      // en pointerdown y el click que lo sigue se traga en capture.
      function nexusSwallowNextClick() {
        NEXUS.state._nexusSwallowClick = true;
        setTimeout(function() { NEXUS.state._nexusSwallowClick = false; }, 350);
      }
      document.addEventListener('click', function(e) {
        if (NEXUS.state._nexusSwallowClick) {
          NEXUS.state._nexusSwallowClick = false;
          e.preventDefault();
          e.stopPropagation();
        }
      }, true);

      document.addEventListener('pointerdown', function(e) {
        var panel = document.getElementById('panel-filtros');
        var btn = document.getElementById('btn-toggle-filtros');
        if (panel.classList.contains('open') && !panel.contains(e.target) && !btn.contains(e.target)) {
          panel.classList.remove('open');
          btn.classList.remove('active');
          if (window.matchMedia('(max-width: 768px)').matches) nexusSwallowNextClick();
        }
        var mPanel = document.getElementById('menu-panel');
        var mBtn = document.getElementById('btn-menu');
        if (mPanel && mPanel.classList.contains('open') && !mPanel.contains(e.target) && !(mBtn && mBtn.contains(e.target))) {
          cerrarMenuPanel();
          if (window.matchMedia('(max-width: 768px)').matches) nexusSwallowNextClick();
        }
        var tBox = document.getElementById('touch-inbox');
        var tFab = document.getElementById('touch-fab');
        if (NEXUS.state._touchInboxOpen && tBox && !tBox.contains(e.target) && !(tFab && tFab.contains(e.target))) {
          cerrarTouchInbox();
        }
        var dd = document.getElementById('search-dropdown');
        var addWrap = document.querySelector('.add-wrapper');
        var addBox = document.getElementById('add-wrapper-box');
        // el dropdown es hermano de .add-wrapper (tarjeta propia en el
        // sheet): un click dentro cuenta como "dentro" para no cerrarlo
        var enAdd = addWrap && (addWrap.contains(e.target) || (dd && dd.contains(e.target)));
        if (addBox && addBox.classList.contains('expanded') && !enAdd) {
          cerrarBusquedaAgregar();
        } else if (dd && dd.classList.contains('open') && !enAdd) {
          cerrarBusquedaAgregar();
        }
      });
      document.addEventListener('keydown', function(e) {
        if (e.key === 'Escape' && document.getElementById('add-wrapper-box').classList.contains('expanded')) {
          cerrarBusquedaAgregar();
        }
        if (e.key === 'Escape' && NEXUS.state._touchInboxOpen) cerrarTouchInbox();
      });

    function precargarCategoriaSilenciosa(cat) {
      var _hasFresh = false;
      try {
        var raw = localStorage.getItem(nexusMediaKey(cat));
        var ts = localStorage.getItem(nexusMediaTimeKey(cat));
        if (raw && ts) {
          NEXUS.state.itemsByCategory[cat] = JSON.parse(raw);
          _hasFresh = (Date.now() - Number(ts) < MAX_CACHE_AGE);
          if (_hasFresh) return;
        }
      } catch (e) {}

      nexusApi.getItems(cat).then(function(lista) {
        NEXUS.state.itemsByCategory[cat] = Array.isArray(lista) ? lista : [];
        try {
          nexusLsSet(nexusMediaKey(cat), JSON.stringify(NEXUS.state.itemsByCategory[cat]));
          nexusLsSet(nexusMediaTimeKey(cat), String(Date.now()), true);
        } catch (e) {}
        if (NEXUS.state.currentCategory === 'Estadisticas') renderizarEstadisticas();
      }).catch(function(e) { console.error(e); });
    }

    function activarModoBusquedaAgregar(activar) {
      var box = document.getElementById('add-wrapper-box');
      if (activar && !box.classList.contains('expanded')) {
        cerrarMenuPanel();
        box.classList.add('expanded');
      }
    }

    function syncSearchClearBtn() {
      var wrap = document.getElementById('search-wrapper-box');
      var inp = document.getElementById('inputBuscar');
      if (wrap && inp) wrap.classList.toggle('has-text', inp.value.trim().length > 0);
      // spec v4: la pill del dock refleja la query activa (has-query +
      // texto en la etiqueta) para que se vea por que el grid esta
      // filtrado aunque el sheet este cerrado
      var pill = document.getElementById('btn-search-trigger');
      var lbl = pill && pill.querySelector('.dock-pill-label');
      if (pill && lbl && inp) {
        var q = inp.value.trim();
        pill.classList.toggle('has-query', q.length > 0);
        lbl.textContent = q || t('dock.search');
      }
    }

    function limpiarBusquedaFiltro() {
      var inp = document.getElementById('inputBuscar');
      if (!inp) return;
      inp.value = '';
      syncSearchClearBtn();
      filtrarItems();
      inp.focus();
    }

    function syncAddClearBtn() {
      var box = document.getElementById('add-wrapper-box');
      var inp = document.getElementById('inputAgregar');
      if (box && inp) box.classList.toggle('has-text', inp.value.trim().length > 0);
    }

    function cerrarBusquedaAgregar(soloLimpiar) {
      var input = document.getElementById('inputAgregar');
      input.value = '';
      syncAddClearBtn();
      document.getElementById('search-dropdown').classList.remove('open');
      if (soloLimpiar) {
        activarModoBusquedaAgregar(true);
        input.focus();
        return;
      }
      document.getElementById('add-wrapper-box').classList.remove('expanded');
      if (document.activeElement === input) input.blur();
    }

    const autocompletarAgregarDebounced = debounce(function() {
      var val = document.getElementById('inputAgregar').value.trim();
      var dd = document.getElementById('search-dropdown');
      if (val.length < 2) {
        dd.classList.remove('open');
        return;
      }
      var esUrlOId = /^\d+$/.test(val) || val.includes('http://') || val.includes('https://') || /^(movie|tv|al)-\d+$/i.test(val);
      if (!esUrlOId) manejarAgregar(true);
    }, 300);

    // feedback inmediato al escribir: abre el dropdown con "buscando" antes del debounce
    function autocompletarAgregarInput() {
      var val = document.getElementById('inputAgregar').value.trim();
      var dd = document.getElementById('search-dropdown');
      if (val.length >= 2 && !dd.classList.contains('open')) {
        activarModoBusquedaAgregar(true);
        dd.innerHTML = '<div class="dd-msg">' + t('toast.busy') + '</div>';
        dd.classList.add('open');
      }
      autocompletarAgregarDebounced();
    }

    // ---- marcador de historial "fuera de home" ----
    // En vez de apilar una entrada por categoria (el back caminaba por todo
    // el historial), solo existe UN marcador {nexusAway} mientras la vista
    // activa no sea la categoria home. Back desde cualquier categoria lo
    // consume y cae al else -> home; en home no hay entradas extra -> el
    // back sale de la app. Los transitorios (modales/sheets/paneles) siguen
    // apilando su propia entrada y se consumen antes que el marcador.
    function nexusHistHomeCat() { return nexusCatVisibleIds()[0] || 'Juegos'; }
    function nexusHistClean() {
      var mp = document.getElementById('menu-panel');
      var fp = document.getElementById('panel-filtros');
      var dd = document.getElementById('search-dropdown');
      var aw = document.getElementById('add-wrapper-box');
      var ti = document.getElementById('touch-inbox');
      return !(NEXUS.state._ovStack && NEXUS.state._ovStack.length) &&
        !(mp && mp.classList.contains('open')) &&
        !(fp && fp.classList.contains('open')) &&
        !NEXUS.state.busquedaFiltroActiva &&
        !(dd && dd.classList.contains('open')) &&
        !(aw && aw.classList.contains('expanded')) &&
        !(ti && ti.style.display === 'flex');
    }
    function nexusHistAwayMark() {
      if (!NEXUS.state._catMark) {
        NEXUS.state._catMark = true;
        history.pushState({ nexusAway: 1 }, '', window.location.href);
      }
    }
    // al volver a home por UI: consumir el marcador si la pila esta limpia
    // (si hay transitorios/stale entries encima, el popstate de nexusAway
    // los drena solo — ver rama en el listener)
    function nexusHistAwayConsume() {
      if (NEXUS.state._catMark && nexusHistClean()) {
        NEXUS.state._catMark = false;
        history.back();
      }
    }

    function cambiarCategoria(cat, fromPop) {
      // data-act pasa el MouseEvent como ultimo arg — sin este guard
      // fromPop queda truthy y el pushState de historial nunca corre
      if (typeof fromPop !== 'boolean') fromPop = false;
      if (cat === NEXUS.state.currentCategory) return;
      var _catOrder = nexusCatIds();
      var _prevIdx = _catOrder.indexOf(NEXUS.state.currentCategory);
      var _newIdx = _catOrder.indexOf(cat);
      var _dir = (_prevIdx !== -1 && _newIdx > _prevIdx) ? 'next' : (_prevIdx !== -1 ? 'prev' : '');
      NEXUS.state.currentCategory = cat;
      NEXUS.state.paginaActual = 1;
      window._pendingGridDir = _dir;
      window.scrollTo(0, 0);
      nexusSyncCatColor();

      var panel = document.getElementById('panel-filtros');
      if (panel.classList.contains('open')) {
        panel.classList.remove('open');
        document.getElementById('btn-toggle-filtros').classList.remove('active');
      }

      document.querySelectorAll('.tab-btn').forEach(b => {
        b.classList.toggle('active', b.getAttribute('data-cat') === cat);
      });

      var grid = document.getElementById('grid');
      var statsView = document.getElementById('stats-view');
      var controlsBox = document.getElementById('main-controls-box');
      var statsBar = document.getElementById('stats-bar');

      if (cat === 'Estadisticas') {
        grid.style.display = 'none';
        statsBar.style.display = 'none';
        controlsBox.style.display = 'none';
        statsView.style.display = 'flex';
        document.body.classList.add('view-stats');
        if (!fromPop) nexusHistAwayMark();
        statsView.classList.remove('stats-exit');
        statsView.classList.remove('stats-enter');
        statsView._exitToken = (statsView._exitToken || 0) + 1;
        void statsView.offsetWidth;
        statsView.classList.add('stats-enter');
        nexusCatIds().forEach(c => precargarCategoriaSilenciosa(c));
        renderizarEstadisticas();
        setTimeout(nexusSyncHeaderSpace, 0);
        return;
      } else {
        var wasStats = document.body.classList.contains('view-stats');
        var animateExit = wasStats && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        // medir ANTES de tocar el layout: quitar view-stats cambia el padding-top
        // del body y el rect del stats-view se movería hacia abajo
        var svRect = animateExit ? statsView.getBoundingClientRect() : null;
        document.body.classList.remove('view-stats');
        controlsBox.style.display = 'flex';
        grid.style.display = 'grid';
        if (animateExit) {
          // salida tipo "pop": el Perfil se desliza a la derecha revelando la categoria
          statsView.style.setProperty('--stats-exit-top', svRect.top + 'px');
          statsView.style.display = 'flex';
          statsView.scrollTop = Math.max(0, -svRect.top);
          statsView.classList.add('stats-exit');
          var exitToken = (statsView._exitToken = (statsView._exitToken || 0) + 1);
          setTimeout(function() {
            // guarda: si se re-entro a Estadisticas o salio otra vez, no tocar
            if (statsView._exitToken !== exitToken || document.body.classList.contains('view-stats')) return;
            statsView.style.display = 'none';
            statsView.classList.remove('stats-exit');
            statsView.style.removeProperty('--stats-exit-top');
          }, 300);
        } else {
          statsView.style.display = 'none';
        }
        setTimeout(nexusSyncHeaderSpace, 0);
      }

      var cfg = CAT_CONFIG[cat];
      document.getElementById('inputBuscar').value = '';
      document.getElementById('inputBuscar').placeholder = catText(cat, 'searchPlaceholder');
      syncSearchClearBtn();
      document.getElementById('inputAgregar').value = '';
      document.getElementById('inputAgregar').placeholder = catText(cat, 'addPlaceholder');
      cerrarBusquedaAgregar();
      
      nexusSyncAddSheetMode();

      grid.classList.toggle('poster-mode', cfg.poster);
      grid.classList.toggle('cat-coleccionables', cat === 'Coleccionables');
      if (window._pendingGridDir) {
        grid.classList.remove('grid-in-next', 'grid-in-prev');
        void grid.offsetWidth;
        grid.classList.add('grid-in-' + window._pendingGridDir);
        var _gd = window._pendingGridDir;
        window._pendingGridDir = '';
        setTimeout(function() { grid.classList.remove('grid-in-' + _gd); }, 700);
      }

      configurarFiltrosCategoria(cat);
      resetFiltros(true);
      cargarCategoria(cat, false);
      // marcador unico de historial: solo existe una entrada {nexusAway}
      // mientras la vista no sea la categoria home — el back desde
      // cualquier categoria lleva a home en un solo gesto (ver popstate)
      if (!fromPop) {
        if (cat === nexusHistHomeCat()) nexusHistAwayConsume();
        else nexusHistAwayMark();
      }
    }

    function cargarCategoria(cat, forzarRed) {
      if (cat === 'Estadisticas') return;
      var _stale = false;
      if (!forzarRed) {
        try {
          var raw = localStorage.getItem(nexusMediaKey(cat));
          var ts = localStorage.getItem(nexusMediaTimeKey(cat));
          if (raw && ts) {
            var cached = JSON.parse(raw);
            NEXUS.state.itemsByCategory[cat] = cached;
            if (Date.now() - Number(ts) < MAX_CACHE_AGE) {
              nexusRebuildPersonas();
              nexusRenderFilterPersonas();
              filtrarItems();
              return;
            }
            _stale = true; // cache viejo: mostrar ya y refrescar en segundo plano
          }
        } catch (e) {}
      }
      if (_stale && NEXUS.state.currentCategory === cat) {
        nexusRebuildPersonas();
        nexusRenderFilterPersonas();
        filtrarItems();
      }

      var grid = document.getElementById('grid');
      // con cache stale ya se pintaron los items — no taparlos con skeletons
      // (si la red falla, el catch los dejaria congelados para siempre)
      if (NEXUS.state.currentCategory === cat && !_stale) {
        grid.innerHTML = nexusSkeletonGrid(8);
      }

      nexusApi.getItems(cat).then(function(lista) {
        NEXUS.state.itemsByCategory[cat] = Array.isArray(lista) ? lista : [];
        try {
          nexusLsSet(nexusMediaKey(cat), JSON.stringify(NEXUS.state.itemsByCategory[cat]));
          nexusLsSet(nexusMediaTimeKey(cat), String(Date.now()), true);
        } catch (e) {}
        nexusRebuildPersonas();
        nexusRenderFilterPersonas();
        if (NEXUS.state.currentCategory === cat) filtrarItems();
        else if (NEXUS.state.currentCategory === 'Estadisticas') renderizarEstadisticas();
      }).catch(function(err) {
        // Supabase free-tier pause: el proyecto duerme tras ~7d sin uso y el
        // primer request tarda ~30s en despertar. Detectar y reintentar una vez.
        var off = !navigator.onLine;
        var paused = !off && /pause|timed?\s*out|timeout|failed to fetch|network|503|502/i.test(String(err && err.message || ''));
        var descTxt = off ? t('toast.offline') : (paused ? t('err.pause') : (err.message || ''));
        // si habia cache stale, el grid ya tiene datos — solo avisar
        if (NEXUS.state.currentCategory === cat && !(NEXUS.state.itemsByCategory[cat] && NEXUS.state.itemsByCategory[cat].length)) {
          if (paused && !window._nexusWakeRetry) {
            window._nexusWakeRetry = true;
            grid.innerHTML = nexusStateBox('err', 'i-x', t('err.pause'), '', '<button class="sb-action" data-act="cargarCategoria" data-args="[&quot;' + cat + '&quot;,true]">' + t('toast.reintentar') + '</button>');
            setTimeout(function() { window._nexusWakeRetry = false; cargarCategoria(cat, true); }, 35000);
          } else {
            grid.innerHTML = nexusStateBox('err', 'i-x', t('toast.errload'), descTxt, '<button class="sb-action" data-act="cargarCategoria" data-args="[&quot;' + cat + '&quot;,true]">' + t('toast.reintentar') + '</button>');
          }
        } else if (NEXUS.state.currentCategory === cat) {
          // habia datos (cache fresh o stale en memoria): repintar por si el
          // skeleton los tapo, y avisar
          if (_stale) filtrarItems();
          showToast && showToast(off ? t('toast.offline') : (paused ? t('err.pause') : t('toast.offupd')), 'warning');
        }
      });
    }

    function forzarSincronizacion() {
      if (NEXUS.state.currentCategory === 'Estadisticas') {
        nexusCatIds().forEach(c => cargarCategoria(c, true));
        showToast(t('toast.statsupd'), 'success');
      } else {
        cargarCategoria(NEXUS.state.currentCategory, true);
      }
    }

    function configurarFiltrosCategoria(cat) {
      var f1 = document.getElementById('extra-filter-1');
      var f2 = document.getElementById('extra-filter-2');
      var f3 = document.getElementById('extra-filter-3');

      var mkOpts = function(pairs) {
        return pairs.map(function(pr) { return { v: pr[0], text: pr[1] }; });
      };

      if (cat === 'Juegos') {
        f1.innerHTML = '<label>' + t('fl.modo') + '</label>' + nexusCustomSelectWrap('f-extra-1', mkOpts([
          ['todos', t('fl.todos')], ['coop', t('fl.coop')], ['Un jugador', t('fl.unplayer')], ['Multijugador', t('fl.multi')]
        ]), 'todos');
        f2.innerHTML = '<label>' + t('fl.deck') + '</label>' + nexusCustomSelectWrap('f-extra-2', mkOpts([
          ['todos', t('fl.todos')], ['Verificado', t('fl.verif')], ['Jugable', t('fl.playable')]
        ]), 'todos');
        f3.innerHTML = '<label>' + t('fl.precio') + '</label>' + nexusCustomSelectWrap('f-extra-3', mkOpts([
          ['todos', t('fl.todos')], ['gratis', t('fl.free')], ['pago', t('fl.paid')]
        ]), 'todos');
      } else if (cat === 'Peliculas_Series') {
        f1.innerHTML = '<label>' + t('fl.tipo') + '</label>' + nexusCustomSelectWrap('f-extra-1', mkOpts([
          ['todos', t('fl.todos')], ['pelicula', t('fl.pelicula')], ['serie', t('fl.serie')], ['anime', t('fl.anime')]
        ]), 'todos');
        f2.innerHTML = '<label>' + t('fl.plataforma') + '</label>' + nexusCustomSelectWrap('f-extra-2', mkOpts([
          ['todos', t('fl.allf')], ['Netflix', 'Netflix'], ['Crunchyroll', 'Crunchyroll'], ['Max', 'Max'], ['Prime', 'Prime Video'], ['Disney', 'Disney+']
        ]), 'todos');
        f3.innerHTML = '<label>' + t('fl.estado') + '</label>' + nexusCustomSelectWrap('f-extra-3', mkOpts([
          ['todos', t('fl.todos')], ['En emisión', t('fl.emision')], ['Finalizada', t('fl.finalizada')]
        ]), 'todos');
      } else if (cat === 'Libros') {
        f1.innerHTML = '<label>' + t('fl.ext') + '</label>' + nexusCustomSelectWrap('f-extra-1', mkOpts([
          ['todos', t('fl.allf')], ['corto', t('fl.corto')], ['medio', t('fl.medio')], ['largo', t('fl.largo')]
        ]), 'todos');
        f2.innerHTML = ''; f3.innerHTML = '';
      } else if (cat === 'Mangas') {
        f1.innerHTML = '<label>' + t('fl.estado') + '</label>' + nexusCustomSelectWrap('f-extra-1', mkOpts([
          ['todos', t('fl.todos')], ['En emisión', t('fl.emision')], ['Finalizado', t('fl.finalizado')]
        ]), 'todos');
        f2.innerHTML = '<label>' + t('fl.demog') + '</label>' + nexusCustomSelectWrap('f-extra-2', mkOpts([
          ['todos', t('fl.allf')], ['Shounen', 'Shounen'], ['Seinen', 'Seinen'], ['Shoujo', 'Shoujo'], ['Josei', 'Josei']
        ]), 'todos');
        f3.innerHTML = '';
      } else {
        f1.innerHTML = ''; f2.innerHTML = ''; f3.innerHTML = '';
      }

      ['f-extra-1', 'f-extra-2', 'f-extra-3'].forEach(function(id) {
        var wrapEl = document.getElementById(id + '-dropdown');
        if (!wrapEl) return;
        var cb = (cat === 'Peliculas_Series' && id === 'f-extra-1')
          ? function(val) { NEXUS.state.fSubcat = val; filtrarItems(); }
          : filtrarItems;
        initCustomSelect(id + '-dropdown', cb);
      });
    }

    function toggleFiltros(e) {
      e.stopPropagation();
      cerrarBusquedaAgregar();
      cerrarMenuPanel();
      var panel = document.getElementById('panel-filtros');
      panel.classList.toggle('open');
      document.getElementById('btn-toggle-filtros').classList.toggle('active');
      if (panel.classList.contains('open')) {
        posicionarPanelFiltros();
        history.pushState(null, '', window.location.href);
        initCustomSelect('filter-deseado-dropdown', filtrarItems);
        initCustomSelect('filter-orden-dropdown', filtrarItems);
      }
    }

    document.addEventListener('click', function(e) {
      var panel = document.getElementById('panel-filtros');
      if (panel && panel.classList.contains('open') && !panel.contains(e.target) && !document.getElementById('btn-toggle-filtros').contains(e.target)) {
        panel.classList.remove('open');
        document.getElementById('btn-toggle-filtros').classList.remove('active');
      }
    });

    // el panel de filtros se ancla abajo de la caja de controles (no px fijos)
    function posicionarPanelFiltros() {
      var panel = document.getElementById('panel-filtros');
      var box = document.getElementById('main-controls-box');
      if (!panel || !box) return;
      // <=768px el panel es bottom-sheet (CSS): top/max-height inline
      // lo romperian — limpiarlos por si quedaron de una apertura desktop
      if (window.matchMedia('(max-width: 768px)').matches) {
        panel.style.top = '';
        panel.style.maxHeight = '';
        return;
      }
      var bottom = box.getBoundingClientRect().bottom;
      panel.style.top = Math.max(8, bottom + 8) + 'px';
      panel.style.maxHeight = Math.max(200, window.innerHeight - bottom - 16) + 'px';
    }
    window.addEventListener('resize', function() {
      var panel = document.getElementById('panel-filtros');
      if (panel && panel.classList.contains('open')) posicionarPanelFiltros();
      nexusSyncHeaderSpace();
    });

    // el header fijo puede cambiar de alto — el padding-top del body
    // debe seguir su borde real o el grid queda tapado por el header.
    // Medida transform-independiente (offsetTop/offsetHeight, no
    // getBoundingClientRect): con .is-retracted el rect del header se
    // mueve con la animacion y daria un padding-top intermedio erróneo.
    function nexusSyncHeaderSpace() {
      // en vista Perfil el unico elemento común es la barra de categorias —
      // el espacio se mide desde ella, no desde todo el header
      var isStats = document.body.classList.contains('view-stats');
      var header = document.querySelector('.top-header');
      var h = isStats ? document.querySelector('.category-tabs') : header;
      if (!h || !header) return;
      // en vista Yo las tabs quedan fijas (nunca retráctiles): limpiar el
      // estado para que el padding-top no quede calculado como si estuvieran
      // ocultas
      if (isStats && header.classList.contains('is-retracted')) {
        header.classList.remove('is-retracted');
      }
      var topPx = parseFloat(getComputedStyle(header).top) || 0;
      var bottom = isStats
        ? topPx + h.offsetTop + h.offsetHeight
        : topPx + header.offsetHeight;
      document.body.style.paddingTop = Math.max(40, bottom + (isStats ? 10 : 6)) + 'px';
    }

    // ---- chrome adaptativo (spec v2 movil + v3 desktop) ----
    // Los controles del header NO se duplican: nexusSyncChromeLayout
    // REUBICA los mismos nodos (IDs intactos -> handlers intactos).
    //   <=768px : search-wrapper->#search-sheet, filtros->dock,
    //             menu->dock, add-wrapper+action-bar->#add-sheet,
    //             #btn-add-trigger se queda en #bottom-dock.
    //   >=769px : search-wrapper+filtros+#btn-add-trigger -> .controls
    //             (fila de controles del header), menu-wrap -> .top-header
    //             (extremo derecho), add-wrapper -> #add-sheet (Add Command
    //             Modal — el input de anadir vive en sheet en ambos
    //             breakpoints; el modo manual de Coleccionables se elige
    //             con #add-mode-switch dentro del sheet).
    // Selectores SIN scope a #main-controls-box: tras el primer move
    // los nodos ya no son descendientes y un query scoped devolveria
    // null en el siguiente resize.
    function nexusSyncChromeLayout() {
      var mobile = window.matchMedia('(max-width: 768px)').matches;
      var controls = document.getElementById('main-controls-box');
      var topHeader = document.querySelector('.top-header');
      var dock = document.getElementById('bottom-dock');
      var searchWrap = document.getElementById('search-wrapper-box');
      var addWrap = document.getElementById('add-wrapper-box');
      var actionBar = document.querySelector('.action-bar');
      var btnFiltros = document.getElementById('btn-toggle-filtros');
      var menuWrap = document.querySelector('.menu-wrap');
      var addTrigger = document.getElementById('btn-add-trigger');
      var searchBody = document.getElementById('search-sheet-body');
      var addBody = document.getElementById('add-sheet-body');
      var filterSlot = document.getElementById('dock-filter-slot');
      var menuSlot = document.getElementById('dock-menu-slot');
      if (!controls || !topHeader || !searchWrap || !addWrap || !dock || !addTrigger) return;
      document.body.classList.add('nexus-chrome-v2');

      // cerrar overlays que contienen nodos a punto de moverse
      nexusCloseTopSheet('search');
      nexusCloseTopSheet('add');

      // add-wrapper + action-bar viven SIEMPRE en #add-sheet
      if (addBody) {
        addBody.appendChild(addWrap);
        if (actionBar) addBody.appendChild(actionBar);
        // dropdown de resultados: hermano del well, no hijo — dentro de
        // .add-wrapper se veia "apretado" dentro de la zona de escritura;
        // como tarjeta propia debajo del input respira mejor
        var dd = document.getElementById('search-dropdown');
        if (dd) addBody.appendChild(dd);
      }

      if (mobile) {
        if (searchBody) {
          searchBody.appendChild(searchWrap);
          // resultados del filtro: despues del input, dentro del sheet
          var ssr = document.getElementById('search-sheet-results');
          if (ssr) searchBody.appendChild(ssr);
        }
        if (filterSlot && btnFiltros) filterSlot.appendChild(btnFiltros);
        if (menuSlot && menuWrap) menuSlot.appendChild(menuWrap);
        if (menuSlot) dock.insertBefore(addTrigger, menuSlot);
        else dock.appendChild(addTrigger);
      } else {
        // >=769: controles reales en el header — appendChild ordena
        // [search][filtros][manual][CTA]; menu-wrap cierra .top-header
        controls.appendChild(searchWrap);
        if (btnFiltros) controls.appendChild(btnFiltros);
        controls.appendChild(addTrigger);
        topHeader.appendChild(menuWrap);
      }
      nexusSyncHeaderSpace();
    }

    // --pcc = color --pc de la categoria activa, expuesto en #app-screen
    // para el CTA solido "+ Anadir" (dock movil / controls desktop)
    function nexusSyncCatColor() {
      var scr = document.getElementById('app-screen');
      if (!scr) return;
      var cur = NEXUS.state.currentCategory;
      var pc = '';
      try {
        var cats = nexusCategories(true);
        for (var i = 0; i < cats.length; i++) {
          if (cats[i].id === cur) { pc = cats[i].pc || ''; break; }
        }
      } catch (e) {}
      scr.style.setProperty('--pcc', pc || 'var(--accent)');
    }

    function nexusOpenTopSheet(which) {
      var id = which + '-sheet';
      var el = document.getElementById(id);
      if (!el || el.style.display === 'flex') return;
      if (which === 'add') nexusSyncAddSheetMode();
      // reciprocidad: los paneles transitorios se cierran (mismo patron
      // que toggleTouchInbox/toggleFiltros)
      cerrarMenuPanel();
      var fp = document.getElementById('panel-filtros');
      if (fp && fp.classList.contains('open')) {
        fp.classList.remove('open');
        var fb = document.getElementById('btn-toggle-filtros');
        if (fb) fb.classList.remove('active');
      }
      cerrarBusquedaAgregar();
      cerrarTouchInbox();
      nexusOverlayOpen(id);
      if (which === 'search') nexusRenderSearchSheetResults();
      if (which === 'add') {
        var title = document.getElementById('add-sheet-title');
        if (title) {
          var catName = t('cat.' + (NEXUS.state.currentCategory || ''));
          title.innerHTML = escaparHTML(tf('dock.addto', { cat: '__CAT__' }))
            .replace('__CAT__', '<span class="add-cat-chip">' + escaparHTML(catName) + '</span>');
        }
        if (document.getElementById('add-sheet').classList.contains('add-sheet--manual') &&
            typeof window.nexusInitCmForm === 'function') {
          window.nexusInitCmForm(null);
        }
      }
      setTimeout(function() {
        var inp = el.querySelector('input');
        if (inp) inp.focus();
      }, 80);
    }

    function nexusCloseTopSheet(which) {
      var id = which + '-sheet';
      var el = document.getElementById(id);
      if (!el || el.style.display !== 'flex') return;
      el.style.opacity = '0';
      setTimeout(function() {
        if (el.style.opacity === '0') el.style.display = 'none';
      }, 200);
      var si = NEXUS.state._ovStack.indexOf(id);
      if (si !== -1) NEXUS.state._ovStack.splice(si, 1);
      var inp = el.querySelector('input');
      if (inp && document.activeElement === inp) inp.blur();
    }

    // modo manual del add-sheet: solo cuando se fuerza con 'sheet' (lapiz de
    // Coleccionables). El resto del tiempo —incluida Coleccionables— el sheet
    // muestra el buscador de catalogo: existe collectibles-search (core.js)
    // con fallback "manual:<query>" de alta rapida por nombre. El formulario
    // #cm-form-body se REUBICA entre #modal-collectible-manual y
    // #add-manual-slot (mismos IDs, custom-selects y guardado intactos).
    function nexusSyncAddSheetMode(force) {
      var sheet = document.getElementById('add-sheet');
      var slot = document.getElementById('add-manual-slot');
      var form = document.getElementById('cm-form-body');
      var modalBox = document.querySelector('#modal-collectible-manual .modal-content');
      if (!sheet || !slot || !form || !modalBox) return;
      var manual = force === 'sheet';
      sheet.classList.toggle('add-sheet--manual', manual);
      if (manual) slot.appendChild(form);
      else if (form.parentNode !== modalBox) modalBox.appendChild(form);
      // selector de modo: solo Coleccionables tiene alta manual; el estado
      // activo refleja el modo real del sheet
      var sw = document.getElementById('add-mode-switch');
      if (sw) {
        sw.style.display = (NEXUS.state.currentCategory === 'Coleccionables') ? 'flex' : 'none';
        sw.querySelectorAll('.add-mode-btn').forEach(function(b) {
          var on = (b.dataset.args || '').indexOf('"manual"') !== -1 ? manual : !manual;
          b.classList.toggle('is-active', on);
          b.setAttribute('aria-selected', on ? 'true' : 'false');
        });
      }
    }

    // selector de modo del add-sheet (solo Coleccionables): 'search' =
    // catalogo externo (collectibles-search), 'manual' = formulario cm-form
    window.nexusAddSheetModo = function(mode) {
      var manual = mode === 'manual';
      nexusSyncAddSheetMode(manual ? 'sheet' : 'search');
      var sdd = document.getElementById('search-dropdown');
      if (sdd) sdd.classList.remove('open');
      if (manual && typeof window.nexusInitCmForm === 'function') window.nexusInitCmForm(null);
      setTimeout(function() {
        var i = manual ? document.getElementById('cm-title') : document.getElementById('inputAgregar');
        if (i) i.focus();
      }, 60);
    };

    // retraccion de .category-tabs al hacer scroll hacia abajo (solo movil,
    // nunca en vista Yo); al subir o volver arriba reaparecen al instante.
    var _dockScrollY = 0;
    window.addEventListener('scroll', function() {
      if (!window.matchMedia('(max-width: 768px)').matches) return;
      var header = document.querySelector('.top-header');
      if (!header) return;
      if (document.body.classList.contains('view-stats')) {
        if (header.classList.contains('is-retracted')) {
          header.classList.remove('is-retracted');
          nexusSyncHeaderSpace();
        }
        return;
      }
      var y = window.scrollY || 0;
      var retracted = header.classList.contains('is-retracted');
      if (!retracted && y > 28 && y > _dockScrollY + 4) {
        header.classList.add('is-retracted');
      } else if (retracted && (y < _dockScrollY - 4 || y <= 12)) {
        header.classList.remove('is-retracted');
      }
      _dockScrollY = y;
    }, { passive: true });

    // resize/orientacion: reubicar nodos del chrome entre header y dock
    window.matchMedia('(max-width: 768px)').addEventListener('change', nexusSyncChromeLayout);

    // atajos desktop (spec v4): "/" enfoca el buscador, Esc limpia el
    // filtro — solo cuando no se esta escribiendo en otro campo ni hay
    // overlay/modal abierto (Esc sigue cerrando modales via _modalCloseMap)
    document.addEventListener('keydown', function(e) {
      if (document.body.classList.contains('modal-open')) return;
      var tag = (e.target && e.target.tagName) || '';
      var typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target && e.target.isContentEditable);
      if (e.key === '/' && !typing) {
        var inp = document.getElementById('inputBuscar');
        if (inp && inp.offsetParent !== null) { e.preventDefault(); inp.focus(); inp.select(); }
      } else if (e.key === 'Escape' && !typing) {
        var q = document.getElementById('inputBuscar');
        if (q && q.value.trim()) { e.preventDefault(); limpiarBusquedaFiltro(); }
      }
    });

    // ---- menu hamburguesa ----
    function toggleMenu(e) {
      e.stopPropagation();
      cerrarBusquedaAgregar();
      var fp = document.getElementById('panel-filtros');
      if (fp) { fp.classList.remove('open'); var fb = document.getElementById('btn-toggle-filtros'); if (fb) fb.classList.remove('active'); }
      var panel = document.getElementById('menu-panel');
      var btn = document.getElementById('btn-menu');
      var open = !panel.classList.contains('open');
      cerrarMenuPanel();
      if (open) {
        cerrarTouchInbox();
        // <=768px el panel es bottom-sheet (CSS): no aplicar posicion
        // dropdown inline ni limpiar restos de una apertura en desktop
        var isSheet = window.matchMedia('(max-width: 768px)').matches;
        if (isSheet) { panel.style.top = ''; panel.style.right = ''; }
        else {
          var r = btn.getBoundingClientRect();
          panel.style.top = (r.bottom + 6) + 'px';
          panel.style.right = Math.max(8, window.innerWidth - r.right) + 'px';
        }
        panel.classList.add('open');
        nexusBindMenuDrag();
        if (!isSheet) {
          // en viewports bajos el panel no cabe bajo el boton: subirlo hasta
          // que su borde inferior quede dentro del viewport
          var maxTop = window.innerHeight - panel.offsetHeight - 8;
          if (r.bottom + 6 > maxTop) panel.style.top = Math.max(8, maxTop) + 'px';
        }
        btn.classList.add('active');
        history.pushState(null, '', window.location.href);
      }
    }
    function cerrarMenuPanel() {
      var panel = document.getElementById('menu-panel');
      var btn = document.getElementById('btn-menu');
      if (panel) panel.classList.remove('open');
      if (btn) btn.classList.remove('active');
    }
    // pull-down para cerrar en modo bottom-sheet (mismo patron que
    // .modal-content): solo si el panel esta scrolleado arriba; >90px cierra
    function nexusBindMenuDrag() {
      var panel = document.getElementById('menu-panel');
      if (!panel || panel._dragBound) return;
      panel._dragBound = true;
      var sy = 0, dragging = false;
      function resetDrag() {
        dragging = false;
        panel.style.transition = '';
        panel.style.transform = '';
      }
      panel.addEventListener('touchstart', function(e) {
        dragging = false;
        if (!window.matchMedia('(max-width: 768px)').matches) return;
        if (e.touches.length === 1 && panel.scrollTop <= 0) {
          sy = e.touches[0].clientY; dragging = true;
          panel.style.transition = 'none';
        }
      }, { passive: true });
      panel.addEventListener('touchmove', function(e) {
        if (!dragging || e.touches.length !== 1) return;
        var dy = e.touches[0].clientY - sy;
        if (dy > 0) panel.style.transform = 'translateY(' + Math.min(dy, 260) + 'px)';
      }, { passive: true });
      panel.addEventListener('touchend', function() {
        if (!dragging) return;
        var m = (panel.style.transform || '').match(/translateY\((\d+)px\)/);
        resetDrag();
        if (m && Number(m[1]) > 90) cerrarMenuPanel();
      }, { passive: true });
      panel.addEventListener('touchcancel', function() { if (dragging) resetDrag(); }, { passive: true });
    }
    function menuRun(fn) {
      cerrarMenuPanel();
      if (typeof fn === 'string') fn = window[fn];
      if (typeof fn === 'function') setTimeout(fn, 50);
    }
    function menuIrEstadisticas() { cambiarCategoria('Estadisticas'); }
    function nexusSharePanelHide(k) { var p = nexusSharePanel(k); if (p) p.style.display = 'none'; }

    /* Normalización central de argumentos del dispatcher data-act.
       Los handlers invocados vía data-act reciben el MouseEvent como último
       arg implícito. Esta utilidad permite declararlos con tipado explícito
       y evita regresiones silenciosas (MouseEvent truthy colándose como
       override/flag). Uso: nexusNormalizeArgs(args, ['param1', 'param2']);
       Devuelve objeto {param1: val1, param2: val2} con conversión de tipo. */
    function nexusNormalizeArgs(args, schema) {
      var out = {};
      var idx = 0;
      for (var i = 0; i < schema.length; i++) {
        var spec = schema[i];
        var name = typeof spec === 'string' ? spec : spec.name;
        var type = typeof spec === 'string' ? 'any' : (spec.type || 'any');
        var def = typeof spec === 'string' ? undefined : spec.default;
        var val = (idx < args.length) ? args[idx] : def;
        idx++;
        // El MouseEvent del dispatcher es el último elemento si sobran args
        if (val && typeof val === 'object' && val.constructor && val.constructor.name === 'MouseEvent') {
          val = def;
        }
        switch (type) {
          case 'boolean': val = val === true || val === 'true'; break;
          case 'number':  val = Number(val); if (isNaN(val)) val = def; break;
          case 'string':  val = String(val); break;
          case 'any':
          default: break;
        }
        out[name] = val;
      }
      return out;
    }

    /* Delegación global de clicks (sustituye a onclick inline):
       data-act="fn"        -> window[fn](...args, event)
       data-args='["a",1]'  -> argumentos JSON (el evento va siempre el último)
       data-self            -> el elemento clicado se antepone a los args
       data-stop="1"        -> solo stopPropagation (barreras tipo backdrop) */
    document.addEventListener('click', function(e) {
      var t = e.target;
      var el = t && t.closest ? t.closest('[data-act],[data-stop]') : null;
      if (!el) return;
      if (!el.hasAttribute('data-act')) { e.stopPropagation(); return; }
      var fn = window[el.dataset.act];
      if (typeof fn !== 'function') return;
      var args = [];
      if (el.dataset.args) { try { args = JSON.parse(el.dataset.args); } catch (err) {} }
      if (el.hasAttribute('data-self')) args.unshift(el);
      fn.apply(el, args.concat(e));
    });

    /* Teclado: Enter/Space activa filas clicables (calendario, resultados busqueda) */
    document.addEventListener('keydown', function(e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      var t = e.target;
      // si el foco esta en un control interactivo real (p.ej. el boton de
      // filtros dentro de .dock-search-pill), su activacion nativa manda
      if (t && t.closest && t.closest('button, input, select, textarea, a[href], [contenteditable]')) return;
      var el = t && t.closest ? t.closest('.cal-row[data-act][role="button"], .search-result-item[data-act], .dock-search-pill[role="button"]') : null;
      if (!el) return;
      e.preventDefault();
      var fn = window[el.dataset.act];
      if (typeof fn !== 'function') return;
      var args = [];
      if (el.dataset.args) { try { args = JSON.parse(el.dataset.args); } catch (err) {} }
      fn.apply(el, args);
    });

    /* Delegación de eventos de formulario (sustituye onchange/oninput/onfocus/ onkeydown):
       data-change="fn" data-input="fn" data-focus="fn" data-keydown="fn"
       args por evento: data-args-<evento>='[json]' (fallback: data-args);
       data-self antepone el elemento; el evento va siempre el último arg */
    [['change', 'data-change', 'argsChange'], ['input', 'data-input', 'argsInput'],
     ['focusin', 'data-focus', 'argsFocus'], ['keydown', 'data-keydown', 'argsKeydown']]
      .forEach(function(pair) {
        document.addEventListener(pair[0], function(e) {
          var t = e.target;
          var el = t && t.closest ? t.closest('[' + pair[1] + ']') : null;
          if (!el) return;
          var fn = window[el.getAttribute(pair[1])];
          if (typeof fn !== 'function') return;
          var raw = el.dataset[pair[2]] || el.dataset.args;
          var args = [];
          if (raw) { try { args = JSON.parse(raw); } catch (err) {} }
          if (el.hasAttribute('data-self')) args.unshift(el);
          fn.apply(el, args.concat(e));
        });
      });

    /* wrappers para antiguos handlers multi-sentencia / this.value */
    function onBuscarInput() { filtrarItemsDebounced(); syncSearchClearBtn(); }
    function onAgregarInput() { syncAddClearBtn(); autocompletarAgregarInput(); }
    function onAddKeydown(e) { if (e.key === 'Enter') manejarAgregar(); }
    function onNotaChange(el, persona) { guardarNotaJugador(persona, el.value); }

    function resetFiltros(noRender) {
      var a = nexusNormalizeArgs(arguments, [{name: 'noRender', type: 'boolean', default: false}]);
      (NEXUS.state._personas || []).forEach(function(p) {
        var e = document.getElementById('filter-est-' + p.key);
        var n = document.getElementById('filter-nota-' + p.key);
        if (e) e.value = 'todos';
        if (n) n.value = '0';
      });
      document.getElementById('filter-deseado').value = 'todos';
      document.getElementById('filter-orden').value = 'az';
      NEXUS.state.fSubcat = 'todos';
      ['f-extra-1', 'f-extra-2', 'f-extra-3'].forEach(id => {
        var el = document.getElementById(id);
        if (el) el.value = 'todos';
      });
      nexusSyncPanelCustomSelects();
      if (!a.noRender) filtrarItems();
    }

    NEXUS.state.fSubcat = 'todos'; // sub-filtro Cine y Series: todos|pelicula|serie|anime

    // mapa canónico de estadoEmision: variantes ES/EN -> clave interna estable
    var NEXUS_EMISION_MAP = {
      'en emision': 'airing', 'emision': 'airing', 'airing': 'airing', 'ongoing': 'airing',
      'finalizado': 'finished', 'finalizada': 'finished', 'finished': 'finished',
      'completed': 'finished', 'complete': 'finished',
      'hiato': 'hiatus', 'pausado': 'hiatus', 'pausada': 'hiatus', 'hiatus': 'hiatus',
      'proximo': 'upcoming', 'proxima': 'upcoming', 'upcoming': 'upcoming'
    };
    function nexusCanonEmision(v) {
      var norm = String(v || '').toLowerCase().normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
      return NEXUS_EMISION_MAP[norm] || norm;
    }
    function nexusEmisionMatch(itemVal, filterVal) {
      var a = nexusCanonEmision(itemVal), b = nexusCanonEmision(filterVal);
      if (!a || !b) return false;
      return a === b || a.indexOf(b) !== -1 || b.indexOf(a) !== -1;
    }

    function filtrarItems() {
      NEXUS.state.paginaActual = 1;
      var lista = NEXUS.state.itemsByCategory[NEXUS.state.currentCategory] || [];
      var q = document.getElementById('inputBuscar').value.toLowerCase().trim();
      var fDeseado = document.getElementById('filter-deseado').value;
      var fOrden = document.getElementById('filter-orden').value;
      var e1 = document.getElementById('f-extra-1')?.value || 'todos';
      var e2 = document.getElementById('f-extra-2')?.value || 'todos';
      var e3 = document.getElementById('f-extra-3')?.value || 'todos';

      // filtros por persona: {key: {est, notaMin}}
      var fPers = {};
      var hayPers = false;
      (NEXUS.state._personas || []).forEach(function(p) {
        var est = document.getElementById('filter-est-' + p.key);
        var nota = document.getElementById('filter-nota-' + p.key);
        var fv = est ? est.value : 'todos';
        var nv = nota ? (parseInt(nota.value, 10) || 0) : 0;
        fPers[p.key] = { est: fv, notaMin: nv, suffix: p.suffix };
        if (fv !== 'todos' || nv > 0) hayPers = true;
      });

      var hayFiltros = hayPers || fDeseado !== 'todos' || e1 !== 'todos' || e2 !== 'todos' || e3 !== 'todos' || fOrden !== 'az';
      document.getElementById('btn-toggle-filtros').classList.toggle('has-filters', hayFiltros);

      // sub-filtro superior solo para Peliculas_Series
      if (NEXUS.state.currentCategory === 'Peliculas_Series' && NEXUS.state.fSubcat !== 'todos') {
        lista = lista.filter(function(it) {
          var tipo = String(it.tipo || '');
          var esAnime = tipo === 'Serie' && /animaci/i.test(String(it.generos || ''));
          if (NEXUS.state.fSubcat === 'pelicula') return tipo === 'Película';
          if (NEXUS.state.fSubcat === 'serie') return tipo === 'Serie' && !esAnime;
          if (NEXUS.state.fSubcat === 'anime') return esAnime;
          return true;
        });
      }

      var filtrados = lista.filter(function(it) {
        var matchQ = !q ||
          String(it.titulo).toLowerCase().includes(q) ||
          String(it.creador).toLowerCase().includes(q) ||
          String(it.generos).toLowerCase().includes(q) ||
          String(it.tags || '').toLowerCase().includes(q) ||
          String(it.id).toLowerCase().includes(q);

        // filtros por persona
        var dMap = {};
        var allDeseado = true, anyDeseado = false;
        for (var pk in fPers) {
          var fp = fPers[pk];
          var est = it['estado' + fp.suffix] || 'No jugado';
          if (fp.est !== 'todos' && est !== fp.est) return false;
          var pts = Number(it['estrellas' + fp.suffix]) || 0;
          if (fp.notaMin > 0 && pts < fp.notaMin) return false;
          var d = Boolean(it['deseado' + fp.suffix]);
          dMap[pk] = d;
          if (d) anyDeseado = true; else allDeseado = false;
        }
        if (fDeseado === 'cualquiera' && !anyDeseado) return false;
        if (fDeseado === 'ninguno' && anyDeseado) return false;
        if (fDeseado === 'all' && !allDeseado) return false;
        if (fDeseado.indexOf('solo:') === 0) {
          var sk = fDeseado.slice(5);
          var sp = (NEXUS.state._personas || []).filter(function(x) { return x.key === sk; })[0];
          if (sp && !it['deseado' + sp.suffix]) return false;
        }

        if (NEXUS.state.currentCategory === 'Juegos') {
          var modos = String(it.modos || '').toLowerCase();
          if (e1 === 'coop' && !(modos.includes('co-op') || modos.includes('cooperativo') || modos.includes('remote play'))) return false;
          if (e1 !== 'todos' && e1 !== 'coop' && !modos.includes(e1.toLowerCase())) return false;
          if (e2 !== 'todos' && !String(it.steamdeck || '').toLowerCase().includes(e2.toLowerCase())) return false;
          var pr = String(it.precio || '').toLowerCase();
          var gratis = pr.includes('gratis') || pr.includes('free');
          if (e3 === 'gratis' && !gratis) return false;
          if (e3 === 'pago' && (gratis || !pr || pr === 'n/a')) return false;
        } else if (NEXUS.state.currentCategory === 'Peliculas_Series') {
          // e1 (Tipo) lo maneja el sub-filtro NEXUS.state.fSubcat — evita doble filtro
          if (e2 !== 'todos' && !String(it.plataformas || '').toLowerCase().includes(e2.toLowerCase())) return false;
          if (e3 !== 'todos' && !nexusEmisionMatch(it.estadoEmision, e3)) return false;
        } else if (NEXUS.state.currentCategory === 'Libros') {
          var pags = parseInt(String(it.extension || '').replace(/\D/g, ''), 10) || 0;
          if (e1 === 'corto' && (pags === 0 || pags >= 250)) return false;
          if (e1 === 'medio' && (pags < 250 || pags > 500)) return false;
          if (e1 === 'largo' && pags <= 500) return false;
        } else if (NEXUS.state.currentCategory === 'Mangas') {
          if (e1 !== 'todos' && !nexusEmisionMatch(it.estadoEmision, e1)) return false;
          if (e2 !== 'todos' && !String(it.demografia || '').toLowerCase().includes(e2.toLowerCase())) return false;
        }

        return matchQ;
      });

      function obtenerPuntuacionNormalizada(puntuacionRaw) {
        var s = formatearPuntuacionBadge_(puntuacionRaw);
        if (!s) return 0;
        var num = parseFloat(s);
        if (isNaN(num)) return 0;
        if (num > 10) return num / 10;
        return num;
      }

      NEXUS.state.filteredItems = [].concat(filtrados).sort(function(a, b) {
        if (fOrden === 'za') return String(b.titulo).localeCompare(String(a.titulo));
        if (fOrden === 'recientes') return (b.index || 0) - (a.index || 0);
        if (fOrden.indexOf('nota:') === 0) {
          var ok = fOrden.slice(5);
          var op = (NEXUS.state._personas || []).filter(function(x) { return x.key === ok; })[0];
          if (op) return (b['estrellas' + op.suffix] || 0) - (a['estrellas' + op.suffix] || 0);
        }
        if (fOrden === 'puntuacion') return obtenerPuntuacionNormalizada(b.puntuacion) - obtenerPuntuacionNormalizada(a.puntuacion);
        return String(a.titulo).localeCompare(String(b.titulo));
      });

      actualizarStats(lista.length, NEXUS.state.filteredItems.length);
      renderGrid(NEXUS.state.filteredItems);
      nexusRenderSearchSheetResults();
    }

    // resultados del buscador en el search-sheet (solo movil: el input
    // vive dentro del sheet y el grid queda detras del overlay borroso —
    // sin esto habia que cerrar el sheet para tocar un resultado). Tap en
    // una fila abre la ficha igual que la card del grid.
    function nexusRenderSearchSheetResults() {
      var box = document.getElementById('search-sheet-results');
      if (!box) return;
      var q = (document.getElementById('inputBuscar').value || '').trim();
      if (!q) { box.innerHTML = ''; return; }
      var items = (NEXUS.state.filteredItems || []).slice(0, 8);
      if (!items.length) {
        box.innerHTML = '<div class="ssr-empty">' + escaparHTML(t('toast.noresults')) + '</div>';
        return;
      }
      box.innerHTML = items.map(function(it, i) {
        var sub = it.creador || it.autor || '';
        return '<button type="button" class="ssr-row" data-ssr="' + i + '">' +
          '<img src="' + escaparHTML(it.portada || FALLBACK_SVG) + '" srcset="' + nexusCoverSrcset(it.portada) + '" sizes="56px" loading="lazy" decoding="async" referrerpolicy="no-referrer" alt="">' +
          '<span class="ssr-info"><span class="ssr-title">' + escaparHTML(it.titulo) + '</span>' +
          (sub ? '<span class="ssr-sub">' + escaparHTML(sub) + '</span>' : '') + '</span>' +
          '<svg class="ico ico-sm ssr-go"><use href="#i-chevron-right"/></svg></button>';
      }).join('');
      box._items = items;
    }
    // delegacion: un solo listener para todas las filas
    (function() {
      var box = document.getElementById('search-sheet-results');
      if (!box) return;
      box.addEventListener('click', function(e) {
        var row = e.target.closest('.ssr-row');
        if (!row || !box._items) return;
        var it = box._items[Number(row.dataset.ssr)];
        if (!it) return;
        nexusCloseTopSheet('search');
        abrirModal(it.id);
      });
    })();

    function actualizarStats(total, mostrados) {
      var bar = document.getElementById('stats-bar');
      if (!total) { bar.style.display = 'none'; return; }
      var lista = NEXUS.state.itemsByCategory[NEXUS.state.currentCategory] || [];
      var pills = '';
      nexusPersonasOrdered().forEach(function(p) {
        var cN = lista.filter(function(x) {
          return x['estado' + p.suffix] === 'Completado' && x['visible' + p.suffix] !== false;
        }).length;
        pills += `<div class="stat-pill">${nexusPersonaDot(p, 12)} ${t('st.comp_lc')}: <strong>${cN}</strong></div>`;
      });
      var des = lista.filter(function(x) {
        return (NEXUS.state._personas || []).some(function(p) { return x['deseado' + p.suffix] && x['visible' + p.suffix] !== false; });
      }).length;

      bar.style.display = 'flex';
      bar.innerHTML =
        `<div class="stat-pill">${svgIcon('i-folder', 'ico-sm')} ${t('st.showing')} <strong>${mostrados} / ${total}</strong></div>` +
        pills +
        `<div class="stat-pill">${svgIcon('i-heart-fill', 'ico-sm ico-wish')} ${t('st.deseados')}: <strong>${des}</strong></div>`;
    }

    function escaparHTML(s) { return vinculosEsc(s); }

    // JSON.stringify no escapa apóstrofes: dentro de data-args='...' un '
    // cerraria el atributo y romperia/injectaria HTML. &#39; decodifica a '
    // en el atributo -> JSON.parse recibe el valor original intacto.
    // data-args va en atributo HTML: & se escapa PRIMERO (si el contenido
    // trae &quot;/&amp; literales, sin esto el parser los decodifica y
    // JSON.parse recibe otro string -> lookup de preset falla)
    function nexusJQ(v) { return JSON.stringify(v).replace(/&/g, '&amp;').replace(/'/g, '&#39;'); }

    const FALLBACK_SVG = "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='300' height='450'><rect width='100%25' height='100%25' fill='%23171a21'/><rect x='8' y='8' width='284' height='434' fill='none' stroke='%23333a45' stroke-width='2'/><path d='M150 190l40 78-40 78-40-78z' fill='none' stroke='%23556' stroke-width='3' stroke-linejoin='round'/></svg>";

    // fallback de imagenes sin onerror inline: capture porque 'error' no burbujea
    document.addEventListener('error', function(e) {
      var t = e.target;
      if (!t || t.tagName !== 'IMG' || t.dataset.fbApplied) return;
      if (t.classList.contains('cal-thumb')) { t.style.display = 'none'; return; }
      t.dataset.fbApplied = '1';
      t.src = FALLBACK_SVG;
    }, true);

    // srcset por proveedor — el browser baja solo el peso que necesita:
    //   OpenLibrary: -S(128)/-M(250)/-L(500) · TMDB: w342/w500/w780 · Steam: header/capsule616
    function nexusCoverSrcset(url) {
      var u = String(url || '');
      var m = u.match(/^(https:\/\/covers\.openlibrary\.org\/b\/id\/\d+)-(?:S|M|L)\.jpg$/);
      if (m) { var b = m[1]; return b + '-S.jpg 128w, ' + b + '-M.jpg 250w, ' + b + '-L.jpg 500w'; }
      m = u.match(/^(https:\/\/image\.tmdb\.org\/t\/p\/)(?:w\d+|original)(\/.*)$/);
      if (m) return m[1] + 'w342' + m[2] + ' 342w, ' + m[1] + 'w500' + m[2] + ' 500w, ' + m[1] + 'w780' + m[2] + ' 780w';
      m = u.match(/^(https:\/\/cdn\.cloudflare\.steamstatic\.com\/steam\/apps\/\d+\/)header\.jpg$/);
      if (m) return m[1] + 'header.jpg 460w, ' + m[1] + 'capsule_616x353.jpg 616w';
      return '';
    }
    // version grande para lightbox (OL -L, TMDB original, Steam capsule 616)
    function nexusCoverFull(url) {
      var u = String(url || '');
      u = u.replace(/-(S|M)\.jpg$/, '-L.jpg');
      u = u.replace(/(\/t\/p\/)(?:w\d+|original)(\/)/, '$1original$2');
      u = u.replace(/(\/steam\/apps\/\d+\/)header\.jpg$/, '$1capsule_616x353.jpg');
      return u;
    }

    document.addEventListener('touchstart', function() { NEXUS.state._nexusLastTouchTs = Date.now(); }, true);

    // double-tap en tarjeta: burst + toggle wishlist propio (sin abrir modal)
    function nexusHeartBurst(card) {
      var hb = document.createElement('div');
      hb.className = 'heart-burst';
      hb.innerHTML = '<svg class="ico"><use href="#i-heart-fill"/></svg>';
      card.querySelector('.img-container').appendChild(hb);
      setTimeout(function() { hb.remove(); }, 650);
    }
    function nexusToggleDeseadoCard(it) {
      // _personas no lleva flag 'mine' — la persona propia se resuelve por
      // item via nexusItemPersonas (sufijo == nexusPersona, case-insensitive)
      var me = nexusItemPersonas(it).filter(function(p) { return p.mine; })[0];
      if (!me) return;
      var suf = me.suffix;
      var nuevo = !Boolean(it['deseado' + suf]);
      it['deseado' + suf] = nuevo;
      try { nexusLsSet(nexusMediaKey(NEXUS.state.currentCategory), JSON.stringify(NEXUS.state.itemsByCategory[NEXUS.state.currentCategory])); } catch (e) {}
      filtrarItems();
      nexusApi.guardarDeseadoItem(NEXUS.state.currentCategory, it.id, suf, nuevo).catch(function(){ showToast(t('toast.savefail'), 'error'); });
    }

    // pausa shimmer durante scroll — menos trabajo del main thread, menos checkerboarding en Android
    document.addEventListener('scroll', function() {
      document.documentElement.classList.add('scrolling');
      clearTimeout(NEXUS.state._scrollPauseT);
      NEXUS.state._scrollPauseT = setTimeout(function() { document.documentElement.classList.remove('scrolling'); }, 150);
    }, { passive: true });

    function renderGrid(items) {
      var grid = document.getElementById('grid');
      if (!items || items.length === 0) {
        NEXUS.state._gridRendered = null;
        grid.innerHTML = nexusStateBox('empty', 'i-search', t('grid.empty'), t('grid.emptydesc'));
        return;
      }
      var itemsVisibles = items.slice(0, NEXUS.state.paginaActual * NEXUS.state.elementosPorPagina);
      var prev = NEXUS.state._gridRendered;
      var appendOnly = prev && prev.items === items && itemsVisibles.length > prev.count;
      var frag = document.createDocumentFragment();

      itemsVisibles.slice(appendOnly ? prev.count : 0).forEach(function(it) {
        var card = document.createElement('div');
        card.className = 'card';
        var _tapTs = 0, _suppressUntil = 0;
        card.addEventListener('touchend', function() {
          var n = Date.now();
          if (n - _tapTs < 300) {
            _suppressUntil = n + 450;
            nexusHeartBurst(card);
            nexusToggleDeseadoCard(it);
          }
          _tapTs = n;
        }, { passive: true });
        card.addEventListener('dblclick', function(e) {
          if (Date.now() - NEXUS.state._nexusLastTouchTs < 1000) return; // touch ya lo maneja touchend
          e.preventDefault();
          nexusHeartBurst(card);
          nexusToggleDeseadoCard(it);
        });
        card.addEventListener('click', function(e) {
          if (e.detail > 1) return;
          if (Date.now() < _suppressUntil) return;
          var recentTouch = (Date.now() - NEXUS.state._nexusLastTouchTs) < 1000;
          if (recentTouch) {
            setTimeout(function() {
              if (Date.now() >= _suppressUntil) abrirModal(it.id);
            }, 300);
          } else {
            abrirModal(it.id);
          }
        });

        // personas del item (dinámico multi-vínculo)
        var pers = nexusItemPersonas(it);
        var chipsHTML = '';
        var wishDots = '';
        var anyWish = false;
        pers.forEach(function(p) {
          // chip visible si hay datos visibles O la persona esta 'presente'
          // (item activo en su biblioteca sin veto) — igual que las tabs
          // del modal: ambos miembros de la pareja salen siempre.
          var vis = it['visible' + p.suffix] !== false || it['presente' + p.suffix] === true;
          if (!vis) return;
          var est = it['estado' + p.suffix] || 'No jugado';
          var cls = est === 'Completado' ? 'status-done' : (est === 'En proceso' ? 'status-playing' : 'status-none');
          var lbl = (!est || est === 'No jugado') ? t('grid.pend') : metaTr(est);
          var lock = p.mine && it['privado' + p.suffix] === true ? svgIcon('i-lock', 'ico-sm') + ' ' : '';
          chipsHTML += `<div class="status-chip ${cls}" style="${nexusPersonaChipStyle(p)}">${nexusPersonaDot(p, 13)} ${lock}${escaparHTML(lbl)}</div>`;
          if (it['deseado' + p.suffix]) { wishDots += nexusPersonaDot(p, 13); anyWish = true; }
        });

        var topBadgeHTML = '';
        if (NEXUS.state.currentCategory === 'Juegos') {
          var m = String(nexusIT(it, 'modos') || '').toLowerCase();
          if (m.includes('co-op') || m.includes('cooperativo')) topBadgeHTML = `<div class="top-badge">${svgIcon('i-users', 'ico-sm')} Co-op</div>`;
        } else if (NEXUS.state.currentCategory === 'Peliculas_Series' && it.tipo) {
          topBadgeHTML = `<div class="top-badge">${it.tipo === 'Serie' ? svgIcon('i-tv', 'ico-sm') + ' ' + t('grid.serie') : svgIcon('i-film', 'ico-sm') + ' ' + t('grid.pelicula')}</div>`;
        } else if (NEXUS.state.currentCategory === 'Libros' && it.extension && it.extension !== 'N/A') {
          topBadgeHTML = `<div class="top-badge">${svgIcon('i-book', 'ico-sm')} ${escaparHTML(metaTr(it.extension))}</div>`;
        } else if (NEXUS.state.currentCategory === 'Mangas' && it.demografia) {
          topBadgeHTML = `<div class="top-badge">${svgIcon('i-manga', 'ico-sm')} ${escaparHTML(metaTr(it.demografia))}</div>`;
        }

        var wishBadgeHTML = anyWish ?
          `<div class="wishlist-badge" style="display:flex;align-items:center;gap:2px;">${svgIcon('i-heart-fill', 'ico-sm ico-wish')}${wishDots}</div>` : '';

        card.innerHTML = `
          <div class="img-container">
            ${topBadgeHTML} ${wishBadgeHTML}
            <img src="${escaparHTML(it.portada)}" srcset="${nexusCoverSrcset(it.portada)}" sizes="(max-width:600px) 50vw, 300px" loading="lazy" decoding="async" referrerpolicy="no-referrer" alt="${escaparHTML(it.titulo)}">
          </div>
          <div class="card-content">
            <div class="card-title">${escaparHTML(it.titulo)}</div>
            <div class="card-dev">${escaparHTML((it.creador && String(it.creador).toLowerCase() !== 'undefined') ? it.creador : ((it.autor && String(it.autor).toLowerCase() !== 'undefined') ? it.autor : t('grid.author')))}</div>
            <div class="status-container">
              ${chipsHTML}
            </div>
            ${generarBarraLecturaCard(it)}
          </div>`;
        frag.appendChild(card);
      });
      if (appendOnly) {
        // insertar antes del sentinel para que quede siempre al final
        var sentNow = document.getElementById('scroll-sentinel');
        if (sentNow) grid.insertBefore(frag, sentNow); else grid.appendChild(frag);
      } else {
        grid.replaceChildren(frag);
      }
      NEXUS.state._gridRendered = { items: items, count: itemsVisibles.length };

      var sentinel = document.getElementById('scroll-sentinel');
      if (itemsVisibles.length < items.length) {
        if (!sentinel) {
          sentinel = document.createElement('div');
          sentinel.id = 'scroll-sentinel';
          sentinel.style.gridColumn = '1 / -1'; sentinel.style.height = '35px'; sentinel.style.textAlign = 'center';
          sentinel.innerHTML = '<span class="txt-muted-11">' + t('grid.more') + '</span>';
          grid.appendChild(sentinel);
        }
        configurarObserver();
      } else if (sentinel) {
        sentinel.remove();
        if (NEXUS.state.observer) { NEXUS.state.observer.disconnect(); NEXUS.state.observer = null; }
      }
    }

    function configurarObserver() {
      if (NEXUS.state.observer) NEXUS.state.observer.disconnect();
      var sentinel = document.getElementById('scroll-sentinel');
      if (!sentinel) return;
      NEXUS.state.observer = new IntersectionObserver(function(entries) {
        if (entries[0].isIntersecting) { NEXUS.state.paginaActual++; renderGrid(NEXUS.state.filteredItems); }
      }, { rootMargin: '500px' });
      NEXUS.state.observer.observe(sentinel);
    }

    function manejarAgregar(silencioso) {
      var a = nexusNormalizeArgs(arguments, [{name: 'silencioso', type: 'boolean', default: false}]);
      silencioso = a.silencioso;
      var val = document.getElementById('inputAgregar').value.trim();
      if (!val) { if (!silencioso) showToast(t('toast.addreq'), 'warning'); return; }

      var esDirecto = false;
      if (NEXUS.state.currentCategory === 'Juegos' && (/^\d+$/.test(val) || val.includes('steampowered.com/app/'))) esDirecto = true;
      if (NEXUS.state.currentCategory === 'Peliculas_Series' && (/^(movie|tv)-\d+$/i.test(val) || val.includes('themoviedb.org/'))) esDirecto = true;
      if (NEXUS.state.currentCategory === 'Libros' && (/^OL\d+[WM]$/i.test(val) || /^(\d{10}|\d{13})$/.test(val.replace(/[-\s]/g, '')) || val.includes('openlibrary.org/'))) esDirecto = true;
      if (NEXUS.state.currentCategory === 'Mangas' && (/^(al-)?\d+$/i.test(val) || val.includes('myanimelist.net/manga/') || val.includes('anilist.co/manga/'))) esDirecto = true;

      if (esDirecto) { ejecutarAgregarDirecto(val); return; }

      activarModoBusquedaAgregar(true);

      var btn = document.getElementById('btn-add'); // null: boton eliminado (live-search basta)
      var dd = document.getElementById('search-dropdown');
      if (btn) { btn.innerHTML = '...'; btn.disabled = true; }
      dd.innerHTML = '<div class="dd-msg">' + t('toast.busy') + '</div>';
      dd.classList.add('open');

      var finalizado = false;
      window._nexusSearchSeq = (window._nexusSearchSeq || 0) + 1;
      var mySeq = window._nexusSearchSeq;
      var timer = setTimeout(function() {
        if (finalizado || mySeq !== window._nexusSearchSeq) return;
        finalizado = true;
        if (btn) { btn.innerHTML = svgIcon('i-plus', 'ico-sm'); btn.disabled = false; }
        dd.innerHTML = '<div class="dd-msg dd-msg-err">' + t('toast.timeout') + '</div>';
      }, 12000);

      nexusApi.buscarCatalogoExterno(NEXUS.state.currentCategory, val).then(function(resultados) {
        if (finalizado || mySeq !== window._nexusSearchSeq) return;
          finalizado = true; clearTimeout(timer);
          if (btn) { btn.innerHTML = svgIcon('i-plus', 'ico-sm'); btn.disabled = false; }
          if (!resultados || resultados.length === 0) {
            dd.innerHTML = '<div class="dd-msg dd-msg-muted">' + t('toast.noresults') + '</div>';
            return;
          }
          dd.innerHTML = resultados.map(r => `
            <div class="search-result-item" role="button" tabindex="0" data-id="${escaparHTML(r.id)}" data-act="ejecutarAgregarDirecto" data-args='[${nexusJQ(String(r.id))}]'>
              <img src="${escaparHTML(r.portada)}" srcset="${nexusCoverSrcset(r.portada)}" sizes="(max-width:600px) 80vw, 340px" loading="lazy" decoding="async" referrerpolicy="no-referrer" alt="${escaparHTML(r.titulo)}">
              <div class="search-result-info">
                <div class="search-result-title">${escaparHTML(r.titulo)}</div>
                <div class="search-result-sub">${escaparHTML(r.subtitulo)}</div>
              </div>
              <span class="search-result-badge">${t('toast.addbtn')}</span>
            </div>
          `).join('');
      }).catch(function(err) {
        if (finalizado || mySeq !== window._nexusSearchSeq) return;
        finalizado = true; clearTimeout(timer);
        if (btn) { btn.innerHTML = svgIcon('i-plus', 'ico-sm'); btn.disabled = false; }
        dd.classList.remove('open');
        showToast(err.message, 'error');
      });
    }

    // Tras añadir un item: preguntar si nace privado. is_private=true oculta
    // el tracking del vínculo a la pareja y la tarjeta a quien no lo haya
    // registrado (migs 34/36). Cualquier respuesta distinta de "Sí" escribe
    // false explícito — el alta por defecto es compartida. catalog-add
    // devuelve media_id en res.media_id.
    function nexusAskItemPrivado(mediaId, titulo) {
      if (!mediaId || !NEXUS.state._nexusUser) return Promise.resolve(false);
      return nexusConfirm({
        title: t('priv.title'),
        message: t('priv.msg').replace('{title}', function() { return titulo || ''; }),
        confirmText: t('priv.yes'),
        cancelText: t('priv.no')
      }).then(function(priv) {
        return nexusSb().then(function(sb) {
          return sb.from('user_media_tracking').upsert(
            { profile_id: NEXUS.state._nexusUser.id, media_item_id: mediaId, is_private: priv },
            { onConflict: 'profile_id,media_item_id' });
        }).then(function(r) {
          if (r && r.error) throw new Error(r.error.message);
          return priv;
        });
      });
    }

    function ejecutarAgregarDirecto(idOUrl) {
      var btn = document.getElementById('btn-add'); // null: boton eliminado
      document.getElementById('search-dropdown').classList.remove('open');
      if (btn) { btn.innerHTML = '...'; btn.disabled = true; }

      nexusApi.agregarItem(NEXUS.state.currentCategory, idOUrl).then(function(res) {
        if (btn) { btn.innerHTML = svgIcon('i-plus', 'ico-sm'); btn.disabled = false; }
        if (res.success) {
          document.getElementById('inputAgregar').value = '';
          cerrarBusquedaAgregar();
          showToast(res.msg, 'success');
          // el sync espera a la respuesta del modal para recoger is_private
          nexusAskItemPrivado(res.media_id, res.title).then(function(priv) {
            if (priv) showToast(t('priv.done'), 'success');
          }).catch(function(e) {
            showToast(t('err.prefix') + (e && e.message || ''), 'error');
          }).finally(function() {
            forzarSincronizacion();
          });
        } else {
          showToast(res.msg || t('toast.noadd'), 'warning');
        }
      }).catch(function(err) {
        if (btn) { btn.innerHTML = svgIcon('i-plus', 'ico-sm'); btn.disabled = false; }
        showToast(t('err.prefix') + err.message, 'error');
      });
    }

    function formatearPuntuacionBadge_(val) {
      if (val === null || val === undefined) return '';
      var s = String(val).trim();
      if (!s || s === 'N/A' || s.toLowerCase() === 'undefined' || s.toLowerCase() === 'null' || s === 'NaT') return '';
      // Bloquea fechas (YYYY-MM-DD, ISO o DD/MM/YYYY) para no mostrarlas como puntuación
      if (/^\d{4}-\d{2}-\d{2}/.test(s) || /^\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}$/.test(s)) return '';
      return s;
    }

    // puntuacion de catalogo limpia (metacritic/catalog_score) o ''
    function nexusPuntLimpia(it) {
      if (!it) return '';
      return formatearPuntuacionBadge_(it.puntuacion)
        || formatearPuntuacionBadge_(nexusIT(it, 'catalog_score'))
        || formatearPuntuacionBadge_(it.meta && it.meta.catalog_score);
    }

    // catalog_lang ('es'/'en'/'ja'...) -> nombre visible segun idioma UI
    var LANG_NAME = {
      es: ['Español', 'Spanish'], en: ['English', 'Inglés'], ja: ['Japonés', 'Japanese'],
      pt: ['Portugués', 'Portuguese'], fr: ['Francés', 'French'], de: ['Alemán', 'German'],
      it: ['Italiano', 'Italian'], ko: ['Coreano', 'Korean'], zh: ['Chino', 'Chinese']
    };
    function nexusLangName(code) {
      if (!code) return '';
      var e = LANG_NAME[String(code).toLowerCase()];
      return e ? (NEXUS_LANG === 'en' ? e[1] : e[0]) : String(code).toUpperCase();
    }

    // HTML de una sección de persona en el modal (dinámico multi-vínculo)
    // sinSummary=true en modo tabs: el resumen (sum-*) vive en el tab, no aqui
    function nexusPersonaAccordionHTML(p, esLectura, showProg, sinSummary) {
      var k = p.key, n = p.suffix, lbl = p.label || k;
      var progDisp = showProg ? 'block' : 'none';
      var chapDisp = esLectura ? 'block' : 'none';
      // horas jugadas: solo Juegos y solo la persona propia (las horas no
      // se comparten con vinculados — ver database/21_playtime.sql)
      var horasDisp = (NEXUS.state.currentCategory === 'Juegos' && p.mine) ? 'block' : 'none';
      var summaryHTML = sinSummary ? '' :
        '<div class="player-summary" data-act="togglePlayerAccordion" data-args="[&quot;' + k + '&quot;]">' +
          '<div class="ps-row ps-row-top">' +
            '<span class="pa-avatar" style="background:' + p.color + ';"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><use href="#' + nexusProfGenderId(p) + '"/></svg></span>' +
            '<span class="pa-name">' + vinculosEsc(lbl) + '</span>' +
            '<span id="sum-wish-' + k + '" style="display:none;"><svg class="ico ico-sm ico-wish"><use href="#i-heart-fill"/></svg></span>' +
            '<span id="sum-note-' + k + '" style="display:none;"><svg class="ico ico-sm txt-accent"><use href="#i-note"/></svg></span>' +
          '</div>' +
          '<div class="ps-row ps-row-bottom">' +
            '<div class="status-chip status-none" id="sum-status-' + k + '">' + t('pa.pendiente') + '</div>' +
            '<span class="preview-stars no-stars" id="sum-stars-' + k + '">' + t('pa.sinnota') + '</span>' +
            '<svg class="ico ico-sm pa-chev"><use href="#i-chevron-down"/></svg>' +
          '</div>' +
        '</div>';
      return '<div class="player-accordion' + (!p.mine ? ' is-remote' : '') + '" id="acc-' + k + '" style="--pa:' + p.color + ';--pa-soft:' + p.color + '22;">' +
        summaryHTML +
        '<div class="player-details"' + (!p.mine ? ' inert' : '') + '><div class="pd-inner">' +
          '<div class="pa-social" id="viendo-' + k + '" style="display:none;"></div>' +
          '<div class="pa-controls-row">' +
            '<button type="button" id="btn-wish-' + k + '" class="wish-toggle" data-act="toggleDeseado" data-args="[&quot;' + n + '&quot;]"><svg class="ico ico-sm"><use href="#i-heart"/></svg> ' + t('pa.wish') + '</button>' +
            nexusStatusSelectWrap(k) +
          '</div>' +
          '<input type="text" id="prog-' + k + '" class="progress-input" placeholder="' + t('pa.progph') + '" style="display:' + progDisp + ';" data-change="guardarTracking" data-args="[&quot;' + n + '&quot;]">' +
          '<div id="horas-box-' + k + '" class="horas-box" style="display:' + horasDisp + ';">' +
            '<span class="horas-lbl"><svg class="ico ico-sm"><use href="#i-clock"/></svg> ' + escaparHTML(t('pa.horas')) + '</span>' +
            '<input type="number" min="0" max="9999" step="0.5" id="horas-' + k + '" class="progress-input horas-input" placeholder="0" data-change="guardarHoras" data-args="[&quot;' + n + '&quot;]">' +
          '</div>' +
          '<div id="ttb-hint-' + k + '" class="ttb-hint" style="display:' + horasDisp + ';"></div>' +
          '<div id="chap-box-' + k + '" class="chapter-tracker-box" style="display:' + chapDisp + ';">' +
            '<div class="chap-hdr">' +
              '<span class="chap-hdr-lbl"><svg class="ico ico-sm"><use href="#i-book"/></svg> ' + t('pa.chaps') + '</span>' +
              '<span id="chap-hint-' + k + '" class="chap-hint">' + t('pa.chapstotal') + '</span></div>' +
            '<div class="chapter-inputs-row">' +
              '<input type="number" min="0" id="chap-cur-' + k + '" class="chapter-num-input" placeholder="' + t('pa.leidos') + '" data-change="actualizarCapitulosUI" data-args="[&quot;' + n + '&quot;]">' +
              '<span class="chapter-sep">/</span>' +
              '<input type="number" min="0" id="chap-tot-' + k + '" class="chapter-num-input" placeholder="' + t('pa.total') + '" data-change="guardarTotalCapsDesdeModal" data-args="[&quot;' + n + '&quot;]">' +
              '<span id="chap-pct-' + k + '" class="chapter-pct-badge">0%</span>' +
            '</div>' +
            '<div class="reading-progress-track"><div id="chap-bar-' + k + '" class="reading-progress-fill"></div></div>' +
          '</div>' +
          '<div class="stars" id="stars-' + k + '"></div>' +
          '<textarea id="note-' + k + '" class="player-note" placeholder="' + tf('pa.noteph', { n: vinculosEsc(lbl) }) + '" data-change="onNotaChange" data-self data-args="[&quot;' + n + '&quot;]"></textarea>' +
          '<div id="share-box-' + k + '" style="display:none;margin-top:10px;">' +
            '<div style="display:flex;gap:8px;">' +
              '<button type="button" id="btn-share-' + k + '" class="btn-text pa-btn pa-btn-share" data-act="toggleSharePanel" data-args="[&quot;' + k + '&quot;]"></button>' +
              '<button type="button" id="btn-send-' + k + '" class="btn-text pa-btn pa-btn-send" data-act="toggleSendPanel" data-args="[&quot;' + k + '&quot;]"><svg class="ico ico-sm"><use href="#i-send"/></svg> ' + t('btn.send') + '</button>' +
              '<button type="button" id="btn-touch-' + k + '" class="btn-text pa-btn pa-btn-touch" data-act="toggleTouchPanel" data-args="[&quot;' + k + '&quot;]"><svg class="ico ico-sm"><use href="#i-zap"/></svg> ' + t('touch.btn') + '</button>' +
            '</div>' +
            '<div class="sp-panel" id="share-panel-' + k + '" style="display:none;margin-top:8px;"></div>' +
            '<div class="sp-panel" id="send-panel-' + k + '" style="display:none;margin-top:8px;"></div>' +
            '<div class="sp-panel" id="touch-panel-' + k + '" style="display:none;margin-top:8px;"></div>' +
          '</div>' +
        '</div></div>' +
      '</div>';
    }

    // ---- status select del modal: custom-select nativo de la app ----
    // Mismo contrato que el <select> anterior: hidden input id="select-estado-{k}"
    // con .value real; al cambiar dispara guardarTracking(persona).
    function nexusStatusSelectWrap(k) {
      var opts = [
        { v: 'No jugado',   text: t('st.nojugado') },
        { v: 'En proceso',  text: t('st.enproceso') },
        { v: 'Completado',  text: t('st.completado') }
      ];
      return nexusCustomSelectWrap('select-estado-' + k, opts, 'No jugado');
    }

    // tab de persona (modo tabs, >=2): avatar + nombre + mini-resumen en vivo.
    // Los spans sum-* llevan los mismos IDs que actualiza actualizarResumenJugador,
    // asi el chip/estrellas/wish/nota se refrescan solos al editar.
    function nexusPersonaTabHTML(it, p) {
      var k = p.key, lbl = p.label || k;
      var jsK = String(k).replace(/'/g, "\\'");
      var est = it['estado' + p.suffix] || 'No jugado';
      var chipCls = est === 'Completado' ? 'status-done' : (est === 'En proceso' ? 'status-playing' : 'status-none');
      var pcStyle = p.color ? ' style="--pc:' + p.color + '"' : '';
      return '<button type="button" class="persona-tab"' + pcStyle + ' role="tab" data-ptab="' + escaparHTML(k) + '" aria-selected="false" aria-controls="acc-' + escaparHTML(k) + '" data-act="nexusPersonaSwitch" data-args="[&quot;' + k + '&quot;]">' +
        '<span class="pa-avatar" style="background:' + p.color + ';"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><use href="#' + nexusProfGenderId(p) + '"/></svg></span>' +
        '<span class="ptab-info">' +
          '<span class="ptab-name">' + escaparHTML(lbl) + '</span>' +
          '<span class="ptab-mini">' +
            '<span class="status-chip ' + chipCls + '" id="sum-status-' + escaparHTML(k) + '" style="' + nexusPersonaChipStyle(p) + '">' + escaparHTML(metaTr(est) || t('pa.pendiente')) + '</span>' +
            '<span class="preview-stars no-stars" id="sum-stars-' + escaparHTML(k) + '">' + t('pa.sinnota') + '</span>' +
            '<span id="sum-wish-' + escaparHTML(k) + '" style="display:none;"><svg class="ico ico-sm ico-wish"><use href="#i-heart-fill"/></svg></span>' +
            '<span id="sum-note-' + escaparHTML(k) + '" style="display:none;"><svg class="ico ico-sm txt-accent"><use href="#i-note"/></svg></span>' +
          '</span>' +
        '</span></button>';
    }

    // cambia la persona visible en modo tabs (los acordeones siguen existiendo:
    // la clase .active abre su .player-details — misma mecanica de antes).
    // Click en el tab ya activo = repliega el panel (la card queda solo con tabs).
    function nexusPersonaSwitch(k) {
      var bar = document.getElementById('personas-tabbar');
      var tabs = bar ? bar.querySelectorAll('.persona-tab') : [];
      var activo = null;
      tabs.forEach(function(b) { if (b.classList.contains('active')) activo = b.dataset.ptab; });
      var cerrar = (activo === k);
      var esMovil = window.matchMedia('(max-width: 768px)').matches;
      tabs.forEach(function(b) {
        var on = !cerrar && b.dataset.ptab === k;
        b.classList.toggle('active', on);
        if (esMovil) {
          b.removeAttribute('aria-selected');
          b.setAttribute('aria-expanded', on ? 'true' : 'false');
        } else {
          b.setAttribute('aria-selected', on ? 'true' : 'false');
          b.removeAttribute('aria-expanded');
        }
      });
      var accs = document.querySelectorAll('#tracking-personas .player-accordion');
      var activoIdx = -1;
      accs.forEach(function(a, i) { if (a.classList.contains('active')) activoIdx = i; });
      accs.forEach(function(a) { a.classList.remove('active'); });
      if (!cerrar) {
        var acc = document.getElementById('acc-' + k);
        if (acc) { acc.classList.add('active'); activoIdx = Array.prototype.indexOf.call(accs, acc); }
      }
      // slide del track: indice explicito — el mapa :has() de CSS solo cubre 4
      var panels = document.querySelector('#tracking-personas .tracking-panels');
      if (panels) panels.style.setProperty('--active-index', Math.max(0, activoIdx));
    }

    // navegacion por teclado del tablist de personas (patron APG tabs):
    // flechas izquierda/derecha mueven el foco, Enter/Espacio ya activan
    // via click nativo del boton
    function nexusPersonaTabsKeydown(e) {
      var bar = document.getElementById('personas-tabbar');
      if (!bar || !bar.contains(e.target)) return;
      var tabs = Array.prototype.slice.call(bar.querySelectorAll('.persona-tab'));
      var idx = tabs.indexOf(e.target);
      if (idx < 0) return;
      var next = null;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = tabs[(idx + 1) % tabs.length];
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = tabs[(idx - 1 + tabs.length) % tabs.length];
      else if (e.key === 'Home') next = tabs[0];
      else if (e.key === 'End') next = tabs[tabs.length - 1];
      if (next) { e.preventDefault(); next.focus(); }
    }
    document.addEventListener('keydown', nexusPersonaTabsKeydown);

    // Layout de personas segun viewport: en movil (<=768px) cada panel se
    // reubica justo debajo de su tab -> acordeon apilado (abrir uno empuja
    // al siguiente hacia abajo). En desktop vuelven al track horizontal.
    function nexusPersonasApplyLayout(wrap) {
      var bar = wrap.querySelector('#personas-tabbar');
      if (!bar) return;
      var mobile = window.matchMedia('(max-width: 768px)').matches;
      // ARIA: en desktop el bar es tablist (tabs -> paneles); en movil los
      // acordeones se intercalan DENTRO del bar, asi que el patron tabs ya
      // no aplica — cada tab pasa a ser header de su seccion (aria-expanded)
      bar.setAttribute('role', mobile ? 'group' : 'tablist');
      bar.querySelectorAll('.persona-tab').forEach(function(b) {
        if (mobile) {
          b.removeAttribute('role');
          b.removeAttribute('aria-selected');
          var accId = 'acc-' + (b.dataset.ptab || '');
          var accEl = document.getElementById(accId);
          b.setAttribute('aria-expanded', accEl && accEl.classList.contains('active') ? 'true' : 'false');
        } else {
          b.setAttribute('role', 'tab');
          b.removeAttribute('aria-expanded');
        }
      });
      var panels = wrap.querySelector(':scope > .tracking-panels');
      if (mobile) {
        if (!panels) return; // ya intercalados
        panels.querySelectorAll('.player-accordion').forEach(function(acc) {
          var k = acc.id.replace(/^acc-/, '');
          var tab = null;
          bar.querySelectorAll('.persona-tab').forEach(function(b) {
            if (b.dataset.ptab === k) tab = b;
          });
          if (tab) tab.insertAdjacentElement('afterend', acc);
        });
        panels.remove();
      } else if (!panels) {
        var np = document.createElement('div');
        np.className = 'tracking-panels';
        bar.querySelectorAll('.player-accordion').forEach(function(acc) { np.appendChild(acc); });
        bar.insertAdjacentElement('afterend', np);
      }
    }

    // genera las secciones por persona del modal y rellena sus valores
    function nexusRenderPersonasModal(it, esLectura, showProg) {
      var wrap = document.getElementById('tracking-personas');
      if (!wrap) return;
      // re-render al cruzar el breakpoint movil/desktop (rotacion, resize)
      wrap._paArgs = [it, esLectura, showProg];
      if (!wrap._paMql) {
        wrap._paMql = window.matchMedia('(max-width: 768px)');
        wrap._paMql.addEventListener('change', function() {
          if (wrap.isConnected && wrap._paArgs) nexusRenderPersonasModal.apply(null, wrap._paArgs);
        });
      }
      var pers = nexusItemPersonas(it);
      // conservar la persona activa SOLO en re-renders del mismo item
      // (breakpoint/resync); otro item u otro open -> todo cerrado.
      // cerrarModal limpia _paItemId al cerrar el elemento.
      var itemKey = String(it.id);
      var mismoItem = wrap._paItemId === itemKey;
      wrap._paItemId = itemKey;
      var tabPrevio = mismoItem ? wrap.querySelector('#personas-tabbar .persona-tab.active') : null;
      var activoPrevio = tabPrevio ? tabPrevio.dataset.ptab : null;
      wrap.classList.toggle('single', pers.length === 1);
      // >=2 personas -> modo tabs: barra enriquecida + acordeones sin summary
      var tabsMode = pers.length > 1;
      wrap.classList.toggle('tabs-mode', tabsMode);
      // nota compartida (toques note/miss_you_note) — banner unico sobre las personas
      var notaZonaHtml = it.notaZona
        ? '<div class="pa-nota-zona"><span class="pa-nota-lbl">' + escaparHTML(t('pa.notazona')) + '</span>' + svgIcon('i-note', 'ico-sm') + ' ' + escaparHTML(it.notaZona) + '</div>' : '';
      wrap.innerHTML = notaZonaHtml + (tabsMode ?
        '<div id="personas-tabbar" role="tablist">' +
          pers.map(function(p) { return nexusPersonaTabHTML(it, p); }).join('') + '</div>' +
        '<div class="tracking-panels">' +
          pers.map(function(p) {
            return nexusPersonaAccordionHTML(p, esLectura, showProg, tabsMode);
          }).join('') +
        '</div>' :
        pers.map(function(p) {
          return nexusPersonaAccordionHTML(p, esLectura, showProg, tabsMode);
        }).join('')
      );
      nexusPersonasApplyLayout(wrap);
      pers.forEach(function(p) {
        var k = p.key;
        var est = it['estado' + p.suffix] || 'No jugado';
        var pts = it['estrellas' + p.suffix] || 0;
        var wish = Boolean(it['deseado' + p.suffix]);
        var prog = it['progreso' + p.suffix] || '';
        var nota = it['nota' + p.suffix] || '';
        var selEl = document.getElementById('select-estado-' + k);
        if (selEl) {
          selEl.value = est;
          var csWrap = selEl.closest('.custom-select');
          if (csWrap) nexusCSSyncSelect(csWrap);
          initCustomSelect('select-estado-' + k + '-dropdown', function() { guardarTracking(p.suffix); });
        }
        document.getElementById('prog-' + k).value = prog;
        var hb = document.getElementById('horas-' + k);
        if (hb) hb.value = it['horas' + p.suffix] != null ? it['horas' + p.suffix] : '';
        nexusUpdateTtbHint(k, it);
        document.getElementById('note-' + k).value = nota;
        if (esLectura) inicializarCapitulosModal(k, it, prog);
        renderEstrellas('stars-' + k, pts, p.suffix);
        actualizarResumenJugador(k, est, pts, wish, nota);
        // "viendo": broadcast efimero del vinculado (TTL 12h — mig 13/28)
        var vb = document.getElementById('viendo-' + k);
        if (vb && !p.mine) {
          var vwTs = it['viendo' + p.suffix] ? new Date(it['viendo' + p.suffix]).getTime() : 0;
          if (vwTs && (Date.now() - vwTs) < 12 * 3600 * 1000) {
            vb.style.display = '';
            vb.innerHTML = svgIcon('i-play', 'ico-sm') + ' ' + escaparHTML(tf('pa.viendo', { n: vinculosEsc(p.label || p.key) }));
          }
        }
      });
      // restaurar persona activa tras re-render por breakpoint (si sigue
      // existiendo; nexusSetAccordionVisibility corrige si quedo oculta)
      if (activoPrevio) nexusPersonaSwitch(activoPrevio);
      nexusSetAccordionVisibility(it);
      // modo tabs: el modal abre colapsado (solo la barra de tabs con
      // resumenes) — el primer click en cualquier tab abre su panel
    }

    // Ficha técnica de Coleccionables: secciones por fuente.
    // it.meta = metadata jsonb del provider; it.provider = origen;
    // it.ownership/condicion/valor = tracking propio del usuario.
    function renderFichaColeccionable(it) {
      var meta = it.meta || {};
      var prov = String(it.provider || '');
      var provNames = {
        vendortools: 'Vendor Tools', discogs: 'Discogs', scryfall: 'Scryfall',
        rebrickable: 'Rebrickable', comicvine: 'Comic Vine', pokemontcg: 'Pokémon TCG',
        boardgamegeek: 'BoardGameGeek', bgg: 'BoardGameGeek', bgdb: 'The Board Game DB', manual: 'Manual'
      };
      var fuente = provNames[prov] || (prov || 'Manual');

      // Valores-clave guardados por el alta manual / providers → etiqueta legible
      var LBL = {
        es: {
          lego: 'LEGO', juego_mesa: 'Juego de mesa', figura: 'Figura', funko: 'Funko Pop',
          rompecabezas: 'Rompecabezas', tcg: 'TCG (cartas)', miniatura: 'Miniatura',
          blind_box: 'Blind box', vinilo: 'Vinilo', memorabilia: 'Memorabilia', otro: 'Otro',
          tengo: 'Tengo', quiero: 'Quiero', vendido: 'Vendido',
          common: 'Común', uncommon: 'Poco común', rare: 'Rara', ultra_rare: 'Ultra-rara',
          chase: 'Chase / Exclusiva', holo: 'Holo / Foil', first_edition: '1ª edición',
          serialized: 'Serializado', variant: 'Variante',
          new_sealed: 'Nuevo sellado', new_open: 'Nuevo abierto',
          used_good: 'Usado bueno', used_fair: 'Usado regular', damaged: 'Dañado'
        },
        en: {
          juego_mesa: 'Board game', figura: 'Figure', funko: 'Funko Pop',
          rompecabezas: 'Puzzle', tcg: 'TCG (cards)', miniatura: 'Miniature',
          blind_box: 'Blind box', vinilo: 'Vinyl', memorabilia: 'Memorabilia', otro: 'Other',
          tengo: 'Owned', quiero: 'Want', vendido: 'Sold',
          common: 'Common', uncommon: 'Uncommon', ultra_rare: 'Ultra-rare',
          chase: 'Chase / Exclusive', holo: 'Holo / Foil', first_edition: '1st edition',
          serialized: 'Serialized', variant: 'Variant',
          new_sealed: 'New sealed', new_open: 'New opened',
          used_good: 'Used good', used_fair: 'Used fair', damaged: 'Damaged'
        }
      };
      var lbl = function(v) {
        if (v == null || v === '') return '';
        var s = String(v);
        var m = (LBL[NEXUS_LANG] || LBL.es)[s] || LBL.es[s];
        return m || s;
      };

      var COMMON = { subtype: 1, year: 1, theme: 1, pieces: 1, collectorNumber: 1, rarity: 1, publisher: 1, barcode: 1, description: 1 };
      var SKIP = { catalog_lang: 1, i18n: 1, manual: 1, attributes: 1, expansion: 1, tracklist: 1, identifiers: 1, notes: 1 };
      var ATTR_SKIP = { id: 1, name: 1, 'source url': 1, language: 1, languageCode: 1, setCode: 1, expansionSortOrder: 1, scrydexId: 1, printedNumber: 1, variant: 1, nationalPokedexNumbers: 1, flavor_text: 1 };

      function label(k) {
        return String(k).replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, function(c) { return c.toUpperCase(); });
      }
      function fmtVal(v) {
        if (v == null || v === '') return '';
        if (Array.isArray(v)) return v.map(function(x) { return (x && typeof x === 'object') ? JSON.stringify(x) : String(x); }).join(', ');
        if (typeof v === 'object') return Object.keys(v).map(function(a) { return label(a) + ': ' + fmtVal(v[a]); }).join(' · ');
        return String(v);
      }
      function row(l, v) {
        var s = fmtVal(v);
        return s ? '<div class="detail-row"><span class="detail-label">' + escaparHTML(l) + ':</span><span class="detail-val">' + escaparHTML(s) + '</span></div>' : '';
      }
      function section(title, inner) {
        return inner ? '<div class="ficha-sec"><div class="ficha-sec-title">' + escaparHTML(title) + '</div>' + inner + '</div>' : '';
      }

      var out = '';
      // Fuente
      out += section(t('md.fuente'), row(t('md.proveedor'), fuente) + (it.id ? row(t('md.id'), it.id) : ''));

      // Datos comunes del ítem
      var ficha = '';
      ficha += row(t('md.tipo'), lbl(meta.subtype));
      ficha += row(t('md.anio'), meta.year);
      ficha += row(t('md.coleccion'), meta.theme);
      ficha += row(t('md.piezas'), meta.pieces);
      ficha += row(t('md.ncolec'), meta.collectorNumber);
      ficha += row(t('md.raro'), lbl(meta.rarity));
      ficha += row(t('md.editorial'), meta.publisher);
      ficha += row(t('md.codigo'), meta.barcode);
      out += section(t('md.secficha'), ficha);

      // Atributos específicos del provider
      var attrRows = '';
      var attrs = (meta.attributes && typeof meta.attributes === 'object') ? meta.attributes : null;
      if (attrs) {
        Object.keys(attrs).forEach(function(k) {
          if (!ATTR_SKIP[k]) attrRows += row(label(k), attrs[k]);
        });
      }
      var exp = meta.expansion;
      if (exp && typeof exp === 'object') {
        attrRows += row(t('md.coleccion'), exp.name);
        if (exp.code) attrRows += row(t('md.codset'), exp.code);
        if (exp.releaseDate) attrRows += row(t('md.lanz'), exp.releaseDate);
      }
      if (meta.identifiers && meta.identifiers.length) {
        var ids = meta.identifiers.map(function(i) { return i.value; }).filter(Boolean).join(', ');
        if (ids) attrRows += row(t('md.codigo'), ids);
      }
      if (meta.tracklist && meta.tracklist.length) {
        attrRows += '<div class="detail-row detail-row-col"><span class="detail-label">' + escaparHTML(t('md.tracklist')) + ':</span><span class="detail-val pre-wrap">' + escaparHTML(meta.tracklist.join('\n')) + '</span></div>';
      }
      if (meta.notes) {
        attrRows += '<div class="detail-row detail-row-col"><span class="detail-label">' + escaparHTML(t('md.notasf')) + ':</span><span class="detail-val pre-wrap">' + escaparHTML(meta.notes) + '</span></div>';
      }
      out += section(t('md.secattr') + (fuente !== 'Manual' ? ' — ' + fuente : ''), attrRows);

      // Resto de claves meta no técnicas
      var rest = '';
      Object.keys(meta).forEach(function(k) {
        if (COMMON[k] || SKIP[k] || k === 'provider') return;
        rest += row(label(k), meta[k]);
      });
      out += section(t('md.datos'), rest);

      // Tu ejemplar (tracking propio)
      var ej = '';
      if (it.ownership) ej += row(t('md.posesion'), lbl(it.ownership));
      if (it.condicion) ej += row(t('md.condicion'), lbl(it.condicion));
      if (it.valor) ej += row(t('md.valor'), it.valor);
      out += section(t('md.seceje'), ej);

      return out;
    }

    function abrirModal(id) {
      var lista = NEXUS.state.itemsByCategory[NEXUS.state.currentCategory] || [];
      var indexEnFiltrados = NEXUS.state.filteredItems.findIndex(x => String(x.id) === String(id));
      if (indexEnFiltrados !== -1) {
        var paginaRequerida = Math.floor(indexEnFiltrados / NEXUS.state.elementosPorPagina) + 1;
        if (paginaRequerida > NEXUS.state.paginaActual) {
          NEXUS.state.paginaActual = paginaRequerida;
          renderGrid(NEXUS.state.filteredItems);
        }
      }

      var it = lista.find(x => String(x.id) === String(id));
      if (!it) return;

      document.querySelectorAll('.modal-content').forEach(function(el) { el.scrollTop = 0; });
      NEXUS.state.currentItemId = it.id;
      detenerTrailer();

      // Editar ficha: solo coleccionables de alta manual (provider 'manual')
      var btnEditManual = document.getElementById('btn-edit-manual');
      if (btnEditManual) {
        btnEditManual.style.display = (NEXUS.state.currentCategory === 'Coleccionables' && it.provider === 'manual') ? '' : 'none';
      }

      var headerGrid = document.getElementById('m-header-grid');
      headerGrid.className = 'modal-header-grid ' + (NEXUS.state.currentCategory === 'Coleccionables' ? 'collectibles' : (CAT_CONFIG[NEXUS.state.currentCategory].poster ? 'poster' : 'landscape'));

      var mImg = document.getElementById('m-img');
      nexusModalSetImagen(mImg, it);

      var meta = nexusModalSetTexto(it);
      document.getElementById('m-badges').innerHTML = nexusModalBadges(it);
      var esJuegoNexus = nexusModalSetBarras(it);
      nexusModalSetDetalles(it, meta, esJuegoNexus);
      nexusModalSetCapturas(it);
      nexusModalSetEnlaces(it);

      var esLectura = (NEXUS.state.currentCategory === 'Libros' || NEXUS.state.currentCategory === 'Mangas');
      var showProg = (NEXUS.state.currentCategory === 'Peliculas_Series');
      nexusRenderPersonasModal(it, esLectura, showProg);
      nexusSyncShareUI(it);
      nexusRefreshItemPrivacy(it);

      var modsAcc = document.getElementById('mods-accordion');
      modsAcc.style.display = (NEXUS.state.currentCategory === 'Juegos') ? '' : 'none';
      modsAcc.classList.remove('open');
      NEXUS.state._modsCtx = null;
      NEXUS.state._modsList = [];

      nexusInitFuente(it);

      resetearDesplegablesModal();

      var modal = document.getElementById('modal');
      nexusOverlayOpen('modal');
    }

    // ---- secciones de la ficha del modal (extraidas de abrirModal) ----

    function nexusModalSetImagen(mImg, it) {
      mImg.onerror = function() { this.onerror = null; this.src = FALLBACK_SVG; };
      // coleccionables: marco dinamico segun la proporcion real de la imagen
      // (cartas verticales, vinilos square, cajas horizontales) — clamp 1:2 a 2:1
      mImg.onload = (NEXUS.state.currentCategory === 'Coleccionables') ? function() {
        var nw = this.naturalWidth, nh = this.naturalHeight;
        if (nw > 0 && nh > 0) {
          var ar = Math.min(Math.max(nw / nh, 0.5), 2);
          this.style.aspectRatio = ar.toFixed(3);
        }
      } : null;
      mImg.style.aspectRatio = '';
      var _olss = nexusCoverSrcset(it.portada);
      mImg.srcset = _olss;
      mImg.sizes = _olss ? '(max-width:600px) 80vw, 340px' : '';
      mImg.src = it.portada || FALLBACK_SVG;
      mImg.alt = it.titulo || '';
      mImg.style.cursor = 'zoom-in';
      mImg.onclick = function() {
        var urls = [];
        if (it.portada && String(it.portada).startsWith('http')) urls.push(nexusCoverFull(it.portada));
        if (it.capturas) {
          it.capturas.split(',').forEach(function(u) {
            u = u.trim();
            if (u.startsWith('http')) { u = nexusCoverFull(u); if (urls.indexOf(u) === -1) urls.push(u); }
          });
        }
        if (urls.length) nexusOpenLightbox(urls, 0);
      };
    }

    // sparkline SVG del historial de precios ITAD ([[fecha, amount],...])
    function nexusPriceSpark(hist) {
      var pts = (Array.isArray(hist) ? hist : []).filter(function(p) { return Array.isArray(p); }).map(function(p) {
        return [Date.parse(p[0]), Number(p[1])];
      }).filter(function(p) { return isFinite(p[0]) && isFinite(p[1]); });
      if (pts.length < 2) return '';
      var W = 200, H = 50, P = 2;
      var xs = pts.map(function(p) { return p[0]; });
      var ys = pts.map(function(p) { return p[1]; });
      var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs);
      var y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
      var rx = (x1 - x0) || 1, ry = (y1 - y0) || 1;
      var d = pts.map(function(p, i) {
        var x = P + (p[0] - x0) / rx * (W - 2 * P);
        var y = H - P - (p[1] - y0) / ry * (H - 2 * P);
        return (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1);
      }).join(' ');
      // punto final = precio actual (ancla visual del extremo derecho)
      var last = pts[pts.length - 1];
      var lx = P + (last[0] - x0) / rx * (W - 2 * P);
      var ly = H - P - (last[1] - y0) / ry * (H - 2 * P);
      return '<svg class="price-spark" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" aria-hidden="true">' +
        '<path d="' + d + '" fill="none" stroke="var(--accent)" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/>' +
        '<circle cx="' + lx.toFixed(1) + '" cy="' + ly.toFixed(1) + '" r="2.4" fill="var(--accent)"/></svg>';
    }

    // titulo/autor/precio/genres/desc + hint de idioma; devuelve los textos
    // que reutiliza la tabla de detalles
    function nexusModalSetTexto(it) {
      var autorTexto = (it.creador && String(it.creador).trim() && String(it.creador).trim().toLowerCase() !== 'undefined')
        ? String(it.creador).trim()
        : ((it.autor && String(it.autor).trim() && String(it.autor).trim().toLowerCase() !== 'undefined')
          ? String(it.autor).trim()
          : t('grid.author'));

      document.getElementById('m-titulo').innerText = it.titulo || t('md.sintitulo');
      document.getElementById('m-dev').innerText = autorTexto;
      // Bloque financiero: precio actual + mínimo histórico + sparkline
      var puntLimpia = nexusPuntLimpia(it);
      if (NEXUS.state.currentCategory === 'Juegos') {
        document.getElementById('m-price').innerHTML = escaparHTML(nexusIT(it, 'precio') || '');
        var priceLow = document.getElementById('m-price-low');
        if (it.precioMin) {
          priceLow.innerHTML = svgIcon('i-tag', 'ico-sm') + ' ' +
            escaparHTML(tf('md.pricelow', {
              p: it.precioMin,
              d: it.precioMinDto ? ' (-' + it.precioMinDto + '%)' : '',
              s: it.precioMinShop || '',
              f: it.precioMinFecha || ''
            }));
        } else {
          priceLow.innerHTML = '';
        }
        document.getElementById('m-sparkline').innerHTML = nexusPriceSpark(it.precioHist);
        // ocultar el bloque si no hay precio ni sparkline (evita caja vacía)
        var finBlock = document.querySelector('.modal-financial-block');
        if (finBlock) {
          var tienePrecio = nexusIT(it, 'precio') || it.precioMin || (it.precioHist && it.precioHist.length > 1);
          finBlock.style.display = tienePrecio ? '' : 'none';
        }
      } else {
        // fuera de Juegos no hay precio/histórico: el bloque financiero se oculta
        // y la puntuación va en la tabla de detalles (ver nexusModalSetDetalles)
        document.getElementById('m-price').innerHTML = '';
        document.getElementById('m-price-low').innerHTML = '';
        document.getElementById('m-sparkline').innerHTML = '';
        var finBlock2 = document.querySelector('.modal-financial-block');
        if (finBlock2) finBlock2.style.display = 'none';
      }
      var genresTxt = nexusIT(it, 'generos');
      document.getElementById('m-genres').innerHTML = `${svgIcon('i-tag', 'ico-sm')} ${escaparHTML(metaTrList((genresTxt && String(genresTxt).toLowerCase() !== 'undefined') ? genresTxt : t('md.singenres')))}`;
      var descTxt = nexusIT(it, 'descripcion');
      document.getElementById('m-desc').innerText = (descTxt && String(descTxt).toLowerCase() !== 'undefined') ? descTxt : t('md.sindesc');
      var langHint = document.getElementById('m-lang-hint');
      var i18nObj = it.i18n || null;
      var canI18n = (NEXUS.state.currentCategory === 'Juegos' || NEXUS.state.currentCategory === 'Peliculas_Series');
      var hintKey = '';
      if (canI18n) {
        if (i18nObj) {
          if (!i18nObj[NEXUS_LANG]) hintKey = NEXUS_LANG === 'en' ? 'md.nfEn' : 'md.nfEs';
        } else if (it.catalogLang) {
          if (it.catalogLang !== NEXUS_LANG) hintKey = NEXUS_LANG === 'en' ? 'md.nfEn' : 'md.nfEs';
        } else {
          hintKey = 'md.nfAny';
        }
      }
      if (hintKey) {
        langHint.textContent = t(hintKey);
        langHint.hidden = false;
      } else {
        langHint.hidden = true;
        langHint.textContent = '';
      }
      return { autorTexto: autorTexto, puntLimpia: puntLimpia };
    }

    // badges superiores: lo esencial de un vistazo por categoria.
    // El detalle exhaustivo etiquetado vive en la ficha tecnica.
    function nexusModalBadges(it) {
      var punt = nexusPuntLimpia(it);
      var bScore = punt ? `<div class="badge-ver badge-score">★ ${escaparHTML(punt)}</div>` : '';
      var cat = NEXUS.state.currentCategory;
      if (cat === 'Juegos') {
        var rawBuild = String(it.buildEstable || it.versionEstable || 'N/A').trim();
        var buildTexto = /^estable:/i.test(rawBuild) ? rawBuild : ('Build: ' + rawBuild);
        var badgeBuild = (rawBuild !== '-' && rawBuild !== 'N/A')
          ? `<div class="badge-ver badge-estable">${escaparHTML(buildTexto)}</div>` : '';
        var badgeFecha = (it.fechaEstable && it.fechaEstable !== 'N/A' && it.fechaEstable !== '-')
          ? `<div class="badge-ver badge-patch">${t('md.fechabuild')}: ${escaparHTML(it.fechaEstable)}</div>`
          : '';
        var badgeBeta = (it.beta && it.beta !== 'N/A' && it.beta !== '-')
          ? `<div class="badge-ver badge-beta">${t('md.beta')}: ${escaparHTML(it.beta)}</div>`
          : '';
        return badgeBuild + badgeFecha + badgeBeta + bScore;
      }
      if (cat === 'Peliculas_Series') {
        var badges = '';
        if (it.tipo) badges += `<div class="badge-ver badge-patch">${escaparHTML(metaTr(it.tipo))}</div>`;
        if (it.estadoEmision && it.estadoEmision !== 'N/A') badges += `<div class="badge-ver badge-estable">${escaparHTML(metaTr(it.estadoEmision))}</div>`;
        var extVal = nexusIT(it, 'extension');
        if (extVal) {
          var extTxt = String(it.tipo) === 'Película' && /^\d+$/.test(String(extVal).trim())
            ? extVal + ' min' : extVal;
          badges += `<div class="badge-ver badge-beta">${escaparHTML(metaTr(extTxt))}</div>`;
        }
        var plats = nexusIT(it, 'plataformas');
        if (plats) badges += `<div class="badge-ver badge-patch">${escaparHTML(metaTrList(plats))}</div>`;
        return badges + bScore;
      }
      if (cat === 'Mangas') {
        var bM = '';
        if (it.demografia) bM += `<div class="badge-ver badge-patch">${escaparHTML(metaTr(it.demografia))}</div>`;
        if (it.estadoEmision && it.estadoEmision !== 'N/A') bM += `<div class="badge-ver badge-estable">${escaparHTML(metaTr(it.estadoEmision))}</div>`;
        if (it.extension && it.extension !== 'N/A') bM += `<div class="badge-ver badge-beta">${escaparHTML(it.extension)}</div>`;
        return bM + bScore;
      }
      if (cat === 'Coleccionables') return bScore;
      // Libros
      var b1 = (it.estadoEmision && it.estadoEmision !== 'N/A') ? `<div class="badge-ver badge-estable">${escaparHTML(metaTr(it.estadoEmision))}</div>` : '';
      var b2 = (it.extension && it.extension !== 'N/A') ? `<div class="badge-ver badge-patch">${escaparHTML(it.extension)} ${escaparHTML(t('md.pags'))}</div>` : '';
      var b3 = (it.isbn && it.isbn !== 'N/A') ? `<div class="badge-ver badge-beta">ISBN: ${escaparHTML(it.isbn)}</div>` : '';
      return b1 + b2 + b3 + bScore;
    }

    // barras trailer/ediciones/resenas/updates + reseteo de sus paneles;
    // devuelve si el item es juego Nexus (updates+resenas aplican)
    function nexusModalSetBarras(it) {
      var trBar = document.getElementById('m-trailer-bar');
      var admiteTrailer = (NEXUS.state.currentCategory === 'Juegos' || NEXUS.state.currentCategory === 'Peliculas_Series');
      var rawTr = String(it.trailer || '').trim();
      if (admiteTrailer && rawTr.startsWith('http')) {
        NEXUS.state.currentTrailerUrl = rawTr;
        trBar.style.display = 'block';
        document.getElementById('btn-toggle-trailer').innerHTML = `${svgIcon('i-play', 'ico-sm')} ${t('trail.show')}`;
      } else {
        NEXUS.state.currentTrailerUrl = '';
        trBar.style.display = 'none';
      }

      var updBar = document.getElementById('m-updates-bar');
      var esJuegoNexus = (NEXUS.state.currentCategory === 'Juegos' && /^\d+$/.test(String(it.id || '')));
      updBar.style.display = esJuegoNexus ? 'block' : 'none';

      var edBar = document.getElementById('m-editions-bar');
      edBar.style.display = (NEXUS.state.currentCategory === 'Libros') ? 'block' : 'none';
      if (edBar.style.display === 'block') {
        var ebox = document.getElementById('m-editions-box');
        ebox.style.display = 'none'; ebox.classList.remove('active'); ebox.innerHTML = '';
        var ebtn = document.getElementById('btn-toggle-editions');
        ebtn.classList.remove('active');
        var espan = ebtn.querySelector('span');
        var esvg = ebtn.querySelector('.ico use');
        esvg.setAttribute('href', '#i-book');
        espan.textContent = t('ed.btn');
        NEXUS.state._editionsLoaded = false;
      }
      var revBar = document.getElementById('m-reviews-bar');
      revBar.style.display = esJuegoNexus ? 'block' : 'none';
      if (esJuegoNexus) {
        var xbox = document.getElementById('m-resenas-box');
        xbox.style.display = 'none'; xbox.innerHTML = '';
        var xbtn = document.getElementById('btn-toggle-resenas');
        xbtn.classList.remove('active');
        xbtn.innerHTML = `${svgIcon('i-star', 'ico-sm')} ${t('rv.btn')}`;
        NEXUS.state._resenasLoaded = false;
      }
      if (esJuegoNexus) {
        var ubox = document.getElementById('m-updates-box');
        ubox.style.display = 'none'; ubox.innerHTML = '';
        var ubtn = document.getElementById('btn-toggle-updates');
        ubtn.classList.remove('active');
        ubtn.innerHTML = `${svgIcon('i-sync', 'ico-sm')} ${t('upd.hist')}`;
        NEXUS.state._updatesLoaded = false;
      }
      return esJuegoNexus;
    }

    // tabla de detalles + ficha de coleccionable
    function nexusModalSetDetalles(it, meta, esJuegoNexus) {
      var puntLimpia = meta.puntLimpia;
      var rows = [[t('md.id'), it.id], [t('md.autor'), meta.autorTexto], [t('md.lanz'), it.fecha], [t('md.editorial'), it.editorial]];
      if (NEXUS.state.currentCategory === 'Juegos') {
        rows.push(
          [t('md.build'), it.buildEstable],
          [t('md.fechabuild'), it.fechaEstable],
          [t('md.beta'), it.beta],
          [t('md.notap'), String(it.notaParche || '').replace(/^\[\d{4}-\d{2}-\d{2}\]\s*/, '')],
          [t('md.modos'), metaTrList(nexusIT(it, 'modos'))],
          [t('md.steamdeck'), metaTr(it.steamdeck)],
          [t('md.dlcs'), it.dlcs],
          [t('md.tags'), metaTrList(nexusIT(it, 'tags'))],
          [t('md.puntuacion'), puntLimpia || 'N/A']
        );
      }
      else if (NEXUS.state.currentCategory === 'Peliculas_Series') {
        var esSerie = String(it.tipo || '') === 'Serie';
        rows.push([t('md.tipo'), metaTr(it.tipo)]);
        if (it.estadoEmision) rows.push([t('md.estatus'), metaTr(it.estadoEmision)]);
        if (esSerie) {
          // seasons_episodes viene via i18n como "8 temp. • 73 eps."
          var se = String(nexusIT(it, 'extension') || '');
          var mTemp = se.match(/(\d+)\s*(?:seasons?|temp)/i);
          var mEps = se.match(/(\d+)\s*eps?/i);
          if (mTemp) rows.push([t('md.temporadas'), mTemp[1]]);
          if (mEps) rows.push([t('md.episodios'), mEps[1]]);
        } else if (it.extension) {
          var mins = parseInt(it.extension, 10);
          rows.push([t('md.duracion'), isFinite(mins) ? mins + ' min' : metaTr(nexusIT(it, 'extension'))]);
        }
        rows.push([t('md.plataformas'), metaTrList(nexusIT(it, 'plataformas'))], [t('md.idioma'), nexusLangName(it.catalogLang)], [t('md.puntuacion'), puntLimpia || 'N/A']);
      }
      else if (NEXUS.state.currentCategory === 'Libros') {
        var capsTotal = obtenerTotalCapitulosItem(it);
        rows.push([t('md.paginas'), it.extension], ['ISBN', it.isbn], [t('md.capstot'), capsTotal > 0 ? capsTotal : 'N/A'], [t('md.estatus'), metaTr(it.estadoEmision)], [t('md.idioma'), nexusLangName(it.catalogLang)], [t('md.puntuacion'), puntLimpia || 'N/A']);
      }
      else if (NEXUS.state.currentCategory === 'Mangas') {
        var capsManga = obtenerTotalCapitulosItem(it);
        rows.push([t('md.tomos'), it.extension], [t('md.capstot'), capsManga > 0 ? capsManga : 'N/A'], [t('md.demografia'), metaTr(it.demografia)], [t('md.estatus'), metaTr(it.estadoEmision)], [t('md.idioma'), nexusLangName(it.catalogLang)], [t('md.puntuacion'), puntLimpia || 'N/A']);
      }

      if (NEXUS.state.currentCategory === 'Coleccionables') {
        document.getElementById('m-details-list').innerHTML = renderFichaColeccionable(it);
      } else {
        document.getElementById('m-details-list').innerHTML = rows
          .filter(r => r[1] && r[1] !== 'N/A' && r[1] !== '-')
          .map(r => `<div class="detail-row"><span class="detail-label">${r[0]}:</span><span class="detail-val">${escaparHTML(r[1])}</span></div>`)
          .join('');
      }
    }

    // carrusel de capturas (solo juegos)
    function nexusModalSetCapturas(it) {
      var carWrap = document.getElementById('m-screenshots-container');
      var car = document.getElementById('m-screenshots');
      car.innerHTML = '';
      if (NEXUS.state.currentCategory === 'Juegos' && it.capturas) {
        var urls = it.capturas.split(',').map(u => u.trim()).filter(u => u.startsWith('http'));
        if (urls.length > 0) {
          carWrap.style.display = 'block';
          urls.forEach(u => {
            var img = document.createElement('img');
            img.src = u; img.loading = 'lazy'; img.decoding = 'async'; img.referrerPolicy = 'no-referrer';
            img.onclick = () => nexusOpenLightbox(urls, urls.indexOf(u));
            car.appendChild(img);
          });
          nexusInitCarouselDots(car, document.getElementById('m-screenshots-dots'));
        } else carWrap.style.display = 'none';
      } else carWrap.style.display = 'none';
    }

    // enlaces externos por categoria
    function nexusModalSetEnlaces(it) {
      var b1El = document.getElementById('btn-ext-1');
      var b2El = document.getElementById('btn-ext-2');
      var cat = NEXUS.state.currentCategory;
      // reset: sin esto Coleccionables heredaba el href del modal anterior
      b1El.style.display = ''; b2El.style.display = '';
      if (cat === 'Juegos') {
        var steamLang = NEXUS_LANG === 'en' ? 'english' : 'spanish';
        b1El.innerText = t('ext.steam'); b1El.href = `https://store.steampowered.com/app/${it.id}/?l=${steamLang}`;
        b2El.innerText = 'SteamDB'; b2El.href = `https://steamdb.info/app/${it.id}/`;
      } else if (cat === 'Peliculas_Series') {
        var p = String(it.id).split('-');
        var tmdbUrl = (p[0] === 'movie' || p[0] === 'tv')
          ? `https://www.themoviedb.org/${p[0]}/${p[1] || p[0]}`
          : `https://www.themoviedb.org/search?query=${encodeURIComponent(it.titulo)}`;
        b1El.innerText = t('ext.tmdb'); b1El.href = tmdbUrl;
        b2El.innerText = 'JustWatch'; b2El.href = `https://www.justwatch.com/${NEXUS_LANG === 'en' ? 'en' : 'es'}/buscar?q=${encodeURIComponent(it.titulo)}`;
      } else if (cat === 'Libros') {
        var bookId = String(it.id || '').trim();
        b1El.innerText = 'Open Library';
        if (/^OL\d+M$/i.test(bookId)) {
          b1El.href = `https://openlibrary.org/books/${encodeURIComponent(bookId)}`;
        } else if (/^OL\d+W$/i.test(bookId)) {
          b1El.href = `https://openlibrary.org/works/${encodeURIComponent(bookId)}`;
        } else if (/^\d+W$/i.test(bookId)) {
          b1El.href = `https://openlibrary.org/works/OL${bookId.toUpperCase()}`;
        } else if (/^\d+M$/i.test(bookId)) {
          b1El.href = `https://openlibrary.org/books/OL${bookId.toUpperCase()}`;
        } else {
          b1El.href = `https://openlibrary.org/search?q=${encodeURIComponent(it.titulo)}`;
        }
        b2El.innerText = 'Goodreads'; b2El.href = `https://www.goodreads.com/search?q=${encodeURIComponent(it.titulo)}`;
      } else if (cat === 'Mangas') {
        var prov = String(it.provider || '');
        var mid = String(it.id || '').trim();
        b1El.innerText = prov === 'anilist' ? t('ext.anilist') : 'MyAnimeList';
        if (prov === 'anilist') {
          b1El.href = `https://anilist.co/manga/${mid}`;
        } else {
          b1El.href = `https://myanimelist.net/manga/${mid.replace(/^jikan-/, '')}`;
        }
        b2El.innerText = t('ext.anisearch'); b2El.href = `https://anilist.co/search/manga?search=${encodeURIComponent(it.titulo)}`;
      } else if (cat === 'Coleccionables') {
        var cp = String(it.provider || '');
        if (cp === 'discogs') {
          b1El.innerText = 'Discogs'; b1El.href = `https://www.discogs.com/search/?q=${encodeURIComponent(it.titulo)}`;
          b2El.style.display = 'none';
        } else if (cp === 'scryfall') {
          b1El.innerText = 'Scryfall'; b1El.href = `https://scryfall.com/search?q=${encodeURIComponent(it.titulo)}`;
          b2El.style.display = 'none';
        } else {
          b1El.style.display = 'none'; b2El.style.display = 'none';
        }
      }
    }

    // ---- MODS TRACKER (per-user, tabla mods + RLS mods_self) ----
    var MODS_SOURCE_LABEL = { nexus_mods: 'Nexus Mods', steam_workshop: 'Steam Workshop', curseforge: 'CurseForge', otra_url: 'mods.src_otra' };

    async function nexusModsMediaId() {
      if (NEXUS.state._modsCtx && NEXUS.state._modsCtx.cat === NEXUS.state.currentCategory && String(NEXUS.state._modsCtx.extId) === String(NEXUS.state.currentItemId)) {
        return NEXUS.state._modsCtx.mediaId;
      }
      var mediaId = await nexusMediaId(NEXUS.state.currentCategory, NEXUS.state.currentItemId);
      NEXUS.state._modsCtx = { cat: NEXUS.state.currentCategory, extId: NEXUS.state.currentItemId, mediaId: mediaId };
      return mediaId;
    }

    function modsSwitchTab(v) {
      var acc = document.getElementById('mods-accordion');
      if (!acc) return;
      modsAnimateInner(function() {
        acc.querySelectorAll('.mods-nav-tab').forEach(function(b, i) {
          b.classList.toggle('active', (v === 'list') === (i === 0));
        });
        document.getElementById('mods-list-view').classList.toggle('active', v === 'list');
        document.getElementById('mods-form').classList.toggle('active', v === 'form');
      });
    }

    async function toggleModsPanel() {
      if (NEXUS.state.currentCategory !== 'Juegos') return;
      var acc = document.getElementById('mods-accordion');
      if (!acc.classList.contains('open')) {
        if (acc.classList.contains('mods-busy')) return;
        var inner = acc.querySelector('.mods-panel-inner');
        if (inner) inner.scrollTop = 0;
        modsSwitchTab('list');
        // espera la respuesta antes de abrir: si el fetch es rapido el panel
        // abre directo al estado final (sin skeleton ni compactacion);
        // si tarda >300ms abre con skeleton como feedback
        var openedByUs = false;
        var openNow = function() {
          if (openedByUs || acc.classList.contains('open')) return;
          openedByUs = true;
          acc._modsOpenT = Date.now();
          acc.classList.add('open');
        };
        var slowTimer = setTimeout(openNow, 300);
        acc.classList.add('mods-busy');
        try {
          var cached = NEXUS.state._modsCtx && NEXUS.state._modsCtx.cat === NEXUS.state.currentCategory
            && String(NEXUS.state._modsCtx.extId) === String(NEXUS.state.currentItemId) && NEXUS.state._modsCtx.loaded;
          if (cached) {
            nexusRenderMods();
            nexusRenderModsSearch();
            openNow();
            await nexusLoadMods(true);
          } else {
            await nexusLoadMods();
          }
        } finally {
          clearTimeout(slowTimer);
          acc.classList.remove('mods-busy');
          openNow();
        }
        return;
      }
      acc.classList.remove('open');
    }

    function modsSetLoading(on) {
      var sk = document.getElementById('mods-skel');
      if (sk) sk.style.display = on ? '' : 'none';
    }

    // anima la altura de .mods-panel-inner cuando cambia el contenido
    // (skeleton->lista, tabs, borrado) para evitar saltos de layout;
    // se omite durante la animación de apertura del grid y con panel cerrado
    function modsAnimateInner(mutate) {
      var inner = document.querySelector('.mods-panel-inner');
      var acc = document.getElementById('mods-accordion');
      if (!inner || !acc || !acc.classList.contains('open')
          || (acc._modsOpenT && Date.now() - acc._modsOpenT < 400)) { mutate(); return; }
      var h0 = inner.clientHeight;
      mutate();
      inner.style.height = 'auto';
      var h1 = inner.clientHeight;
      if (h1 === h0) { inner.style.height = ''; return; }
      inner.style.transition = 'height var(--t-base) var(--ease-out)';
      inner.style.height = h0 + 'px';
      void inner.offsetHeight;
      inner.style.height = h1 + 'px';
      var done = function(e) {
        if (e.propertyName !== 'height') return;
        inner.style.height = '';
        inner.style.transition = '';
        inner.removeEventListener('transitionend', done);
      };
      inner.addEventListener('transitionend', done);
    }

    function modsSetList(html) {
      modsAnimateInner(function() {
        modsSetLoading(false);
        var list = document.getElementById('mods-list');
        if (list) list.innerHTML = html;
      });
    }

    async function nexusLoadMods(silent) {
      var list = document.getElementById('mods-list');
      if (!silent) { modsSetLoading(true); list.innerHTML = ''; }
      try {
        await nexusEnsureProfile();
        var mediaId = await nexusModsMediaId();
        if (!mediaId) { modsSetList('<div class="mods-empty">' + t('err.itemnf') + '</div>'); return; }
        var sb = await nexusSb();
        var r = await sb.from('mods').select('id,name,source,url,version_juego,notes,created_at')
          .eq('media_item_id', mediaId).order('created_at', { ascending: true });
        if (r.error) throw new Error(r.error.message);
        NEXUS.state._modsList = r.data || [];
        nexusRenderMods();
        nexusRenderModsSearch();
        if (NEXUS.state._modsCtx) NEXUS.state._modsCtx.loaded = true;
        document.getElementById('mod-nombre').oninput = nexusValidarFormMods;
        document.getElementById('mod-url').oninput = nexusValidarFormMods;
        initCustomSelect('fuente-dropdown', nexusValidarFormMods);
      } catch (e) {
        modsSetList('<div class="mods-empty">' + t('err.prefix') + escaparHTML(e.message || '') + '</div>');
      }
    }

    function nexusRenderMods() {
      var count = document.getElementById('mods-count');
      count.textContent = NEXUS.state._modsList.length ? (NEXUS.state._modsList.length + (NEXUS.state._modsList.length === 1 ? t('mods.unit') : t('mods.unitp'))) : '';
      if (!NEXUS.state._modsList.length) { modsSetList('<div class="mods-empty">' + t('mods.empty') + '</div>'); return; }
      var groups = {}, order = [];
      NEXUS.state._modsList.forEach(function(m) {
        var v = (m.version_juego && String(m.version_juego).trim()) ? String(m.version_juego).trim() : t('mods.noversion');
        if (!groups[v]) { groups[v] = []; order.push(v); }
        groups[v].push(m);
      });
      var openV = NEXUS.state._modsOpenVersion; NEXUS.state._modsOpenVersion = null;
      modsSetList(order.map(function(v) {
        var rows = groups[v].map(function(m) {
          var src = MODS_SOURCE_LABEL[m.source] ? t(MODS_SOURCE_LABEL[m.source]) : m.source;
          var murl = nexusSafeHttpUrl(m.url);
          return '<div class="mod-row">'
            + '<div class="mod-row-main">'
            +   '<div class="mod-name">' + (murl
                  ? '<a href="' + escaparHTML(murl) + '" target="_blank" rel="noopener noreferrer" style="color:inherit;text-decoration:none;">' + escaparHTML(m.name) + '</a>'
                  : escaparHTML(m.name)) + '</div>'
            +   '<div class="mod-meta"><span class="mod-source">' + escaparHTML(src) + '</span><span class="mod-version">' + escaparHTML(v) + '</span></div>'
            +   (m.notes ? '<div class="mod-notes">' + escaparHTML(m.notes) + '</div>' : '')
            + '</div>'
            + '<div class="mod-actions">'
            +   (murl ? '<a class="mod-act" href="' + escaparHTML(murl) + '" target="_blank" rel="noopener noreferrer" title="' + t('btn.open') + '" aria-label="' + escaparHTML(t('btn.open')) + '"><svg class="ico ico-sm"><use href="#i-globe"/></svg></a>' : '')
            +   '<button class="mod-act del" data-act="nexusModBorrar" data-args="[&quot;' + m.id + '&quot;]" title="' + t('btn.del') + '" aria-label="' + escaparHTML(t('btn.del')) + '"><svg class="ico ico-sm"><use href="#i-trash"/></svg></button>'
            + '</div></div>';
        }).join('');
        var openAttr = (v === openV) ? ' open' : '';
        return '<details class="mods-group"' + openAttr + '><summary><svg class="ico ico-sm"><use href="#i-chevron-down"/></svg> ' + escaparHTML(v)
          + ' <span class="mods-group-tag">· ' + groups[v].length + '</span></summary>' + rows + '</details>';
      }).join(''));
    }

    function nexusRenderModsSearch() {
      var it = (NEXUS.state.itemsByCategory[NEXUS.state.currentCategory] || []).find(function(x) { return String(x.id) === String(NEXUS.state.currentItemId); });
      var title = it ? (it.titulo || '') : '';
      var q = encodeURIComponent(title);
      var appid = it ? String(it.id) : '';
      var links = [
        ['Nexus Mods', 'https://www.nexusmods.com/search/?gterm=' + q],
        ['Workshop', 'https://steamcommunity.com/workshop/browse/?appid=' + appid + '&searchtext=' + q],
        ['CurseForge', 'https://www.curseforge.com/search?searchText=' + q],
        ['Google', 'https://www.google.com/search?q=' + q + '+mod']
      ];
      document.getElementById('mods-search-row').innerHTML = links.map(function(l) {
        return '<a class="mods-search-btn" href="' + l[1] + '" target="_blank" rel="noopener noreferrer">'
          + svgIcon('i-search', 'ico-sm') + escaparHTML(l[0]) + '</a>';
      }).join('');
      nexusValidarFormMods();
    }

    function nexusValidarFormMods() {
      var nombre = document.getElementById('mod-nombre').value.trim();
      var url = document.getElementById('mod-url').value.trim();
      var btn = document.getElementById('btn-mods-save');
      if (!btn) return;
      var valid = nombre.length > 0 && url.length > 0;
      btn.disabled = !valid;
    }

    async function nexusModGuardar() {
      if (window._nexusModSaving) return;
      var nombre = document.getElementById('mod-nombre').value.trim();
      var fuente = document.getElementById('mod-fuente').value;
      var version = document.getElementById('mod-version').value.trim();
      var url = document.getElementById('mod-url').value.trim();
      var notas = document.getElementById('mod-notas').value.trim();
      nexusValidarFormMods();
      if (!nombre) { showToast && showToast(t('mods.noname'), 'error'); return; }
      window._nexusModSaving = true;
      try {
        await nexusEnsureProfile();
        var mediaId = await nexusModsMediaId();
        if (!mediaId) throw new Error(t('err.itemnf'));
        var sb = await nexusSb();
        var r = await sb.from('mods').insert({
          profile_id: NEXUS.state._nexusUser.id, media_item_id: mediaId,
          name: nombre, source: fuente,
          url: url || null, version_juego: version || null, notes: notas || null
        });
        if (r.error) throw new Error(r.error.message);
        ['mod-nombre', 'mod-url', 'mod-version', 'mod-notas'].forEach(function(id) { document.getElementById(id).value = ''; });
        modsSwitchTab('list');
        showToast && showToast(t('mods.saved'), 'success');
        NEXUS.state._modsOpenVersion = version || t('mods.noversion');
        await nexusLoadMods();
      } catch (e) {
        showToast && showToast(t('err.prefix') + (e.message || ''), 'error');
      } finally {
        window._nexusModSaving = false;
      }
    }

    async function nexusModBorrar(id) {
      try {
        var sb = await nexusSb();
        var r = await sb.from('mods').delete().eq('id', id);
        if (r.error) throw new Error(r.error.message);
        NEXUS.state._modsList = NEXUS.state._modsList.filter(function(m) { return m.id !== id; });
        nexusRenderMods();
      } catch (e) {
        showToast && showToast(t('err.prefix') + (e.message || ''), 'error');
      }
    }

    // ---- FUENTE privada de pareja (item_couple_fields, migración 29) ----
    // Dato único por item + par de libraries del link `pareja` aceptado.
    // RLS garantiza que solo los dos perfiles del par leen/escriben la fila;
    // la query siempre filtra por el par canónico (library_low < library_high).

    // contexto del vínculo pareja activo: {cat, extId, low, high, otherName}
    function nexusFuentePareja() {
      var myLib = NEXUS.state._nexusLibId;
      if (!myLib) return null;
      var links = NEXUS.state._vinculosLinks || [];
      for (var i = 0; i < links.length; i++) {
        var x = links[i];
        if (!x || x.status !== 'accepted' || x.link_type !== 'pareja' || !x.other_lib) continue;
        var other = x.other || {};
        var name = other.display_name || other.username || '';
        var pair = [myLib, x.other_lib].sort();
        return { low: pair[0], high: pair[1], otherName: name };
      }
      return null;
    }

    // allowlist (migración 30): la feature es solo para perfiles en
    // private_couple_access — pareja aceptada pero no autorizada = sin sección
    async function nexusFuenteAllowed() {
      if (NEXUS.state._fuenteAllowed !== null && NEXUS.state._fuenteAllowed !== undefined) {
        return NEXUS.state._fuenteAllowed;
      }
      try {
        await nexusEnsureProfile();
        var sb = await nexusSb();
        var r = await sb.from('private_couple_access').select('profile_id')
          .eq('profile_id', NEXUS.state._nexusUser.id).maybeSingle();
        NEXUS.state._fuenteAllowed = !!(r.data && !r.error);
      } catch (e) {
        NEXUS.state._fuenteAllowed = false;
      }
      return NEXUS.state._fuenteAllowed;
    }

    async function nexusFuenteMediaId(ctx) {
      if (ctx.mediaId) return ctx.mediaId;
      ctx.mediaId = await nexusMediaId(ctx.cat, ctx.extId);
      return ctx.mediaId;
    }

    // llamado desde abrirModal: muestra/oculta el acordeón y carga lo guardado
    async function nexusInitFuente(it) {
      var acc = document.getElementById('fuente-accordion');
      if (!acc) return;
      acc.style.display = 'none';
      acc.classList.remove('open');
      acc.setAttribute('aria-expanded', 'false');
      NEXUS.state._fuenteCtx = null;
      // limpiar restos del item anterior (candidatos/errores stale podrian
      // escribir source_url en el mediaId del item nuevo)
      var fc = document.getElementById('fuente-cands');
      if (fc) fc.innerHTML = '';
      var fe = document.getElementById('fuente-empty');
      if (fe) fe.textContent = t('fuente.empty');
      // la fuente privada de pareja es solo para Juegos
      if (NEXUS.state.currentCategory !== 'Juegos') return;
      var par = nexusFuentePareja();
      if (!par || !(await nexusFuenteAllowed())) return;
      var ctx = {
        cat: NEXUS.state.currentCategory,
        extId: NEXUS.state.currentItemId,
        low: par.low, high: par.high,
        otherName: par.otherName, mediaId: null, loaded: false
      };
      NEXUS.state._fuenteCtx = ctx;
      var badge = document.getElementById('fuente-badge');
      if (badge) badge.textContent = ctx.otherName ? t('fuente.badge') + ctx.otherName : t('fuente.badgeSolo');
      acc.style.display = '';
      nexusFuenteLoad();
    }

    function nexusFuenteCtxValido() {
      var ctx = NEXUS.state._fuenteCtx;
      return ctx && ctx.cat === NEXUS.state.currentCategory
        && String(ctx.extId) === String(NEXUS.state.currentItemId) ? ctx : null;
    }

    async function nexusFuenteLoad() {
      var ctx = nexusFuenteCtxValido();
      var saved = document.getElementById('fuente-saved');
      var empty = document.getElementById('fuente-empty');
      var count = document.getElementById('fuente-count');
      if (!ctx) return;
      try {
        await nexusEnsureProfile();
        var mediaId = await nexusFuenteMediaId(ctx);
        if (!mediaId) { ctx.loaded = true; return; }
        var sb = await nexusSb();
        var r = await sb.from('item_couple_fields')
          .select('value')
          .eq('media_item_id', mediaId)
          .eq('library_low', ctx.low)
          .eq('library_high', ctx.high)
          .eq('field', 'source_url')
          .maybeSingle();
        if (r.error) throw new Error(r.error.message);
        ctx.loaded = true;
        var v = (r.data && r.data.value) ? String(r.data.value).trim() : '';
        nexusFuentePintar(v);
      } catch (e) {
        if (empty) empty.textContent = t('err.prefix') + (e.message || '');
      }
    }

    function nexusFuentePintar(v) {
      var saved = document.getElementById('fuente-saved');
      var empty = document.getElementById('fuente-empty');
      var count = document.getElementById('fuente-count');
      var urlEl = document.getElementById('fuente-saved-url');
      var input = document.getElementById('fuente-url');
      if (!saved) return;
      if (v) {
        saved.style.display = 'flex';
        if (empty) empty.style.display = 'none';
        if (count) count.textContent = '1';
        if (urlEl) {
          var safeUrl = nexusSafeHttpUrl(v);
          if (safeUrl) { urlEl.href = safeUrl; urlEl.removeAttribute('aria-disabled'); }
          else { urlEl.removeAttribute('href'); }
          urlEl.textContent = v.replace(/^https?:\/\//, '');
        }
        if (input && !input.value.trim()) input.value = v;
      } else {
        saved.style.display = 'none';
        if (empty) empty.style.display = '';
        if (count) count.textContent = '';
        if (input) input.value = '';
      }
    }

    async function toggleFuentePanel() {
      var acc = document.getElementById('fuente-accordion');
      var ctx = nexusFuenteCtxValido();
      if (!acc || !ctx) return;
      var open = !acc.classList.contains('open');
      acc.classList.toggle('open', open);
      var btn = document.getElementById('btn-fuente');
      if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open && !ctx.loaded) nexusFuenteLoad();
    }

    async function fuenteGuardar() {
      var ctx = nexusFuenteCtxValido();
      var input = document.getElementById('fuente-url');
      if (!ctx || !input) return;
      var v = (input.value || '').trim();
      if (!v) { showToast && showToast(t('fuente.needurl'), 'error'); return; }
      try {
        await nexusEnsureProfile();
        var mediaId = await nexusFuenteMediaId(ctx);
        if (!mediaId) throw new Error(t('err.itemnf'));
        var sb = await nexusSb();
        var r = await sb.from('item_couple_fields').upsert({
          media_item_id: mediaId, library_low: ctx.low, library_high: ctx.high,
          field: 'source_url', value: v, updated_by: NEXUS.state._nexusUser.id
        }, { onConflict: 'media_item_id,library_low,library_high,field' });
        if (r.error) throw new Error(r.error.message);
        nexusFuentePintar(v);
        showToast && showToast(t('toast.actualizada'), 'success');
      } catch (e) {
        showToast && showToast(t('err.prefix') + (e.message || ''), 'error');
      }
    }

    async function fuenteQuitar() {
      var ctx = nexusFuenteCtxValido();
      if (!ctx) return;
      try {
        var mediaId = await nexusFuenteMediaId(ctx);
        if (!mediaId) return;
        var sb = await nexusSb();
        var r = await sb.from('item_couple_fields').delete()
          .eq('media_item_id', mediaId)
          .eq('library_low', ctx.low)
          .eq('library_high', ctx.high)
          .eq('field', 'source_url');
        if (r.error) throw new Error(r.error.message);
        nexusFuentePintar('');
        showToast && showToast(t('toast.actualizada'), 'success');
      } catch (e) {
        showToast && showToast(t('err.prefix') + (e.message || ''), 'error');
      }
    }

    // título del item actual para las búsquedas externas
    function nexusFuenteTitulo() {
      var it = (NEXUS.state.itemsByCategory[NEXUS.state.currentCategory] || [])
        .find(function(x) { return String(x.id) === String(NEXUS.state.currentItemId); });
      return it ? String(it.titulo || it.title || '') : '';
    }

    // quita tags HTML y decodifica entidades del título devuelto por WP
    function nexusFuenteLimpia(s) {
      var d = document.createElement('div');
      d.innerHTML = String(s || '');
      return (d.textContent || '').trim();
    }

    function nexusFuenteCandsHtml(items, srcName, opts) {
      var box = document.getElementById('fuente-cands');
      if (!box) return;
      // opts.noSave: el click no hace upsert en item_couple_fields — lo usa
      // AnkerGames, donde "elegir" solo abre la ficha para verificacion manual
      var _noSave = !!(opts && opts.noSave);
      if (!items.length) {
        box.innerHTML = '<div class="fuente-cand-empty">' + escaparHTML(t('fuente.nores')) + '</div>';
        return;
      }
      box.innerHTML = items.map(function(c) {
        return '<div class="fuente-cand" data-url="' + escaparHTML(c.url) + '">'
          + '<div class="t"><b>' + escaparHTML(c.title) + '</b>'
          + '<span>' + escaparHTML(srcName) + (c.date ? ' · ' + escaparHTML(c.date) : '') + '</span></div>'
          + '<span class="pick">' + escaparHTML(t('fuente.pick')) + '</span></div>';
      }).join('');
      box.querySelectorAll('.fuente-cand').forEach(function(el) {
        el.addEventListener('click', async function() {
          var url = el.getAttribute('data-url');
          var input = document.getElementById('fuente-url');
          if (input) input.value = url;
          box.innerHTML = '';
          // elegir = guardar directo (un clic menos)
          if (input && !_noSave) {
            var v = input.value.trim();
            var ctx = nexusFuenteCtxValido();
            if (v && ctx) {
              try {
                await nexusEnsureProfile();
                var mediaId = await nexusFuenteMediaId(ctx);
                var sb = await nexusSb();
                var r = await sb.from('item_couple_fields').upsert({
                  media_item_id: mediaId, library_low: ctx.low, library_high: ctx.high,
                  field: 'source_url', value: v, updated_by: NEXUS.state._nexusUser.id
                }, { onConflict: 'media_item_id,library_low,library_high,field' });
                if (r.error) throw new Error(r.error.message);
                nexusFuentePintar(v);
                showToast && showToast(t('toast.actualizada'), 'success');
              } catch (e) {
                showToast && showToast(t('err.prefix') + (e.message || ''), 'error');
              }
            }
          }
        });
      });
    }

    function nexusFuenteCandsLoading(srcName) {
      var box = document.getElementById('fuente-cands');
      if (box) box.innerHTML = '<div class="fuente-cand-empty">' + escaparHTML(t('fuente.busy')) + ' ' + escaparHTML(srcName) + '…</div>';
    }

    async function fuenteBuscar(src) {
      var ctx = nexusFuenteCtxValido();
      if (!ctx) return;
      var title = nexusFuenteTitulo();
      if (!title) { showToast && showToast(t('err.itemnf'), 'error'); return; }
      var q = encodeURIComponent(title);

      // SteamRip: anti-bot total — solo deep-link a su búsqueda (copia manual)
      if (src === 'steamrip') {
        window.open('https://steamrip.com/?s=' + q, '_blank', 'noopener,noreferrer');
        return;
      }
      // AnkerGames: sin CORS ni REST — slug predecible /game/{slug}; un solo
      // candidato "verificar" que abre la ficha directa en pestaña nueva.
      if (src === 'ankergames') {
        var slug = title.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
          .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
        var box = document.getElementById('fuente-cands');
        if (box) {
          nexusFuenteCandsHtml([{
            title: title + ' — AnkerGames',
            url: 'https://ankergames.net/game/' + slug,
            date: t('fuente.verify')
          }], 'AnkerGames', { noSave: true });
          // para este candidato "elegir" abre la web en vez de guardar slug
          box.querySelectorAll('.fuente-cand').forEach(function(el) {
            el.addEventListener('click', function() {
              window.open(el.getAttribute('data-url'), '_blank', 'noopener,noreferrer');
            });
          });
        }
        return;
      }

      // SkidrowCodex / FitGirl: WordPress REST público, CORS abierto
      var endpoints = {
        skidrow: 'https://www.skidrowcodex.net/wp-json/wp/v2/posts?search=' + q + '&per_page=5&_fields=link,title,date',
        fitgirl: 'https://fitgirl-repacks.site/wp-json/wp/v2/posts?search=' + q + '&per_page=5&_fields=link,title,date'
      };
      var srcName = src === 'skidrow' ? 'SkidrowCodex' : 'FitGirl';
      nexusFuenteCandsLoading(srcName);
      try {
        var resp = await fetch(endpoints[src], { headers: { 'Accept': 'application/json' } });
        if (!resp.ok) throw new Error('HTTP ' + resp.status);
        var posts = await resp.json();
        var items = (posts || []).map(function(p) {
          var tt = p.title && p.title.rendered ? nexusFuenteLimpia(p.title.rendered) : '';
          return {
            title: tt || srcName,
            url: p.link,
            date: p.date ? String(p.date).slice(0, 10) : ''
          };
        });
        nexusFuenteCandsHtml(items, srcName);
      } catch (e) {
        var box = document.getElementById('fuente-cands');
        if (box) box.innerHTML = '<div class="fuente-cand-empty">' + escaparHTML(t('fuente.errsrc')) + '</div>';
      }
    }

    function resetearDesplegablesModal() {
      var detAcc = document.getElementById('m-details-accordion');
      if (detAcc) detAcc.open = false;
      document.querySelectorAll('#tracking-personas .player-accordion').forEach(function(a) {
        a.classList.remove('active');
      });
    }

    function cerrarModal() {
      detenerTrailer();
      detenerUpdates();
      detenerEditions();
      detenerResenas();
      document.querySelectorAll('.modal-content').forEach(function(el) { el.scrollTop = 0; });
      resetearDesplegablesModal();
      // estado interno por elemento: las personas del item quedan cerradas
      // al cerrar el modal — el proximo item abre sin residuo
      var tw = document.getElementById('tracking-personas');
      if (tw) {
        tw._paItemId = null;
        tw.querySelectorAll('.persona-tab.active').forEach(function(b) { b.classList.remove('active'); });
        tw.querySelectorAll('.player-accordion.active').forEach(function(a) { a.classList.remove('active'); });
      }
      var modal = document.getElementById('modal');
      modal.style.opacity = '0';
      setTimeout(function() {
        if (modal.style.opacity === '0') modal.style.display = 'none';
      }, 220);
    }

    function togglePlayerAccordion(k) {
      var el = document.getElementById('acc-' + k);
      if (!el) return;
      var open = el.classList.contains('active');
      document.querySelectorAll('#tracking-personas .player-accordion').forEach(function(a) {
        a.classList.remove('active');
      });
      if (!open) el.classList.add('active');
    }

    function actualizarResumenJugador(k, est, pts, wish, nota) {
      var stEl = document.getElementById('sum-status-' + k);
      stEl.innerText = (!est || est === 'No jugado') ? t('grid.pend') : metaTr(est);
      stEl.className = 'status-chip ' + (est === 'Completado' ? 'status-done' : (est === 'En proceso' ? 'status-playing' : 'status-none'));

      var ptsEl = document.getElementById('sum-stars-' + k);
      ptsEl.innerHTML = pts > 0 ? `${svgIcon('i-star', 'ico-sm ico-gold')} ${pts}/10` : t('pa.sinnota');
      ptsEl.classList.toggle('no-stars', !(pts > 0));

      document.getElementById('sum-wish-' + k).style.display = wish ? 'inline-flex' : 'none';
      document.getElementById('sum-note-' + k).style.display = String(nota || '').trim() ? 'inline-flex' : 'none';

      var wBtn = document.getElementById('btn-wish-' + k);
      wBtn.classList.toggle('active', wish);
      wBtn.innerHTML = wish ?
        `${svgIcon('i-heart-fill', 'ico-sm ico-wish')} ${t('pa.deseado')}` :
        `${svgIcon('i-heart', 'ico-sm')} ${t('pa.wish')}`;
    }

    function nexusStarPick(containerId, persona, idx) {
      // clicar la misma estrella limpia la valoracion (patron allowClear de Mantine/W3C)
      var it = (NEXUS.state.itemsByCategory[NEXUS.state.currentCategory] || []).find(x => String(x.id) === String(NEXUS.state.currentItemId));
      var cur = it ? (Number(it['estrellas' + persona]) || 0) : 0;
      var v = (idx === cur) ? 0 : idx;
      renderEstrellas(containerId, v, persona);
      guardarTracking(persona, v);
    }

    // teclado en estrellas: Enter/Espacio sobre .star[role=button]
    function nexusStarKey(containerId, persona, idx, e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      nexusStarPick(containerId, persona, idx);
    }

    function limpiarEstrellasRating(containerId, persona) {
      renderEstrellas(containerId, 0, persona);
      guardarTracking(persona, 0);
    }

    function renderEstrellas(containerId, valor, persona) {
      var c = document.getElementById(containerId);
      c.innerHTML = '';
      var val = document.createElement('span');
      val.className = 'stars-value';
      val.textContent = valor > 0 ? valor + '/10' : '–';
      c.appendChild(val);
      for (var i = 1; i <= 10; i++) {
        var s = document.createElement('span');
        s.className = 'star ' + (i <= valor ? 'active' : '') + (i === 6 ? ' star-gap' : '');
        s.innerHTML = '&#9733;';
        s.dataset.act = 'nexusStarPick';
        s.dataset.args = JSON.stringify([containerId, persona, i]);
        s.setAttribute('role', 'button');
        s.tabIndex = 0;
        s.setAttribute('aria-label', i + '/10');
        s.dataset.keydown = 'nexusStarKey';
        c.appendChild(s);
      }
      if (valor > 0) {
        var clr = document.createElement('button');
        clr.type = 'button';
        clr.className = 'star-clear';
        clr.title = t('tip.limpiar');
        clr.setAttribute('aria-label', t('tip.limpiar'));
        clr.innerHTML = svgIcon('i-x', 'ico-sm');
        clr.dataset.act = 'limpiarEstrellasRating';
        clr.dataset.args = JSON.stringify([containerId, persona]);
        c.appendChild(clr);
      }
      // preview dorado al pasar el raton (se liga una sola vez: innerHTML no borra el listener del contenedor)
      if (!c._hvBound) {
        c._hvBound = true;
        c.addEventListener('mouseover', function(e) {
          var st = e.target && e.target.closest ? e.target.closest('.star') : null;
          if (!st || !c.contains(st)) return;
          var idx = Array.prototype.indexOf.call(c.querySelectorAll('.star'), st) + 1;
          c.querySelectorAll('.star').forEach(function(s, i) { s.classList.toggle('hv', i < idx); });
        });
        c.addEventListener('mouseleave', function() {
          c.querySelectorAll('.star.hv').forEach(function(s) { s.classList.remove('hv'); });
        });
      }
    }

    function extraerNumeroCapitulo(progStr) {
      const m = String(progStr || '').match(/(\d+)/);
      return m ? parseInt(m[1], 10) : 0;
    }

    function obtenerTotalCapitulosItem(it) {
      if (it.capitulosTotales && Number(it.capitulosTotales) > 0) return Number(it.capitulosTotales);
      const mCaps = String(it.extension || '').match(/(\d+)\s*caps/i);
      if (mCaps) return parseInt(mCaps[1], 10);
      return 0;
    }

    function calcularPorcentajeLectura(actual, total) {
      if (!total || total <= 0 || !actual || actual <= 0) return 0;
      return Math.min(100, Math.round((actual / total) * 100));
    }

    function generarBarraLecturaCard(it) {
      if (NEXUS.state.currentCategory !== 'Libros' && NEXUS.state.currentCategory !== 'Mangas') return '';
      const total = obtenerTotalCapitulosItem(it);
      const pers = nexusItemPersonas(it);
      let html = '';
      pers.forEach(function(p) {
        const vis = it['visible' + p.suffix] !== false;
        const act = extraerNumeroCapitulo(it['progreso' + p.suffix]);
        if (!vis || (!act && it['estado' + p.suffix] !== 'En proceso')) return;
        const pct = calcularPorcentajeLectura(act, total);
        const txt = (total > 0 ? `Cap. ${act}/${total} (${pct}%)` : `Cap. ${act}`);
        html += `<div class="card-reading-labels"><span style="display:inline-flex;align-items:center;gap:5px;">${nexusPersonaDot(p, 13)} ${txt}</span></div>` +
                (total > 0 ? `<div class="reading-progress-track"><div class="reading-progress-fill" style="transform:scaleX(${pct / 100})"></div></div>` : '');
      });
      return html ? '<div class="card-reading-bar">' + html + '</div>' : '';
    }

    function inicializarCapitulosModal(k, it, progStr) {
      const actual = extraerNumeroCapitulo(progStr);
      const total = obtenerTotalCapitulosItem(it);
      const curEl = document.getElementById('chap-cur-' + k);
      const totEl = document.getElementById('chap-tot-' + k);
      const hintEl = document.getElementById('chap-hint-' + k);

      curEl.value = actual > 0 ? actual : '';
      totEl.value = total > 0 ? total : '';

      if (NEXUS.state.currentCategory === 'Mangas') {
        totEl.disabled = true;
        totEl.placeholder = t('chap.auto');
        hintEl.innerText = t('chap.autoapi');
      } else {
        totEl.disabled = false;
        totEl.placeholder = t('chap.unknown');
        hintEl.innerText = t('chap.manual');
      }
      refrescarPorcentajeUI(k, actual, total);
    }

    function refrescarPorcentajeUI(k, actual, total) {
      const pct = calcularPorcentajeLectura(actual, total);
      document.getElementById('chap-pct-' + k).innerText = pct + '%';
      document.getElementById('chap-bar-' + k).style.transform = 'scaleX(' + (pct / 100) + ')';
    }

    function actualizarCapitulosUI(persona) {
      const k = persona.toLowerCase();
      const actual = Math.max(0, parseInt(document.getElementById('chap-cur-' + k).value, 10) || 0);
      const total = Math.max(0, parseInt(document.getElementById('chap-tot-' + k).value, 10) || 0);
      refrescarPorcentajeUI(k, actual, total);

      // solo reescribe progreso si tiene formato "Cap. N" o esta vacio —
      // un formato libre ("Vol. 2", "25%") se respeta para no corromperlo
      var progEl = document.getElementById('prog-' + k);
      var progCur = (progEl.value || '').trim();
      progEl.value = (!progCur || /^cap\.?\s*\d*$/i.test(progCur))
        ? (actual > 0 ? `Cap. ${actual}` : '')
        : progCur;
      if (actual > 0 && (!document.getElementById('select-estado-' + k).value || document.getElementById('select-estado-' + k).value === 'No jugado')) {
        var _se = document.getElementById('select-estado-' + k);
        _se.value = (total > 0 && actual >= total) ? 'Completado' : 'En proceso';
        var _sew = _se.closest('.custom-select');
        if (_sew) nexusCSSyncSelect(_sew);
      }
      guardarTracking(persona);
    }

    function guardarTotalCapsDesdeModal(persona) {
      if (NEXUS.state.currentCategory === 'Mangas') return;
      const k = persona.toLowerCase();
      const total = Math.max(0, parseInt(document.getElementById('chap-tot-' + k).value, 10) || 0);
      // sincroniza el total con TODAS las demás secciones de persona del modal
      document.querySelectorAll('#tracking-personas [id^="chap-tot-"]').forEach(function(el) {
        if (el.id !== 'chap-tot-' + k) el.value = total > 0 ? total : '';
      });

      const actK = Math.max(0, parseInt(document.getElementById('chap-cur-' + k).value, 10) || 0);
      document.querySelectorAll('#tracking-personas .player-accordion').forEach(function(acc) {
        var kk = acc.id.replace('acc-', '');
        var act = Math.max(0, parseInt((document.getElementById('chap-cur-' + kk) || {}).value, 10) || 0);
        refrescarPorcentajeUI(kk, act, total);
      });

      const it = (NEXUS.state.itemsByCategory[NEXUS.state.currentCategory] || []).find(x => String(x.id) === String(NEXUS.state.currentItemId));
      if (it) {
        it.capitulosTotales = total;
        try { nexusLsSet(nexusMediaKey(NEXUS.state.currentCategory), JSON.stringify(NEXUS.state.itemsByCategory[NEXUS.state.currentCategory])); } catch (e) {}
        filtrarItems();
      }
      nexusApi.guardarTotalCapitulos(NEXUS.state.currentCategory, NEXUS.state.currentItemId, total).catch(function(){ showToast(t('toast.savefail'), 'error'); });
    }

    function guardarTracking(persona, estrellasOverride) {
      var a = nexusNormalizeArgs(arguments, [
        {name: 'persona', type: 'string'},
        {name: 'estrellasOverride', type: 'number', default: undefined}
      ]);
      var it = (NEXUS.state.itemsByCategory[NEXUS.state.currentCategory] || []).find(x => String(x.id) === String(NEXUS.state.currentItemId));
      if (!it) return;
      var k = a.persona.toLowerCase();
      var est = document.getElementById('select-estado-' + k).value || 'No jugado';
      var prog = document.getElementById('prog-' + k).value;
      var pts = a.estrellasOverride !== undefined ? a.estrellasOverride : (it['estrellas' + k] || 0);

      it['estado' + k] = est;
      it['estrellas' + k] = pts;
      it['progreso' + k] = prog;

      actualizarResumenJugador(k, est, pts, Boolean(it['deseado' + k]), it['nota' + k]);
      try { nexusLsSet(nexusMediaKey(NEXUS.state.currentCategory), JSON.stringify(NEXUS.state.itemsByCategory[NEXUS.state.currentCategory])); } catch (e) {}
      filtrarItems();

      if (navigator.onLine) {
        nexusApi.guardarProgresoItem(NEXUS.state.currentCategory, NEXUS.state.currentItemId, a.persona, est, pts, prog)
          .catch(function(){ showToast(t('toast.savefail'), 'error'); });
      } else {
        nexusQueueOfflineWrite('guardarProgresoItem', NEXUS.state.currentCategory, NEXUS.state.currentItemId, a.persona, {estado: est, estrellas: pts, progreso: prog});
        showToast(t('toast.queued'), 'info');
      }
    }

    // hint de tiempo estimado (IGDB) bajo el input de horas — estimacion
    // de catálogo + comparativa con las horas declaradas por el usuario
    function nexusUpdateTtbHint(k, it) {
      var el = document.getElementById('ttb-hint-' + k);
      if (!el) return;
      var m = Number(it && it.ttbMain) || 0;
      var c = Number(it && it.ttbCompletionist) || 0;
      if (!m && !c) { el.textContent = ''; return; }
      var inp = document.getElementById('horas-' + k);
      var h = inp ? parseFloat(inp.value) : NaN;
      // dos micro-niveles: estimacion IGDB (muted) + progreso propio (accent)
      var html = '<span class="ttb-est">' + escaparHTML(tf('pa.ttb', { m: m || '—', c: c || '—' })) + '</span>';
      if (h > 0 && m) {
        html += '<span class="ttb-mine">' + escaparHTML(tf('pa.ttbmine', {
          h: Math.round(h * 10) / 10, p: Math.round(h / m * 100)
        })) + '</span>';
      }
      el.innerHTML = html;
    }

    function guardarHoras(persona) {
      var it = (NEXUS.state.itemsByCategory[NEXUS.state.currentCategory] || []).find(x => String(x.id) === String(NEXUS.state.currentItemId));
      if (!it) return;
      var k = persona.toLowerCase();
      var inp = document.getElementById('horas-' + k);
      if (!inp) return;
      var raw = inp.value.trim();
      var v = raw === '' ? null : Math.round(Number(raw) * 10) / 10;
      if (v !== null && (isNaN(v) || v < 0)) { showToast && showToast(t('err.prefix') + t('pa.horas'), 'error'); return; }
      if (v !== null && v > 9999) v = 9999;
      inp.value = v === null ? '' : v;
      it['horas' + k] = v;
      nexusUpdateTtbHint(k, it);
      try { nexusLsSet(nexusMediaKey(NEXUS.state.currentCategory), JSON.stringify(NEXUS.state.itemsByCategory[NEXUS.state.currentCategory])); } catch (e) {}
      if (NEXUS.state.currentCategory === 'Estadisticas') renderizarEstadisticas();

      if (navigator.onLine) {
        nexusApi.guardarHorasItem(NEXUS.state.currentCategory, NEXUS.state.currentItemId, persona, v)
          .catch(function(){ showToast(t('toast.savefail'), 'error'); });
      } else {
        nexusQueueOfflineWrite('guardarHorasItem', NEXUS.state.currentCategory, NEXUS.state.currentItemId, persona, {horas: v});
        showToast(t('toast.queued'), 'info');
      }
    }

    function toggleDeseado(persona) {
      var it = (NEXUS.state.itemsByCategory[NEXUS.state.currentCategory] || []).find(x => String(x.id) === String(NEXUS.state.currentItemId));
      if (!it) return;
      var k = persona.toLowerCase();
      var nuevo = !Boolean(it['deseado' + k]);
      it['deseado' + k] = nuevo;

      actualizarResumenJugador(k, it['estado' + k] || 'No jugado', it['estrellas' + k] || 0, nuevo, it['nota' + k]);
      try { nexusLsSet(nexusMediaKey(NEXUS.state.currentCategory), JSON.stringify(NEXUS.state.itemsByCategory[NEXUS.state.currentCategory])); } catch (e) {}
      filtrarItems();

      if (navigator.onLine) {
        nexusApi.guardarDeseadoItem(NEXUS.state.currentCategory, NEXUS.state.currentItemId, persona, nuevo)
          .catch(function(){ showToast(t('toast.savefail'), 'error'); });
      } else {
        nexusQueueOfflineWrite('guardarDeseadoItem', NEXUS.state.currentCategory, NEXUS.state.currentItemId, persona, {deseado: nuevo});
        showToast(t('toast.queued'), 'info');
      }
    }

    function guardarNotaJugador(persona, valor) {
      var it = (NEXUS.state.itemsByCategory[NEXUS.state.currentCategory] || []).find(x => String(x.id) === String(NEXUS.state.currentItemId));
      if (!it) return;
      var k = persona.toLowerCase();
      it['nota' + k] = valor;
      actualizarResumenJugador(k, it['estado' + k] || 'No jugado', it['estrellas' + k] || 0, Boolean(it['deseado' + k]), valor);
      try { nexusLsSet(nexusMediaKey(NEXUS.state.currentCategory), JSON.stringify(NEXUS.state.itemsByCategory[NEXUS.state.currentCategory])); } catch (e) {}

      if (navigator.onLine) {
        nexusApi.guardarNotaItem(NEXUS.state.currentCategory, NEXUS.state.currentItemId, persona, valor)
          .catch(function(){ showToast(t('toast.savefail'), 'error'); });
      } else {
        nexusQueueOfflineWrite('guardarNotaItem', NEXUS.state.currentCategory, NEXUS.state.currentItemId, persona, {nota: valor});
        showToast(t('toast.queued'), 'info');
      }
    }

    function repararItemActual() {
      var btn = document.getElementById('btn-repair');
      btn.disabled = true; btn.innerText = t('toast.actualizando');
      nexusApi.repararItemIndividual(NEXUS.state.currentCategory, NEXUS.state.currentItemId).then(function(res) {
        btn.disabled = false; btn.innerHTML = `${svgIcon('i-wrench', 'ico-sm')} ${t('toast.repair')}`;
        if (res.success && res.data) {
          var lista = NEXUS.state.itemsByCategory[NEXUS.state.currentCategory];
          var idx = lista.findIndex(x => String(x.id) === String(NEXUS.state.currentItemId));
          if (idx !== -1) lista[idx] = res.data;
          try { nexusLsSet(nexusMediaKey(NEXUS.state.currentCategory), JSON.stringify(lista)); } catch (e) {}
          abrirModal(res.data.id);
          filtrarItems();
          showToast(t('toast.actualizada'), 'success');
        } else showToast(res.msg || t('toast.errupd'), 'error');
      }).catch(function(err) {
        btn.disabled = false; btn.innerHTML = `${svgIcon('i-wrench', 'ico-sm')} ${t('toast.repair')}`;
        showToast(t('err.prefix') + err.message, 'error');
      });
    }

    // Abre el modal de alta manual en modo edición para el item actual
    // (solo visible en coleccionables provider='manual' — ver btn-edit-manual)
    function abrirEdicionCollectibleManual() {
      var it = (NEXUS.state.itemsByCategory[NEXUS.state.currentCategory] || []).find(x => String(x.id) === String(NEXUS.state.currentItemId));
      if (!it || it.provider !== 'manual') return;
      cerrarModal();
      if (typeof window.abrirModalCollectibleManual === 'function') {
        window.abrirModalCollectibleManual(it);
      }
    }

    // ---- Confirm modal genérico (reemplaza confirm() nativo) ----
    function nexusConfirm(opts) {
      opts = opts || {};
      return new Promise(function(resolve) {
        if (NEXUS.state._confirmResolve) { var prev = NEXUS.state._confirmResolve; NEXUS.state._confirmResolve = null; prev(false); }
        var m = document.getElementById('modal-confirm');
        if (!m) { resolve(!!opts.defaultYes); return; }
        NEXUS.state._confirmResolve = resolve;
        document.getElementById('confirm-title').textContent = opts.title || '';
        document.getElementById('confirm-msg').textContent = opts.message || '';
        var yes = document.getElementById('confirm-yes');
        yes.textContent = opts.confirmText || t('confirm.yes');
        yes.className = 'pf-btn bk-btn ' + (opts.danger ? 'pf-btn-danger' : 'pf-btn-save');
        var no = m.querySelector('#modal-confirm .pf-btn-ghost');
        if (no) no.textContent = opts.cancelText || t('confirm.cancel');
        nexusOverlayOpen('modal-confirm');
      });
    }
    function confirmAccept() {
      var cb = NEXUS.state._confirmResolve; NEXUS.state._confirmResolve = null;
      cerrarConfirmModal();
      if (cb) cb(true);
    }
    function cerrarConfirmModal() {
      var m = document.getElementById('modal-confirm');
      if (m) { m.style.opacity = '0'; setTimeout(function() { if (m.style.opacity === '0') m.style.display = 'none'; }, 220); }
      if (NEXUS.state._confirmResolve) { var cb = NEXUS.state._confirmResolve; NEXUS.state._confirmResolve = null; cb(false); }
    }

    async function eliminarItemActual() {
      var it = (NEXUS.state.itemsByCategory[NEXUS.state.currentCategory] || []).find(x => String(x.id) === String(NEXUS.state.currentItemId));
      var ok = await nexusConfirm({
        title: t('confirm.title'),
        message: t('confirm.msg').replace('{title}', it ? it.titulo : ''),
        confirmText: t('confirm.move'),
        danger: true
      });
      if (!ok) return;
      nexusApi.eliminarItem(NEXUS.state.currentCategory, NEXUS.state.currentItemId).then(function(res) {
        if (res.success) {
          showToast(t('toast.movido'), 'warning');
          cerrarModal();
          forzarSincronizacion();
        } else {
          showToast(res.msg || t('toast.noelim'), 'error');
        }
      }).catch(function(err) {
        showToast(t('err.prefix') + err.message, 'error');
      });
    }

    function cambiarPerfilStats(prof) {
      NEXUS.state.currentStatsProfile = prof;
      document.querySelectorAll('.stats-prof-btn').forEach(b => {
        b.classList.toggle('active', b.getAttribute('data-prof') === prof);
      });
      renderizarEstadisticas();
    }

    function cambiarCategoriaStats(cat) {
      NEXUS.state.currentStatsCategory = cat;
      document.querySelectorAll('.stats-cat-btn').forEach(b => {
        b.classList.toggle('active', b.getAttribute('data-statcat') === cat);
      });
      renderizarEstadisticas();
    }

    // botones de perfil de stats — uno por persona registrada + "Todos"
    function nexusRenderStatsProfButtons() {
      var wrap = document.getElementById('stats-prof-buttons');
      if (!wrap) return;
      var h = '<button class="stats-prof-btn' + (NEXUS.state.currentStatsProfile === 'ambos' ? ' active' : '') +
        '" data-prof="ambos" data-act="cambiarPerfilStats" data-args="[&quot;ambos&quot;]">' +
        svgIcon('i-users', 'ico-sm') + ' ' + t('st.todos') + '</button>';
      (NEXUS.state._personas || []).forEach(function(p) {
        h += '<button class="stats-prof-btn' + (NEXUS.state.currentStatsProfile === p.key ? ' active' : '') +
          '" style="--pc:' + (p.color || 'var(--accent)') + '" data-prof="' + p.key + '" data-act="cambiarPerfilStats" data-args="[&quot;' + p.key + '&quot;]">' +
          nexusProfIcon(p) + ' <span class="stat-prof-name">' + vinculosEsc(nexusPersonaDisplay(p.label || p.key)) + '</span></button>';
      });
      wrap.innerHTML = h;
    }

    async function nexusRenderProfileHeader() {
      var card = document.getElementById('stats-profile-card');
      if (!card) return;
      try {
        await nexusEnsureProfile();
        var p = NEXUS.state._nexusProfile || {};
        var nombre = p.display_name || t('vinc.user');
        var user = NEXUS.state._nexusUser || {};
        // chips rápidos: items totales + vínculos activos
        var totItems = 0;
        nexusCatIds().forEach(function(c) { totItems += (NEXUS.state.itemsByCategory[c] || []).length; });
        var nVinc = Math.max(0, (NEXUS.state._personas || []).length - 1);
        card.innerHTML =
          '<div class="stats-profile-avatar">' + escaparHTML(nombre[0] || 'U') + '</div>' +
          '<div class="stats-profile-info">' +
            '<div class="stats-profile-name">' + escaparHTML(nombre) + '</div>' +
            '<div class="stats-profile-user">' + (p.username ? '@' + escaparHTML(p.username) : '') + '</div>' +
            (user.email ? '<div class="stats-profile-email">' + escaparHTML(user.email) + '</div>' : '') +
            '<div class="yo-id-chips">' +
              '<span class="yo-chip">' + svgIcon('i-book', 'ico-sm') + ' ' + totItems + '</span>' +
              (nVinc > 0 ? '<span class="yo-chip">' + svgIcon('i-users', 'ico-sm') + ' ' + nVinc + '</span>' : '') +
            '</div>' +
          '</div>' +
          '<div class="stats-profile-actions">' +
            '<button class="btn" data-act="abrirPerfilModal" data-self>' + t('st.edit') + '</button>' +
            '<button class="btn" data-act="abrirAjustesModal" data-self title="' + escaparHTML(t('aj.title')) + '">' + svgIcon('i-settings', 'ico-sm') + '</button>' +
          '</div>';
      } catch (e) { card.innerHTML = ''; }
    }

    // ---- Retos anuales ----
    function nexusChallengeCats() { return nexusCatIds(); }
    // funcion, no constante: la PWA puede quedar abierta dias y cruzar el ano nuevo
    function chYear() { return new Date().getFullYear(); }

    async function nexusChallengesCounts() {
      // cache 60s + dedupe de llamadas en vuelo: renderizarEstadisticas puede
      // dispararse ~5 veces al entrar (precarga de categorias) y esto hacia
      // 2+N queries a Supabase en cada render
      var c = NEXUS.state._chCounts;
      if (c && c.val !== undefined && (Date.now() - c.ts) < 60000) return c.val;
      if (c && c.p) return c.p;
      var p = nexusChallengesCountsFetch();
      NEXUS.state._chCounts = { ts: Date.now(), p: p };
      try {
        var v = await p;
        NEXUS.state._chCounts = { ts: Date.now(), val: v };
        return v;
      } catch (e) {
        NEXUS.state._chCounts = null;
        throw e;
      }
    }

    async function nexusChallengesCountsFetch() {
      // completados en el año en curso, por categoria (tracking propio)
      // + _horas: suma de playtime_hours de los Juegos completados este año
      var sb = await nexusSb();
      var yearStart = new Date(chYear(), 0, 1).toISOString(); // medianoche local, no UTC
      var r = await sb.from('user_media_tracking')
        .select('media_item_id, playtime_hours')
        .eq('profile_id', NEXUS.state._nexusUser.id)
        .eq('status', 'completed')
        .gte('completed_at', yearStart);
      if (r.error || !r.data || !r.data.length) return {};
      var ids = [...new Set(r.data.map(function(x) { return x.media_item_id; }))];
      var catById = {};
      // por lotes de 200 por si la biblioteca crece
      for (var i = 0; i < ids.length; i += 200) {
        var m = await sb.from('media_items').select('id,category').in('id', ids.slice(i, i + 200));
        (m.data || []).forEach(function(x) { catById[x.id] = x.category; });
      }
      var counts = {}, seen = {};
      r.data.forEach(function(x) {
        if (seen[x.media_item_id]) return;
        seen[x.media_item_id] = 1;
        var cat = catById[x.media_item_id];
        if (!cat) return;
        counts[cat] = (counts[cat] || 0) + 1;
        if (cat === 'Juegos') counts._horas = Math.round(((counts._horas || 0) + (Number(x.playtime_hours) || 0)) * 10) / 10;
      });
      return counts;
    }

    function nexusChallengesGoals() {
      var p = NEXUS.state._nexusProfile || {};
      var ch = (p.preferences && p.preferences.challenges) || {};
      return ch[chYear()] || {};
    }

    var CH_HORAS = '_horas'; // pseudo-meta: horas jugadas en Juegos completados del año

    // fila del editor de metas: icono+categoria | input | hint "llevas N"
    function nexusChallengeEditRow(cat, goals, counts, isHoras) {
      var cObj = null;
      (NEXUS.CATS || []).forEach(function(c) { if (c.id === cat) cObj = c; });
      var cfg = isHoras ? { icon: 'i-clock', pc: 'var(--gold)' } : (cObj || CAT_CONFIG[cat] || {});
      var label = isHoras ? t('ch.horas') : catText(cat, 'label');
      var color = isHoras ? 'var(--gold)' : (cfg.pc || 'var(--mods)');
      var hint = t('ch.have').replace('{n}', (isHoras ? counts[CH_HORAS] : counts[cat]) || 0) + (isHoras ? ' h' : '');
      return '<label class="ch-editrow" style="--pc:' + color + ';">' +
        '<span class="ch-cat">' + svgIcon(cfg.icon || 'i-tag', 'ico-sm') + '<span class="ch-cat-t">' + escaparHTML(label) + '</span></span>' +
        '<span class="ch-edit-r">' +
          '<input type="number" min="0" max="' + (isHoras ? '99999' : '999') + '" step="1" class="na-in ch-input" data-chcat="' + cat + '" value="' + ((isHoras ? goals[CH_HORAS] : goals[cat]) || '') + '" placeholder="0">' +
          '<span class="ch-edit-hint">' + escaparHTML(hint) + '</span>' +
        '</span>' +
      '</label>';
    }

    // fila de progreso de una meta: icono+categoria | llevas X/Y | barra
    function nexusChallengeProgRow(cat, goals, counts) {
      var isHoras = cat === CH_HORAS;
      var cObj = null;
      (NEXUS.CATS || []).forEach(function(c) { if (c.id === cat) cObj = c; });
      var cfg = isHoras ? { icon: 'i-clock', pc: 'var(--gold)' } : (cObj || { icon: 'i-tag', pc: 'var(--accent)' });
      var goal = goals[cat] || 0;
      var done = isHoras ? (counts[CH_HORAS] || 0) : (counts[cat] || 0);
      var pct = goal > 0 ? Math.min(100, Math.round(done / goal * 100)) : 0;
      var label = isHoras ? t('ch.horas') : catText(cat, 'label');
      var color = isHoras ? 'var(--gold)' : (cfg.pc || 'var(--accent)');
      var unit = isHoras ? ' h' : '';
      return '<div class="ch-r" style="--pc:' + color + ';">' +
        '<div class="ch-rl"><span class="ch-rl-l">' + svgIcon(cfg.icon || 'i-tag', 'ico-sm') + escaparHTML(label) + '</span>' +
        '<span class="ch-rl-v"><b>' + Math.round(done * 10) / 10 + unit + '</b> / ' + goal + unit + '</span></div>' +
        '<div class="stat-bar-track"><div class="stat-bar-fill" style="transform:scaleX(' + (pct / 100) + ');background:' + color + ';"></div></div>' +
      '</div>';
    }

    // la tarjeta muestra siempre las barras de progreso; el ⚙ de la cabecera
    // despliega el editor de metas dentro de la misma tarjeta (#ch-edit)
    async function nexusRenderChallenges() {
      var card = document.getElementById('ch-card');
      if (!card) return;
      var progEl = document.getElementById('ch-prog');
      var editEl = document.getElementById('ch-edit');
      if (!progEl || !editEl) return;
      try {
        await nexusEnsureProfile();
        var goals = nexusChallengesGoals();
        var counts = {};
        try { counts = await nexusChallengesCounts(); } catch (e) {}
        var yr = document.getElementById('ch-year');
        if (yr) yr.textContent = chYear();
        // metas activas: categorias con goal>0 + la pseudo-meta de horas
        var active = nexusChallengeCats().filter(function(c) { return (goals[c] || 0) > 0; });
        var hasHoras = (goals[CH_HORAS] || 0) > 0;
        var goalCats = active.concat(hasHoras ? [CH_HORAS] : []);
        var td = 0, tg = 0;
        goalCats.forEach(function(c) {
          td += c === CH_HORAS ? (counts[CH_HORAS] || 0) : (counts[c] || 0);
          tg += goals[c] || 0;
        });
        var tot = document.getElementById('ch-total');
        if (tot) tot.textContent = tg > 0 ? Math.round(td) + '/' + tg + ' · ' + Math.round(td / tg * 100) + '%' : '';
        progEl.innerHTML = goalCats.length
          ? goalCats.map(function(c) { return nexusChallengeProgRow(c, goals, counts); }).join('')
          : '<div class="ch-empty">' + escaparHTML(t('ch.nogoal').replace('{year}', chYear())) + '</div>';
        editEl.innerHTML =
          '<div class="ch-editbox">' +
          '<div class="ch-edit-head">' + svgIcon('i-target', 'ico-sm') + escaparHTML(t('ch.editing').replace('{year}', chYear())) + '</div>' +
          nexusChallengeCats().map(function(c) { return nexusChallengeEditRow(c, goals, counts, false); }).join('') +
          nexusChallengeEditRow(CH_HORAS, goals, counts, true) +
          '<div class="bk-btns ch-edit-btns">' +
            '<button type="button" class="pf-btn pf-btn-save bk-btn" data-act="nexusChallengesSave">' + escaparHTML(t('ch.save')) + '</button>' +
          '</div>' +
          '</div>';
        if (!card._chBound) {
          card._chBound = true;
          try { editEl.hidden = localStorage.getItem('nexus_ch_edit') !== '1'; } catch (e) { editEl.hidden = true; }
        }
      } catch (e) { /* silencioso: los retos no bloquean stats */ }
    }

    function nexusChToggleEdit() {
      var editEl = document.getElementById('ch-edit');
      if (!editEl) return;
      editEl.hidden = !editEl.hidden;
      try { localStorage.setItem('nexus_ch_edit', editEl.hidden ? '0' : '1'); } catch (e) {}
    }

    async function nexusChallengesSave() {
      var body = document.getElementById('ch-edit');
      if (!body || !NEXUS.state._nexusUser) return;
      var goals = {};
      body.querySelectorAll('.ch-input').forEach(function(inp) {
        var v = parseInt(inp.value, 10);
        if (v > 0) goals[inp.dataset.chcat] = v;
      });
      try {
        var sb = await nexusSb();
        var prefs = Object.assign({}, (NEXUS.state._nexusProfile && NEXUS.state._nexusProfile.preferences) || {});
        var ch = Object.assign({}, prefs.challenges || {});
        if (Object.keys(goals).length) ch[chYear()] = goals; else delete ch[chYear()];
        prefs.challenges = ch;
        var r = await sb.from('profiles').update({ preferences: prefs }).eq('id', NEXUS.state._nexusUser.id);
        if (r.error) throw new Error(r.error.message);
        NEXUS.state._nexusProfile.preferences = prefs;
        showToast && showToast(t('toast.profile'), 'success');
      } catch (e) {
        showToast && showToast(t('err.prefix') + (e.message || ''), 'error');
        return;
      }
      nexusRenderChallenges();
    }


    NEXUS.state.currentMatchCategory = 'Juegos';
    function abrirMatchModal() {
      nexusCatIds().forEach(c => precargarCategoriaSilenciosa(c));
      var modal = document.getElementById('modal-match');
      nexusOverlayOpen('modal-match');
      renderMatchGrid(NEXUS.state.currentMatchCategory);
    }

    function cerrarMatchModal() {
      var modal = document.getElementById('modal-match');
      modal.style.opacity = '0';
      setTimeout(() => { if (modal.style.opacity === '0') modal.style.display = 'none'; }, 220);
    }

    function cambiarMatchCat(cat) {
      NEXUS.state.currentMatchCategory = cat;
      document.querySelectorAll('.match-tab').forEach(b => {
        b.classList.toggle('active', b.getAttribute('data-matchcat') === cat);
      });
      renderMatchGrid(cat);
    }

    function seleccionarMatchItem(cat, id) {
      cerrarMatchModal();
      if (NEXUS.state.currentCategory !== cat) {
        cambiarCategoria(cat);
      }
      abrirModal(id);
    }

    function renderMatchGrid(cat) {
      var gridEl = document.getElementById('match-grid');
      var lista = NEXUS.state.itemsByCategory[cat] || [];

      var matches = lista.filter(it => {
        var set = {};
        nexusScanItemPersonas(it, set);
        var sufs = Object.keys(set).filter(function(s) { return it['visible' + s] !== false; });
        // match = "ambos lo tienen": hace falta al menos un vinculo visible
        // (yo + >=1 persona compartiendo datos reales)
        if (sufs.length < 2) return false;
        var allPend = true, allDeseado = true;
        sufs.forEach(s => {
          var est = it['estado' + s] || 'No jugado';
          if (est !== 'No jugado') allPend = false;
          if (!it['deseado' + s]) allDeseado = false;
        });
        return allPend || allDeseado;
      });

      if (matches.length === 0) {
        gridEl.innerHTML = '<p class="match-empty">' + t('match.none') + '</p>';
        return;
      }

      gridEl.innerHTML = matches.map(it => `
        <div class="match-card" data-act="seleccionarMatchItem" data-args='[${nexusJQ(cat)},${nexusJQ(it.id)}]'>
          <img src="${escaparHTML(it.portada)}" srcset="${nexusCoverSrcset(it.portada)}" sizes="(max-width:600px) 50vw, 300px" loading="lazy" decoding="async" referrerpolicy="no-referrer" alt="${escaparHTML(it.titulo)}">
          <div class="match-card-body">
            <div class="match-card-title">${escaparHTML(it.titulo)}</div>
            <div style="font-size:10px;color:var(--accent);margin-top:auto;display:inline-flex;align-items:center;gap:4px;">${svgIcon('i-heart-fill', 'ico-sm ico-wish')}${t('match.coinc')}</div>
          </div>
        </div>
      `).join('');
    }

    function abrirPapelera() {
      var m = document.getElementById('modal-papelera');
      var l = document.getElementById('lista-papelera');
      l.innerHTML = '<div class="spinner spinner-center"></div>';
      nexusOverlayOpen('modal-papelera');

      nexusApi.getItemsEliminados().then(function(items) {
          if (!items || items.length === 0) {
            l.innerHTML = nexusStateBox('empty', 'i-trash', t('pb.empty'), t('pb.desc'));
            return;
          }
          l.innerHTML = items.map(it => `
            <div class="papelera-item">
              <div class="papelera-item-info">
                <div class="papelera-item-title">${escaparHTML(it.titulo)}</div>
                <div style="font-size:11px;color:var(--muted);">${escaparHTML(it.categoria)}</div>
              </div>
              <button class="btn btn-primary" style="width:auto;padding:5px 12px;border-radius:20px;font-size:11px;" data-act="restaurarDesdePapelera" data-args='[${nexusJQ(it.categoria)},${nexusJQ(it.id)}]'>${t('pb.restore')}</button>
            </div>
          `).join('');
      }).catch(function(err) {
        l.innerHTML = nexusStateBox('err', 'i-x', t('pb.errload'), err.message || '', '<button class="sb-action" data-act="abrirPapelera">' + t('toast.reintentar') + '</button>');
      });
    }

    function cerrarPapelera() {
      var m = document.getElementById('modal-papelera');
      m.style.opacity = '0';
      setTimeout(() => { if (m.style.opacity === '0') m.style.display = 'none'; }, 220);
    }


    function restaurarDesdePapelera(cat, id) {
      nexusApi.restaurarItem(cat, id).then(function(res) {
        if (res.success) {
          showToast(tf('pb.restored', { c: cat }), 'success');
          cerrarPapelera();
          cargarCategoria(cat, true);
        } else {
          showToast(t('pb.errrestore'), 'error');
        }
      }).catch(function(err) {
        showToast(t('err.prefix') + err.message, 'error');
      });
    }

    function elegirAleatorio() {
      var pool = NEXUS.state.filteredItems.length > 0 ? NEXUS.state.filteredItems : (NEXUS.state.itemsByCategory[NEXUS.state.currentCategory] || []);
      if (pool.length === 0) return showToast(t('pb.none'), 'warning');
      var el = pool[Math.floor(Math.random() * pool.length)];
      showToast(tf('pb.picked', { t: el.titulo }), 'success');
      abrirModal(el.id);
    }

    function extraerYouTubeId(url) {
      var m = String(url || '').match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
      return m ? m[1] : null;
    }

    // ---- EMPTY/ERROR STATE BOX (componente compartido) ----
    function nexusStateBox(kind, icon, title, desc, actionHtml) {
      return '<div class="state-box' + (kind === 'err' ? ' err' : '') + '">'
        + '<svg class="ico"><use href="#' + icon + '"/></svg>'
        + '<div class="sb-title">' + escaparHTML(title) + '</div>'
        + (desc ? '<div class="sb-desc">' + escaparHTML(desc) + '</div>' : '')
        + (actionHtml || '')
        + '</div>';
    }

    // focus trap: Tab cicla solo dentro del .modal-content visible
    document.addEventListener('keydown', function(e) {
      if (e.key !== 'Tab') return;
      // el modal activo es la cima del overlay stack — iterar la lista de
      // IDs dejaba 'modal' (el detalle, siempre al fondo) ganar el foco
      var _topOv = NEXUS.state._ovStack[NEXUS.state._ovStack.length - 1];
      var open = _topOv ? document.getElementById(_topOv) : null;
      if (!open || open.style.display !== 'flex') {
        open = null;
        ['modal-vinculos','modal-match','modal-papelera','modal-calendario','modal-import','modal-collectible-manual','modal-install','modal-confirm','modal-cats','modal-ayuda','modal-perfil','modal-ajustes','modal'].forEach(function(mid) {
          var el = document.getElementById(mid);
          if (el && el.style.display === 'flex') open = el;
        });
      }
      if (!open) return;
      var items = open.querySelectorAll('.modal-content button, .modal-content input, .modal-content select, .modal-content textarea, .modal-content a[href], .modal-content summary, .modal-content [tabindex]');
      var vis = Array.prototype.filter.call(items, function(el) { return el.offsetParent !== null && !el.disabled; });
      if (!vis.length) return;
      var first = vis[0], last = vis[vis.length - 1];
      if (e.shiftKey && document.activeElement === first) { last.focus(); e.preventDefault(); }
      else if (!e.shiftKey && document.activeElement === last) { first.focus(); e.preventDefault(); }
    });

    function nexusSkeletonGrid(n) {
      var h = '<div class="skel-grid">';
      for (var i = 0; i < n; i++) {
        h += '<div class="skel-card"><div class="skel-img"></div><div class="skel-body">' +
             '<div class="skel-line w80"></div><div class="skel-line w60"></div><div class="skel-line w40"></div>' +
             '</div></div>';
      }
      return h + '</div>';
    }

    // ---- MODAL A11Y: Escape cierra el modal superior + focus al abrir ----
    document.addEventListener('keydown', function(e) {
      if (e.key !== 'Escape') return;
      var _lb = document.getElementById('nexus-lightbox');
      if (_lb && _lb.style.display === 'flex') { nexusCloseLightbox(); return; }
      for (var i = 0; i < NEXUS.state._modalCloseMap.length; i++) {
        var el = document.getElementById(NEXUS.state._modalCloseMap[i][0]);
        if (el && (el.style.display === 'flex' || el.classList.contains('open'))) { NEXUS.state._modalCloseMap[i][1](); return; }
      }
      if (document.getElementById('menu-panel') && document.getElementById('menu-panel').classList.contains('open')) { cerrarMenuPanel(); return; }
      nexusCloseLightbox();
    });
    // focus trap ligero: al abrir un modal, foco al primer elemento enfocable; Tab cicla dentro
    ['modal-vinculos', 'modal-match', 'modal-papelera', 'modal-calendario', 'modal-import', 'modal-collectible-manual', 'modal-install', 'modal-confirm', 'modal-cats', 'modal-ayuda', 'modal-perfil', 'modal-ajustes', 'modal', 'touch-inbox', 'search-sheet', 'add-sheet'].forEach(function(mid) {
      var el = document.getElementById(mid);
      if (!el) return;
      new MutationObserver(function() {
        if (el.style.display === 'flex') {
          setTimeout(function() {
            var c = el.querySelector('.modal-close');
            if (c) c.blur(); // evitar reborde de focus-visible al abrir
          }, 60);
        } else {
          // cierre por cualquier via (X, backdrop, pull-down, popstate):
          // sacar el id de la pila — si queda, nexusOverlayCloseTop lo
          // descarta igualmente pero la pila crecaria con fantasmas
          var si = NEXUS.state._ovStack.indexOf(mid);
          if (si !== -1) NEXUS.state._ovStack.splice(si, 1);
        }
        // bloquear scroll del fondo cuando hay algun modal/lightbox abierto
        var anyOpen = ['modal-vinculos', 'modal-match', 'modal-papelera', 'modal-calendario', 'modal-import', 'modal-collectible-manual', 'modal-install', 'modal-confirm', 'modal-cats', 'modal-ayuda', 'modal-perfil', 'modal-ajustes', 'modal', 'touch-inbox', 'search-sheet', 'add-sheet']
          .some(function(id) { var m = document.getElementById(id); return m && m.style.display === 'flex'; });
        var lb = document.getElementById('nexus-lightbox');
        if (lb && lb.style.display === 'flex') anyOpen = true;
        document.documentElement.classList.toggle('modal-open', anyOpen);
        document.body.classList.toggle('modal-open', anyOpen);
      }).observe(el, { attributes: true, attributeFilter: ['style'] });
    });

    // ---- BOTTOM SHEET: pull-down para cerrar (solo <=768px) ----
    (function() {
      var mq = window.matchMedia('(max-width: 768px)');
      if (!mq.matches) return;
      var CLOSERS = {
        'modal': cerrarModal, 'modal-papelera': cerrarPapelera, 'modal-match': cerrarMatchModal,
        'modal-vinculos': cerrarVinculosModal, 'modal-calendario': function() { cerrarCalendario(); }, 'modal-perfil': cerrarPerfilModal, 'modal-ajustes': cerrarAjustesModal,
        'modal-import': function() { cerrarModalImport(); }, 'modal-collectible-manual': function() { cerrarModalCollectibleManual(); },
        'modal-install': function() { cerrarModalInstall(); }, 'modal-confirm': cerrarConfirmModal,
        'modal-cats': function() { cerrarCatsModal(); },
        'modal-ayuda': function() { cerrarAyudaModal(); },
        };
      document.querySelectorAll('.modal-content').forEach(function(mc) {
        var sy = 0, dragging = false;
        // no interferir con drags internos (p.ej. grip de categorias):
        // el touch que empieza en .cat-grip es para reordenar, no para cerrar
        function esDragInterno(t) { return !!(t && t.closest && t.closest('.cat-grip')); }
        function resetDrag() {
          dragging = false;
          mc.style.transition = '';
          mc.style.transform = '';
        }
        mc.addEventListener('touchstart', function(e) {
          dragging = false;
          if (esDragInterno(e.target)) return;
          if (document.body.classList.contains('cat-dragging-body')) return;
          if (mc.scrollTop <= 0 && e.touches.length === 1) {
            sy = e.touches[0].clientY; dragging = true;
            mc.style.transition = 'none'; // drag 1:1 con el dedo
          }
        }, { passive: true });
        mc.addEventListener('touchmove', function(e) {
          if (!dragging || e.touches.length !== 1 || document.body.classList.contains('cat-dragging-body')) return;
          var dy = e.touches[0].clientY - sy;
          if (dy > 0) mc.style.transform = 'translateY(' + Math.min(dy, 220) + 'px)';
        }, { passive: true });
        mc.addEventListener('touchend', function(e) {
          if (!dragging) return;
          var m = (mc.style.transform || '').match(/translateY\((\d+)px\)/);
          resetDrag();
          if (m && Number(m[1]) > 90) {
            var ov = mc.parentElement;
            var fn = ov && CLOSERS[ov.id];
            if (fn) fn();
          }
        }, { passive: true });
        mc.addEventListener('touchcancel', function() { if (dragging) resetDrag(); }, { passive: true });
      });
    })();

    // ---- OFFLINE READ-ONLY ----
    function nexusSyncOffline() {
      var off = !navigator.onLine;
      document.body.classList.toggle('offline', off);
      var b = document.getElementById('offline-banner');
      if (b) b.style.display = off ? 'block' : 'none';
      if (typeof nexusSyncHeaderSpace === 'function') nexusSyncHeaderSpace();
    }
    window.addEventListener('online', function() {
      nexusSyncOffline();
      showToast && showToast(t('toast.conn'), 'success');
    });
    window.addEventListener('offline', function() {
      nexusSyncOffline();
      showToast && showToast(t('toast.offline'), 'warning');
    });
    nexusSyncOffline();

    // ---- GAME UPDATE HISTORY (Steam news RSS via Edge Function steam-updates) ----

    function detenerUpdates() {
      var box = document.getElementById('m-updates-box');
      var btn = document.getElementById('btn-toggle-updates');
      if (box) { box.style.display = 'none'; }
      if (btn) { btn.classList.remove('active'); btn.innerHTML = `${svgIcon('i-sync', 'ico-sm')} ${t('upd.hist')}`; }
    }

    async function toggleUpdates() {
      var box = document.getElementById('m-updates-box');
      var btn = document.getElementById('btn-toggle-updates');
      if (box.style.display === 'block') { detenerUpdates(); return; }
      box.style.display = 'block';
      btn.classList.add('active');
      btn.innerHTML = `${svgIcon('i-x', 'ico-sm')} ${t('upd.hide')}`;
      if (!NEXUS.state._updatesLoaded) await nexusFetchUpdates();
    }

    function nexusFmtDate(pub) {
      try {
        var d = new Date(pub);
        return isNaN(d) ? String(pub || '') : d.toLocaleDateString(NEXUS_LANG === 'en' ? 'en-US' : 'es', { day: 'numeric', month: 'short', year: 'numeric' });
      } catch (e) { return String(pub || ''); }
    }

    async function nexusFetchUpdates() {
      var box = document.getElementById('m-updates-box');
      box.innerHTML = '<div class="upd-empty">' + t('upd.load') + '</div>';
      try {
        var sb = await nexusSb();
        var it = (NEXUS.state.itemsByCategory[NEXUS.state.currentCategory] || []).find(function(x) { return String(x.id) === String(NEXUS.state.currentItemId); });
        var appid = it ? String(it.id) : '';
        var r = await sb.functions.invoke('steam-updates', { body: { appid: appid, lang: NEXUS_LANG } });
        if (r.error) throw new Error(r.error.message || 'Error en steam-updates');
        var items = (r.data && r.data.items) || [];
        NEXUS.state._updatesLoaded = true;
        if (!items.length) { box.innerHTML = '<div class="upd-empty">' + t('upd.none') + '</div>'; return; }
        box.innerHTML = items.map(function(u) {
          return '<div class="upd-item">'
            + '<div class="upd-title">' + (u.url
                ? '<a href="' + escaparHTML(u.url) + '" target="_blank" rel="noopener noreferrer">' + escaparHTML(u.title) + '</a>'
                : escaparHTML(u.title)) + '</div>'
            + '<div class="upd-meta"><span>' + escaparHTML(nexusFmtDate(u.date)) + '</span>'
            + (u.is_update ? '<span class="upd-badge">Update</span>' : '') + '</div>'
            + '</div>';
        }).join('');
      } catch (e) {
        box.innerHTML = '<div class="upd-empty">' + escaparHTML(t('err.prefix') + (e.message || '')) + '</div>';
      }
    }

    // ---- BOOK EDITIONS (OpenLibrary works/{key}/editions via Edge Function book-editions) ----

    function detenerEditions() {
      var box = document.getElementById('m-editions-box');
      var btn = document.getElementById('btn-toggle-editions');
      if (box) {
        box.style.display = 'none';
        box.classList.remove('active');
      }
      if (btn) {
        btn.classList.remove('active');
        var span = btn.querySelector('span');
        var svg = btn.querySelector('.ico use');
        svg.setAttribute('href', '#i-book');
        span.textContent = t('ed.btn');
      }
    }

    async function toggleEditions() {
      var box = document.getElementById('m-editions-box');
      var btn = document.getElementById('btn-toggle-editions');
      var span = btn.querySelector('span');
      var svg = btn.querySelector('.ico use');
      if (box.style.display === 'flex' || box.classList.contains('active')) { detenerEditions(); return; }
      box.style.display = 'flex';
      box.classList.add('active');
      btn.classList.add('active');
      svg.setAttribute('href', '#i-x');
      span.textContent = t('ed.hide');
      if (!NEXUS.state._editionsLoaded) await nexusFetchEditions();
    }

    // ---- BOOK EDITIONS Half B: "mi edición" (user_media_tracking.edition, texto) ----
    function edLabel(e) {
      var parts = [e.title || t('ed.edition')];
      if (e.translators && e.translators.length) parts.push(e.translators.join(', '));
      var yr = e._year || (e.publish_date ? String(e.publish_date).slice(0, 4) : '');
      if (yr) parts.push(yr);
      return parts.join(' · ');
    }

    async function nexusFetchMyEdition(category, externalId) {
      try {
        var sb = await nexusSb();
        await nexusEnsureProfile();
        var mediaId = await nexusMediaId(category, externalId);
        if (!mediaId) return null;
        var r = await sb.from('user_media_tracking')
          .select('edition').eq('profile_id', NEXUS.state._nexusUser.id).eq('media_item_id', mediaId).maybeSingle();
        return (r.data && r.data.edition) ? String(r.data.edition) : null;
      } catch (e) { return null; }
    }

    async function nexusSetMyEdition(category, externalId, label) {
      try {
        var r = await nexusTrackingUpsert(category, externalId, { edition: label || null });
        if (r && r.success === false) throw new Error(r.msg || 'error');
        showToast(t('toast.actualizada'), 'success');
        return true;
      } catch (e) {
        showToast(t('err.prefix') + (e.message || ''), 'error');
        return false;
      }
    }

    function nexusRenderEditionMine(box, category, externalId, myEdition) {
      box.querySelectorAll('.ed-mine').forEach(function(btn) {
        var lbl = btn.getAttribute('data-lbl');
        var on = (myEdition === lbl);
        btn.classList.toggle('on', on);
        btn.innerHTML = '<svg class="ico ed-star"><use href="#i-star"/></svg> ' + escaparHTML(on ? t('ed.mineon') : t('ed.mine'));
        btn.onclick = async function() {
          if (btn.disabled) return;
          btn.disabled = true;
          var next = on ? null : lbl;
          var ok = await nexusSetMyEdition(category, externalId, next);
          btn.disabled = false;
          if (ok) nexusRenderEditionMine(box, category, externalId, next);
        };
      });
    }

    async function nexusFetchEditions() {
      var box = document.getElementById('m-editions-box');
      box.innerHTML = '<div class="upd-empty">' + t('ed.load') + '</div>';
      try {
        var sb = await nexusSb();
        var it = (NEXUS.state.itemsByCategory[NEXUS.state.currentCategory] || []).find(function(x) { return String(x.id) === String(NEXUS.state.currentItemId); });
        var r = await sb.functions.invoke('book-editions', { body: { id: it ? String(it.id) : '', lang: NEXUS_LANG } });
        if (r.error) throw new Error(r.error.message || 'Error en book-editions');
        var editions = (r.data && r.data.editions) || [];
        NEXUS.state._editionsLoaded = true;
        if (!editions.length) { box.innerHTML = '<div class="upd-empty">' + escaparHTML((r.data && r.data.error) || t('ed.none')) + '</div>'; return; }
        var myEdition = it ? await nexusFetchMyEdition(NEXUS.state.currentCategory, it.id) : null;
        // ediciones de vinculados visibles via matriz (edicion{Suf} del merge)
        var pedHtml = '';
        if (it) {
          nexusItemPersonas(it).forEach(function(p) {
            if (p.mine) return;
            var v = it['edicion' + p.suffix];
            if (v) pedHtml += '<div class="ed-partner"><b>' + escaparHTML(nexusPersonaLabel(it, p.suffix)) + ':</b> ' + escaparHTML(v) + '</div>';
          });
        }
        box.innerHTML = pedHtml + editions.map(function(e) {
          var meta = [];
          if (e.translators && e.translators.length) meta.push(t('ed.transl') + e.translators.join(', '));
          if (e.publishers && e.publishers.length) meta.push(e.publishers[0]);
          if (e.publish_date) meta.push(e.publish_date);
          if (e.languages && e.languages.length) meta.push(e.languages.join(', '));
          var links = [];
          if (e.isbn) links.push('<a href="https://openlibrary.org/isbn/' + encodeURIComponent(e.isbn) + '" target="_blank" rel="noopener noreferrer">ISBN ' + escaparHTML(e.isbn) + '</a>');
          if (e.ocaid) links.push('<a href="https://archive.org/details/' + encodeURIComponent(e.ocaid) + '" target="_blank" rel="noopener noreferrer">' + escaparHTML(t('ed.read')) + '</a>');
          var lbl = edLabel(e);
          return '<div class="ed-row">'
            + '<div class="ed-title">' + escaparHTML(e.title || t('ed.edition')) + '</div>'
            + '<div class="ed-meta">' + meta.map(escaparHTML).join(' · ') + (e.languages && e.languages.indexOf('Español') !== -1 ? ' <span class="ed-tag">ES</span>' : '') + '</div>'
            + (links.length ? '<div class="ed-actions">' + links.join('') + '</div>' : '')
            + '<button class="ed-mine" data-lbl="' + escaparHTML(lbl) + '"></button>'
            + '</div>';
        }).join('')
        + '<div class="ed-custom"><input id="ed-custom-in" type="text" placeholder="' + escaparHTML(t('ed.customph')) + '" maxlength="160">'
        + '<button id="ed-custom-btn">' + escaparHTML(t('ed.custombtn')) + '</button></div>';
        nexusRenderEditionMine(box, NEXUS.state.currentCategory, it ? it.id : NEXUS.state.currentItemId, myEdition);
        var cbtn = document.getElementById('ed-custom-btn');
        cbtn.onclick = async function() {
          var inp = document.getElementById('ed-custom-in');
          var v = (inp.value || '').trim();
          if (!v) return;
          if (cbtn.disabled) return;
          cbtn.disabled = true;
          var ok = await nexusSetMyEdition(NEXUS.state.currentCategory, it ? it.id : NEXUS.state.currentItemId, v);
          cbtn.disabled = false;
          if (ok) { inp.value = ''; nexusRenderEditionMine(box, NEXUS.state.currentCategory, it ? it.id : NEXUS.state.currentItemId, v); }
        };
      } catch (e) {
        box.innerHTML = '<div class="upd-empty">' + escaparHTML(t('err.prefix') + (e.message || '')) + '</div>';
      }
    }

    // ---- STEAM REVIEWS BREAKDOWN (Edge Function steam-reviews) ----

    function detenerResenas() {
      var box = document.getElementById('m-resenas-box');
      var btn = document.getElementById('btn-toggle-resenas');
      if (box) { box.style.display = 'none'; }
      if (btn) { btn.classList.remove('active'); btn.innerHTML = `${svgIcon('i-star', 'ico-sm')} ${t('rv.btn')}`; }
    }

    async function toggleResenas() {
      var box = document.getElementById('m-resenas-box');
      var btn = document.getElementById('btn-toggle-resenas');
      if (box.style.display === 'block') { detenerResenas(); return; }
      box.style.display = 'block';
      btn.classList.add('active');
      btn.innerHTML = `${svgIcon('i-x', 'ico-sm')} ${t('rv.hide')}`;
      if (!NEXUS.state._resenasLoaded) await nexusFetchResenas();
    }

    function nexusRenderResenas(d) {
      var pct = Number(d.pct) || 0;
      var total = Number(d.total) || 0;
      var pos = Math.round(pct * total / 100);
      var neg = Math.max(0, total - pos);
      var fmt = function(n) { return n.toLocaleString(NEXUS_LANG === 'en' ? 'en-US' : 'es'); };
      var tierColor = pct >= 60 ? 'var(--positive)' : pct >= 40 ? 'var(--muted)' : 'var(--danger-text)';
      var segs = ['#c93b3b', '#d98e4a', '#8f98a0', '#a4c96b', '#5ba32b'];
      var bar = '<div class="rev-bar5">' + segs.map(function(c) {
        return '<div class="rev-seg" style="background:' + c + '"></div>';
      }).join('') + '<div class="rev-needle" style="left:' + Math.min(100, Math.max(0, pct)) + '%"></div></div>';
      var trend = '';
      if (d.pct30 != null) {
        var diff = pct - Number(d.pct30);
        var cls = diff > 2 ? 'up' : diff < -2 ? 'down' : 'flat';
        var arrow = diff > 2 ? '▲' : diff < -2 ? '▼' : '→';
        trend = '<span class="rev-trend ' + cls + '">' + arrow + ' ' + Math.abs(Math.round(diff)) + '% ' + t('rv.vs30d') + '</span>';
      }
      return '<div class="rev-wrap">'
        + '<div class="rev-top"><span class="rev-big">' + pct + '%</span>'
        + '<span class="rev-tier" style="color:' + tierColor + '">' + escaparHTML(d.tier_idx != null ? t('rv.t' + d.tier_idx) : (d.tier || '')) + '</span>' + trend + '</div>'
        + bar
        + '<div class="rev-meta"><span>' + fmt(pos) + ' ' + t('rv.pos') + '</span><span>' + fmt(neg) + ' ' + t('rv.neg') + '</span><span>' + fmt(total) + ' ' + t('rv.total') + (d.total30 ? ' · ' + fmt(d.total30) + ' ' + t('rv.30d') : '') + '</span></div>'
        + '</div>';
    }

    async function nexusFetchResenas() {
      var box = document.getElementById('m-resenas-box');
      box.innerHTML = '<div class="upd-empty">' + t('rv.load') + '</div>';
      try {
        var sb = await nexusSb();
        var it = (NEXUS.state.itemsByCategory[NEXUS.state.currentCategory] || []).find(function(x) { return String(x.id) === String(NEXUS.state.currentItemId); });
        var appid = it ? String(it.id) : '';
        var r = await sb.functions.invoke('steam-reviews', { body: { appid: appid, lang: NEXUS_LANG } });
        if (r.error) throw new Error(r.error.message || 'Error en steam-reviews');
        NEXUS.state._resenasLoaded = true;
        if (!r.data || r.data.pct == null) { box.innerHTML = '<div class="upd-empty">' + t('rv.none') + '</div>'; return; }
        box.innerHTML = nexusRenderResenas(r.data);
      } catch (e) {
        box.innerHTML = '<div class="upd-empty">' + escaparHTML(t('err.prefix') + (e.message || '')) + '</div>';
      }
    }

    // ---- CAROUSEL DOTS + LIGHTBOX ----
    function nexusInitCarouselDots(carEl, dotsEl) {
      if (!carEl || !dotsEl) return;
      var imgs = carEl.querySelectorAll('img');
      dotsEl.innerHTML = '';
      if (imgs.length < 2) { dotsEl.style.display = 'none'; return; }
      dotsEl.style.display = 'flex';
      var dots = [];
      imgs.forEach(function(_, i) {
        var d = document.createElement('span');
        d.className = 'carousel-dot' + (i === 0 ? ' active' : '');
        dots.push(d); dotsEl.appendChild(d);
      });
      var update = function() {
        var idx = Math.round(carEl.scrollLeft / (carEl.scrollWidth / imgs.length));
        dots.forEach(function(d, i) { d.classList.toggle('active', i === Math.min(idx, dots.length - 1)); });
      };
      carEl.onscroll = update;
      dotsEl._update = update;

      // Flechas de navegación: un paso = ancho de una captura + gap (10px)
      var wrap = dotsEl.parentElement;
      var vp = wrap ? wrap.querySelector('.carousel-viewport') : null;
      var prev = vp ? vp.querySelector('.car-prev') : null;
      var next = vp ? vp.querySelector('.car-next') : null;
      if (prev && next) {
        var step = function() {
          var first = carEl.querySelector('img');
          return first ? first.clientWidth + 10 : carEl.clientWidth * 0.85;
        };
        prev.onclick = function(e) { e.stopPropagation(); carEl.scrollBy({ left: -step(), behavior: 'smooth' }); };
        next.onclick = function(e) { e.stopPropagation(); carEl.scrollBy({ left: step(), behavior: 'smooth' }); };
        prev.style.display = next.style.display = 'flex';
      }
    }

    // ---- IMAGE LIGHTBOX (covers/screenshots fullscreen in-app) ----
    function nexusOpenLightbox(urls, idx) {
      NEXUS.state._lbUrls = urls || []; NEXUS.state._lbIdx = idx || 0;
      var lb = document.getElementById('nexus-lightbox');
      if (!lb) {
        lb = document.createElement('div');
        lb.id = 'nexus-lightbox';
        lb.className = 'lightbox';
        lb.innerHTML = '<button class="lb-close" data-act="nexusCloseLightbox" aria-label="' + escaparHTML(t('btn.cerrar')) + '"><svg class="ico"><use href="#i-x"/></svg></button>'
          + '<button class="lb-nav lb-prev" data-act="nexusLightboxNav" data-args="[-1]" aria-label="' + escaparHTML(t('a11y.prev')) + '"><svg class="ico"><use href="#i-chevron-left"/></svg></button>'
          + '<div class="lb-track">'
          + '<div class="lb-slide"><img class="lb-img" alt=""></div>'
          + '<div class="lb-slide"><img class="lb-img" alt=""></div>'
          + '<div class="lb-slide"><img class="lb-img" alt=""></div>'
          + '</div>'
          + '<button class="lb-nav lb-next" data-act="nexusLightboxNav" data-args="[1]" aria-label="' + escaparHTML(t('a11y.next')) + '"><svg class="ico"><use href="#i-chevron-right"/></svg></button>'
          + '<div class="lb-counter"></div>';
        lb.addEventListener('click', function(e) { if (e.target === lb && !lb._swiped) nexusCloseLightbox(); lb._swiped = false; });
        // drag con seguimiento del dedo sobre el track de 3 slides
        var _lbTx = 0, _lbTy = 0, _lbDragging = false, _lbDx = 0;
        lb.addEventListener('touchstart', function(e) {
          if (e.touches.length !== 1 || NEXUS.state._lbUrls.length < 2) return;
          _lbTx = e.touches[0].clientX; _lbTy = e.touches[0].clientY;
          _lbDragging = true; _lbDx = 0;
          var tr = lb.querySelector('.lb-track');
          if (tr) tr.style.transition = 'none';
        }, { passive: true });
        lb.addEventListener('touchmove', function(e) {
          if (!_lbDragging || e.touches.length !== 1) return;
          var dx = e.touches[0].clientX - _lbTx;
          var dy = e.touches[0].clientY - _lbTy;
          if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
          if (Math.abs(dy) > Math.abs(dx) * 1.2) { _lbDragging = false; return; } // cede al scroll vertical
          _lbDx = dx;
          var tr = lb.querySelector('.lb-track');
          if (tr) tr.style.transform = 'translateX(calc(-100% + ' + dx + 'px))';
        }, { passive: true });
        lb.addEventListener('touchend', function(e) {
          if (!_lbDragging) return;
          _lbDragging = false;
          if (e.changedTouches.length === 1 && Math.abs(_lbDx) < 1) _lbDx = e.changedTouches[0].clientX - _lbTx;
          if (Math.abs(_lbDx) > 10) lb._swiped = true;
          if (Math.abs(_lbDx) > 50) {
            nexusLightboxNav(_lbDx < 0 ? 1 : -1);
          } else {
            var tr = lb.querySelector('.lb-track');
            if (tr) { tr.style.transition = 'transform var(--t-fast) var(--ease-out)'; tr.style.transform = 'translateX(-100%)'; }
          }
          _lbDx = 0;
        }, { passive: true });
        document.body.appendChild(lb);
        document.addEventListener('keydown', function(e) {
          if (lb.style.display !== 'flex') return;
          if (e.key === 'Escape') nexusCloseLightbox();
          if (e.key === 'ArrowLeft') nexusLightboxNav(-1);
          if (e.key === 'ArrowRight') nexusLightboxNav(1);
        });
      }
      nexusOverlayOpen('nexus-lightbox');
      // el lightbox se crea dinamico: el MutationObserver de modal-open no
      // lo cubre — la clase se pone a mano (nexusCloseLightbox la quita)
      document.documentElement.classList.add('modal-open');
      document.body.classList.add('modal-open');
      nexusLightboxRender();
    }
    function nexusLightboxRender() {
      var lb = document.getElementById('nexus-lightbox');
      if (!lb) return;
      var imgs = lb.querySelectorAll('.lb-img');
      var track = lb.querySelector('.lb-track');
      var multi = NEXUS.state._lbUrls.length > 1;
      var _lbAlt = (document.getElementById('m-titulo') || {}).textContent || 'Captura';
      if (multi) {
        // prev / actual / next — los 3 quedan precargados por el navegador
        imgs[0].src = NEXUS.state._lbUrls[(NEXUS.state._lbIdx - 1 + NEXUS.state._lbUrls.length) % NEXUS.state._lbUrls.length];
        imgs[1].src = NEXUS.state._lbUrls[NEXUS.state._lbIdx];
        imgs[2].src = NEXUS.state._lbUrls[(NEXUS.state._lbIdx + 1) % NEXUS.state._lbUrls.length];
        imgs[0].alt = _lbAlt + ' — anterior'; imgs[1].alt = _lbAlt; imgs[2].alt = _lbAlt + ' — siguiente';
      } else {
        imgs[1].src = NEXUS.state._lbUrls[0] || '';
        imgs[1].alt = _lbAlt;
      }
      if (track) {
        track.style.transition = 'none';
        track.style.transform = 'translateX(-100%)';
      }
      lb.querySelector('.lb-counter').textContent = (NEXUS.state._lbIdx + 1) + ' / ' + NEXUS.state._lbUrls.length;
      lb.querySelector('.lb-prev').style.display = multi ? 'flex' : 'none';
      lb.querySelector('.lb-next').style.display = multi ? 'flex' : 'none';
    }
    function nexusLightboxNav(d) {
      var lb = document.getElementById('nexus-lightbox');
      if (!lb || NEXUS.state._lbUrls.length < 2) return;
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        NEXUS.state._lbIdx = (NEXUS.state._lbIdx + d + NEXUS.state._lbUrls.length) % NEXUS.state._lbUrls.length;
        nexusLightboxRender();
        return;
      }
      var track = lb.querySelector('.lb-track');
      track.style.transition = 'transform var(--t-pop) var(--ease-out)';
      track.style.transform = 'translateX(' + (d > 0 ? '-200%' : '0%') + ')';
      setTimeout(function() {
        NEXUS.state._lbIdx = (NEXUS.state._lbIdx + d + NEXUS.state._lbUrls.length) % NEXUS.state._lbUrls.length;
        nexusLightboxRender();
      }, 280);
    }
    function nexusCloseLightbox() {
      // se abre via nexusOverlayOpen (pushState + _ovStack): al cerrar por
      // UI hay que sacarlo del stack o el siguiente "atras" cierra dos capas
      var _si = NEXUS.state._ovStack.indexOf('nexus-lightbox');
      if (_si !== -1) NEXUS.state._ovStack.splice(_si, 1);
      var lb = document.getElementById('nexus-lightbox');
      if (lb) {
        lb.style.opacity = '0';
        setTimeout(function() {
          if (lb.style.opacity === '0') lb.style.display = 'none';
          var anyModal = ['modal-vinculos', 'modal-match', 'modal-papelera', 'modal-calendario', 'modal-import', 'modal-collectible-manual', 'modal-install', 'modal-confirm', 'modal-cats', 'modal-ayuda', 'modal-perfil', 'modal-ajustes', 'modal', 'touch-inbox']
            .some(function(id) { var m = document.getElementById(id); return m && m.style.display === 'flex'; });
          document.documentElement.classList.toggle('modal-open', anyModal);
          document.body.classList.toggle('modal-open', anyModal);
        }, 220);
      } else {
        var anyModal2 = ['modal-vinculos', 'modal-match', 'modal-papelera', 'modal-calendario', 'modal-import', 'modal-collectible-manual', 'modal-install', 'modal-confirm', 'modal-cats', 'modal-ayuda', 'modal-perfil', 'modal-ajustes', 'modal', 'touch-inbox']
          .some(function(id) { var m = document.getElementById(id); return m && m.style.display === 'flex'; });
        document.documentElement.classList.toggle('modal-open', anyModal2);
        document.body.classList.toggle('modal-open', anyModal2);
      }
    }

    function toggleTrailer() {
      var box = document.getElementById('m-trailer-box');
      var btn = document.getElementById('btn-toggle-trailer');
      if (box.style.display === 'block') return detenerTrailer();

      detenerTrailer();
      box.style.display = 'block';
      btn.classList.add('active');
      btn.innerHTML = `${svgIcon('i-x', 'ico-sm')} ${t('trail.hide')}`;

      var ytId = extraerYouTubeId(NEXUS.state.currentTrailerUrl);
      if (ytId) {
        var iframe = document.createElement('iframe');
        iframe.src = `https://www.youtube-nocookie.com/embed/${ytId}?autoplay=1&rel=0`;
        iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture';
        iframe.allowFullscreen = true;
        box.appendChild(iframe);
        return;
      }

      var video = document.createElement('video');
      video.controls = true; video.playsInline = true; video.autoplay = true;
      box.appendChild(video);

      if (NEXUS.state.currentTrailerUrl.includes('.m3u8')) {
        const iniciarHls = () => {
          if (typeof Hls !== 'undefined' && Hls.isSupported()) {
            NEXUS.state.hlsInstance = new Hls();
            NEXUS.state.hlsInstance.loadSource(NEXUS.state.currentTrailerUrl);
            NEXUS.state.hlsInstance.attachMedia(video);
          } else { video.src = NEXUS.state.currentTrailerUrl; }
        };
        if (typeof Hls === 'undefined') {
          const s = document.createElement('script');
          s.src = 'https://cdn.jsdelivr.net/npm/hls.js@1';
          s.onload = iniciarHls;
          s.onerror = function() { video.src = NEXUS.state.currentTrailerUrl; };
          document.head.appendChild(s);
        } else { iniciarHls(); }
      } else { video.src = NEXUS.state.currentTrailerUrl; }
    }

    function detenerTrailer() {
      var box = document.getElementById('m-trailer-box');
      var btn = document.getElementById('btn-toggle-trailer');
      if (NEXUS.state.hlsInstance) { try { NEXUS.state.hlsInstance.destroy(); } catch (e) {} NEXUS.state.hlsInstance = null; }
      if (box) { box.innerHTML = ''; box.style.display = 'none'; }
      if (btn) { btn.classList.remove('active'); btn.innerHTML = `${svgIcon('i-play', 'ico-sm')} ${t('trail.show')}`; }
    }

    var _nexusCSCheckSVG = '<svg class="check-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';
    // si el select vive dentro de un acordeán de persona, libera el
    // overflow:hidden mientras su menú está abierto (si no, se clipea)
    function nexusCSAccSync(wrap) {
      var acc = wrap && wrap.closest ? wrap.closest('.player-accordion') : null;
      if (acc) acc.classList.toggle('cs-open', wrap.classList.contains('open'));
      var cont = wrap && wrap.closest ? wrap.closest('#tracking-personas') : null;
      if (cont) cont.classList.toggle('cs-open', wrap.classList.contains('open'));
      var modal = wrap && wrap.closest ? wrap.closest('#modal-collectible-manual .modal-content') : null;
      if (modal) modal.classList.toggle('cs-open', wrap.classList.contains('open'));
    }

    function nexusCSBindGlobal() {
      if (NEXUS.state._nexusCSGlobalBound) return;
      NEXUS.state._nexusCSGlobalBound = true;
      document.addEventListener('click', function(e) {
        document.querySelectorAll('.custom-select.open').forEach(function(w) {
          if (!w.contains(e.target)) {
            w.classList.remove('open');
            nexusCSAccSync(w);
            var t = w.querySelector('.custom-select-trigger');
            if (t) t.setAttribute('aria-expanded', 'false');
          }
        });
      });
      document.addEventListener('keydown', function(e) {
        if (e.key !== 'Escape') return;
        document.querySelectorAll('.custom-select.open').forEach(function(w) {
          w.classList.remove('open');
          nexusCSAccSync(w);
          var t = w.querySelector('.custom-select-trigger');
          if (t) t.setAttribute('aria-expanded', 'false');
        });
      });
    }

    // opts: [{v, text, html?}] — text = etiqueta plana para el trigger, html = etiqueta del item (opcional)
    function nexusCSMenuHTML(opts, selectedVal) {
      return opts.map(function(o) {
        var sel = (selectedVal !== undefined ? o.v === selectedVal : o.selected) ? ' aria-selected="true"' : '';
        var dt = vinculosEsc(o.text != null ? o.text : '');
        var inner = o.html != null ? o.html : vinculosEsc(o.text);
        return '<li role="option" data-value="' + vinculosEsc(o.v) + '" data-text="' + dt + '"' + sel + '>' +
               '<span>' + inner + '</span>' + _nexusCSCheckSVG + '</li>';
      }).join('');
    }

    // markup completo de un custom-select; hiddenId conserva el id que lee el JS existente
    function nexusCustomSelectWrap(hiddenId, opts, selected) {
      var sel = (selected != null) ? selected : opts[0].v;
      var selOpt = opts.filter(function(o) { return o.v === sel; })[0] || opts[0];
      return '<div class="custom-select" id="' + hiddenId + '-dropdown">' +
        '<input type="hidden" id="' + hiddenId + '" value="' + vinculosEsc(sel) + '">' +
        '<button type="button" class="custom-select-trigger" aria-haspopup="listbox" aria-expanded="false">' +
          '<span class="custom-select-label">' + vinculosEsc(selOpt.text) + '</span>' +
          '<svg class="custom-select-chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>' +
        '</button>' +
        '<ul class="custom-select-menu" role="listbox">' + nexusCSMenuHTML(opts, sel) + '</ul>' +
      '</div>';
    }

    // sincroniza label + aria-selected del wrapper con el valor del hidden input
    function nexusCSSyncSelect(wrap) {
      if (!wrap) return;
      var hiddenInput = wrap.querySelector('input[type="hidden"]');
      var lbl = wrap.querySelector('.custom-select-label');
      var items = wrap.querySelectorAll('.custom-select-menu li[role="option"]');
      if (!hiddenInput || !items.length) return;
      var val = hiddenInput.value, match = null;
      items.forEach(function(li) {
        var on = li.dataset.value === val;
        if (on) match = li;
        if (on) li.setAttribute('aria-selected', 'true'); else li.removeAttribute('aria-selected');
      });
      if (!match) { match = items[0]; hiddenInput.value = match.dataset.value; }
      if (lbl) lbl.textContent = match.dataset.text || match.querySelector('span').textContent;
    }

    function nexusSyncPanelCustomSelects() {
      document.querySelectorAll('#panel-filtros .custom-select').forEach(nexusCSSyncSelect);
    }

    // reconstruye el menu de un custom-select existente (hidden input ya en el DOM)
    function nexusCSRebuildMenu(hiddenId, opts) {
      var hidden = document.getElementById(hiddenId);
      var wrap = hidden && hidden.closest('.custom-select');
      if (!wrap) return;
      var menu = wrap.querySelector('.custom-select-menu');
      if (!menu) return;
      var valid = opts.some(function(o) { return o.v === hidden.value; });
      if (!valid) hidden.value = opts[0].v;
      menu.innerHTML = nexusCSMenuHTML(opts, hidden.value);
      nexusCSSyncSelect(wrap);
    }

    function nexusCSCloseOthers(keep) {
      document.querySelectorAll('.custom-select.open').forEach(function(w) {
        if (w === keep) return;
        w.classList.remove('open');
        nexusCSAccSync(w);
        var tr = w.querySelector('.custom-select-trigger');
        if (tr) tr.setAttribute('aria-expanded', 'false');
      });
    }

    function initCustomSelect(id, onChange) {
      var wrap = document.getElementById(id);
      if (!wrap) return;
      nexusCSBindGlobal();
      var hiddenInput = wrap.querySelector('input[type="hidden"]');
      if (!hiddenInput) return;
      if (onChange) (NEXUS.state._nexusCSCallbacks = NEXUS.state._nexusCSCallbacks || {})[id] = onChange;
      if (wrap.dataset.csInit) { nexusCSSyncSelect(wrap); return; }
      wrap.dataset.csInit = '1';

      var trigger = wrap.querySelector('.custom-select-trigger');
      var closeMenu = function() {
        wrap.classList.remove('open');
        nexusCSAccSync(wrap);
        if (trigger) trigger.setAttribute('aria-expanded', 'false');
      };

      if (trigger) {
        trigger.addEventListener('click', function(e) {
          e.stopPropagation();
          var isOpen = wrap.classList.toggle('open');
          nexusCSAccSync(wrap);
          trigger.setAttribute('aria-expanded', String(isOpen));
          if (isOpen) nexusCSCloseOthers(wrap);
        });
      }

      // delegacion: los <li> se regeneran dinamicamente, el listener vive en el wrap
      wrap.addEventListener('click', function(e) {
        var li = e.target.closest('li[role="option"]');
        if (!li || !wrap.contains(li)) return;
        var menu = wrap.querySelector('.custom-select-menu');
        if (!menu || !menu.contains(li)) return;
        menu.querySelectorAll('li').forEach(function(o) { o.removeAttribute('aria-selected'); });
        li.setAttribute('aria-selected', 'true');
        hiddenInput.value = li.dataset.value;
        var lbl = wrap.querySelector('.custom-select-label');
        if (lbl) lbl.textContent = li.dataset.text || li.querySelector('span').textContent;
        closeMenu();
        var cb = NEXUS.state._nexusCSCallbacks[id];
        if (cb) cb(hiddenInput.value);
        hiddenInput.dispatchEvent(new Event('change', { bubbles: true }));
      });

    }
  
    // ---- steppers +/- para input[type=number] (diseno Gemini) ----
    // Envuelse cada input numerico en .ns-wrap con botones discretos que
    // respetan min/max/step y disparan change (los handlers data-change
    // existentes siguen funcionando). MutationObserver cubre los inputs
    // que se renderizan despues (acordeones, editores, modales dinamicos).
    function nexusStepperBump(input, dir) {
      var step = parseFloat(input.step) || 1;
      var min = input.min !== '' && input.min != null ? parseFloat(input.min) : -Infinity;
      var max = input.max !== '' && input.max != null ? parseFloat(input.max) : Infinity;
      var v = parseFloat(input.value);
      if (isNaN(v)) v = dir > 0 ? (min > -Infinity ? min : 0) : (max < Infinity ? max : 0);
      v += dir * step;
      if (v < min) v = min;
      if (v > max) v = max;
      // respetar decimales del step (0.5 horas, 0.01 precio...)
      var dec = (String(step).split('.')[1] || '').length;
      input.value = dec ? v.toFixed(dec) : String(Math.round(v * 1000) / 1000);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }
    function nexusStepperWrap(input) {
      if (input.dataset.nsInit || input.closest('.ns-wrap')) return;
      input.dataset.nsInit = '1';
      var wrap = document.createElement('div');
      wrap.className = 'ns-wrap';
      var dec = document.createElement('button');
      dec.type = 'button'; dec.className = 'ns-btn ns-dec'; dec.textContent = '−';
      dec.setAttribute('aria-label', t('st.dec'));
      var inc = document.createElement('button');
      inc.type = 'button'; inc.className = 'ns-btn ns-inc'; inc.textContent = '+';
      inc.setAttribute('aria-label', t('st.inc'));
      dec.addEventListener('click', function() { nexusStepperBump(input, -1); });
      inc.addEventListener('click', function() { nexusStepperBump(input, 1); });
      input.parentNode.insertBefore(wrap, input);
      wrap.appendChild(dec);
      wrap.appendChild(input);
      wrap.appendChild(inc);
      // transferir margenes del input al wrap: si quedan dentro, el
      // align-items:stretch estira los botones incluyendo el margen
      // y quedan mas altos que el input visible
      var cs = getComputedStyle(input);
      ['Top','Right','Bottom','Left'].forEach(function(side) {
        var v = parseFloat(cs['margin' + side]) || 0;
        if (v) {
          wrap.style['margin' + side] = v + 'px';
          input.style['margin' + side] = '0px';
        }
      });
    }
    function nexusInitSteppers(root) {
      (root || document).querySelectorAll('input[type="number"]').forEach(nexusStepperWrap);
    }
    nexusInitSteppers(document);
    if ('MutationObserver' in window) {
      // debounce por frame: los re-renders del grid generan muchas
      // mutaciones — procesar una vez por tick en vez de por mutación
      // Alcance limitado a #app-screen (contenedor principal) para evitar
      // dispararse en cambios globales de body (modales, overlays, etc.)
      var _nsPending = false;
      var _nsObs = new MutationObserver(function(muts) {
        if (_nsPending) return;
        _nsPending = true;
        requestAnimationFrame(function() {
          _nsPending = false;
          muts.forEach(function(m) {
            m.addedNodes.forEach(function(n) {
              if (n.nodeType !== 1) return;
              if (n.matches && n.matches('input[type="number"]')) nexusStepperWrap(n);
              if (n.querySelectorAll) nexusInitSteppers(n);
            });
          });
        });
      });
      var appScreen = document.getElementById('app-screen');
      if (appScreen) _nsObs.observe(appScreen, { childList: true, subtree: true });
    }
