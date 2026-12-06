// Grid rendering, category loading & filters module
// Extracts from app.js to reduce its size

function nexusSkeletonGrid(n) {
  var h = '<div class="skel-grid">';
  for (var i = 0; i < n; i++) {
    h += '<div class="skel-card"><div class="skel-img"></div><div class="skel-body">' +
         '<div class="skel-line w80"></div><div class="skel-line w60"></div><div class="skel-line w40"></div>' +
         '</div></div>';
  }
  return h + '</div>';
}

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
      if (Date.now() - NEXUS.state._nexusLastTouchTs < 1000) return;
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

    var pers = nexusItemPersonas(it);
    var chipsHTML = '';
    var wishDots = '';
    var anyWish = false;
    pers.forEach(function(p) {
      var vis = it['visible' + p.suffix] !== false || it['presente' + p.suffix] === true;
      if (!vis) return;
      var est = it['estado' + p.suffix] || 'No jugado';
      var cls = est === 'Completado' ? 'status-done' : (est === 'En proceso' ? 'status-playing' : 'status-none');
      var lbl = (!est || est === 'No jugado') ? t('grid.pend') : metaTr(est);
      var lock = p.mine && it['privado' + p.suffix] === true ? svgIcon('i-lock', 'ico-sm') + ' ' : '';
      chipsHTML += '<div class="status-chip ' + cls + '" style="' + nexusPersonaChipStyle(p) + '">' + nexusPersonaDot(p, 13) + ' ' + lock + escaparHTML(lbl) + '</div>';
      if (it['deseado' + p.suffix]) { wishDots += nexusPersonaDot(p, 13); anyWish = true; }
    });

    var topBadgeHTML = '';
    if (NEXUS.state.currentCategory === 'Juegos') {
      var m = String(nexusIT(it, 'modos') || '').toLowerCase();
      if (m.includes('co-op') || m.includes('cooperativo')) topBadgeHTML = '<div class="top-badge">' + svgIcon('i-users', 'ico-sm') + ' Co-op</div>';
    } else if (NEXUS.state.currentCategory === 'Peliculas_Series' && it.tipo) {
      topBadgeHTML = '<div class="top-badge">' + (it.tipo === 'Serie' ? svgIcon('i-tv', 'ico-sm') + ' ' + t('grid.serie') : svgIcon('i-film', 'ico-sm') + ' ' + t('grid.pelicula')) + '</div>';
    } else if (NEXUS.state.currentCategory === 'Libros' && it.extension && it.extension !== 'N/A') {
      topBadgeHTML = '<div class="top-badge">' + svgIcon('i-book', 'ico-sm') + ' ' + escaparHTML(metaTr(it.extension)) + '</div>';
    } else if (NEXUS.state.currentCategory === 'Mangas' && it.demografia) {
      topBadgeHTML = '<div class="top-badge">' + svgIcon('i-manga', 'ico-sm') + ' ' + escaparHTML(metaTr(it.demografia)) + '</div>';
    }

    var wishBadgeHTML = anyWish ?
      '<div class="wishlist-badge" style="display:flex;align-items:center;gap:2px;">' + svgIcon('i-heart-fill', 'ico-sm ico-wish') + wishDots + '</div>' : '';

    card.innerHTML = '\
      <div class="img-container">\
        ' + topBadgeHTML + ' ' + wishBadgeHTML + '\
        <img src="' + escaparHTML(it.portada) + '" srcset="' + nexusCoverSrcset(it.portada) + '" sizes="(max-width:600px) 50vw, 300px" loading="lazy" decoding="async" referrerpolicy="no-referrer" alt="' + escaparHTML(it.titulo) + '">\
      </div>\
      <div class="card-content">\
        <div class="card-title">' + escaparHTML(it.titulo) + '</div>\
        <div class="card-dev">' + escaparHTML((it.creador && String(it.creador).toLowerCase() !== 'undefined') ? it.creador : ((it.autor && String(it.autor).toLowerCase() !== 'undefined') ? it.autor : t('grid.author'))) + '</div>\
        <div class="status-container">\
          ' + chipsHTML + '\
        </div>\
        ' + generarBarraLecturaCard(it) + '\
      </div>';
    frag.appendChild(card);
  });
  if (appendOnly) {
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

function cambiarCategoria(cat, fromPop) {
  if (typeof fromPop !== 'boolean') fromPop = false;
  if (cat === NEXUS.state.currentCategory) return;
  var _catOrder = nexusCatIds();
  var _prevIdx = _catOrder.indexOf(NEXUS.state.currentCategory);
  var _newIdx = _catOrder.indexOf(cat);
  var _dir = (_prevIdx !== -1 && _newIdx > _prevIdx) ? 'next' : (_prevIdx !== -1 ? 'prev' : '');
  
  // Track navigation history for back behavior
  var _prevCat = NEXUS.state.currentCategory;
  if (!fromPop && _prevCat && _prevCat !== 'Estadisticas') {
    // Initialize home category on first real category visit
    if (!NEXUS.state._homeCategory) {
      NEXUS.state._homeCategory = _prevCat;
    }
    // Track where we came from for back navigation
    NEXUS.state._lastCategory = _prevCat;
  }
  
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
    var svRect = animateExit ? statsView.getBoundingClientRect() : null;
    document.body.classList.remove('view-stats');
    controlsBox.style.display = 'flex';
    grid.style.display = 'grid';
    if (animateExit) {
      statsView.style.setProperty('--stats-exit-top', svRect.top + 'px');
      statsView.style.display = 'flex';
      statsView.scrollTop = Math.max(0, -svRect.top);
      statsView.classList.add('stats-exit');
      var exitToken = (statsView._exitToken = (statsView._exitToken || 0) + 1);
      setTimeout(function() {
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

  nexusSyncAddSheetMode('search');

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
        _stale = true;
      }
    } catch (e) {}
  }
  if (_stale && NEXUS.state.currentCategory === cat) {
    nexusRebuildPersonas();
    nexusRenderFilterPersonas();
    filtrarItems();
  }

  var grid = document.getElementById('grid');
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
    var off = !navigator.onLine;
    var paused = !off && /pause|timed?\s*out|timeout|failed to fetch|network|503|502/i.test(String(err && err.message || ''));
    var descTxt = off ? t('toast.offline') : (paused ? t('err.pause') : (err.message || ''));
    if (NEXUS.state.currentCategory === cat && !(NEXUS.state.itemsByCategory[cat] && NEXUS.state.itemsByCategory[cat].length)) {
      if (paused && !window._nexusWakeRetry) {
        window._nexusWakeRetry = true;
        grid.innerHTML = nexusStateBox('err', 'i-x', t('err.pause'), '', '<button class="sb-action" data-act="cargarCategoria" data-args="[\'' + cat + '\',true]">' + t('toast.reintentar') + '</button>');
        setTimeout(function() { window._nexusWakeRetry = false; cargarCategoria(cat, true); }, 35000);
      } else {
        grid.innerHTML = nexusStateBox('err', 'i-x', t('toast.errload'), descTxt, '<button class="sb-action" data-act="cargarCategoria" data-args="[\'' + cat + '\',true]">' + t('toast.reintentar') + '</button>');
      }
    } else if (NEXUS.state.currentCategory === cat) {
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

function filtrarItems() {
  NEXUS.state.paginaActual = 1;
  var lista = NEXUS.state.itemsByCategory[NEXUS.state.currentCategory] || [];
  var q = document.getElementById('inputBuscar').value.toLowerCase().trim();
  var fDeseado = document.getElementById('filter-deseado').value;
  var fOrden = document.getElementById('filter-orden').value;
  var e1 = document.getElementById('f-extra-1')?.value || 'todos';
  var e2 = document.getElementById('f-extra-2')?.value || 'todos';
  var e3 = document.getElementById('f-extra-3')?.value || 'todos';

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
    if (q && (it.titulo || '').toLowerCase().indexOf(q) === -1 &&
           (it.creador || '').toLowerCase().indexOf(q) === -1 &&
           (it.autor || '').toLowerCase().indexOf(q) === -1) return false;

    if (fDeseado !== 'todos') {
      var ok = false;
      (NEXUS.state._personas || []).forEach(function(p) {
        if (it['deseado' + p.suffix]) ok = true;
      });
      if (fDeseado === 'si' && !ok) return false;
      if (fDeseado === 'no' && ok) return false;
    }

    var okPers = true;
    (NEXUS.state._personas || []).forEach(function(p) {
      var f = fPers[p.key];
      var estItem = it['estado' + p.suffix] || 'No jugado';
      if (f.est !== 'todos' && estItem !== f.est) okPers = false;
      if (f.notaMin > 0) {
        var pts = it['estrellas' + p.suffix] || 0;
        if (pts < f.notaMin) okPers = false;
      }
    });
    if (!okPers) return false;

    if (e1 !== 'todos') {
      if (NEXUS.state.currentCategory === 'Juegos') {
        var modos = String(nexusIT(it, 'modos') || '').toLowerCase();
        if (e1 === 'coop' && !(modos.includes('co-op') || modos.includes('cooperativo'))) return false;
        if (e1 === 'unplayer' && !(modos === 'un jugador' || modos.includes('un jugador'))) return false;
        if (e1 === 'multi' && !(modos.includes('multijugador') && !modos.includes('co-op'))) return false;
      } else if (NEXUS.state.currentCategory === 'Peliculas_Series') {
        if (e1 === 'pelicula' && it.tipo !== 'Película') return false;
        if (e1 === 'serie' && it.tipo !== 'Serie') return false;
        if (e1 === 'anime' && !(it.tipo === 'Serie' && /animaci/i.test(String(it.generos || '')))) return false;
      } else if (NEXUS.state.currentCategory === 'Mangas') {
        if (e1 === 'emision' && it.estadoEmision !== 'En emisión') return false;
        if (e1 === 'finalizado' && it.estadoEmision !== 'Finalizado') return false;
      } else if (NEXUS.state.currentCategory === 'Libros') {
        if (e1 !== 'todos' && it.extension !== e1) return false;
      }
    }
    if (e2 !== 'todos') {
      if (NEXUS.state.currentCategory === 'Juegos') {
        var deck = metaTr(it.steamdeck);
        if (e2 === 'verif' && deck !== 'Verificado') return false;
        if (e2 === 'playable' && deck !== 'Jugable') return false;
      } else if (NEXUS.state.currentCategory === 'Peliculas_Series') {
        var plats = nexusIT(it, 'plataformas') || '';
        if (e2 !== 'todos' && plats.toLowerCase().indexOf(e2.toLowerCase()) === -1) return false;
      } else if (NEXUS.state.currentCategory === 'Mangas') {
        var demog = metaTr(it.demografia);
        if (e2 !== 'todos' && demog.toLowerCase() !== e2.toLowerCase()) return false;
      }
    }
    if (e3 !== 'todos') {
      if (NEXUS.state.currentCategory === 'Juegos') {
        if (e3 === 'gratis' && it.precio !== 'Free' && it.precio !== '0' && it.precio !== '0.00' && it.precio !== 'Gratis') return false;
        if (e3 === 'pago' && (it.precio === 'Free' || it.precio === '0' || it.precio === '0.00' || it.precio === 'Gratis')) return false;
      } else if (NEXUS.state.currentCategory === 'Peliculas_Series') {
        if (e3 === 'emision' && it.estadoEmision !== 'En emisión') return false;
        if (e3 === 'finalizada' && it.estadoEmision !== 'Finalizada') return false;
      }
    }

    return true;
  });

  if (fOrden === 'az') {
    filtrados.sort(function(a, b) { return (a.titulo || '').localeCompare(b.titulo || ''); });
  } else if (fOrden === 'za') {
    filtrados.sort(function(a, b) { return (b.titulo || '').localeCompare(a.titulo || ''); });
  } else if (fOrden === 'fecha-desc') {
    filtrados.sort(function(a, b) {
      var da = a.fecha ? Date.parse(a.fecha) : 0;
      var db = b.fecha ? Date.parse(b.fecha) : 0;
      return db - da;
    });
  } else if (fOrden === 'fecha-asc') {
    filtrados.sort(function(a, b) {
      var da = a.fecha ? Date.parse(a.fecha) : 0;
      var db = b.fecha ? Date.parse(b.fecha) : 0;
      return da - db;
    });
  } else if (fOrden === 'puntuacion-desc') {
    filtrados.sort(function(a, b) {
      var pa = nexusPuntLimpia(a) || 0;
      var pb = nexusPuntLimpia(b) || 0;
      return pb - pa;
    });
  } else if (fOrden === 'puntuacion-asc') {
    filtrados.sort(function(a, b) {
      var pa = nexusPuntLimpia(a) || 0;
      var pb = nexusPuntLimpia(b) || 0;
      return pa - pb;
    });
  } else if (fOrden === 'estado') {
    var ordenEstado = { 'Completado': 0, 'En proceso': 1, 'Pausado': 2, 'Pendiente': 3, 'No jugado': 4 };
    var yo = String(nexusPersona() || '').toLowerCase();
    filtrados.sort(function(a, b) {
      var ea = a['estado' + nexusPersonaSuf(a, yo)] || 'No jugado';
      var eb = b['estado' + nexusPersonaSuf(b, yo)] || 'No jugado';
      return (ordenEstado[ea] || 5) - (ordenEstado[eb] || 5);
    });
  }

  NEXUS.state.filteredItems = filtrados;
  renderGrid(filtrados);
  if (typeof window.nexusRenderSearchSheetResults === 'function') {
    window.nexusRenderSearchSheetResults();
  }
}