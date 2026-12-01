
    const CATEGORY_ORDER = ['Juegos', 'Peliculas_Series', 'Libros', 'Mangas', 'Coleccionables'];
    NEXUS.state.currentCategory = 'Juegos';
    NEXUS.state.elementosPorPagina = 36;
    NEXUS.state.paginaActual = 1;
    NEXUS.state.observer = null;
    NEXUS.state.itemsByCategory = { Juegos: [], Peliculas_Series: [], Libros: [], Mangas: [] };
    NEXUS.state.filteredItems = [];

    // ---- personas dinámicas (Phase 5: multi-vínculo) ----
    // get_items_merged emite campos sufijados por persona: estado{Sufijo},
    // visible{Sufijo}, etc. Sufijo = initcap(username) — ver phase5h_username.sql.
    // 'estadoEmision'/'notaParche' son campos de catálogo — se excluyen.
    var PERSONA_PALETTE = ['#66c0f4', '#ff4d6d', '#7ee0a3', '#ffd479', '#b48cff', '#ff9f43', '#54e0c7', '#f368e0'];
    // personas sin vínculo aceptado -> verde neutro (el color codifica la relación)
    var PERSONA_DEFAULT_COLOR = '#7ee0a3';
    NEXUS.state._personas = []; // registro global [{suffix,key,color}] ordenado alfabético

    function nexusScanItemPersonas(it, set) {
      Object.keys(it || {}).forEach(function(k) {
        var m = k.match(/^(?:estado|visible|username)([A-Z][A-Za-zÀ-ÿ0-9_]*)$/);
        if (m && m[1] !== 'Emision') set[m[1]] = true;
      });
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
        var am = a.toLowerCase() === yo, bm = b.toLowerCase() === yo;
        if (am !== bm) return am ? -1 : 1;
        return a.localeCompare(b);
      });
      var cmap = {};
      (NEXUS.state._personas || []).forEach(function(p) { cmap[p.suffix] = p; });
      return sufs.map(function(suf) {
        var g = cmap[suf];
        return { suffix: suf, key: suf.toLowerCase(), mine: suf.toLowerCase() === yo,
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

    // dot de persona: circulo con color propio + icono SVG por genero
    // (reemplaza la inicial — aplica a chips, badges y vinculos en toda la app)
    function nexusPersonaDot(p, size) {
      var s = size || 14;
      var isz = Math.max(8, Math.round(s * 0.62));
      var col = (p && p.color) ? p.color : 'var(--muted)';
      return '<span style="display:inline-flex;align-items:center;justify-content:center;width:' + s + 'px;height:' + s +
        'px;border-radius:50%;background:' + col + ';flex-shrink:0;box-shadow:0 0 0 1.5px color-mix(in srgb, var(--bright) 35%, transparent),0 1px 3px color-mix(in srgb, var(--ink) 35%, transparent);">' +
        '<svg width="' + isz + '" height="' + isz + '" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" style="display:block;"><use href="#' + nexusProfGenderId(p) + '"/></svg></span>';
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
    var NEXUS_LANG = (function () {
      try { return localStorage.getItem('nexus_lang') === 'en' ? 'en' : 'es'; } catch (e) { return 'es'; }
    })();
    var STR = {
      es: {
        'cat.Juegos': 'Juegos', 'cat.Peliculas_Series': 'Cine y Series', 'cat.Libros': 'Libros',
        'cat.Mangas': 'Mangas', 'cat.Coleccionables': 'Coleccionables', 'menu.match': 'Match de Pareja', 'menu.random': 'Elección aleatoria', 'menu.sync': 'Sincronizar',
        'menu.papelera': 'Papelera', 'menu.vinculos': 'Vínculos', 'menu.perfil': 'Mi perfil',
        'menu.lanzamientos': 'Próximos lanzamientos', 'modal.lanzamientos': 'Próximos lanzamientos',
        'cal.all': 'Todas', 'cal.sets': 'Sets TCG', 'cal.itemsempty': 'No tienes estrenos próximos.',
        'cal.wish': 'En lista de deseados',
        'cal.empty': 'No hay lanzamientos próximos.', 'cal.emptydesc': 'Los próximos sets de Magic y Pokémon aparecerán aquí.',
        'cal.err': 'No se pudieron cargar los lanzamientos', 'cal.ver': 'Ver en la fuente',
        'bk.title': 'Copia de seguridad', 'bk.desc': 'Descarga tu biblioteca o restáurala desde un archivo .json.',
        'bk.download': 'Descargar copia', 'bk.choose': 'Elegir archivo…', 'bk.downloaded': 'Copia descargada',
        'bk.fileinfo': 'v{v} · exportado {d} · {n} elementos',
        'bk.mode.merge': 'Fusionar — añade y actualiza sin borrar',
        'bk.mode.replace': 'Reemplazar — borra tu biblioteca actual',
        'bk.preview': 'Vista previa', 'bk.restore': 'Restaurar', 'bk.previewing': 'Calculando…',
        'bk.restoring': 'Restaurando…', 'bk.res': '{a} nuevos · {u} actualizados · {s} omitidos',
        'bk.errfile': 'Archivo no válido o corrupto', 'bk.warnreplace': 'Vas a borrar toda tu biblioteca actual. Esta acción no se puede deshacer.',
        'bk.confirmreplace': 'Confirmar reemplazo', 'bk.done': 'Biblioteca restaurada', 'bk.err': 'Error al restaurar',
        'menu.lang': 'English', 'menu.privacy': 'Privacidad', 'menu.discord': 'Discord',
        'tip.filtros': 'Filtros y Orden', 'tip.menu': 'Menú', 'tip.limpiar': 'Limpiar', 'tip.buscar': 'Buscar o añadir', 'tip.manual': 'Añadir manualmente', 'menu.import': 'Importar', 'menu.install': 'Instalar app', 'st.global': 'Global',
        'modal.install': 'Instalar NexusLib',
        'inst.desc': 'Lleva NexusLib en tu pantalla de inicio como una app: acceso directo, pantalla completa y funciona sin conexión.',
        'inst.btn': 'Instalar ahora', 'inst.already': 'NexusLib ya está instalada — ábrela desde tu pantalla de inicio.',
        'inst.ios.title': 'iPhone / iPad (Safari)',
        'inst.ios.s1': 'Toca el botón Compartir (el cuadrado con la flecha).',
        'inst.ios.s2': 'Desliza y elige «Añadir a pantalla de inicio».',
        'inst.ios.s3': 'Toca «Añadir» arriba a la derecha.',
        'inst.and.title': 'Android (Chrome)',
        'inst.and.m1': 'Abre el menú ⋮ de Chrome.',
        'inst.and.m2': 'Elige «Instalar app» o «Añadir a pantalla de inicio».',
        'inst.and.m3': 'Confirma «Instalar».',
        'inst.desk.title': 'Ordenador (Chrome / Edge)',
        'inst.desk.s1': 'Haz clic en el icono de instalar de la barra de direcciones (o menú ⋮ → «Instalar NexusLib»).',
        'inst.desk.s2': 'Confirma «Instalar» — se crea un acceso directo con icono propio.',
        'inst.other': 'Tu navegador no permite instalar directamente — usa Chrome, Edge o Safari para la mejor experiencia.',
        'filter.deseados': 'Lista de Deseados', 'filter.ordenar': 'Ordenar por',
        'sort.az': 'Alfabético (A - Z)', 'sort.za': 'Alfabético (Z - A)', 'sort.recientes': 'Últimos añadidos', 'sort.puntuacion': 'Puntuación',
        'filter.limpiar': 'Limpiar Filtros', 'progress.init': 'Iniciando...',
        'cfg.Juegos.label': 'Juegos', 'cfg.Peliculas_Series.label': 'Cine y Series', 'cfg.Libros.label': 'Libros',
        'cfg.Mangas.label': 'Mangas', 'cfg.Coleccionables.label': 'Coleccionables', 'cfg.Estadisticas.label': 'Perfil',
        'cfg.Juegos.search': 'Filtrar juegos por título, dev, género o tag...', 'cfg.Juegos.add': 'AppID, URL o nombre...',
        'cfg.Peliculas_Series.search': 'Filtrar películas, series y animes...', 'cfg.Peliculas_Series.add': 'Buscar película, serie o URL...',
        'cfg.Libros.search': 'Filtrar libros por título, autor o género...', 'cfg.Libros.add': 'Buscar libro, autor o ISBN...',
        'cfg.Mangas.search': 'Filtrar mangas por título, mangaka o género...', 'cfg.Mangas.add': 'Buscar manga o URL...',
        'cfg.Coleccionables.search': 'Filtrar coleccionables por título, tipo o colección...', 'cfg.Coleccionables.add': 'Nombre, barcode o URL...',
        'auth.login': 'Entrar', 'auth.signup': 'Crear cuenta', 'auth.recover': 'Recuperar',
        'auth.pass': 'Contraseña', 'auth.pass6': 'Contraseña (mín. 6)', 'auth.yourname': 'Tu nombre',
        'auth.magic': 'Enviar enlace mágico', 'auth.sendlink': 'Enviar enlace',
        'auth.recoverdesc': 'Te enviaremos un enlace para restablecer tu contraseña.',
        'auth.err.emailpass': 'Escribe email y contraseña.', 'auth.err.req': 'Email y contraseña son obligatorios.',
        'auth.err.pass6': 'La contraseña debe tener al menos 6 caracteres.', 'auth.err.email': 'Escribe tu email.',
        'auth.msg.created': 'Cuenta creada — revisa tu email para confirmarla y luego entra.',
        'auth.msg.magic': 'Revisa tu email — enlace enviado.', 'auth.msg.recover': 'Enlace de recuperación enviado — revisa tu email.',
        'auth.reset.title': 'Elige tu nueva contraseña', 'auth.reset.pass1': 'Nueva contraseña (mín. 6)',
        'auth.reset.pass2': 'Repite la contraseña', 'auth.reset.save': 'Guardar y entrar',
        'auth.err.min6': 'Mínimo 6 caracteres.', 'auth.err.mismatch': 'Las contraseñas no coinciden.',
        'auth.err.generic': 'Error de conexión — inténtalo de nuevo.',
        'land.tagline': 'Entretenimiento <b>compartido</b>',
        'land.f1t': 'Coincidencia', 'land.f2t': 'Catálogo', 'land.f3t': 'Progreso', 'land.f4t': 'WebApp', 'modal.papelera': 'Papelera de Reciclaje', 'modal.match': 'Match de Pareja', 'modal.vinculos': 'Vínculos',
        'pa.pendiente': 'Pendiente', 'pa.sinnota': 'Sin nota', 'pa.wish': 'Marcar como deseado',
        'st.nojugado': 'Pendiente / No jugado', 'st.enproceso': 'En proceso', 'st.completado': 'Completado',
        'pa.progph': 'Progreso (ej. T2 E04)...', 'pa.chaps': 'Capítulos leídos', 'pa.chapstotal': 'Total manual',
        'pa.horas': 'Horas jugadas', 'pa.ttb': 'est. IGDB: {m}h principal · {c}h completista', 'pa.ttbmine': 'llevas {h}h · {p}% del principal',
        'pa.leidos': 'Leídos', 'pa.total': 'Total', 'pa.noteph': 'Apunte rápido de {n}...', 'btn.send': 'Enviar',
        'err.prefix': 'Error: ', 'err.generic': 'Error', 'err.itemnf': 'Item no encontrado en el catálogo.', 'err.itemnf2': 'Item no encontrado.',
        'err.elemnf': 'No se encontró el elemento.', 'err.owntrack': 'Solo puedes editar tu propio tracking.',
        'err.noname': 'El nombre no puede estar vacío.', 'err.nouser': 'El usuario no puede estar vacío (solo a-z, 0-9 y _).',
        'toast.copied': 'Código copiado.', 'toast.profile': 'Perfil guardado.', 'toast.savefail': 'No se pudo guardar el cambio.',
        'toast.movido': 'Movido a la papelera.', 'toast.noelim': 'No se pudo eliminar', 'confirm.papelera': '¿Mover a la Papelera?',
        'confirm.title': 'Mover a la papelera', 'confirm.msg': '«{title}» irá a la papelera. Podrás restaurarlo cuando quieras.',
        'confirm.move': 'Mover', 'confirm.cancel': 'Cancelar', 'confirm.yes': 'Aceptar',
        'toast.actualizada': 'Ficha actualizada.', 'toast.errupd': 'Error al actualizar', 'toast.actualizando': 'Actualizando...',
        'toast.repair': 'Reparar / Actualizar Metadata', 'toast.conn': 'Conexión restablecida.',
        'toast.offline': 'Sin conexión — modo solo lectura.', 'toast.offupd': 'Sin conexión para actualizar — mostrando datos guardados.',
        'toast.statsupd': 'Actualizando estadísticas...', 'toast.reintentar': 'Reintentar',
        'toast.errload': 'No se pudieron cargar los elementos', 'toast.addreq': 'Escribe un nombre, ID o URL.', 'toast.lsquota': 'Almacenamiento local lleno — los datos pueden no guardarse.',
        'toast.busy': 'Buscando coincidencias...', 'toast.timeout': 'Tiempo agotado. Intenta de nuevo.',
        'toast.noresults': 'Sin resultados.', 'toast.addbtn': '+ Añadir', 'toast.noadd': 'No se pudo añadir',
        'toast.vincacept': 'Vínculo aceptado.', 'toast.rechazada': 'Solicitud rechazada.',
        'toast.itemadded': 'Elemento añadido a tu biblioteca.', 'toast.visupd': 'Visibilidad actualizada.',
        'toast.privupd': 'Privacidad actualizada.', 'btn.papelera': 'Mover a Papelera', 'pa.deseado': 'En deseados', 'err.pause': 'El servicio está despertando — puede tardar ~30 segundos. Reintentando…', 'prof.userused': 'Ese usuario ya está en uso.',
        'ext.steam': 'Ver en Steam', 'ext.tmdb': 'Ver en TMDB', 'ext.anilist': 'Ver en AniList',
        'ext.anisearch': 'Buscar en AniList',
        'vinc.loading': 'Cargando…', 'vinc.mycode': 'Mi código de invitación',
        'vinc.mycodedesc': 'Comparte este código — la otra persona lo introduce en su perfil.', 'vinc.nodisp': 'No disponible.',
        'vinc.addlink': 'Añadir vínculo', 'vinc.codeph': 'Código',
        'vinc.nameph': 'Nombre del vínculo (ej. Vecino, Compañero de trabajo…)', 'vinc.requests': 'Solicitudes recibidas',
        'vinc.accept': 'Aceptar', 'vinc.reject': 'Rechazar', 'vinc.sentwait': 'Enviadas (esperando respuesta)',
        'vinc.linked': 'Vinculados', 'vinc.nolink': 'Sin vínculos aceptados todavía.', 'vinc.shared': 'Elementos compartidos',
        'vinc.de': 'de', 'vinc.waiting': '(esperando)', 'vinc.errcode': 'Escribe un código.', 'vinc.sending': 'Enviando…',
        'vinc.sentok': 'Solicitud enviada.', 'vinc.user': 'Usuario', 'vinc.visib': 'Visibilidad',
        'vinc.item': 'Item', 'vinc.someone': 'alguien', 'lt.pareja': 'Pareja', 'lt.familia': 'Familia', 'lt.amigo': 'Amigo', 'lt.custom': 'Personalizado',
        'vf.status': 'Estado', 'vf.rating': 'Valoración', 'vf.wishlist': 'Deseado', 'vf.progress': 'Progreso', 'vf.notes': 'Notas', 'vf.edition': 'Edición',
        'vis.none': 'Sin vínculo activo.', 'vis.dir': 'Dirección', 'vis.cat': 'Categoría',
        'vis.you_to': 'Yo → {n}', 'vis.them_to': '{n} → yo',
        'vis.fields': 'Campos visibles', 'vis.you': 'lo que tú compartes', 'vis.them': 'lo que te comparte',
        'vis.hint': 'Aplica a todas las personas de ese tipo de vínculo según su propia matriz — esto edita solo esta relación.',
        'vis.owneronly': 'Solo {n} puede cambiar lo que comparte contigo.',
        'touch.title': 'Actividad', 'touch.btn': 'Toques', 'touch.sendto': 'Reacciona a este item',
        'touch.hint': 'Los toques aparecen en la actividad de la otra persona; algunos actualizan su biblioteca.',
        'touch.noteph': 'Nota opcional…', 'touch.neednote': 'Escribe una nota para este toque.',
        'touch.sent': 'Toque enviado.', 'touch.toast': 'Toque enviado.', 'touch.empty': 'Sin actividad todavía. Cuando alguien reaccione a tus items, aparecerá aquí.',
        'touch.now': 'ahora', 'touch.min': 'hace {n} min', 'touch.hours': 'hace {n} h', 'touch.days': 'hace {n} d',
        'touch.noitem': 'No se pudo abrir el item.',
        'touch.t.interested': 'Me interesa', 'touch.t.save': 'Guardar', 'touch.t.note': 'Nota', 'touch.t.later': 'Luego',
        'touch.t.react_good': 'Buena elección', 'touch.t.react_funny': 'Divertido', 'touch.t.react_love': 'Te quiero',
        'touch.t.watching_now': 'La estoy viendo', 'touch.t.date_night': 'Cita', 'touch.t.inside': 'Entre nosotros',
        'touch.t.miss_you_note': 'Te echo de menos',
        'touch.tab.act': 'Actividad', 'touch.tab.vinc': 'Vínculos',
        'touch.vinc.links': 'Vínculos', 'touch.vinc.empty': 'Sin solicitudes pendientes. Todo al día.',
        'touch.vinc.manage': 'Gestionar vínculos',
        'sh.privacy': 'Privacidad de tu tracking', 'sh.private': 'Privado — nadie ve esto', 'sh.visible': 'Visible para',
        'sh.all': 'Todos mis vínculos', 'sh.nolink': 'Sin vínculos aceptados — solo tú verás esto.',
        'sh.hint': 'El candado es solo para ti — los demás nunca ven que existe.', 'sh.privatebtn': 'Privado',
        'sh.person': 'persona', 'sh.people': 'personas', 'sh.links': 'Vínculos',
        'send.to': 'Enviar este elemento a', 'send.nolink': 'No tienes vínculos aceptados.',
        'send.hint': 'Te llega una solicitud — al aceptarla, el elemento aparece en su biblioteca.',
        'send.sent': 'Enviado a {n} — esperando confirmación.', 'send.toast': 'Elemento enviado a {n}', 'send.person': 'la persona',
        'st.todos': 'Todos', 'st.edit': 'Editar perfil', 'st.total': 'Biblioteca Total', 'st.items': 'Elementos registrados',
        'st.comp': 'Completados', 'st.compdesc': 'Fines de obra alcanzados', 'st.proc': 'En Proceso', 'st.procdesc': 'Actualmente activos',
        'st.wish': 'Lista de Deseados', 'st.wishdesc': 'Guardados en wishlist', 'st.avg': 'Nota Media Otorgada',
        'st.avgdesc': 'Basado en valoraciones', 'st.horas': 'Horas Jugadas', 'st.horasdesc': 'Total declarado en Juegos', 'st.havg': '· Ø {h} h por completado', 'st.upcoming': 'Próximos Estrenos', 'st.upcomingdesc': 'Wishlist con fecha ≤ 90 días',
        'st.balance': 'Balance y Retos', 'st.compacc': 'Completados acumulados', 'st.expand': 'Desplegar',
        'st.breakdown': 'Desglose general:', 'st.noteavg': 'nota media', 'st.ratings': 'valoraciones',
        'st.more': '…y {n} más', 'st.nofecha': '{n} en wishlist sin fecha confirmada',
        'st.noup': 'Nada en wishlist con estreno en los próximos 90 días.', 'st.balperson': 'Balance por persona',
        'st.retos': 'Retos automáticos', 'st.retowish': 'Vaciar {n} títulos de tu wishlist este mes',
        'st.retocomp': 'Meta {y}: llegar a 10 completados', 'st.retorate': 'Subir tu nota media por encima de 7',
        'st.retosobra': '¡Vas sobrado! Mantén el ritmo.', 'st.backlog': '{n}% de tu backlog+cosechados resueltos',
        'match.coinc': 'Coincidencia', 'match.none': 'No hay coincidencias en esta categoría.',
        'pb.empty': 'Papelera vacía', 'pb.desc': 'Los elementos que elimines aparecerán aquí por 30 días.',
        'pb.restore': 'Restaurar', 'pb.errload': 'No se pudo cargar la papelera', 'pb.restored': 'Restaurado en {c}',
        'pb.errrestore': 'No se pudo restaurar el elemento.', 'pb.none': 'No hay elementos para elegir.', 'pb.picked': 'Elegido: {t}',
        'grid.empty': 'Nada por aquí todavía', 'grid.emptydesc': 'Prueba ajustando los filtros o añade tu primer elemento desde el buscador.',
        'grid.more': 'Cargando más...', 'grid.author': 'Autor por definir', 'grid.pend': 'Pendiente',
        'grid.serie': 'Serie', 'grid.pelicula': 'Película',
        'upd.load': 'Cargando updates...', 'upd.none': 'Sin noticias en Steam para este juego.', 'ed.load': 'Cargando ediciones...', 'ed.none': 'Sin ediciones en OpenLibrary.', 'ed.edition': 'Edición', 'ed.transl': 'Trad: ', 'ed.read': 'Leer ↗',
        'ed.mine': 'Marcar como mía', 'ed.mineon': 'Tu edición', 'ed.customph': 'Otra edición (texto libre)...', 'ed.custombtn': 'Guardar',
        'rv.load': 'Cargando reseñas...', 'rv.none': 'Sin datos de reseñas.', 'rv.pos': 'positivas', 'rv.neg': 'negativas', 'rv.total': 'total', 'rv.30d': 'en 30d', 'rv.vs30d': 'vs 30d',
        'rv.t0': 'Muy negativas', 'rv.t1': 'Mayormente negativas', 'rv.t2': 'Neutras', 'rv.t3': 'Mayormente positivas', 'rv.t4': 'Muy positivas',
        'trail.show': 'Ver Tráiler', 'trail.hide': 'Ocultar Tráiler', 'ficha.ver': 'Ver ficha', 'ficha.more': 'Más info',
        'ficha.tech': 'Ver ficha técnica completa', 'cap.title': 'Capturas',
        'md.fuente': 'Fuente', 'md.secficha': 'Datos del ítem', 'md.secattr': 'Atributos',
        'md.seceje': 'Tu ejemplar', 'md.anio': 'Año', 'md.coleccion': 'Colección / Set',
        'md.piezas': 'Piezas', 'md.ncolec': 'Nº colección', 'md.raro': 'Rareza',
        'md.codigo': 'Barcode / EAN', 'md.posesion': 'Posesión', 'md.condicion': 'Condición',
        'md.valor': 'Valor', 'md.proveedor': 'Proveedor', 'md.datos': 'Datos',
        'md.tracklist': 'Tracklist', 'md.codset': 'Código set', 'md.notasf': 'Notas',
        'cm.title': 'Añadir coleccionable', 'cm.ftitle': 'Título *', 'cm.ph.title': 'Ej: LEGO Star Wars AT-AT',
        'cm.fsubtype': 'Subtipo', 'cm.fyear': 'Año', 'cm.fcollection': 'Colección / Set',
        'cm.ph.collection': 'Ej: Marvel, Base Set…', 'cm.fnum': 'Nº colección', 'cm.ph.num': 'Ej: 35, 001/185',
        'cm.frarity': 'Rareza', 'cm.fpieces': 'Piezas', 'cm.ph.pieces': 'Ej: 1876',
        'cm.fbarcode': 'Barcode / EAN / UPC', 'cm.ph.barcode': 'Ej: 673419357841',
        'cm.fpublisher': 'Editorial / Fabricante', 'cm.ph.publisher': 'Ej: Funko, LEGO, Panini…',
        'cm.fcover': 'URL de portada (opcional)', 'cm.fdesc': 'Descripción (opcional)',
        'cm.ph.desc': 'Flavor text, notas de diseño…', 'cm.fownership': 'Estado', 'cm.fcondition': 'Condición',
        'cm.fvalue': 'Valor estimado (€)', 'cm.fnotes': 'Notas (opcional)', 'cm.ph.notes': 'Detalles adicionales...',
        'cm.cancel': 'Cancelar', 'cm.save': 'Guardar', 'cm.saving': 'Guardando...',
        'cm.edit': 'Editar ficha', 'cm.edittitle': 'Editar coleccionable',
        'cm.saveedit': 'Guardar cambios', 'cm.updated': '¡Ficha actualizada!',
        'cm.errtitle': 'Introduce un título', 'cm.added': '¡Añadido!', 'cm.erradd': 'Error al añadir',
        'cm.st.lego': 'LEGO', 'cm.st.juego_mesa': 'Juego de mesa', 'cm.st.figura': 'Figura',
        'cm.st.funko': 'Funko Pop', 'cm.st.rompecabezas': 'Rompecabezas', 'cm.st.tcg': 'TCG (cartas)',
        'cm.st.miniatura': 'Miniatura', 'cm.st.blind_box': 'Blind box', 'cm.st.vinilo': 'Vinilo',
        'cm.st.memorabilia': 'Memorabilia', 'cm.st.otro': 'Otro',
        'cm.o.tengo': 'Tengo', 'cm.o.quiero': 'Quiero', 'cm.o.vendido': 'Vendido',
        'cm.r.common': 'Común', 'cm.r.uncommon': 'Poco común', 'cm.r.rare': 'Rara',
        'cm.r.ultra_rare': 'Ultra-rara', 'cm.r.chase': 'Chase / Exclusiva', 'cm.r.holo': 'Holo / Foil',
        'cm.r.first_edition': '1ª edición', 'cm.r.serialized': 'Serializado', 'cm.r.variant': 'Variante',
        'cm.c.new_sealed': 'Nuevo sellado', 'cm.c.new_open': 'Nuevo abierto',
        'cm.c.used_good': 'Usado bueno', 'cm.c.used_fair': 'Usado regular', 'cm.c.damaged': 'Dañado',
        'imp.title': 'Importar items', 'imp.fields': 'Campos CSV (en orden):', 'imp.example': 'Ejemplo CSV:',
        'imp.states': 'Estados:', 'imp.formats': 'Formatos soportados:',
        'imp.fmtcsv': 'columnas separadas por coma', 'imp.fmtjson': 'array de objetos',
        'imp.drop': 'Arrastra un archivo CSV/JSON aquí', 'imp.click': 'o haz click para seleccionar',
        'imp.empty': 'Archivo vacío o inválido', 'imp.detected': 'items detectados',
        'imp.processing': 'Procesando...', 'imp.imported': 'importados', 'imp.errors': 'errores',
        'imp.done': 'items importados',
        'fl.todos': 'Todos', 'fl.allf': 'Todas', 'fl.cualquiera': 'Cualquiera', 'fl.ninguno': 'Ninguno',
        'fl.todosigual': 'Todos por igual', 'fl.solo': 'Solo {n}', 'fl.nota': 'Nota de {n}',
        'fl.todasnotas': 'Todas las notas', 'fl.nota5': '5+ (5/10 o superior)', 'fl.nota7': '7+ (7/10 o superior)', 'fl.nota9': '9+ (9/10 o superior)',
        'fl.coop': 'Cualquier Co-op', 'fl.unplayer': 'Un jugador', 'fl.multi': 'Multijugador', 'fl.verif': 'Verificado',
        'fl.playable': 'Jugable', 'fl.free': 'Gratis', 'fl.paid': 'De Pago', 'fl.pelicula': 'Películas', 'fl.serie': 'Series',
        'fl.anime': 'Anime', 'fl.emision': 'En emisión', 'fl.finalizada': 'Finalizada', 'fl.finalizado': 'Finalizado',
        'fl.corto': 'Corto (< 250 págs)', 'fl.medio': 'Medio (250 - 500)', 'fl.largo': 'Largo (> 500 págs)',
        'fl.ext': 'Extensión', 'fl.modo': 'Modo / Co-op', 'fl.deck': 'Steam Deck', 'fl.precio': 'Precio',
        'fl.tipo': 'Tipo', 'fl.plataforma': 'Plataforma', 'fl.estado': 'Estado', 'fl.demog': 'Demografía',
        'pf.display': 'Nombre público', 'pf.username': 'Usuario', 'pf.invite': 'Código de vinculación',
        'pf.logout': 'Cerrar sesión', 'pf.save': 'Guardar cambios', 'pf.copy': 'Copiar', 'prof.reload': 'Usuario actualizado — recargando…',
        'nt.title': 'Notificaciones', 'nt.desc': 'Avisos de lanzamientos y recordatorios. Se envían por Discord si configuras un webhook.',
        'nt.enabled': 'Activar notificaciones', 'nt.enabledhint': 'Apagado = no se envía nada, aunque tengas webhook o push configurados.',
        'nt.releases': 'Lanzamientos próximos', 'nt.releaseshint': 'Juegos, series, libros y cómics que estrenan pronto en tus listas.',
        'nt.reminders': 'Recordatorios', 'nt.remindershint': 'Resumen semanal de items que llevas tiempo sin tocar.',
        'nt.partner': 'Actividad de tu pareja', 'nt.partnerhint': 'Cuando un usuario vinculado avance en items que comparten.',
        'nt.prices': 'Ofertas de precio', 'nt.priceshint': 'Juegos de tu lista de deseados que caen a su mínimo histórico.',
        'nt.discord': 'Webhook de Discord', 'nt.webhookph': 'https://discord.com/api/webhooks/…',
        'nt.webhookhint': 'En Discord: Ajustes del canal → Integraciones → Webhooks → Copiar URL. Vacío = sin avisos.',
        'nt.push': 'Notificaciones del navegador', 'nt.pushhint': 'Avisos push en este dispositivo. Requiere permiso del navegador y service worker.',
        'nt.pushunsupported': 'Este navegador no soporta notificaciones push.',
        'nt.pushon': 'Activadas en este dispositivo.',
        'nt.pushdenied': 'Permiso denegado — actívalo en los ajustes del navegador.',
        'nt.pushok': 'Notificaciones push activadas',
        'nt.pushfail': 'No se pudo activar. Inténtalo de nuevo.',
        'ch.title': 'Retos anuales', 'ch.edit': 'Editar metas', 'ch.save': 'Guardar', 'ch.cancel': 'Cancelar',
        'ch.nogoal': 'Aún no tienes metas para {year}. Pulsa "Editar metas" para definir cuántos items quieres completar por categoría.',
        'ch.editing': 'Metas para {year}', 'ch.have': 'llevas {n}', 'ch.horas': 'Horas jugadas (Juegos)',
        'mods.nameph': 'Nombre del mod', 'mods.verph': 'Versión del juego (ej. v1.7.9b)', 'mods.urlph': 'URL del mod',
        'mods.notesph': 'Notas (load order, dependencias...)', 'mods.save': 'Guardar mod', 'mods.noversion': 'Sin versión',
        'mods.noname': 'Ponle nombre al mod.', 'btn.cerrar': 'Cerrar', 'btn.guardar': 'Guardar',
        'mods.saved': 'Mod guardado.', 'chap.autoapi': 'Auto API (semanal)', 'chap.auto': 'Auto',
        'chap.unknown': 'Desconocido', 'chap.manual': 'Total editable',
        'sh.withn': 'Con {n} {w}', 'upd.hist': 'Historial de Updates', 'ed.btn': 'Ediciones', 'rv.btn': 'Reseñas Steam',
        'fl.nota_min': 'Nota Mínima', 'st.comp_lc': 'completados', 'st.proc_lc': 'en proceso',
        'st.showing': 'Mostrando', 'st.deseados': 'Deseados',
        'upd.hide': 'Ocultar Updates', 'ed.hide': 'Ocultar Ediciones', 'rv.hide': 'Ocultar Reseñas',
        'md.singenres': 'Sin géneros', 'md.sindesc': 'Sin descripción.', 'md.sintitulo': 'Sin título',
        'md.pricelow': 'mín. histórico: {p}{d} · {s} · {f}',
        'st.dec': 'Disminuir', 'st.inc': 'Aumentar',
        'md.tipo': 'Tipo', 'md.duracion': 'Duración / Temporadas', 'md.plataformas': 'Plataformas',
        'md.autor': 'Autor', 'md.lanz': 'Lanzamiento / Fecha', 'md.editorial': 'Editorial / Estudio',
        'md.build': 'Build Estable', 'md.fechabuild': 'Fecha Build', 'md.beta': 'Beta',
        'md.notap': 'Nota Parche', 'md.modos': 'Modos', 'md.steamdeck': 'Steam Deck', 'md.dlcs': 'DLCs',
        'md.tags': 'Tags', 'md.paginas': 'Páginas', 'md.capstot': 'Capítulos Totales',
        'md.puntuacion': 'Puntuación', 'md.tomos': 'Tomos / Capítulos', 'md.demografia': 'Demografía', 'md.id': 'ID',
        'md.nfEn': 'Sin versión en inglés — pulsa Reparar para completarla', 'md.nfEs': 'Sin versión en español — pulsa Reparar para completarla',
        'md.nfAny': 'Ficha sin datos bilingües — pulsa Reparar para obtener ambos idiomas',
        'mods.empty': 'Sin mods guardados todavía.', 'mods.unit': ' mod', 'mods.tablist': 'Mis Mods', 'mods.tabform': '+ Agregar',
        'mods.unitp': ' mods', 'mods.src_otra': 'Otra URL', 'btn.open': 'Abrir', 'btn.del': 'Eliminar',
        'match.desc': 'Elementos que ambos tienen en estado Pendiente o en su Lista de Deseados:'
      },
      en: {
        'cat.Juegos': 'Games', 'cat.Peliculas_Series': 'Movies & TV', 'cat.Libros': 'Books',
        'cat.Mangas': 'Manga', 'cat.Coleccionables': 'Collectibles', 'menu.match': "Couple's Match", 'menu.random': 'Random pick', 'menu.sync': 'Sync',
        'menu.papelera': 'Trash', 'menu.vinculos': 'Links', 'menu.perfil': 'My profile',
        'menu.lanzamientos': 'Upcoming releases', 'modal.lanzamientos': 'Upcoming releases',
        'cal.all': 'All', 'cal.sets': 'TCG sets', 'cal.itemsempty': 'No upcoming releases in your library.',
        'cal.wish': 'In wishlist',
        'cal.empty': 'No upcoming releases.', 'cal.emptydesc': 'Upcoming Magic and Pokémon sets will appear here.',
        'cal.err': 'Could not load releases', 'cal.ver': 'View source',
        'bk.title': 'Backup', 'bk.desc': 'Download your library or restore it from a .json file.',
        'bk.download': 'Download backup', 'bk.choose': 'Choose file…', 'bk.downloaded': 'Backup downloaded',
        'bk.fileinfo': 'v{v} · exported {d} · {n} items',
        'bk.mode.merge': 'Merge — adds and updates without deleting',
        'bk.mode.replace': 'Replace — wipes your current library',
        'bk.preview': 'Preview', 'bk.restore': 'Restore', 'bk.previewing': 'Calculating…',
        'bk.restoring': 'Restoring…', 'bk.res': '{a} new · {u} updated · {s} skipped',
        'bk.errfile': 'Invalid or corrupt file', 'bk.warnreplace': 'This will wipe your entire current library. This cannot be undone.',
        'bk.confirmreplace': 'Confirm replace', 'bk.done': 'Library restored', 'bk.err': 'Restore failed',
        'menu.lang': 'Español', 'menu.privacy': 'Privacy', 'menu.discord': 'Discord',
        'tip.filtros': 'Filters & Sort', 'tip.menu': 'Menu', 'tip.limpiar': 'Clear', 'tip.buscar': 'Search or add', 'tip.manual': 'Add manually', 'menu.import': 'Import', 'menu.install': 'Install app', 'st.global': 'Global',
        'modal.install': 'Install NexusLib',
        'inst.desc': 'Put NexusLib on your home screen as an app: quick access, full screen and works offline.',
        'inst.btn': 'Install now', 'inst.already': 'NexusLib is already installed — open it from your home screen.',
        'inst.ios.title': 'iPhone / iPad (Safari)',
        'inst.ios.s1': 'Tap the Share button (the square with the arrow).',
        'inst.ios.s2': 'Scroll and choose «Add to Home Screen».',
        'inst.ios.s3': 'Tap «Add» at the top right.',
        'inst.and.title': 'Android (Chrome)',
        'inst.and.m1': 'Open the Chrome ⋮ menu.',
        'inst.and.m2': 'Choose «Install app» or «Add to Home screen».',
        'inst.and.m3': 'Confirm «Install».',
        'inst.desk.title': 'Desktop (Chrome / Edge)',
        'inst.desk.s1': 'Click the install icon in the address bar (or menu ⋮ → «Install NexusLib»).',
        'inst.desk.s2': 'Confirm «Install» — a shortcut with its own icon is created.',
        'inst.other': 'Your browser cannot install directly — use Chrome, Edge or Safari for the best experience.',
        'filter.deseados': 'Wishlist', 'filter.ordenar': 'Sort by',
        'sort.az': 'Alphabetical (A - Z)', 'sort.za': 'Alphabetical (Z - A)', 'sort.recientes': 'Recently added', 'sort.puntuacion': 'Rating',
        'filter.limpiar': 'Clear Filters', 'progress.init': 'Starting...',
        'cfg.Juegos.label': 'Games', 'cfg.Peliculas_Series.label': 'Movies & TV', 'cfg.Libros.label': 'Books',
        'cfg.Mangas.label': 'Manga', 'cfg.Coleccionables.label': 'Collectibles', 'cfg.Estadisticas.label': 'Profile',
        'cfg.Juegos.search': 'Filter games by title, dev, genre or tag...', 'cfg.Juegos.add': 'AppID, URL or name...',
        'cfg.Peliculas_Series.search': 'Filter movies, shows and anime...', 'cfg.Peliculas_Series.add': 'Search movie, show or URL...',
        'cfg.Libros.search': 'Filter books by title, author or genre...', 'cfg.Libros.add': 'Search book, author or ISBN...',
        'cfg.Mangas.search': 'Filter manga by title, mangaka or genre...', 'cfg.Mangas.add': 'Search manga or URL...',
        'cfg.Coleccionables.search': 'Filter collectibles by title, type or set...', 'cfg.Coleccionables.add': 'Name, barcode or URL...',
        'auth.login': 'Log in', 'auth.signup': 'Sign up', 'auth.recover': 'Recover',
        'auth.pass': 'Password', 'auth.pass6': 'Password (min. 6)', 'auth.yourname': 'Your name',
        'auth.magic': 'Send magic link', 'auth.sendlink': 'Send link',
        'auth.recoverdesc': "We'll email you a link to reset your password.",
        'auth.err.emailpass': 'Enter email and password.', 'auth.err.req': 'Email and password are required.',
        'auth.err.pass6': 'Password must be at least 6 characters.', 'auth.err.email': 'Enter your email.',
        'auth.msg.created': 'Account created — check your email to confirm it, then log in.',
        'auth.msg.magic': 'Check your email — link sent.', 'auth.msg.recover': 'Recovery link sent — check your email.',
        'auth.reset.title': 'Choose your new password', 'auth.reset.pass1': 'New password (min. 6)',
        'auth.reset.pass2': 'Repeat password', 'auth.reset.save': 'Save & log in',
        'auth.err.min6': 'Minimum 6 characters.', 'auth.err.mismatch': "Passwords don't match.",
        'auth.err.generic': 'Connection error — try again.',
        'land.tagline': 'Entertainment, <b>shared</b>',
        'land.f1t': 'Match', 'land.f2t': 'Catalog', 'land.f3t': 'Progress', 'land.f4t': 'WebApp', 'modal.papelera': 'Trash', 'modal.match': "Couple's Match", 'modal.vinculos': 'Links',
        'pa.pendiente': 'Pending', 'pa.sinnota': 'No rating', 'pa.wish': 'Mark as wanted',
        'st.nojugado': 'Pending / Not started', 'st.enproceso': 'In progress', 'st.completado': 'Completed',
        'pa.progph': 'Progress (e.g. S2 E04)...', 'pa.chaps': 'Chapters read', 'pa.chapstotal': 'Manual total',
        'pa.horas': 'Hours played', 'pa.ttb': 'IGDB est.: {m}h main · {c}h completionist', 'pa.ttbmine': 'yours {h}h · {p}% of main',
        'pa.leidos': 'Read', 'pa.total': 'Total', 'pa.noteph': 'Quick note for {n}...', 'btn.send': 'Send',
        'err.prefix': 'Error: ', 'err.generic': 'Error', 'err.itemnf': 'Item not found in catalog.', 'err.itemnf2': 'Item not found.',
        'err.elemnf': 'Item not found.', 'err.owntrack': 'You can only edit your own tracking.',
        'err.noname': 'Name cannot be empty.', 'err.nouser': 'Username cannot be empty (a-z, 0-9 and _ only).',
        'toast.copied': 'Code copied.', 'toast.profile': 'Profile saved.', 'toast.savefail': 'Could not save the change.',
        'toast.movido': 'Moved to trash.', 'toast.noelim': 'Could not delete', 'confirm.papelera': 'Move to Trash?',
        'confirm.title': 'Move to trash', 'confirm.msg': '"{title}" will go to the trash. You can restore it anytime.',
        'confirm.move': 'Move', 'confirm.cancel': 'Cancel', 'confirm.yes': 'OK',
        'toast.actualizada': 'Entry updated.', 'toast.errupd': 'Error updating', 'toast.actualizando': 'Updating...',
        'toast.repair': 'Repair / Update Metadata', 'toast.conn': 'Connection restored.',
        'toast.offline': 'Offline — read-only mode.', 'toast.offupd': 'Offline — showing saved data.',
        'toast.statsupd': 'Updating stats...', 'toast.reintentar': 'Retry',
        'toast.errload': 'Could not load items', 'toast.addreq': 'Enter a name, ID or URL.', 'toast.lsquota': 'Local storage full — data may not be saved.',
        'toast.busy': 'Searching...', 'toast.timeout': 'Timed out. Try again.',
        'toast.noresults': 'No results.', 'toast.addbtn': '+ Add', 'toast.noadd': 'Could not add',
        'toast.vincacept': 'Link accepted.', 'toast.rechazada': 'Request declined.',
        'toast.itemadded': 'Item added to your library.', 'toast.visupd': 'Visibility updated.',
        'toast.privupd': 'Privacy updated.', 'btn.papelera': 'Move to Trash', 'pa.deseado': 'In wishlist', 'err.pause': 'The service is waking up — may take ~30 seconds. Retrying…', 'prof.userused': 'That username is taken.',
        'ext.steam': 'View on Steam', 'ext.tmdb': 'View on TMDB', 'ext.anilist': 'View on AniList',
        'ext.anisearch': 'Search AniList',
        'vinc.loading': 'Loading…', 'vinc.mycode': 'My invite code',
        'vinc.mycodedesc': 'Share this code — the other person enters it in their profile.', 'vinc.nodisp': 'Not available.',
        'vinc.addlink': 'Add link', 'vinc.codeph': 'Code',
        'vinc.nameph': 'Link name (e.g. Neighbor, Coworker…)', 'vinc.requests': 'Incoming requests',
        'vinc.accept': 'Accept', 'vinc.reject': 'Decline', 'vinc.sentwait': 'Sent (waiting for reply)',
        'vinc.linked': 'Linked', 'vinc.nolink': 'No accepted links yet.', 'vinc.shared': 'Shared items',
        'vinc.de': 'from', 'vinc.waiting': '(waiting)', 'vinc.errcode': 'Enter a code.', 'vinc.sending': 'Sending…',
        'vinc.sentok': 'Request sent.', 'vinc.user': 'User', 'vinc.visib': 'Visibility',
        'vinc.item': 'Item', 'vinc.someone': 'someone', 'lt.pareja': 'Partner', 'lt.familia': 'Family', 'lt.amigo': 'Friend', 'lt.custom': 'Custom',
        'vf.status': 'Status', 'vf.rating': 'Rating', 'vf.wishlist': 'Wishlist', 'vf.progress': 'Progress', 'vf.notes': 'Notes', 'vf.edition': 'Edition',
        'vis.none': 'No active link.', 'vis.dir': 'Direction', 'vis.cat': 'Category',
        'vis.you_to': 'Me → {n}', 'vis.them_to': '{n} → me',
        'vis.fields': 'Visible fields', 'vis.you': 'what you share', 'vis.them': 'what they share',
        'vis.hint': 'Applies to everyone of that link type per their own matrix — this edits only this relationship.',
        'vis.owneronly': 'Only {n} can change what they share with you.',
        'touch.title': 'Activity', 'touch.btn': 'Reacts', 'touch.sendto': 'React to this item',
        'touch.hint': 'Touches show up in the other person\'s activity; some update their library.',
        'touch.noteph': 'Optional note…', 'touch.neednote': 'Write a note for this touch.',
        'touch.sent': 'Touch sent.', 'touch.toast': 'Touch sent.', 'touch.empty': 'No activity yet. When someone reacts to your items, it will show up here.',
        'touch.now': 'now', 'touch.min': '{n} min ago', 'touch.hours': '{n} h ago', 'touch.days': '{n} d ago',
        'touch.noitem': 'Could not open the item.',
        'touch.t.interested': 'Interested', 'touch.t.save': 'Save', 'touch.t.note': 'Note', 'touch.t.later': 'Later',
        'touch.t.react_good': 'Good pick', 'touch.t.react_funny': 'Funny', 'touch.t.react_love': 'Love you',
        'touch.t.watching_now': 'Watching now', 'touch.t.date_night': 'Date night', 'touch.t.inside': 'Just us',
        'touch.t.miss_you_note': 'Miss you',
        'touch.tab.act': 'Activity', 'touch.tab.vinc': 'Links',
        'touch.vinc.links': 'Links', 'touch.vinc.empty': 'No pending requests. All caught up.',
        'touch.vinc.manage': 'Manage links',
        'sh.privacy': 'Your tracking privacy', 'sh.private': 'Private — nobody sees this', 'sh.visible': 'Visible to',
        'sh.all': 'All my links', 'sh.nolink': 'No accepted links — only you will see this.',
        'sh.hint': 'The lock is just for you — others never see it exists.', 'sh.privatebtn': 'Private',
        'sh.person': 'person', 'sh.people': 'people', 'sh.links': 'Links',
        'send.to': 'Send this item to', 'send.nolink': 'You have no accepted links.',
        'send.hint': 'They get a request — once accepted, the item appears in their library.',
        'send.sent': 'Sent to {n} — waiting for confirmation.', 'send.toast': 'Item sent to {n}', 'send.person': 'them',
        'st.todos': 'All', 'st.edit': 'Edit profile', 'st.total': 'Total Library', 'st.items': 'Registered items',
        'st.comp': 'Completed', 'st.compdesc': 'Finished works', 'st.proc': 'In Progress', 'st.procdesc': 'Currently active',
        'st.wish': 'Wishlist', 'st.wishdesc': 'Saved in wishlist', 'st.avg': 'Average Rating Given',
        'st.avgdesc': 'Based on ratings', 'st.horas': 'Hours Played', 'st.horasdesc': 'Total declared in Games', 'st.havg': '· Ø {h} h per completed', 'st.upcoming': 'Upcoming Releases', 'st.upcomingdesc': 'Wishlist with date ≤ 90 days',
        'st.balance': 'Balance & Challenges', 'st.compacc': 'Cumulative completions', 'st.expand': 'Expand',
        'st.breakdown': 'General breakdown:', 'st.noteavg': 'average rating', 'st.ratings': 'ratings',
        'st.more': '…and {n} more', 'st.nofecha': '{n} in wishlist with no confirmed date',
        'st.noup': 'Nothing in wishlist releasing in the next 90 days.', 'st.balperson': 'Balance per person',
        'st.retos': 'Auto challenges', 'st.retowish': 'Clear {n} titles from your wishlist this month',
        'st.retocomp': 'Goal {y}: reach 10 completions', 'st.retorate': 'Raise your average rating above 7',
        'st.retosobra': "You're ahead! Keep it up.", 'st.backlog': '{n}% of your backlog+harvested resolved',
        'match.coinc': 'Match', 'match.none': 'No matches in this category.',
        'pb.empty': 'Trash empty', 'pb.desc': 'Deleted items will appear here for 30 days.',
        'pb.restore': 'Restore', 'pb.errload': 'Could not load trash', 'pb.restored': 'Restored to {c}',
        'pb.errrestore': 'Could not restore the item.', 'pb.none': 'No items to pick.', 'pb.picked': 'Picked: {t}',
        'grid.empty': 'Nothing here yet', 'grid.emptydesc': 'Try adjusting filters or add your first item from the search.',
        'grid.more': 'Loading more...', 'grid.author': 'Author TBD', 'grid.pend': 'Pending',
        'grid.serie': 'Series', 'grid.pelicula': 'Movie',
        'upd.load': 'Loading updates...', 'upd.none': 'No Steam news for this game.', 'ed.load': 'Loading editions...', 'ed.none': 'No editions in OpenLibrary.', 'ed.edition': 'Edition', 'ed.transl': 'Trans: ', 'ed.read': 'Read ↗',
        'ed.mine': 'Mark as mine', 'ed.mineon': 'Your edition', 'ed.customph': 'Other edition (free text)...', 'ed.custombtn': 'Save',
        'rv.load': 'Loading reviews...', 'rv.none': 'No review data.', 'rv.pos': 'positive', 'rv.neg': 'negative', 'rv.total': 'total', 'rv.30d': 'in 30d', 'rv.vs30d': 'vs 30d',
        'rv.t0': 'Very Negative', 'rv.t1': 'Mostly Negative', 'rv.t2': 'Mixed', 'rv.t3': 'Mostly Positive', 'rv.t4': 'Very Positive',
        'trail.show': 'Watch Trailer', 'trail.hide': 'Hide Trailer', 'ficha.ver': 'View entry', 'ficha.more': 'More info',
        'ficha.tech': 'View full specs', 'cap.title': 'Screenshots',
        'md.fuente': 'Source', 'md.secficha': 'Item data', 'md.secattr': 'Attributes',
        'md.seceje': 'Your copy', 'md.anio': 'Year', 'md.coleccion': 'Collection / Set',
        'md.piezas': 'Pieces', 'md.ncolec': 'Collector Nº', 'md.raro': 'Rarity',
        'md.codigo': 'Barcode / EAN', 'md.posesion': 'Ownership', 'md.condicion': 'Condition',
        'md.valor': 'Value', 'md.proveedor': 'Provider', 'md.datos': 'Data',
        'md.tracklist': 'Tracklist', 'md.codset': 'Set code', 'md.notasf': 'Notes',
        'cm.title': 'Add collectible', 'cm.ftitle': 'Title *', 'cm.ph.title': 'E.g.: LEGO Star Wars AT-AT',
        'cm.fsubtype': 'Subtype', 'cm.fyear': 'Year', 'cm.fcollection': 'Collection / Set',
        'cm.ph.collection': 'E.g.: Marvel, Base Set…', 'cm.fnum': 'Collector Nº', 'cm.ph.num': 'E.g.: 35, 001/185',
        'cm.frarity': 'Rarity', 'cm.fpieces': 'Pieces', 'cm.ph.pieces': 'E.g.: 1876',
        'cm.fbarcode': 'Barcode / EAN / UPC', 'cm.ph.barcode': 'E.g.: 673419357841',
        'cm.fpublisher': 'Publisher / Manufacturer', 'cm.ph.publisher': 'E.g.: Funko, LEGO, Panini…',
        'cm.fcover': 'Cover URL (optional)', 'cm.fdesc': 'Description (optional)',
        'cm.ph.desc': 'Flavor text, design notes…', 'cm.fownership': 'Status', 'cm.fcondition': 'Condition',
        'cm.fvalue': 'Estimated value (€)', 'cm.fnotes': 'Notes (optional)', 'cm.ph.notes': 'Additional details...',
        'cm.cancel': 'Cancel', 'cm.save': 'Save', 'cm.saving': 'Saving...',
        'cm.edit': 'Edit item', 'cm.edittitle': 'Edit collectible',
        'cm.saveedit': 'Save changes', 'cm.updated': 'Item updated!',
        'cm.errtitle': 'Enter a title', 'cm.added': 'Added!', 'cm.erradd': 'Error adding',
        'cm.st.lego': 'LEGO', 'cm.st.juego_mesa': 'Board game', 'cm.st.figura': 'Figure',
        'cm.st.funko': 'Funko Pop', 'cm.st.rompecabezas': 'Puzzle', 'cm.st.tcg': 'TCG (cards)',
        'cm.st.miniatura': 'Miniature', 'cm.st.blind_box': 'Blind box', 'cm.st.vinilo': 'Vinyl',
        'cm.st.memorabilia': 'Memorabilia', 'cm.st.otro': 'Other',
        'cm.o.tengo': 'Owned', 'cm.o.quiero': 'Want', 'cm.o.vendido': 'Sold',
        'cm.r.common': 'Common', 'cm.r.uncommon': 'Uncommon', 'cm.r.rare': 'Rare',
        'cm.r.ultra_rare': 'Ultra-rare', 'cm.r.chase': 'Chase / Exclusive', 'cm.r.holo': 'Holo / Foil',
        'cm.r.first_edition': '1st edition', 'cm.r.serialized': 'Serialized', 'cm.r.variant': 'Variant',
        'cm.c.new_sealed': 'New sealed', 'cm.c.new_open': 'New opened',
        'cm.c.used_good': 'Used good', 'cm.c.used_fair': 'Used fair', 'cm.c.damaged': 'Damaged',
        'imp.title': 'Import items', 'imp.fields': 'CSV fields (in order):', 'imp.example': 'CSV example:',
        'imp.states': 'Statuses:', 'imp.formats': 'Supported formats:',
        'imp.fmtcsv': 'comma-separated columns', 'imp.fmtjson': 'array of objects',
        'imp.drop': 'Drag a CSV/JSON file here', 'imp.click': 'or click to select',
        'imp.empty': 'Empty or invalid file', 'imp.detected': 'items detected',
        'imp.processing': 'Processing...', 'imp.imported': 'imported', 'imp.errors': 'errors',
        'imp.done': 'items imported',
        'fl.todos': 'All', 'fl.allf': 'All', 'fl.cualquiera': 'Any', 'fl.ninguno': 'None',
        'fl.todosigual': 'All equally', 'fl.solo': 'Only {n}', 'fl.nota': "{n}'s rating",
        'fl.todasnotas': 'All ratings', 'fl.nota5': '5+ (5/10 or higher)', 'fl.nota7': '7+ (7/10 or higher)', 'fl.nota9': '9+ (9/10 or higher)',
        'fl.coop': 'Any Co-op', 'fl.unplayer': 'Single player', 'fl.multi': 'Multiplayer', 'fl.verif': 'Verified',
        'fl.playable': 'Playable', 'fl.free': 'Free', 'fl.paid': 'Paid', 'fl.pelicula': 'Movies', 'fl.serie': 'TV Shows',
        'fl.anime': 'Anime', 'fl.emision': 'Airing', 'fl.finalizada': 'Finished', 'fl.finalizado': 'Completed',
        'fl.corto': 'Short (< 250 pgs)', 'fl.medio': 'Medium (250 - 500)', 'fl.largo': 'Long (> 500 pgs)',
        'fl.ext': 'Length', 'fl.modo': 'Mode / Co-op', 'fl.deck': 'Steam Deck', 'fl.precio': 'Price',
        'fl.tipo': 'Type', 'fl.plataforma': 'Platform', 'fl.estado': 'Status', 'fl.demog': 'Demographics',
        'pf.display': 'Display name', 'pf.username': 'Username', 'pf.invite': 'Link code',
        'pf.logout': 'Log out', 'pf.save': 'Save changes', 'pf.copy': 'Copy', 'prof.reload': 'Username updated — reloading…',
        'nt.title': 'Notifications', 'nt.desc': 'Release alerts and reminders. Sent via Discord if you set a webhook.',
        'nt.enabled': 'Enable notifications', 'nt.enabledhint': 'Off = nothing is sent, even with a webhook or push configured.',
        'nt.releases': 'Upcoming releases', 'nt.releaseshint': 'Games, shows, books and comics releasing soon in your lists.',
        'nt.reminders': 'Reminders', 'nt.remindershint': 'Weekly digest of items you have not touched in a while.',
        'nt.partner': 'Partner activity', 'nt.partnerhint': 'When a linked user makes progress on items you share.',
        'nt.prices': 'Price drops', 'nt.priceshint': 'Wishlisted games that hit their historical low.',
        'nt.discord': 'Discord webhook', 'nt.webhookph': 'https://discord.com/api/webhooks/…',
        'nt.webhookhint': 'In Discord: Channel settings → Integrations → Webhooks → Copy URL. Empty = no alerts.',
        'nt.push': 'Browser notifications', 'nt.pushhint': 'Push alerts on this device. Requires browser permission and service worker.',
        'nt.pushunsupported': 'This browser does not support push notifications.',
        'nt.pushon': 'Enabled on this device.',
        'nt.pushdenied': 'Permission denied — enable it in browser settings.',
        'nt.pushok': 'Push notifications enabled',
        'nt.pushfail': 'Could not enable. Try again.',
        'ch.title': 'Annual challenges', 'ch.edit': 'Edit goals', 'ch.save': 'Save', 'ch.cancel': 'Cancel',
        'ch.nogoal': 'No goals set for {year} yet. Tap "Edit goals" to define how many items you want to complete per category.',
        'ch.editing': 'Goals for {year}', 'ch.have': '{n} done', 'ch.horas': 'Hours played (Games)',
        'mods.nameph': 'Mod name', 'mods.verph': 'Game version (e.g. v1.7.9b)', 'mods.urlph': 'Mod URL',
        'mods.notesph': 'Notes (load order, dependencies...)', 'mods.save': 'Save mod', 'mods.noversion': 'No version',
        'mods.noname': 'Name the mod.', 'btn.cerrar': 'Close', 'btn.guardar': 'Save',
        'mods.saved': 'Mod saved.', 'chap.autoapi': 'Auto API (weekly)', 'chap.auto': 'Auto',
        'chap.unknown': 'Unknown', 'chap.manual': 'Editable total',
        'sh.withn': 'With {n} {w}', 'upd.hist': 'Update History', 'ed.btn': 'Editions', 'rv.btn': 'Steam Reviews',
        'fl.nota_min': 'Min rating', 'st.comp_lc': 'completed', 'st.proc_lc': 'in progress',
        'st.showing': 'Showing', 'st.deseados': 'Wishlisted',
        'upd.hide': 'Hide Updates', 'ed.hide': 'Hide Editions', 'rv.hide': 'Hide Reviews',
        'md.singenres': 'No genres', 'md.sindesc': 'No description.', 'md.sintitulo': 'Untitled',
        'md.pricelow': 'all-time low: {p}{d} · {s} · {f}',
        'st.dec': 'Decrease', 'st.inc': 'Increase',
        'md.tipo': 'Type', 'md.duracion': 'Runtime / Seasons', 'md.plataformas': 'Platforms',
        'md.autor': 'Author', 'md.lanz': 'Release / Date', 'md.editorial': 'Publisher / Studio',
        'md.build': 'Stable Build', 'md.fechabuild': 'Build Date', 'md.beta': 'Beta',
        'md.notap': 'Patch Note', 'md.modos': 'Modes', 'md.steamdeck': 'Steam Deck', 'md.dlcs': 'DLCs',
        'md.tags': 'Tags', 'md.paginas': 'Pages', 'md.capstot': 'Total Chapters',
        'md.puntuacion': 'Rating', 'md.tomos': 'Volumes / Chapters', 'md.demografia': 'Demographics', 'md.id': 'ID',
        'md.nfEn': 'No English version — press Repair to fetch it', 'md.nfEs': 'No Spanish version — press Repair to fetch it',
        'md.nfAny': 'Entry not bilingual yet — press Repair to fetch both languages',
        'mods.empty': 'No saved mods yet.', 'mods.unit': ' mod', 'mods.tablist': 'My Mods', 'mods.tabform': '+ Add',
        'mods.unitp': ' mods', 'mods.src_otra': 'Other URL', 'btn.open': 'Open', 'btn.del': 'Delete',
        'match.desc': 'Items both of you have as Pending or in your Wishlist:'
      }
    };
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
      'En emisión': 'Airing', 'Finalizada': 'Finished', 'Finalizado': 'Completed',
      'En proceso': 'In progress', 'Completado': 'Completed', 'Pendiente': 'Pending', 'No jugado': 'Not started',
      'Película': 'Movie', 'Serie': 'TV Series', 'Corto': 'Short', 'Novela': 'Novel', 'Cómic': 'Comic',
      'Verificado': 'Verified', 'Jugable': 'Playable', 'No compatible': 'Unsupported',
      'Desconocido': 'Unknown', 'Fuera de tienda': 'Delisted', 'Ninguno': 'None',
      'Próximamente': 'Coming soon', 'Cancelado': 'Cancelled', 'Cancelada': 'Cancelled',
      'En pausa': 'On hiatus', 'Estrenada': 'Released',
      'Sin sinopsis disponible.': 'No synopsis available.', 'Sin título': 'Untitled',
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
    function nexusLsSet(k, v) {
      try { localStorage.setItem(k, v); }
      catch (e) {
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
          document.getElementById('panel-filtros').classList.contains('open');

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
          const idx = CATEGORY_ORDER.indexOf(NEXUS.state.currentCategory);
          if (idx === -1) return;
          if (dx < 0 && idx < CATEGORY_ORDER.length - 1) {
            cambiarCategoria(CATEGORY_ORDER[idx + 1]);
          } else if (dx > 0 && idx > 0) {
            cambiarCategoria(CATEGORY_ORDER[idx - 1]);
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
      configurarFiltrosCategoria('Juegos');
      applyStaticI18n();
      cargarCategoria('Juegos', false);
      setTimeout(nexusSyncHeaderSpace, 50);
      ['Peliculas_Series', 'Libros', 'Mangas'].forEach(c => precargarCategoriaSilenciosa(c));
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
      'modal-install': function() { cerrarModalInstall(); }
    };
    function nexusOverlayOpen(id) {
      var el = document.getElementById(id);
      if (!el) return;
      var i = NEXUS.state._ovStack.indexOf(id);
      if (i !== -1) NEXUS.state._ovStack.splice(i, 1); // re-apertura: una sola entrada
      NEXUS.state._ovStack.push(id);
      el.style.display = 'flex';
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

      if (nexusOverlayCloseTop()) {
        history.pushState(null, '', window.location.href);
      }
      else if (NEXUS.state._touchInboxOpen) {
          cerrarTouchInbox();
          history.pushState(null, '', window.location.href);
        }
        else if (document.getElementById('menu-panel') && document.getElementById('menu-panel').classList.contains('open')) {
          cerrarMenuPanel();
          history.pushState(null, '', window.location.href);
        }
        else if (panelFiltros.classList.contains('open')) {
          panelFiltros.classList.remove('open');
          document.getElementById('btn-toggle-filtros').classList.remove('active');
          history.pushState(null, '', window.location.href);
        }
        else if (NEXUS.state.busquedaFiltroActiva || document.activeElement === document.getElementById('inputBuscar')) {
          NEXUS.state.busquedaFiltroActiva = false;
          document.getElementById('inputBuscar').blur();
          history.pushState(null, '', window.location.href);
        }
        else if (dropdown.classList.contains('open') || document.activeElement === document.getElementById('inputAgregar') || document.getElementById('add-wrapper-box').classList.contains('expanded')) {
          cerrarBusquedaAgregar();
          history.pushState(null, '', window.location.href);
        }
      });
      history.pushState(null, '', window.location.href);

      document.addEventListener('pointerdown', function(e) {
        var panel = document.getElementById('panel-filtros');
        var btn = document.getElementById('btn-toggle-filtros');
        if (panel.classList.contains('open') && !panel.contains(e.target) && !btn.contains(e.target)) {
          panel.classList.remove('open');
          btn.classList.remove('active');
        }
        var mPanel = document.getElementById('menu-panel');
        var mBtn = document.getElementById('btn-menu');
        if (mPanel && mPanel.classList.contains('open') && !mPanel.contains(e.target) && !(mBtn && mBtn.contains(e.target))) {
          cerrarMenuPanel();
        }
        var tBox = document.getElementById('touch-inbox');
        var tFab = document.getElementById('touch-fab');
        if (NEXUS.state._touchInboxOpen && tBox && !tBox.contains(e.target) && !(tFab && tFab.contains(e.target))) {
          cerrarTouchInbox();
        }
        var dd = document.getElementById('search-dropdown');
        var addWrap = document.querySelector('.add-wrapper');
        var addBox = document.getElementById('add-wrapper-box');
        if (addBox && addBox.classList.contains('expanded') && !addWrap.contains(e.target)) {
          cerrarBusquedaAgregar();
        } else if (dd && dd.classList.contains('open') && !addWrap.contains(e.target)) {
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
          nexusLsSet(nexusMediaTimeKey(cat), String(Date.now()));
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
        dd.innerHTML = '<div style="padding:12px;text-align:center;color:var(--accent);font-size:12px;">' + t('toast.busy') + '</div>';
        dd.classList.add('open');
      }
      autocompletarAgregarDebounced();
    }

    function cambiarCategoria(cat) {
      if (cat === NEXUS.state.currentCategory) return;
      var _prevIdx = CATEGORY_ORDER.indexOf(NEXUS.state.currentCategory);
      var _newIdx = CATEGORY_ORDER.indexOf(cat);
      var _dir = (_prevIdx !== -1 && _newIdx > _prevIdx) ? 'next' : (_prevIdx !== -1 ? 'prev' : '');
      NEXUS.state.currentCategory = cat;
      NEXUS.state.paginaActual = 1;
      window._pendingGridDir = _dir;
      window.scrollTo(0, 0);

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
        ['Juegos', 'Peliculas_Series', 'Libros', 'Mangas', 'Coleccionables'].forEach(c => precargarCategoriaSilenciosa(c));
        renderizarEstadisticas();
        setTimeout(nexusSyncHeaderSpace, 0);
        return;
      } else {
        document.body.classList.remove('view-stats');
        controlsBox.style.display = 'flex';
        statsView.style.display = 'none';
        grid.style.display = 'grid';
        setTimeout(nexusSyncHeaderSpace, 0);
      }

      var cfg = CAT_CONFIG[cat];
      document.getElementById('inputBuscar').value = '';
      document.getElementById('inputBuscar').placeholder = catText(cat, 'searchPlaceholder');
      syncSearchClearBtn();
      document.getElementById('inputAgregar').value = '';
      document.getElementById('inputAgregar').placeholder = catText(cat, 'addPlaceholder');
      cerrarBusquedaAgregar();
      
      // Mostrar/ocultar botón manual para Coleccionables
      var btnManual = document.getElementById('btn-add-manual');
      if (btnManual) btnManual.style.display = (cat === 'Coleccionables') ? 'inline-flex' : 'none';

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
      if (NEXUS.state.currentCategory === cat) {
        grid.innerHTML = nexusSkeletonGrid(8);
      }

      nexusApi.getItems(cat).then(function(lista) {
        NEXUS.state.itemsByCategory[cat] = Array.isArray(lista) ? lista : [];
        try {
          nexusLsSet(nexusMediaKey(cat), JSON.stringify(NEXUS.state.itemsByCategory[cat]));
          nexusLsSet(nexusMediaTimeKey(cat), String(Date.now()));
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
          showToast && showToast(off ? t('toast.offline') : (paused ? t('err.pause') : t('toast.offupd')), 'warning');
        }
      });
    }

    function forzarSincronizacion() {
      if (NEXUS.state.currentCategory === 'Estadisticas') {
        ['Juegos', 'Peliculas_Series', 'Libros', 'Mangas', 'Coleccionables'].forEach(c => cargarCategoria(c, true));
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
    // debe seguir su borde real o el grid queda tapado por el header
    function nexusSyncHeaderSpace() {
      // en vista Perfil el unico elemento común es la barra de categorias —
      // el espacio se mide desde ella, no desde todo el header
      var isStats = document.body.classList.contains('view-stats');
      var h = isStats ? document.querySelector('.category-tabs') : document.querySelector('.top-header');
      if (!h) return;
      var bottom = h.getBoundingClientRect().bottom;
      document.body.style.paddingTop = Math.max(40, bottom + (isStats ? 10 : 6)) + 'px';
    }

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
        var r = btn.getBoundingClientRect();
        panel.style.top = (r.bottom + 6) + 'px';
        panel.style.right = Math.max(8, window.innerWidth - r.right) + 'px';
        panel.classList.add('open');
        // en viewports bajos el panel no cabe bajo el boton: subirlo hasta
        // que su borde inferior quede dentro del viewport
        var maxTop = window.innerHeight - panel.offsetHeight - 8;
        if (r.bottom + 6 > maxTop) panel.style.top = Math.max(8, maxTop) + 'px';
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
    function menuRun(fn) {
      cerrarMenuPanel();
      if (typeof fn === 'string') fn = window[fn];
      if (typeof fn === 'function') setTimeout(fn, 50);
    }
    function menuIrEstadisticas() { cambiarCategoria('Estadisticas'); }
    function nexusSharePanelHide(k) { var p = nexusSharePanel(k); if (p) p.style.display = 'none'; }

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
      var el = t && t.closest ? t.closest('.cal-row[data-act][role="button"], .search-result-item[data-act]') : null;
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
      // data-act siempre añade el MouseEvent como último arg: sin este guard
      // noRender recibía el evento (truthy) y se saltaba filtrarItems()
      if (typeof noRender !== 'boolean') noRender = false;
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
      if (!noRender) filtrarItems();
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
    }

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
    function nexusJQ(v) { return JSON.stringify(v).replace(/'/g, '&#39;'); }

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

    NEXUS.state._nexusLastTouchTs = 0;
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
      var me = (NEXUS.state._personas || []).find(function(p) { return p.mine; });
      if (!me) return;
      var suf = me.suffix;
      var nuevo = !Boolean(it['deseado' + suf]);
      it['deseado' + suf] = nuevo;
      try { nexusLsSet(nexusMediaKey(NEXUS.state.currentCategory), JSON.stringify(NEXUS.state.itemsByCategory[NEXUS.state.currentCategory])); } catch (e) {}
      filtrarItems();
      nexusApi.guardarDeseadoItem(NEXUS.state.currentCategory, it.id, suf, nuevo).catch(function(){ showToast(t('toast.savefail'), 'error'); });
    }

    // pausa shimmer durante scroll — menos trabajo del main thread, menos checkerboarding en Android
    NEXUS.state._scrollPauseT = null;
    document.addEventListener('scroll', function() {
      document.documentElement.classList.add('scrolling');
      clearTimeout(NEXUS.state._scrollPauseT);
      NEXUS.state._scrollPauseT = setTimeout(function() { document.documentElement.classList.remove('scrolling'); }, 150);
    }, { passive: true });

    NEXUS.state._gridRendered = null; // {items, count} — para paginación incremental (append, no replaceChildren)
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
          var vis = it['visible' + p.suffix] !== false;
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
          topBadgeHTML = `<div class="top-badge">${svgIcon('i-manga', 'ico-sm')} ${escaparHTML(it.demografia)}</div>`;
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
      // data-act pasa el MouseEvent como último arg — normalizar a boolean
      if (typeof silencioso !== 'boolean') silencioso = false;
      var val = document.getElementById('inputAgregar').value.trim();
      if (!val) { if (!silencioso) showToast(t('toast.addreq'), 'warning'); return; }

      var esDirecto = false;
      if (NEXUS.state.currentCategory === 'Juegos' && (/^\d+$/.test(val) || val.includes('steampowered.com/app/'))) esDirecto = true;
      if (NEXUS.state.currentCategory === 'Peliculas_Series' && (/^(movie|tv)-\d+$/i.test(val) || val.includes('themoviedb.org/'))) esDirecto = true;
      if (NEXUS.state.currentCategory === 'Libros' && (/^OL\d+[WM]$/i.test(val) || /^(\d{10}|\d{13})$/.test(val.replace(/[-\s]/g, '')) || val.includes('openlibrary.org/'))) esDirecto = true;
      if (NEXUS.state.currentCategory === 'Mangas' && (/^(al-)?\d+$/i.test(val) || val.includes('myanimelist.net/manga/') || val.includes('anilist.co/manga/'))) esDirecto = true;

      if (esDirecto) { ejecutarAgregarDirecto(val); return; }

      activarModoBusquedaAgregar(true);

      var btn = document.getElementById('btn-add');
      var dd = document.getElementById('search-dropdown');
      btn.innerHTML = '...'; btn.disabled = true;
      dd.innerHTML = '<div style="padding:12px;text-align:center;color:var(--accent);font-size:12px;"">' + t('toast.busy') + '</div>';
      dd.classList.add('open');

      var finalizado = false;
      window._nexusSearchSeq = (window._nexusSearchSeq || 0) + 1;
      var mySeq = window._nexusSearchSeq;
      var timer = setTimeout(function() {
        if (finalizado || mySeq !== window._nexusSearchSeq) return;
        finalizado = true;
        btn.innerHTML = svgIcon('i-plus', 'ico-sm'); btn.disabled = false;
        dd.innerHTML = '<div style="padding:12px;text-align:center;color:var(--danger-text);font-size:12px;"">' + t('toast.timeout') + '</div>';
      }, 12000);

      nexusApi.buscarCatalogoExterno(NEXUS.state.currentCategory, val).then(function(resultados) {
        if (finalizado || mySeq !== window._nexusSearchSeq) return;
          finalizado = true; clearTimeout(timer);
          btn.innerHTML = svgIcon('i-plus', 'ico-sm'); btn.disabled = false;
          if (!resultados || resultados.length === 0) {
            dd.innerHTML = '<div style="padding:12px;text-align:center;color:var(--muted);font-size:12px;"">' + t('toast.noresults') + '</div>';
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
        btn.innerHTML = svgIcon('i-plus', 'ico-sm'); btn.disabled = false;
        dd.classList.remove('open');
        showToast(err.message, 'error');
      });
    }

    function ejecutarAgregarDirecto(idOUrl) {
      var btn = document.getElementById('btn-add');
      document.getElementById('search-dropdown').classList.remove('open');
      btn.innerHTML = '...'; btn.disabled = true;

      nexusApi.agregarItem(NEXUS.state.currentCategory, idOUrl).then(function(res) {
        btn.innerHTML = svgIcon('i-plus', 'ico-sm'); btn.disabled = false;
        if (res.success) {
          document.getElementById('inputAgregar').value = '';
          cerrarBusquedaAgregar();
          showToast(res.msg, 'success');
          forzarSincronizacion();
        } else {
          showToast(res.msg || t('toast.noadd'), 'warning');
        }
      }).catch(function(err) {
        btn.innerHTML = svgIcon('i-plus', 'ico-sm'); btn.disabled = false;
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

    // HTML de una sección de persona en el modal (dinámico multi-vínculo)
    // sinSummary=true en modo tabs: el resumen (sum-*) vive en el tab, no aqui
    function nexusPersonaAccordionHTML(p, esLectura, showProg, sinSummary) {
      var k = p.key, n = p.suffix, lbl = p.label || k;
      var jsN = String(n).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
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
            '<div style="font-size:11px;color:var(--muted);font-weight:700;margin-bottom:5px;display:flex;justify-content:space-between;align-items:center;gap:6px;">' +
              '<span style="display:inline-flex;align-items:center;gap:4px;"><svg class="ico ico-sm"><use href="#i-book"/></svg> ' + t('pa.chaps') + '</span>' +
              '<span id="chap-hint-' + k + '" style="color:var(--accent);">' + t('pa.chapstotal') + '</span></div>' +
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
              '<button type="button" id="btn-share-' + k + '" class="btn-text" style="flex:1;background:color-mix(in srgb, var(--bright) 6%, transparent);color:var(--text);border:1px solid var(--border);" data-act="toggleSharePanel" data-args="[&quot;' + k + '&quot;]"></button>' +
              '<button type="button" id="btn-send-' + k + '" class="btn-text" style="flex:1;background:color-mix(in srgb, var(--accent) 10%, transparent);color:var(--accent);border:1px solid color-mix(in srgb, var(--accent) 30%, transparent);" data-act="toggleSendPanel" data-args="[&quot;' + k + '&quot;]"><svg class="ico ico-sm"><use href="#i-send"/></svg> ' + t('btn.send') + '</button>' +
              '<button type="button" id="btn-touch-' + k + '" class="btn-text" style="flex:1;background:color-mix(in srgb, var(--mods) 10%, transparent);color:var(--mods);border:1px solid color-mix(in srgb, var(--mods) 30%, transparent);" data-act="toggleTouchPanel" data-args="[&quot;' + k + '&quot;]"><svg class="ico ico-sm"><use href="#i-zap"/></svg> ' + t('touch.btn') + '</button>' +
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
      return '<button type="button" class="persona-tab" role="tab" data-ptab="' + escaparHTML(k) + '" aria-selected="false" data-act="nexusPersonaSwitch" data-args="[&quot;' + k + '&quot;]">' +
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
      tabs.forEach(function(b) {
        var on = !cerrar && b.dataset.ptab === k;
        b.classList.toggle('active', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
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
      // re-render por cambio de breakpoint: conservar la persona activa
      var tabPrevio = wrap.querySelector('#personas-tabbar .persona-tab.active');
      var activoPrevio = tabPrevio ? tabPrevio.dataset.ptab : null;
      wrap.classList.toggle('single', pers.length === 1);
      // >=2 personas -> modo tabs: barra enriquecida + acordeones sin summary
      var tabsMode = pers.length > 1;
      wrap.classList.toggle('tabs-mode', tabsMode);
      wrap.innerHTML = (tabsMode ?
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
        attrRows += '<div class="detail-row" style="flex-direction:column;align-items:flex-start;"><span class="detail-label">' + escaparHTML(t('md.tracklist')) + ':</span><span class="detail-val pre-wrap">' + escaparHTML(meta.tracklist.join('\n')) + '</span></div>';
      }
      if (meta.notes) {
        attrRows += '<div class="detail-row" style="flex-direction:column;align-items:flex-start;"><span class="detail-label">' + escaparHTML(t('md.notasf')) + ':</span><span class="detail-val pre-wrap">' + escaparHTML(meta.notes) + '</span></div>';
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
      var puntLimpia = formatearPuntuacionBadge_(it.puntuacion);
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
        document.getElementById('m-price').innerHTML = puntLimpia ? `${svgIcon('i-star', 'ico-sm ico-gold')} ${escaparHTML(puntLimpia)}` : '';
        document.getElementById('m-price-low').innerHTML = '';
        document.getElementById('m-sparkline').innerHTML = '';
        var finBlock2 = document.querySelector('.modal-financial-block');
        if (finBlock2) finBlock2.style.display = puntLimpia ? '' : 'none';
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

    function nexusModalBadges(it) {
      if (NEXUS.state.currentCategory === 'Juegos') {
        var rawBuild = String(it.buildEstable || it.versionEstable || 'N/A').trim();
        var buildTexto = /^estable:/i.test(rawBuild) ? rawBuild : ('Build: ' + rawBuild);
        var badgeBuild = `<div class="badge-ver badge-estable">${escaparHTML(buildTexto)}</div>`;
        var badgeFecha = (it.fechaEstable && it.fechaEstable !== 'N/A' && it.fechaEstable !== '-')
          ? `<div class="badge-ver badge-patch">${t('md.fechabuild')}: ${escaparHTML(it.fechaEstable)}</div>`
          : '';
        var badgeBeta = (it.beta && it.beta !== 'N/A' && it.beta !== '-')
          ? `<div class="badge-ver badge-beta">${t('md.beta')}: ${escaparHTML(it.beta)}</div>`
          : '';
        return badgeBuild + badgeFecha + badgeBeta;
      }
      if (NEXUS.state.currentCategory === 'Libros') {
        var bBook1 = (it.estadoEmision && it.estadoEmision !== 'N/A') ? `<div class="badge-ver badge-estable">${escaparHTML(metaTr(it.estadoEmision))}</div>` : '';
        var bBook2 = (it.extension && it.extension !== 'N/A') ? `<div class="badge-ver badge-patch">${escaparHTML(metaTr(it.extension))}</div>` : `<div class="badge-ver badge-patch">N/A</div>`;
        var bBook3 = (it.fecha && it.fecha !== 'N/A') ? `<div class="badge-ver badge-beta">${escaparHTML(it.fecha)}</div>` : '';
        var bBook4 = (it.isbn && it.isbn !== 'N/A') ? `<div class="badge-ver badge-patch">ISBN: ${escaparHTML(it.isbn)}</div>` : '';
        return bBook1 + bBook2 + bBook3 + bBook4;
      }
      var b1 = it.estadoEmision ? `<div class="badge-ver badge-estable">${escaparHTML(metaTr(it.estadoEmision))}</div>` : '';
      var b2 = it.extension ? `<div class="badge-ver badge-patch">${escaparHTML(metaTr(it.extension))}</div>` : '';
      var b3 = (nexusIT(it, 'plataformas') || it.demografia) ? `<div class="badge-ver badge-beta">${escaparHTML(metaTrList(nexusIT(it, 'plataformas') || it.demografia))}</div>` : '';
      return b1 + b2 + b3;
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
          [t('md.tags'), metaTrList(nexusIT(it, 'tags'))]
        );
      }
      else if (NEXUS.state.currentCategory === 'Peliculas_Series') { rows.push([t('md.tipo'), metaTr(it.tipo)], [t('md.duracion'), metaTr(nexusIT(it, 'extension'))], [t('md.plataformas'), metaTrList(nexusIT(it, 'plataformas'))]); }
      else if (NEXUS.state.currentCategory === 'Libros') {
        var capsTotal = obtenerTotalCapitulosItem(it);
        rows.push([t('md.paginas'), it.extension], ['ISBN', it.isbn], [t('md.capstot'), capsTotal > 0 ? capsTotal : 'N/A'], [t('md.puntuacion'), puntLimpia || 'N/A']);
      }
      else if (NEXUS.state.currentCategory === 'Mangas') { rows.push([t('md.tomos'), it.extension], [t('md.demografia'), metaTr(it.demografia)]); }

      if (NEXUS.state.currentCategory === 'Coleccionables') {
        document.getElementById('m-details-list').innerHTML = renderFichaColeccionable(it);
      } else {
        document.getElementById('m-details-list').innerHTML = rows
          .filter(r => r[1] && r[1] !== 'N/A')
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
      if (NEXUS.state.currentCategory === 'Juegos') {
        b1El.innerText = t('ext.steam'); b1El.href = `https://store.steampowered.com/app/${it.id}/?l=spanish`;
        b2El.innerText = 'SteamDB'; b2El.href = `https://steamdb.info/app/${it.id}/`;
      } else if (NEXUS.state.currentCategory === 'Peliculas_Series') {
        var p = String(it.id).split('-');
        b1El.innerText = t('ext.tmdb'); b1El.href = `https://www.themoviedb.org/${p[0]}/${p[1] || p[0]}`;
        b2El.innerText = 'JustWatch'; b2El.href = `https://www.justwatch.com/${NEXUS_LANG === 'en' ? 'en' : 'es'}/buscar?q=${encodeURIComponent(it.titulo)}`;
      } else if (NEXUS.state.currentCategory === 'Libros') {
        var bookId = String(it.id || '').trim();
        b1El.innerText = 'Open Library';
        if (/^OL\d+M$/i.test(bookId)) {
          b1El.href = `https://openlibrary.org/books/${encodeURIComponent(bookId)}`;
        } else if (/^OL\d+W$/i.test(bookId)) {
          b1El.href = `https://openlibrary.org/works/${encodeURIComponent(bookId)}`;
        } else {
          b1El.href = `https://openlibrary.org/search?q=${encodeURIComponent(it.titulo)}`;
        }
        b2El.innerText = 'Goodreads'; b2El.href = `https://www.goodreads.com/search?q=${encodeURIComponent(it.titulo)}`;
      } else if (NEXUS.state.currentCategory === 'Mangas') {
        var isAL = String(it.id).startsWith('al-');
        b1El.innerText = isAL ? t('ext.anilist') : 'MyAnimeList';
        b1El.href = isAL ? `https://anilist.co/manga/${String(it.id).replace('al-', '')}` : `https://myanimelist.net/manga/${it.id}`;
        b2El.innerText = t('ext.anisearch'); b2El.href = `https://anilist.co/search/manga?search=${encodeURIComponent(it.titulo)}`;
      }
    }

    // ---- MODS TRACKER (per-user, tabla mods + RLS mods_self) ----
    NEXUS.state._modsCtx = null;   // {cat, extId, mediaId}
    NEXUS.state._modsList = [];
    NEXUS.state._modsOpenVersion = null;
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
          return '<div class="mod-row">'
            + '<div class="mod-row-main">'
            +   '<div class="mod-name">' + (m.url
                  ? '<a href="' + escaparHTML(m.url) + '" target="_blank" rel="noopener noreferrer" style="color:inherit;text-decoration:none;">' + escaparHTML(m.name) + '</a>'
                  : escaparHTML(m.name)) + '</div>'
            +   '<div class="mod-meta"><span class="mod-source">' + escaparHTML(src) + '</span><span class="mod-version">' + escaparHTML(v) + '</span></div>'
            +   (m.notes ? '<div class="mod-notes">' + escaparHTML(m.notes) + '</div>' : '')
            + '</div>'
            + '<div class="mod-actions">'
            +   (m.url ? '<a class="mod-act" href="' + escaparHTML(m.url) + '" target="_blank" rel="noopener noreferrer" title="' + t('btn.open') + '" aria-label="' + escaparHTML(t('btn.open')) + '"><svg class="ico ico-sm"><use href="#i-globe"/></svg></a>' : '')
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
      if (!nombre) { showToast && showToast('Ponle nombre al mod.', 'error'); return; }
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
                (total > 0 ? `<div class="reading-progress-track"><div class="reading-progress-fill" style="width:${pct}%"></div></div>` : '');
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
      document.getElementById('chap-bar-' + k).style.width = pct + '%';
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
      var it = (NEXUS.state.itemsByCategory[NEXUS.state.currentCategory] || []).find(x => String(x.id) === String(NEXUS.state.currentItemId));
      if (!it) return;
      var k = persona.toLowerCase();
      var est = document.getElementById('select-estado-' + k).value || 'No jugado';
      var prog = document.getElementById('prog-' + k).value;
      // el dispatcher data-change pasa el MouseEvent como último arg —
      // solo un number real es un override de estrellas
      if (typeof estrellasOverride !== 'number') estrellasOverride = undefined;
      var pts = estrellasOverride !== undefined ? estrellasOverride : (it['estrellas' + persona] || 0);

      it['estado' + persona] = est;
      it['estrellas' + persona] = pts;
      it['progreso' + persona] = prog;

      actualizarResumenJugador(k, est, pts, Boolean(it['deseado' + persona]), it['nota' + persona]);
      try { nexusLsSet(nexusMediaKey(NEXUS.state.currentCategory), JSON.stringify(NEXUS.state.itemsByCategory[NEXUS.state.currentCategory])); } catch (e) {}
      filtrarItems();

      nexusApi.guardarProgresoItem(NEXUS.state.currentCategory, NEXUS.state.currentItemId, persona, est, pts, prog).catch(function(){ showToast(t('toast.savefail'), 'error'); });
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
      if (v !== null && (isNaN(v) || v < 0)) { showToast && showToast(t('err.prefix') + 'horas', 'error'); return; }
      if (v !== null && v > 9999) v = 9999;
      inp.value = v === null ? '' : v;
      it['horas' + persona] = v;
      nexusUpdateTtbHint(k, it);
      try { nexusLsSet(nexusMediaKey(NEXUS.state.currentCategory), JSON.stringify(NEXUS.state.itemsByCategory[NEXUS.state.currentCategory])); } catch (e) {}
      if (NEXUS.state.currentCategory === 'Estadisticas') renderizarEstadisticas();
      nexusApi.guardarHorasItem(NEXUS.state.currentCategory, NEXUS.state.currentItemId, persona, v)
        .catch(function(){ showToast(t('toast.savefail'), 'error'); });
    }

    function toggleDeseado(persona) {
      var it = (NEXUS.state.itemsByCategory[NEXUS.state.currentCategory] || []).find(x => String(x.id) === String(NEXUS.state.currentItemId));
      if (!it) return;
      var k = persona.toLowerCase();
      var nuevo = !Boolean(it['deseado' + persona]);
      it['deseado' + persona] = nuevo;

      actualizarResumenJugador(k, it['estado' + persona] || 'No jugado', it['estrellas' + persona] || 0, nuevo, it['nota' + persona]);
      try { nexusLsSet(nexusMediaKey(NEXUS.state.currentCategory), JSON.stringify(NEXUS.state.itemsByCategory[NEXUS.state.currentCategory])); } catch (e) {}
      filtrarItems();

      nexusApi.guardarDeseadoItem(NEXUS.state.currentCategory, NEXUS.state.currentItemId, persona, nuevo).catch(function(){ showToast(t('toast.savefail'), 'error'); });
    }

    function guardarNotaJugador(persona, valor) {
      var it = (NEXUS.state.itemsByCategory[NEXUS.state.currentCategory] || []).find(x => String(x.id) === String(NEXUS.state.currentItemId));
      if (!it) return;
      var k = persona.toLowerCase();
      it['nota' + persona] = valor;
      actualizarResumenJugador(k, it['estado' + persona] || 'No jugado', it['estrellas' + persona] || 0, Boolean(it['deseado' + persona]), valor);
      try { nexusLsSet(nexusMediaKey(NEXUS.state.currentCategory), JSON.stringify(NEXUS.state.itemsByCategory[NEXUS.state.currentCategory])); } catch (e) {}
      nexusApi.guardarNotaItem(NEXUS.state.currentCategory, NEXUS.state.currentItemId, persona, valor).catch(function(){ showToast(t('toast.savefail'), 'error'); });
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
    NEXUS.state._confirmResolve = null;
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
      if (m) { m.style.opacity = '0'; setTimeout(function() { m.style.display = 'none'; }, 220); }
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

    function toggleStatCard(cardEl) {
      cardEl.classList.toggle('open');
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
          '" data-prof="' + p.key + '" data-act="cambiarPerfilStats" data-args="[&quot;' + p.key + '&quot;]">' +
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
        card.innerHTML =
          '<div class="stats-profile-avatar">' + escaparHTML(nombre[0] || 'U') + '</div>' +
          '<div class="stats-profile-info">' +
            '<div class="stats-profile-name">' + escaparHTML(nombre) + '</div>' +
            '<div class="stats-profile-user">' + (p.username ? '@' + escaparHTML(p.username) : '') + '</div>' +
            '<div class="stats-profile-email">' + escaparHTML(user.email || '') + '</div>' +
          '</div>' +
          '<div class="stats-profile-actions">' +
            '<button class="btn btn-text" data-act="togglePerfilEdit" data-self>' + t('st.edit') + ' ' + svgIcon('i-chevron-down', 'ico-sm pf-chev') + '</button>' +
          '</div>';
      } catch (e) { card.innerHTML = ''; }
    }

    // ---- Retos anuales ----
    var CH_CATS = ['Juegos', 'Peliculas_Series', 'Libros', 'Mangas', 'Coleccionables'];
    // funcion, no constante: la PWA puede quedar abierta dias y cruzar el ano nuevo
    function chYear() { return new Date().getFullYear(); }

    async function nexusChallengesCounts() {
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

    function nexusChallengesRow(cat, done, goal, idx, meta) {
      var pct = goal > 0 ? Math.min(100, Math.round(done / goal * 100)) : 0;
      var ok = goal > 0 && done >= goal;
      var cfg = meta || CAT_CONFIG[cat] || {};
      var label = meta ? meta.label : catText(cat, 'label');
      var numTxt = meta && meta.unit ? (Math.round(done * 10) / 10) + meta.unit + '/' + goal + meta.unit : done + '/' + goal;
      return '<div class="ch-row">' +
        '<span class="ch-cat">' + svgIcon(cfg.icon || 'i-tag', 'ico-sm') + '<span class="ch-cat-t">' + escaparHTML(label) + '</span></span>' +
        '<span class="ch-bar"><span class="ch-fill' + (ok ? ' ch-done' : '') + '" style="width:' + pct + '%;animation-delay:' + ((idx || 0) * 70) + 'ms"></span></span>' +
        '<span class="ch-num">' + numTxt + '</span>' +
      '</div>';
    }

    var CH_HORAS = '_horas'; // pseudo-meta: horas jugadas en Juegos completados del año

    async function nexusRenderChallenges() {
      var card = document.getElementById('ch-card');
      if (!card) return;
      var body = document.getElementById('ch-body');
      var editor = document.getElementById('ch-editor');
      if (editor && editor.style.display !== 'none') return; // no pisar edicion en curso
      try {
        await nexusEnsureProfile();
        var goals = nexusChallengesGoals();
        var counts = await nexusChallengesCounts();
        var active = CH_CATS.filter(function(c) { return (goals[c] || 0) > 0; });
        var hasHoras = (goals[CH_HORAS] || 0) > 0;
        var yr = document.getElementById('ch-year');
        if (yr) yr.textContent = chYear();
        var tot = document.getElementById('ch-total');
        if (tot) {
          var td = 0, tg = 0;
          active.forEach(function(c) { td += counts[c] || 0; tg += goals[c] || 0; });
          tot.textContent = tg > 0 ? td + '/' + tg : '';
        }
        if (!card._chBound) {
          card._chBound = true;
          try {
            if (localStorage.getItem('nexus_ch_open') === '0') card.removeAttribute('open');
            else card.setAttribute('open', '');
          } catch (e) {}
          card.addEventListener('toggle', function() {
            try { localStorage.setItem('nexus_ch_open', card.open ? '1' : '0'); } catch (e) {}
          });
        }
        if (!active.length && !hasHoras) {
          body.innerHTML = '<div class="ch-empty">' + escaparHTML(t('ch.nogoal').replace('{year}', chYear())) + '</div>';
          return;
        }
        body.innerHTML = active.map(function(c, i) {
          return nexusChallengesRow(c, counts[c] || 0, goals[c], i);
        }).join('') +
        (hasHoras ? nexusChallengesRow(CH_HORAS, counts[CH_HORAS] || 0, goals[CH_HORAS], active.length, { icon: 'i-clock', label: t('ch.horas'), unit: 'h' }) : '');
      } catch (e) { /* silencioso: los retos no bloquean stats */ }
    }

    async function nexusChallengesEdit() {
      var body = document.getElementById('ch-body');
      var editor = document.getElementById('ch-editor');
      if (!body || !editor) return;
      if (!NEXUS.state._nexusUser || !NEXUS.state._nexusProfile) return;
      var goals = nexusChallengesGoals();
      var counts = {};
      try { counts = await nexusChallengesCounts(); } catch (e) {}
      editor.innerHTML =
        '<div class="ch-edit-head">' + svgIcon('i-target', 'ico-sm') + escaparHTML(t('ch.editing').replace('{year}', chYear())) + '</div>' +
        CH_CATS.map(function(c) {
          var cfg = CAT_CONFIG[c] || {};
          return '<label class="ch-editrow">' +
            '<span class="ch-cat">' + svgIcon(cfg.icon || 'i-tag', 'ico-sm') + '<span class="ch-cat-t">' + escaparHTML(catText(c, 'label')) + '</span></span>' +
            '<span class="ch-edit-r">' +
              '<input type="number" min="0" max="999" class="na-in ch-input" data-chcat="' + c + '" value="' + (goals[c] || '') + '" placeholder="0">' +
              '<span class="ch-edit-hint">' + escaparHTML(t('ch.have').replace('{n}', counts[c] || 0)) + '</span>' +
            '</span>' +
          '</label>';
        }).join('') +
        '<label class="ch-editrow">' +
          '<span class="ch-cat">' + svgIcon('i-clock', 'ico-sm') + '<span class="ch-cat-t">' + escaparHTML(t('ch.horas')) + '</span></span>' +
          '<span class="ch-edit-r">' +
            '<input type="number" min="0" max="99999" step="1" class="na-in ch-input" data-chcat="' + CH_HORAS + '" value="' + (goals[CH_HORAS] || '') + '" placeholder="0">' +
            '<span class="ch-edit-hint">' + escaparHTML(t('ch.have').replace('{n}', counts[CH_HORAS] || 0) + ' h') + '</span>' +
          '</span>' +
        '</label>' +
        '<div class="bk-btns ch-edit-btns">' +
          '<button type="button" class="pf-btn pf-btn-save bk-btn" data-act="nexusChallengesSave">' + escaparHTML(t('ch.save')) + '</button>' +
          '<button type="button" class="pf-btn pf-btn-ghost bk-btn" data-act="nexusChallengesCancel">' + escaparHTML(t('ch.cancel')) + '</button>' +
        '</div>';
      body.style.display = 'none';
      var tool = document.querySelector('#ch-card .ch-toolbar');
      if (tool) tool.style.display = 'none';
      editor.style.display = 'block';
    }

    async function nexusChallengesSave() {
      var editor = document.getElementById('ch-editor');
      if (!editor || !NEXUS.state._nexusUser) return;
      var goals = {};
      editor.querySelectorAll('.ch-input').forEach(function(inp) {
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
      nexusChallengesCancel();
      nexusRenderChallenges();
    }

    function nexusChallengesCancel() {
      var body = document.getElementById('ch-body');
      var editor = document.getElementById('ch-editor');
      if (body) body.style.display = '';
      var tool = document.querySelector('#ch-card .ch-toolbar');
      if (tool) tool.style.display = '';
      if (editor) { editor.style.display = 'none'; editor.innerHTML = ''; }
    }

    function renderizarEstadisticas() {
      var container = document.getElementById('stats-cards-container');
      nexusRenderStatsProfButtons();
      nexusRenderProfileHeader();
      nexusRenderChallenges();
      var pers = (NEXUS.state._personas || []).slice();
      if (NEXUS.state.currentStatsProfile !== 'ambos' && !pers.some(function(p) { return p.key === NEXUS.state.currentStatsProfile; })) {
        NEXUS.state.currentStatsProfile = 'ambos';
      }
      var selPers = NEXUS.state.currentStatsProfile === 'ambos' ? pers :
        pers.filter(function(p) { return p.key === NEXUS.state.currentStatsProfile; });
      var profTitulo = NEXUS.state.currentStatsProfile === 'ambos' ? t('st.todos') :
        (selPers[0] ? nexusPersonaDisplay(selPers[0].label || selPers[0].suffix) : t('st.todos'));

      var catsToProcess = NEXUS.state.currentStatsCategory === 'todas' ? ['Juegos', 'Peliculas_Series', 'Libros', 'Mangas', 'Coleccionables'] : [NEXUS.state.currentStatsCategory];
      var catTitulo = NEXUS.state.currentStatsCategory === 'todas' ? 'Global' : catText(NEXUS.state.currentStatsCategory, 'label');

      let totalElementos = 0;
      var stats = {};
      pers.forEach(function(p) { stats[p.suffix] = { comp: 0, proc: 0, wish: 0, suma: 0, cuenta: 0, horas: 0, horasComp: 0, compHoras: 0 }; });
      let distribucion = { Juegos: 0, 'Cine/Series': 0, Libros: 0, Mangas: 0, Coleccionables: 0 };

      ['Juegos', 'Peliculas_Series', 'Libros', 'Mangas', 'Coleccionables'].forEach(cat => {
        var lista = NEXUS.state.itemsByCategory[cat] || [];
        distribucion[cat === 'Peliculas_Series' ? 'Cine/Series' : (cat === 'Mangas' ? 'Mangas' : (cat === 'Libros' ? 'Libros' : (cat === 'Coleccionables' ? 'Coleccionables' : 'Juegos')))] = lista.length;
      });

      catsToProcess.forEach(cat => {
        var lista = NEXUS.state.itemsByCategory[cat] || [];
        totalElementos += lista.length;

        lista.forEach(it => {
          pers.forEach(function(p) {
            var s = p.suffix, st = stats[s];
            if (it['visible' + s] === false) return; // item privado para mi viewer: no contar
            var est = it['estado' + s] || 'No jugado';
            var nota = Number(it['estrellas' + s]) || 0;
            if (est === 'Completado') st.comp++;
            if (est === 'En proceso') st.proc++;
            if (it['deseado' + s]) st.wish++;
            if (nota > 0) { st.suma += nota; st.cuenta++; }
            var hs = Number(it['horas' + s]) || 0;
            st.horas += hs;
            if (cat === 'Juegos' && est === 'Completado' && hs > 0) { st.horasComp += hs; st.compHoras++; }
          });
        });
      });

      function agg(field) {
        return selPers.reduce(function(acc, p) { return acc + stats[p.suffix][field]; }, 0);
      }
      function aggNota() {
        var suma = 0, cuenta = 0;
        selPers.forEach(function(p) { suma += stats[p.suffix].suma; cuenta += stats[p.suffix].cuenta; });
        return cuenta > 0 ? (suma / cuenta).toFixed(1) : '0.0';
      }
      var valCompletados = agg('comp');
      var valProceso = agg('proc');
      var valDeseados = agg('wish');
      var notaMediaVal = aggNota();
      var valHoras = Math.round(agg('horas') * 10) / 10;

      function barraPersona(p, field) {
        var st = stats[p.suffix];
        var pct = totalElementos > 0 ? Math.round((st[field] / totalElementos) * 100) : 0;
        return '<div class="stat-bar-row">' +
          '<div class="stat-bar-labels"><span style="color:' + p.color + ';">' + nexusPersonaDot(p, 14) + ' ' +
          (multiPers ? vinculosEsc(p.label || p.key) + ': ' : '') + st[field] + '</span><span>' + pct + '%</span></div>' +
          '<div class="stat-bar-track"><div class="stat-bar-fill" style="width:' + pct + '%;background:' + p.color + ';"></div></div>' +
        '</div>';
      }
      var multiPers = selPers.length > 1;
      function barras(field) {
        return selPers.map(function(p) { return barraPersona(p, field); }).join('');
      }
      function lineasNota() {
        return selPers.map(function(p) {
          var st = stats[p.suffix];
          var media = st.cuenta > 0 ? st.suma / st.cuenta : 0;
          var pct = Math.min(100, Math.round(media / 10 * 100));
          return '<div class="nd-row">' +
            '<span class="nd-who">' + nexusPersonaDot(p, 14) + (multiPers ? '<span class="nd-name">' + vinculosEsc(p.label || p.key) + '</span>' : '') + '</span>' +
            '<span class="nd-track"><span class="nd-fill" style="width:' + pct + '%;"></span></span>' +
            '<span class="nd-val">' + svgIcon('i-star-half', 'ico-sm') + ' ' + media.toFixed(1) + '</span>' +
            '<span class="nd-meta">' + st.cuenta + ' ' + t('st.ratings') + '</span></div>';
        }).join('');
      }

      // ---- Phase 3.5A: Release Calendar (wishlist + fecha futura <=90d) ----
      var estrenos = nexusStatsEstrenos(selPers);

      // ---- Phase 3.5B: Balance del año + retos auto ----
      var anioActual = new Date().getFullYear();
      var balance = nexusStatsBalance(selPers, stats, anioActual);

      // ---- horas jugadas (solo si la vista incluye Juegos) ----
      var horasCard = nexusStatsHorasCard(selPers, stats, catsToProcess, valHoras, profTitulo);

      container.innerHTML = [
        nexusStatCard(t('st.total') + ' (' + escaparHTML(catTitulo) + ')', totalElementos, 'st.items', catTitulo, nexusStatsBreakdown(distribucion)),
        nexusStatCard(t('st.comp'), valCompletados, 'st.compdesc', profTitulo, barras('comp')),
        nexusStatCard(t('st.proc'), valProceso, 'st.procdesc', profTitulo, barras('proc')),
        nexusStatCard(t('st.wish'), valDeseados, 'st.wishdesc', profTitulo, barras('wish')),
        nexusStatCard(t('st.avg'), svgIcon('i-star', 'ico-lg ico-gold') + ' ' + notaMediaVal + ' / 10', 'st.avgdesc', profTitulo, lineasNota()),
        nexusStatCard(t('st.upcoming') + ' (' + anioActual + ')', estrenos.count, 'st.upcomingdesc', profTitulo, estrenos.html),
        horasCard,
        nexusStatCard(t('st.balance') + ' (' + anioActual + ')', valCompletados, 'st.compacc', profTitulo,
          '<div class="br-cols"><div><div class="br-h">' + svgIcon('i-users', 'ico-sm') + ' ' + t('st.balperson') + '</div>' +
          '<div class="br-col-lines">' + balance.lineas + '</div></div>' +
          '<div><div class="br-h">' + svgIcon('i-trophy', 'ico-sm') + ' ' + t('st.retos') + '</div>' +
          '<div class="br-col-lines">' + balance.retos + '</div></div></div>', true)
      ].filter(Boolean).join('');
    }

    // tarjeta de estadisticas: titulo, valor, subtitulo (desc + perfil/cat)
    // y contenido desplegable
    function nexusStatCard(titulo, valor, descKey, subRight, inner, wide) {
      return '<div class="stat-card' + (wide ? ' stat-card-wide' : '') + '" data-act="toggleStatCard" data-self>' +
        '<div class="stat-card-header">' +
          '<div class="stat-card-title">' + titulo + '</div>' +
          '<span class="stat-toggle-lbl">' + t('st.expand') + ' ' + svgIcon('i-chevron-down', 'ico-sm') + '</span>' +
        '</div>' +
        '<div class="stat-card-value">' + valor + '</div>' +
        '<div class="stat-card-sub"><span>' + t(descKey) + '</span><span>' + escaparHTML(subRight) + '</span></div>' +
        '<div class="stat-accordion-content"><div class="sac-inner">' + inner + '</div></div>' +
      '</div>';
    }

    // desglose por categoria dentro de la tarjeta "Total"
    function nexusStatsBreakdown(distribucion) {
      return '<div style="font-size:11px;color:var(--muted);margin-bottom:2px;">' + t('st.breakdown') + '</div>' +
        '<div class="stat-detail-line">' + svgIcon('i-gamepad', 'ico-sm') + ' Juegos: <strong>' + distribucion.Juegos + '</strong></div>' +
        '<div class="stat-detail-line">' + svgIcon('i-film', 'ico-sm') + ' Cine/Series: <strong>' + distribucion['Cine/Series'] + '</strong></div>' +
        '<div class="stat-detail-line">' + svgIcon('i-book', 'ico-sm') + ' Libros: <strong>' + distribucion.Libros + '</strong></div>' +
        '<div class="stat-detail-line">' + svgIcon('i-manga', 'ico-sm') + ' Mangas: <strong>' + distribucion.Mangas + '</strong></div>' +
        '<div class="stat-detail-line">' + svgIcon('i-star', 'ico-sm') + ' Coleccionables: <strong>' + distribucion.Coleccionables + '</strong></div>';
    }

    // estrenos: wishlist con fecha futura <=90 dias
    function nexusStatsEstrenos(selPers) {
      function nexusParseFecha(f) {
        var m = String(f || '').match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
        if (!m) return null;
        var d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
        return isNaN(d.getTime()) ? null : d;
      }
      var ahora35 = new Date();
      var limite35 = new Date(ahora35.getTime() + 90 * 86400000);
      var proximos35 = [], sinFecha35 = 0;
      ['Juegos', 'Peliculas_Series', 'Libros', 'Mangas', 'Coleccionables'].forEach(function(cat) {
        (NEXUS.state.itemsByCategory[cat] || []).forEach(function(it) {
          var enWishlist = selPers.some(function(p) { return it['deseado' + p.suffix]; });
          if (!enWishlist) return;
          var d = nexusParseFecha(it.fecha);
          if (!d || d < ahora35) { if (!d) sinFecha35++; return; }
          if (d <= limite35) proximos35.push({ it: it, cat: cat, d: d });
        });
      });
      proximos35.sort(function(a, b) { return a.d - b.d; });
      var iconoCat = { Juegos: 'i-gamepad', Peliculas_Series: 'i-film', Libros: 'i-book', Mangas: 'i-manga', Coleccionables: 'i-star' };
      var listaEstrenos = proximos35.slice(0, 12).map(function(x) {
        return '<div class="stat-detail-line">' + svgIcon(iconoCat[x.cat], 'ico-sm') + ' ' +
          '<strong>' + x.d.toLocaleDateString(NEXUS_LANG === 'en' ? 'en-US' : 'es', { day: 'numeric', month: 'short' }) + '</strong> — ' +
          escaparHTML(x.it.titulo) + ' <span class="txt-muted">(' + CAT_CONFIG[x.cat].label + ')</span></div>';
      }).join('');
      if (proximos35.length > 12) listaEstrenos += '<div class="stat-detail-line txt-muted">' + tf('st.more', { n: proximos35.length - 12 }) + '</div>';
      if (sinFecha35 > 0) listaEstrenos += '<div class="stat-detail-line" style="color:var(--muted);margin-top:4px;">' + svgIcon('i-note', 'ico-sm') + ' ' + tf('st.nofecha', { n: sinFecha35 }) + '</div>';
      if (!listaEstrenos) listaEstrenos = '<div class="stat-detail-line txt-muted">' + t('st.noup') + '</div>';
      return { count: proximos35.length, html: listaEstrenos };
    }

    // balance del año por persona + retos auto-sugeridos
    function nexusStatsBalance(selPers, stats, anioActual) {
      var lineasBalance = selPers.map(function(p) {
        var st = stats[p.suffix];
        var pctWish = (st.comp + st.wish) > 0 ? Math.round((st.comp / (st.comp + st.wish)) * 100) : 0;
        var mediaB = st.cuenta > 0 ? (st.suma / st.cuenta).toFixed(1) : '0.0';
        return '<div class="br-person">' +
          '<div class="br-person-head">' + nexusPersonaDot(p, 14) + ' ' + vinculosEsc(p.label || p.key) + '</div>' +
          '<div class="br-chips">' +
            '<span class="br-chip"><b>' + st.comp + '</b> ' + t('st.comp_lc') + '</span>' +
            '<span class="br-chip"><b>' + st.proc + '</b> ' + t('st.proc_lc') + '</span>' +
            '<span class="br-chip"><b>' + st.wish + '</b> wishlist</span>' +
          '</div>' +
          '<div class="br-sub">' + svgIcon('i-star-half', 'ico-sm') + ' ' + mediaB + '/10 · ' +
            '<span class="txt-muted">' + tf('st.backlog', { n: pctWish }) + '</span></div>' +
        '</div>';
      }).join('');
      var retosAuto = selPers.map(function(p) {
        var st = stats[p.suffix];
        var metas = [];
        if (st.wish > 0) metas.push({ txt: tf('st.retowish', { n: Math.min(st.wish, 5) }), ok: false });
        if (st.comp < 10) metas.push({ txt: tf('st.retocomp', { y: anioActual }), ok: false });
        if (st.cuenta > 0 && st.suma / st.cuenta < 7) metas.push({ txt: t('st.retorate'), ok: false });
        if (!metas.length) metas.push({ txt: t('st.retosobra'), ok: true });
        return '<div class="br-person">' +
          '<div class="br-person-head">' + nexusPersonaDot(p, 14) + ' ' + vinculosEsc(p.label || p.key) + '</div>' +
          metas.map(function(m) { return '<div class="br-reto' + (m.ok ? ' ok' : '') + '">' + svgIcon(m.ok ? 'i-check' : 'i-target', 'ico-sm') + ' ' + m.txt + '</div>'; }).join('') +
        '</div>';
      }).join('');
      return { lineas: lineasBalance, retos: retosAuto };
    }

    // tarjeta "Horas Jugadas" — solo cuando la vista incluye Juegos
    function nexusStatsHorasCard(selPers, stats, catsToProcess, valHoras, profTitulo) {
      if (catsToProcess.indexOf('Juegos') === -1) return '';
      var lineasHoras = selPers.map(function(p) {
        var st = stats[p.suffix];
        var h = Math.round(st.horas * 10) / 10;
        var avg = st.compHoras > 0 ? ' <span class="txt-muted">' + tf('st.havg', { h: Math.round(st.horasComp / st.compHoras * 10) / 10 }) + '</span>' : '';
        return '<div class="stat-detail-line">' + nexusPersonaDot(p, 14) + ' ' +
          vinculosEsc(p.label || p.key) + ': <strong>' + h + ' h</strong>' + avg + '</div>';
      }).join('');
      return nexusStatCard(t('st.horas'), svgIcon('i-clock', 'ico-lg') + ' ' + valHoras + ' h', 'st.horasdesc', profTitulo, lineasHoras);
    }

    NEXUS.state.currentMatchCategory = 'Juegos';
    function abrirMatchModal() {
      ['Juegos', 'Peliculas_Series', 'Libros', 'Mangas', 'Coleccionables'].forEach(c => precargarCategoriaSilenciosa(c));
      var modal = document.getElementById('modal-match');
      nexusOverlayOpen('modal-match');
      renderMatchGrid(NEXUS.state.currentMatchCategory);
    }

    function cerrarMatchModal() {
      var modal = document.getElementById('modal-match');
      modal.style.opacity = '0';
      setTimeout(() => modal.style.display = 'none', 220);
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
        gridEl.innerHTML = '<p style="text-align:center;color:var(--muted);grid-column:1/-1;padding:20px;">' + t('match.none') + '</p>';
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
      l.innerHTML = '<div class="spinner" style="margin:20px auto;"></div>';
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
      setTimeout(() => m.style.display = 'none', 220);
    }

    // ---- CALENDARIO DE LANZAMIENTOS ----
    // Dos fuentes: (a) items propios con fecha de estreno futura
    // (metadata.release_date -> it.fecha, todas las categorías) y
    // (b) sets TCG anunciados (Magic/Pokémon vía releases-calendar).
    var CAL_CATS = ['Juegos', 'Peliculas_Series', 'Libros', 'Mangas', 'Coleccionables'];
    NEXUS.state._calFilter = 'todas';
    NEXUS.state._calSets = null;   // null = sin cargar
    NEXUS.state._calSetsErr = false;

    function _calParseFecha(f) {
      var m = String(f || '').match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
      if (!m) return null;
      var d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
      return isNaN(d.getTime()) ? null : d;
    }

    function _calUpcomingItems() {
      var hoy = new Date(); hoy.setHours(0, 0, 0, 0);
      var out = [];
      CAL_CATS.forEach(function(cat) {
        (NEXUS.state.itemsByCategory[cat] || []).forEach(function(it) {
          var d = _calParseFecha(it.fecha);
          if (!d || d < hoy) return;
          var wish = Object.keys(it).some(function(k) { return k.indexOf('deseado') === 0 && it[k]; });
          out.push({
            cat: cat, id: it.id, titulo: it.titulo || '', portada: it.portada || '',
            d: d, wish: wish
          });
        });
      });
      out.sort(function(a, b) { return a.d - b.d; });
      return out;
    }

    function abrirItemCalendario(cat, id) {
      cerrarCalendario();
      if (NEXUS.state.currentCategory !== cat) cambiarCategoria(cat);
      // polling hasta que la categoría esté en cache (paridad con nexusTouchOpen)
      var intentos = 0;
      var timer = setInterval(function() {
        intentos++;
        var lista = NEXUS.state.itemsByCategory[cat];
        if ((lista && lista.length) || intentos > 20) {
          clearInterval(timer);
          abrirModal(id);
        }
      }, 150);
    }

    function abrirCalendarioLanzamientos() {
      var m = document.getElementById('modal-calendario');
      var body = document.getElementById('calendario-body');
      body.innerHTML = '<div class="spinner" style="margin:24px auto;"></div>';
      nexusOverlayOpen('modal-calendario');

      // asegurar que todas las categorías estén cargadas (cache o red)
      var missing = CAL_CATS.filter(function(c) { return !NEXUS.state.itemsByCategory[c]; });
      if (!missing.length) { renderCalendarioView(); return; }
      var pending = missing.length, finished = false;
      var to = setTimeout(finish, 12000);
      function finish() {
        if (finished) return;
        finished = true; clearTimeout(to);
        renderCalendarioView();
      }
      missing.forEach(function(c) {
        var poll = setInterval(function() {
          if (NEXUS.state.itemsByCategory[c]) {
            clearInterval(poll);
            if (--pending <= 0) finish();
          }
        }, 250);
        try { cargarCategoria(c); } catch (e) { if (--pending <= 0) finish(); }
      });
    }

    function cerrarCalendario() {
      var m = document.getElementById('modal-calendario');
      m.style.opacity = '0';
      setTimeout(() => m.style.display = 'none', 220);
    }

    // ---- MODAL INSTALAR APP (PWA) ----
    NEXUS.state._nexusInstallPrompt = null;
    window.addEventListener('beforeinstallprompt', function(e) {
      e.preventDefault();
      NEXUS.state._nexusInstallPrompt = e;
    });
    window.addEventListener('appinstalled', function() { NEXUS.state._nexusInstallPrompt = null; });

    function nexusIsStandalone() {
      return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    }

    function instBlockHTML(titleKey, stepKeys) {
      var h = '<div class="inst-block"><div class="inst-block-title">' + escaparHTML(t(titleKey)) + '</div><ol class="inst-steps">';
      stepKeys.forEach(function(k) { h += '<li>' + escaparHTML(t(k)) + '</li>'; });
      return h + '</ol></div>';
    }

    function abrirModalInstall() {
      var m = document.getElementById('modal-install');
      var body = document.getElementById('inst-body');
      var btn = document.getElementById('inst-action-btn');
      var already = document.getElementById('inst-already');
      btn.style.display = 'none';
      already.style.display = 'none';
      body.innerHTML = '';

      if (nexusIsStandalone()) {
        already.style.display = 'block';
      } else {
        var ua = navigator.userAgent;
        var isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
        var isAndroid = /Android/i.test(ua);
        var isDesktopChromium = !isIOS && !isAndroid && /Chrome|Chromium|Edg\//.test(ua) && !/Firefox|OPR\//.test(ua);
        var canPrompt = !!NEXUS.state._nexusInstallPrompt;

        if (isIOS) {
          body.innerHTML = instBlockHTML('inst.ios.title', ['inst.ios.s1', 'inst.ios.s2', 'inst.ios.s3']);
        } else if (isAndroid) {
          body.innerHTML = instBlockHTML('inst.and.title', ['inst.and.m1', 'inst.and.m2', 'inst.and.m3']);
          if (canPrompt) btn.style.display = 'flex';
        } else if (isDesktopChromium) {
          body.innerHTML = instBlockHTML('inst.desk.title', ['inst.desk.s1', 'inst.desk.s2']);
          if (canPrompt) btn.style.display = 'flex';
        } else {
          body.innerHTML = '<p class="inst-note">' + escaparHTML(t('inst.other')) + '</p>';
        }
      }

      nexusOverlayOpen('modal-install');
    }

    function cerrarModalInstall() {
      var m = document.getElementById('modal-install');
      m.style.opacity = '0';
      setTimeout(() => m.style.display = 'none', 220);
    }

    function instalarApp() {
      if (!NEXUS.state._nexusInstallPrompt) return;
      var p = NEXUS.state._nexusInstallPrompt;
      NEXUS.state._nexusInstallPrompt = null;
      p.prompt();
      p.userChoice.then(function() {});
    }

    function renderCalendarioView() {
      var body = document.getElementById('calendario-body');
      var items = _calUpcomingItems();
      var catsPresent = {};
      items.forEach(function(x) { catsPresent[x.cat] = true; });

      // chips: Todas + categorías con estrenos + Sets TCG
      var chips = '<button class="cal-chip' + (NEXUS.state._calFilter === 'todas' ? ' active' : '') + '" data-act="calSetFilter" data-args=\'' + nexusJQ(['todas']) + "'>" + escaparHTML(t('cal.all')) + '</button>';
      CAL_CATS.forEach(function(c) {
        if (!catsPresent[c]) return;
        chips += '<button class="cal-chip' + (NEXUS.state._calFilter === c ? ' active' : '') + '" data-act="calSetFilter" data-args=\'' + nexusJQ([c]) + "'>" +
          svgIcon(CAT_CONFIG[c].icon, 'ico-sm') + ' ' + escaparHTML(CAT_CONFIG[c].label) + '</button>';
      });
      chips += '<button class="cal-chip' + (NEXUS.state._calFilter === 'sets' ? ' active' : '') + '" data-act="calSetFilter" data-args=\'' + nexusJQ(['sets']) + "'>" +
        svgIcon('i-calendar', 'ico-sm') + ' ' + escaparHTML(t('cal.sets')) + '</button>';

      var listHtml = '';
      if (NEXUS.state._calFilter === 'sets') {
        listHtml = renderCalendarioSets();
      } else {
        var lista = items.filter(function(x) { return NEXUS.state._calFilter === 'todas' || x.cat === NEXUS.state._calFilter; });
        listHtml = renderCalendarioItemsHtml(lista);
      }
      body.innerHTML = '<div class="cal-chips">' + chips + '</div>' + listHtml;
    }

    function calSetFilter(f) {
      NEXUS.state._calFilter = f;
      if (f === 'sets' && NEXUS.state._calSets === null && !NEXUS.state._calSetsLoading) {
        cargarCalendarioSets();
        return; // renderCalendarioView se llama al terminar
      }
      renderCalendarioView();
    }

    NEXUS.state._calSetsLoading = false;
    function cargarCalendarioSets() {
      NEXUS.state._calSetsLoading = true;
      nexusSb().then(function(sb) {
        return sb.functions.invoke('releases-calendar', { body: { lang: NEXUS_LANG } });
      }).then(function(r) {
        if (r.error) throw new Error(r.error.message);
        NEXUS.state._calSets = (r.data && r.data.releases) || [];
        NEXUS.state._calSetsErr = false;
      }).catch(function() {
        // no fijar NEXUS.state._calSets=[] — null permite reintento al volver a pulsar el chip
        NEXUS.state._calSetsErr = true;
      }).then(function() {
        NEXUS.state._calSetsLoading = false;
        renderCalendarioView();
      });
    }

    function reintentarCalendarioSets() {
      NEXUS.state._calSetsErr = false;
      NEXUS.state._calSetsLoading = false;
      calSetFilter('sets');
    }

    function _calMonthLabel(dateObj) {
      return dateObj.toLocaleDateString(NEXUS_LANG === 'en' ? 'en-US' : 'es', { month: 'long', year: 'numeric' });
    }

    function _calDayLabel(dateObj) {
      return dateObj.toLocaleDateString(NEXUS_LANG === 'en' ? 'en-US' : 'es', { day: 'numeric', month: 'short' });
    }

    function renderCalendarioItemsHtml(lista) {
      if (!lista.length) {
        return nexusStateBox('empty', 'i-calendar', t('cal.itemsempty'), '');
      }
      var months = {}, order = [];
      lista.forEach(function(x) {
        var mk = x.d.getFullYear() + '-' + (x.d.getMonth() + 1);
        if (!months[mk]) { months[mk] = []; order.push(mk); }
        months[mk].push(x);
      });
      var h = '<div class="cal-list">';
      order.forEach(function(mk) {
        var first = months[mk][0].d;
        h += '<div><div class="cal-month">' + escaparHTML(_calMonthLabel(first)) + '</div>';
        months[mk].forEach(function(x) {
          var img = x.portada
            ? '<img class="cal-thumb" src="' + escaparHTML(x.portada) + '" alt="" loading="lazy">'
            : '<div class="cal-thumb-ph">' + svgIcon(CAT_CONFIG[x.cat].icon, 'ico-sm') + '</div>';
          h += '<div class="cal-row" role="button" tabindex="0" data-act="abrirItemCalendario" data-args=\'' + nexusJQ([x.cat, String(x.id)]) + '\'>' + img +
            '<div class="cal-info"><div class="cal-title">' + escaparHTML(x.titulo) + '</div>' +
            '<div class="cal-date">' + escaparHTML(_calDayLabel(x.d)) + '</div></div>' +
            (x.wish ? '<span class="cal-wish" title="' + escaparHTML(t('cal.wish')) + '">' + svgIcon('i-heart-fill', 'ico-sm') + '</span>' : '') +
            '<span class="cal-cat">' + svgIcon(CAT_CONFIG[x.cat].icon, 'ico-sm') + ' ' + escaparHTML(CAT_CONFIG[x.cat].label) + '</span>' +
            '</div>';
        });
        h += '</div>';
      });
      return h + '</div>';
    }

    function renderCalendarioSets() {
      if (NEXUS.state._calSetsErr) {
        return nexusStateBox('err', 'i-x', t('cal.err'), '', '<button class="sb-action" data-act="reintentarCalendarioSets">' + t('toast.reintentar') + '</button>');
      }
      if (NEXUS.state._calSets === null) {
        return '<div class="spinner" style="margin:24px auto;"></div>';
      }
      var releases = NEXUS.state._calSets || [];
      if (!releases.length) {
        return nexusStateBox('empty', 'i-calendar', t('cal.empty'), t('cal.emptydesc'));
      }
      var months = {}, order = [];
      releases.forEach(function(r) {
        var mk = String(r.release_date || '').slice(0, 7);
        if (!mk) return;
        if (!months[mk]) { months[mk] = []; order.push(mk); }
        months[mk].push(r);
      });
      var h = '<div class="cal-list">';
      order.forEach(function(mk) {
        var label = new Date(mk + '-02T00:00:00').toLocaleDateString(NEXUS_LANG === 'en' ? 'en-US' : 'es', { month: 'long', year: 'numeric' });
        h += '<div><div class="cal-month">' + escaparHTML(label) + '</div>';
        months[mk].forEach(function(r) {
          var d = new Date(String(r.release_date) + 'T00:00:00')
            .toLocaleDateString(NEXUS_LANG === 'en' ? 'en-US' : 'es', { day: 'numeric', month: 'short' });
          var isPokemon = r.source === 'pokemon';
          var img = r.image_url
            ? '<img class="cal-thumb" src="' + escaparHTML(r.image_url) + '" alt="" loading="lazy">'
            : '<div class="cal-thumb-ph">' + svgIcon('i-calendar', 'ico-sm') + '</div>';
          h += '<div class="cal-row">' + img +
            '<div class="cal-info"><div class="cal-title">' + escaparHTML(r.title) + '</div>' +
            '<div class="cal-date">' + escaparHTML(d) + '</div></div>' +
            '<span class="cal-badge ' + (isPokemon ? 'cal-badge-pokemon' : 'cal-badge-magic') + '">' +
              (isPokemon ? 'Pokémon' : 'Magic') + '</span>' +
            (r.url ? '<a class="cal-link" href="' + escaparHTML(r.url) + '" target="_blank" rel="noopener noreferrer" title="' + escaparHTML(t('cal.ver')) + '">' + svgIcon('i-chevron-right', 'ico-sm') + '</a>' : '') +
            '</div>';
        });
        h += '</div>';
      });
      return h + '</div>';
    }

    // ---- BACKUP DE BIBLIOTECA (export/import JSON) ----
    NEXUS.state._bkData = null;
    NEXUS.state._bkArmed = false;

    function exportarBackup() {
      nexusSb().then(function(sb) { return sb.rpc('export_library_backup'); })
        .then(function(r) {
          if (r.error) throw new Error(r.error.message);
          var payload = r.data || {};
          var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
          var a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = 'nexuslib-backup-' + new Date().toISOString().slice(0, 10) + '.json';
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(function() { URL.revokeObjectURL(a.href); }, 5000);
          showToast(t('bk.downloaded'), 'success');
        })
        .catch(function(err) {
          showToast(t('bk.err') + ': ' + (err && err.message ? err.message : ''), 'error');
        });
    }

    function seleccionarBackupFile() {
      var inp = document.getElementById('bk-file');
      if (inp) inp.click();
    }

    // el script se evalúa tras el HTML, así que #bk-file ya existe
    (function() {
      var inp = document.getElementById('bk-file');
      if (inp && inp.dataset.bkBound !== '1') {
        inp.dataset.bkBound = '1';
        inp.addEventListener('change', onBackupFileSelected);
      }
    })();

    function onBackupFileSelected(e) {
      var f = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!f) return;
      var reader = new FileReader();
      reader.onload = function() {
        try {
          var data = JSON.parse(reader.result);
          if (!data || data.version !== 1 || !Array.isArray(data.entries)) {
            throw new Error('schema');
          }
          NEXUS.state._bkData = data;
          NEXUS.state._bkArmed = false;
          renderBackupPanel(data);
        } catch (err) {
          var p = document.getElementById('bk-panel');
          if (p) { p.style.display = 'block'; p.innerHTML = '<div class="bk-res bk-res-danger">' + escaparHTML(t('bk.errfile')) + '</div>'; }
          showToast(t('bk.errfile'), 'error');
        }
      };
      reader.readAsText(f);
    }

    function renderBackupPanel(data) {
      var p = document.getElementById('bk-panel');
      if (!p) return;
      var d = data.exported_at ? new Date(data.exported_at).toLocaleDateString(NEXUS_LANG === 'en' ? 'en-US' : 'es') : '—';
      p.style.display = 'block';
      p.innerHTML =
        '<div class="bk-info">' + escaparHTML(tf('bk.fileinfo', { v: data.version, d: d, n: data.entries.length })) + '</div>' +
        '<div class="bk-row">' +
          nexusCustomSelectWrap('bk-mode', [
            { v: 'merge', text: t('bk.mode.merge') },
            { v: 'replace', text: t('bk.mode.replace') }
          ], 'merge') +
          '<button class="pf-btn" data-act="previsualizarBackup"><svg class="ico ico-sm"><use href="#i-search"/></svg> ' + escaparHTML(t('bk.preview')) + '</button>' +
          '<button class="pf-btn pf-btn-danger" id="bk-restore-btn" data-act="restaurarBackup"><svg class="ico ico-sm"><use href="#i-upload"/></svg> ' + escaparHTML(t('bk.restore')) + '</button>' +
        '</div>' +
        '<div id="bk-res"></div>' +
        '<div id="bk-warn" class="bk-warn" style="display:none;">' + escaparHTML(t('bk.warnreplace')) + '</div>';
      initCustomSelect('bk-mode-dropdown');
    }

    function onBkModeChange() {
      var sel = document.getElementById('bk-mode');
      var warn = document.getElementById('bk-warn');
      var btn = document.getElementById('bk-restore-btn');
      var isReplace = sel && sel.value === 'replace';
      if (warn) warn.style.display = isReplace ? 'block' : 'none';
      if (btn) {
        btn.innerHTML = '<svg class="ico ico-sm"><use href="#i-upload"/></svg> ' +
          escaparHTML(isReplace ? t('bk.confirmreplace') : t('bk.restore'));
      }
      NEXUS.state._bkArmed = false;
    }

    function _bkResultHtml(res) {
      if (!res) return '';
      var parts = [tf('bk.res', { a: res.library_items_added || 0, u: (res.library_items_updated || 0) + (res.tracking_updated || 0), s: res.skipped || 0 })];
      if (res.errors && res.errors.length) {
        parts.push('<div class="bk-err">' +
          res.errors.slice(0, 5).map(function(x) { return escaparHTML(x.entry + ': ' + x.error); }).join('<br>') +
          (res.errors.length > 5 ? '<br>…' : '') + '</div>');
      }
      return parts.join('');
    }

    function previsualizarBackup() {
      if (!NEXUS.state._bkData) return;
      var mode = (document.getElementById('bk-mode') || {}).value || 'merge';
      var res = document.getElementById('bk-res');
      if (res) { res.className = 'bk-res'; res.innerHTML = escaparHTML(t('bk.previewing')); }
      nexusSb().then(function(sb) {
        return sb.rpc('import_library_backup', { p_backup: NEXUS.state._bkData, p_mode: mode, p_dry_run: true });
      }).then(function(r) {
        if (r.error) throw new Error(r.error.message);
        if (res) res.innerHTML = _bkResultHtml(r.data);
      }).catch(function(err) {
        if (res) { res.className = 'bk-res bk-res-danger'; res.innerHTML = escaparHTML(err && err.message ? err.message : t('bk.err')); }
      });
    }

    function restaurarBackup() {
      if (!NEXUS.state._bkData) return;
      var mode = (document.getElementById('bk-mode') || {}).value || 'merge';
      var res = document.getElementById('bk-res');
      // replace exige doble click (armado) — la primera vez solo avisa
      if (mode === 'replace' && !NEXUS.state._bkArmed) {
        NEXUS.state._bkArmed = true;
        var btn = document.getElementById('bk-restore-btn');
        if (btn) btn.innerHTML = '<svg class="ico ico-sm"><use href="#i-trash"/></svg> ' + escaparHTML(t('bk.confirmreplace'));
        if (res) { res.className = 'bk-res bk-warn'; res.style.display = 'block'; res.innerHTML = escaparHTML(t('bk.warnreplace')); }
        return;
      }
      if (res) { res.className = 'bk-res'; res.innerHTML = escaparHTML(t('bk.restoring')); }
      nexusSb().then(function(sb) {
        return sb.rpc('import_library_backup', { p_backup: NEXUS.state._bkData, p_mode: mode, p_dry_run: false });
      }).then(function(r) {
        if (r.error) throw new Error(r.error.message);
        showToast(t('bk.done'), 'success');
        NEXUS.state._bkData = null; NEXUS.state._bkArmed = false;
        setTimeout(nexusFadeReload, 900);
      }).catch(function(err) {
        if (res) { res.className = 'bk-res bk-res-danger'; res.innerHTML = escaparHTML(t('bk.err') + ': ' + (err && err.message ? err.message : '')); }
        showToast(t('bk.err'), 'error');
      });
    }

    // change delegation para el select de modo (data-change no existe en el
    // dispatcher — listener directo una vez renderizado el panel)
    document.addEventListener('change', function(e) {
      if (e.target && e.target.id === 'bk-mode') onBkModeChange();
    });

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
      var open = null;
      ['modal-vinculos','modal-match','modal-papelera','modal-calendario','modal-import','modal-collectible-manual','modal-install','modal-confirm','modal'].forEach(function(mid) {
        var el = document.getElementById(mid);
        if (el && el.style.display === 'flex') open = el;
      });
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
    NEXUS.state._modalCloseMap = [
      ['perfil-edit', cerrarPerfilEdit],
      ['modal-vinculos', cerrarVinculosModal],
      ['modal-match', cerrarMatchModal],
      ['modal-papelera', cerrarPapelera],
      ['modal-calendario', cerrarCalendario],
      // window.* asignaciones no son hoisted: resolver perezoso al pulsar Escape
      ['modal-import', function() { cerrarModalImport(); }],
      ['modal-collectible-manual', function() { cerrarModalCollectibleManual(); }],
      ['modal-install', cerrarModalInstall],
      ['modal-confirm', cerrarConfirmModal],
      ['modal', cerrarModal]
    ];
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
    ['modal-vinculos', 'modal-match', 'modal-papelera', 'modal-calendario', 'modal-import', 'modal-collectible-manual', 'modal-install', 'modal-confirm', 'modal'].forEach(function(mid) {
      var el = document.getElementById(mid);
      if (!el) return;
      new MutationObserver(function() {
        if (el.style.display === 'flex') {
          setTimeout(function() {
            var c = el.querySelector('.modal-close');
            if (c) c.blur(); // evitar reborde de focus-visible al abrir
          }, 60);
        }
        // bloquear scroll del fondo cuando hay algun modal/lightbox abierto
        var anyOpen = ['modal-vinculos', 'modal-match', 'modal-papelera', 'modal-calendario', 'modal-import', 'modal-collectible-manual', 'modal-install', 'modal-confirm', 'modal']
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
        'modal-vinculos': cerrarVinculosModal, 'modal-calendario': cerrarCalendario, 'perfil-edit': cerrarPerfilEdit,
        'modal-import': function() { cerrarModalImport(); }, 'modal-collectible-manual': function() { cerrarModalCollectibleManual(); },
        'modal-install': cerrarModalInstall, 'modal-confirm': cerrarConfirmModal
      };
      document.querySelectorAll('.modal-content').forEach(function(mc) {
        var sy = 0, dragging = false;
        mc.addEventListener('touchstart', function(e) {
          if (mc.scrollTop <= 0 && e.touches.length === 1) { sy = e.touches[0].clientY; dragging = true; }
        }, { passive: true });
        mc.addEventListener('touchmove', function(e) {
          if (!dragging || e.touches.length !== 1) return;
          var dy = e.touches[0].clientY - sy;
          if (dy > 0) mc.style.transform = 'translateY(' + Math.min(dy, 220) + 'px)';
        }, { passive: true });
        mc.addEventListener('touchend', function() {
          if (!dragging) return;
          dragging = false;
          var m = mc.style.transform.match(/translateY\((\d+)px\)/);
          mc.style.transform = '';
          if (m && Number(m[1]) > 90) {
            var ov = mc.parentElement;
            var fn = ov && CLOSERS[ov.id];
            if (fn) fn();
          }
        }, { passive: true });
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
    NEXUS.state._updatesLoaded = false;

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
    NEXUS.state._editionsLoaded = false;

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
    NEXUS.state._resenasLoaded = false;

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
    NEXUS.state._lbUrls = [], NEXUS.state._lbIdx = 0;
    function nexusOpenLightbox(urls, idx) {
      NEXUS.state._lbUrls = urls || []; NEXUS.state._lbIdx = idx || 0;
      var lb = document.getElementById('nexus-lightbox');
      if (!lb) {
        lb = document.createElement('div');
        lb.id = 'nexus-lightbox';
        lb.className = 'lightbox';
        lb.innerHTML = '<button class="lb-close" data-act="nexusCloseLightbox"><svg class="ico"><use href="#i-x"/></svg></button>'
          + '<button class="lb-nav lb-prev" data-act="nexusLightboxNav" data-args="[-1]"><svg class="ico"><use href="#i-chevron-left"/></svg></button>'
          + '<div class="lb-track">'
          + '<div class="lb-slide"><img class="lb-img" alt=""></div>'
          + '<div class="lb-slide"><img class="lb-img" alt=""></div>'
          + '<div class="lb-slide"><img class="lb-img" alt=""></div>'
          + '</div>'
          + '<button class="lb-nav lb-next" data-act="nexusLightboxNav" data-args="[1]"><svg class="ico"><use href="#i-chevron-right"/></svg></button>'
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
      var lb = document.getElementById('nexus-lightbox');
      if (lb) {
        lb.style.opacity = '0';
        setTimeout(function() {
          if (lb.style.opacity === '0') lb.style.display = 'none';
          var anyModal = ['modal-vinculos', 'modal-match', 'modal-papelera', 'modal-calendario', 'modal-import', 'modal-collectible-manual', 'modal-install', 'modal-confirm', 'modal']
            .some(function(id) { var m = document.getElementById(id); return m && m.style.display === 'flex'; });
          document.documentElement.classList.toggle('modal-open', anyModal);
          document.body.classList.toggle('modal-open', anyModal);
        }, 220);
      } else {
        var anyModal2 = ['modal-vinculos', 'modal-match', 'modal-papelera', 'modal-calendario', 'modal-import', 'modal-collectible-manual', 'modal-install', 'modal-confirm', 'modal']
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
    NEXUS.state._nexusCSCallbacks = {};
    NEXUS.state._nexusCSGlobalBound = false;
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
      if (onChange) NEXUS.state._nexusCSCallbacks[id] = onChange;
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
    }
    function nexusInitSteppers(root) {
      (root || document).querySelectorAll('input[type="number"]').forEach(nexusStepperWrap);
    }
    nexusInitSteppers(document);
    if ('MutationObserver' in window) {
      // debounce por frame: los re-renders del grid generan muchas
      // mutaciones — procesar una vez por tick en vez de por mutación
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
      _nsObs.observe(document.body, { childList: true, subtree: true });
    }
