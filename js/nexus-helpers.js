// Nexus Shared Helpers
// Essential functions needed by grid-filters.js, modal-ficha.js, stats-challenges.js
// Loaded early to avoid circular dependencies

// escape HTML - alias for vinculosEsc from core.js
function escaparHTML(s) { return vinculosEsc(s); }

// escanea un item y llena el set de sufijos de persona presentes
function nexusScanItemPersonas(it, set) {
  if (!it) return;
  for (var k in it) {
    var m = k.match(/^(?:estado|estrellas|deseado|progreso|horas|nota|viendo|username|visible|presente|privado)([A-Z][A-Za-zÀ-ÿ0-9_]*)$/);
    if (m && m[1] !== 'Emision' && m[1] !== 'Parche' && m[1] !== 'Zona') set[m[1]] = true;
  }
}

// icono de persona: glyph SVG plano con el color del vinculo
function nexusPersonaDot(p, size) {
  var s = size || 14;
  var col = (p && p.color) ? p.color : 'var(--muted)';
  return '<svg width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="' + col + '" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="display:block;flex-shrink:0;"><use href="#' + nexusProfGenderId(p) + '"/></svg>';
}

// chip de persona: expone --pc (color de vínculo) para que .status-none tome el tinte de la persona
function nexusPersonaChipStyle(p) {
  var c = (p && p.color) ? p.color : PERSONA_DEFAULT_COLOR;
  return '--pc:' + c + ';display:inline-flex;align-items:center;gap:5px;';
}

// reconstruye el array de personas globales a partir de todos los items cacheados
function nexusRebuildPersonas() {
  var set = {}, labels = {};
  Object.keys(NEXUS.state.itemsByCategory).forEach(function(c) {
    var arr = NEXUS.state.itemsByCategory[c] || [];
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

// ¿este sufijo soy yo? sufijo==username (caso normal) O el username
// emitido en username{suf} coincide (caso dedup Base_xxxx)
function nexusSufIsMine(it, suf, yo) {
  if (suf.toLowerCase() === yo) return true;
  var un = it && it['username' + suf];
  return !!un && String(un).toLowerCase() === yo;
}

// nombre visible de una persona: username{Suf} del item > label global > sufijo
function nexusPersonaLabel(it, suf) {
  var v = it && it['username' + suf];
  if (v) return nexusPersonaDisplay(v);
  var g = (NEXUS.state._personas || []).filter(function(p) { return p.suffix === suf; })[0];
  return g ? g.label : suf.toLowerCase();
}

// devuelve el sufijo de persona del item para el usuario actual (yo = username lowercase)
function nexusPersonaSuf(it, yo) {
  if (!it) return '';
  // buscar username{Suf} que coincida con yo
  for (var k in it) {
    if (k.indexOf('username') === 0 && it[k]) {
      var un = String(it[k]).toLowerCase();
      if (un === yo) {
        return k.replace('username', '');
      }
    }
  }
  // fallback: sufijo == username (caso normal sin dedup)
  for (var k2 in it) {
    if (k2.indexOf('username') === 0 && it[k2]) {
      return k2.replace('username', '');
    }
  }
  return '';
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

// reconstruye los controles de filtro por persona (estado, nota mín.,
// deseados, orden) — preserva selecciones actuales
function nexusRenderFilterPersonas() {
  var wrap = document.getElementById('filter-personas');
  var selDeseado = document.getElementById('filter-deseado');
  var selOrden = document.getElementById('filter-orden');
  var prevDeseado = selDeseado ? selDeseado.value : 'todos';
  var prevOrden = selOrden ? selOrden.value : 'az';
  var prevEst = {}, prevNota = {};
  (NEXUS.state._personas || []).forEach(function(p) {
    var e = document.getElementById('filter-est-' + p.key);
    var n = document.getElementById('filter-nota-' + p.key);
    if (e) prevEst[p.key] = e.value;
    if (n) prevNota[p.key] = n.value;
  });

  var h = '';
  (NEXUS.state._personas || []).forEach(function(p) {
    h += '<div class="filter-group"><label>' + nexusPersonaDot(p, 12) + ' ' + escaparHTML(p.label || p.suffix) + ' (Estado)</label>' +
         '<select id="filter-est-' + p.key + '" onchange="filtrarItems()">' +
         '<option value="todos">Todos</option><option value="No jugado">Pendiente</option>' +
         '<option value="En proceso">En proceso</option><option value="Completado">Completado</option></select></div>';
    h += '<div class="filter-group"><label><svg class="ico ico-sm ico-gold"><use href="#i-star"/></svg> Nota Mínima ' + escaparHTML(p.label || p.suffix) + '</label>' +
         '<select id="filter-nota-' + p.key + '" onchange="filtrarItems()">' +
         '<option value="0">Todas las notas</option><option value="5">5+ (5/10 o superior)</option>' +
         '<option value="7">7+ (7/10 o superior)</option><option value="9">9+ (9/10 o superior)</option></select></div>';
  });
  if (wrap) wrap.innerHTML = h;
  (NEXUS.state._personas || []).forEach(function(p) {
    var e = document.getElementById('filter-est-' + p.key);
    var n = document.getElementById('filter-nota-' + p.key);
    if (e) e.value = prevEst[p.key] || 'todos';
    if (n) n.value = prevNota[p.key] || '0';
  });

  // deseados: todos / cualquiera / ninguno / solo:{key} / all
  if (selDeseado) {
    var dh = '<option value="todos">Todos</option><option value="cualquiera">Cualquiera</option>' +
             '<option value="ninguno">Ninguno</option>';
    (NEXUS.state._personas || []).forEach(function(p) {
      dh += '<option value="solo:' + p.key + '">Solo ' + escaparHTML(p.label || p.suffix) + '</option>';
    });
    if ((NEXUS.state._personas || []).length > 1) dh += '<option value="all">Todos por igual</option>';
    selDeseado.innerHTML = dh;
    selDeseado.value = prevDeseado;
    if (selDeseado.value !== prevDeseado) selDeseado.value = 'todos';
  }

  // orden por nota de cada persona
  if (selOrden) {
    var oh = '<option value="az">Alfabético (A - Z)</option><option value="za">Alfabético (Z - A)</option>' +
            '<option value="recientes">Últimos añadidos</option>';
    (NEXUS.state._personas || []).forEach(function(p) {
      oh += '<option value="nota:' + p.key + '">Nota de ' + escaparHTML(p.label || p.suffix) + '</option>';
    });
    oh += '<option value="puntuacion">Puntuación</option>';
    selOrden.innerHTML = oh;
    selOrden.value = prevOrden;
    if (selOrden.value !== prevOrden) selOrden.value = 'az';
  }
}

// --pcc = color --pc de la categoria activa, expuesto en #app-screen para el CTA solido "+ Anadir"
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

// categoria home para el marcador de historial unico
function nexusHistHomeCat() { return nexusCatVisibleIds()[0] || 'Juegos'; }

// limpieza de overlays transitorios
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

// pushState del marcador {nexusAway} al salir de home
function nexusHistAwayMark() {
  if (!NEXUS.state._catMark) {
    NEXUS.state._catMark = true;
    history.pushState({ nexusAway: 1 }, '', window.location.href);
  }
}

// al volver a home por UI: consumir el marcador si la pila esta limpia
function nexusHistAwayConsume() {
  if (NEXUS.state._catMark && nexusHistClean()) {
    NEXUS.state._catMark = false;
    history.back();
  }
}

// sincroniza padding-top del body con el header real
function nexusSyncHeaderSpace() {
  var isStats = document.body.classList.contains('view-stats');
  var header = document.querySelector('.top-header');
  var h = isStats ? document.querySelector('.category-tabs') : header;
  if (!h || !header) return;
  if (isStats && header.classList.contains('is-retracted')) {
    header.classList.remove('is-retracted');
  }
  var topPx = parseFloat(getComputedStyle(header).top) || 0;
  var bottom = isStats
    ? topPx + h.offsetTop + h.offsetHeight
    : topPx + header.offsetHeight;
  document.body.style.paddingTop = Math.max(40, bottom + (isStats ? 20 : 16)) + 'px';
}

// modo manual del add-sheet: solo cuando se fuerza con 'sheet'
function nexusSyncAddSheetMode(force) {
  var sheet = document.getElementById('add-sheet');
  var slot = document.getElementById('add-manual-slot');
  var form = document.getElementById('cm-form-body');
  var modalBox = document.querySelector('#modal-collectible-manual .modal-content');
  var switchEl = document.getElementById('add-mode-switch');
  if (!sheet || !slot || !form || !modalBox || !switchEl) return;
  
  var isColeccionables = NEXUS.state.currentCategory === 'Coleccionables';
  
  // Obtener color de la categoria actual para --pc inline
  var curPc = '';
  try {
    var cats = nexusCategories(true);
    for (var i = 0; i < cats.length; i++) {
      if (cats[i].id === NEXUS.state.currentCategory) { curPc = cats[i].pc || ''; break; }
    }
  } catch (e) {}
  
  // Mostrar/ocultar el selector de modo según la categoría
  switchEl.style.display = isColeccionables ? 'flex' : 'none';
  
  // Aplicar --pc inline a los botones del selector (para color correcto en Coleccionables)
  if (isColeccionables && curPc) {
    switchEl.querySelectorAll('.add-mode-btn').forEach(function(btn) {
      btn.style.setProperty('--pc', curPc);
    });
  }
  
  if (!isColeccionables) {
    // No es Coleccionables: forzar modo search y mover form al modal
    if (modalBox.contains(form)) return;
    modalBox.appendChild(form);
    sheet.classList.remove('add-sheet--manual');
    return;
  }
  
  // Es Coleccionables: decidir modo según force o preferencia guardada
  var manual = force === 'sheet' || force === 'modal';
  if (force === undefined) {
    // Sin force explícito: mantener estado actual o default a search
    manual = sheet.classList.contains('add-sheet--manual');
  }
  
  if (manual) {
    if (slot.contains(form)) return;
    slot.appendChild(form);
    sheet.classList.add('add-sheet--manual');
    // Actualizar tabs
    var tabs = switchEl.querySelectorAll('.add-mode-btn');
    tabs.forEach(function(btn) {
      var isManual = btn.getAttribute('data-act') && btn.getAttribute('data-args') && btn.getAttribute('data-args').includes('manual');
      btn.classList.toggle('is-active', isManual);
      btn.setAttribute('aria-selected', isManual ? 'true' : 'false');
    });
  } else {
    if (modalBox.contains(form)) return;
    modalBox.appendChild(form);
    sheet.classList.remove('add-sheet--manual');
    // Actualizar tabs
    var tabs = switchEl.querySelectorAll('.add-mode-btn');
    tabs.forEach(function(btn) {
      var isManual = btn.getAttribute('data-act') && btn.getAttribute('data-args') && btn.getAttribute('data-args').includes('manual');
      btn.classList.toggle('is-active', isManual);
      btn.setAttribute('aria-selected', isManual ? 'true' : 'false');
    });
  }
}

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

// icono SVG de perfil por género
var NEXUS_PROF_GENDER = { angellrnzo: 'm', talbetancourt: 'f' };
function nexusProfGenderId(p) {
  var g = nexusPersonaGender(p);
  return g === 'f' ? 'i-prof-female' : (g === 'm' ? 'i-prof-male' : 'i-user');
}
function nexusProfIcon(p, cls) {
  var color = (p && p.color) || 'var(--accent)';
  return '<svg class="' + (cls || 'ico ico-sm') + '" style="color:' + color + ';flex-shrink:0;"><use href="#' + nexusProfGenderId(p) + '"/></svg>';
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

// SVG icon helper
function svgIcon(id, cls) {
  return '<svg class="ico' + (cls ? ' ' + cls : '') + '"><use href="#' + id + '"/></svg>';
}

// status select del modal: custom-select nativo de la app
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

// actualiza el resumen del jugador en el modal (chip estado, estrellas, wish, nota)
function actualizarResumenJugador(k, est, pts, wish, nota) {
  var stEl = document.getElementById('sum-status-' + k);
  stEl.innerText = (!est || est === 'No jugado') ? t('grid.pend') : metaTr(est);
  stEl.className = 'status-chip ' + (est === 'Completado' ? 'status-done' : (est === 'En proceso' ? 'status-playing' : 'status-none'));

  var ptsEl = document.getElementById('sum-stars-' + k);
  ptsEl.innerHTML = pts > 0 ? svgIcon('i-star', 'ico-sm ico-gold') + ' ' + pts + '/10' : t('pa.sinnota');
  ptsEl.classList.toggle('no-stars', !(pts > 0));

  document.getElementById('sum-wish-' + k).style.display = wish ? 'inline-flex' : 'none';
  document.getElementById('sum-note-' + k).style.display = String(nota || '').trim() ? 'inline-flex' : 'none';

  var wBtn = document.getElementById('btn-wish-' + k);
  wBtn.classList.toggle('active', wish);
  wBtn.innerHTML = wish ?
    svgIcon('i-heart-fill', 'ico-sm ico-wish') + ' ' + t('pa.deseado') :
    svgIcon('i-heart', 'ico-sm') + ' ' + t('pa.wish');
}

// renderiza estrellas (1-10) en un contenedor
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
    s.dataset.args = '["' + containerId + '","' + persona + '",' + i + ']';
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
    clr.dataset.args = '["' + containerId + '","' + persona + '"]';
    c.appendChild(clr);
  }
  // preview dorado al pasar el raton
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

// extrae el número de capítulo de un string de progreso
function extraerNumeroCapitulo(progStr) {
  var m = String(progStr || '').match(/(\d+)/);
  return m ? parseInt(m[1], 10) : 0;
}

// obtiene el total de capítulos de un item (capitulosTotales > extension > 0)
function obtenerTotalCapitulosItem(it) {
  if (it.capitulosTotales && Number(it.capitulosTotales) > 0) return Number(it.capitulosTotales);
  var mCaps = String(it.extension || '').match(/(\d+)\s*caps/i);
  if (mCaps) return parseInt(mCaps[1], 10);
  return 0;
}

// calcula porcentaje de lectura
function calcularPorcentajeLectura(actual, total) {
  if (!total || total <= 0 || !actual || actual <= 0) return 0;
  return Math.min(100, Math.round((actual / total) * 100));
}

// refresca el porcentaje en la UI del modal
function refrescarPorcentajeUI(k, actual, total) {
  var pct = calcularPorcentajeLectura(actual, total);
  document.getElementById('chap-pct-' + k).innerText = pct + '%';
  document.getElementById('chap-bar-' + k).style.transform = 'scaleX(' + (pct / 100) + ')';
}

// inicializa los inputs de capítulos en el modal
function inicializarCapitulosModal(k, it, progStr) {
  var actual = extraerNumeroCapitulo(progStr);
  var total = obtenerTotalCapitulosItem(it);
  var curEl = document.getElementById('chap-cur-' + k);
  var totEl = document.getElementById('chap-tot-' + k);
  var hintEl = document.getElementById('chap-hint-' + k);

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

// carousel dots + navigation arrows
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

// detiene el trailer (HLS o video) y limpia la UI
function detenerTrailer() {
  var box = document.getElementById('m-trailer-box');
  var btn = document.getElementById('btn-toggle-trailer');
  if (NEXUS.state.hlsInstance) { try { NEXUS.state.hlsInstance.destroy(); } catch (e) {} NEXUS.state.hlsInstance = null; }
  if (box) { box.innerHTML = ''; box.style.display = 'none'; }
  if (btn) { btn.classList.remove('active'); btn.innerHTML = svgIcon('i-play', 'ico-sm') + ' ' + t('trail.show'); }
}

// attach pull-down-to-close gesture to a bottom-sheet element
// el: the scrollable content element (e.g., .modal-content, .top-sheet-panel)
// closeFn: function to call when close threshold is reached
// options: { threshold: number (default 80), maxDrag: number (default 180), onDrag: function(dy) }
function nexusAttachPullDownClose(el, closeFn, options) {
  if (!el || el._pullDownAttached) return;
  el._pullDownAttached = true;
  var opts = Object.assign({ threshold: 80, maxDrag: 180 }, options);
  var startY = 0, dragging = false, currentDy = 0;
  var isInternalDrag = function(t) { return !!(t && t.closest && t.closest('.cat-grip')); };

  function animateTo(y, duration, easing, done) {
    var start = currentDy;
    var startTime = performance.now();
    function step(now) {
      var t = Math.min(1, (now - startTime) / duration);
      var eased = easing ? easing(t) : t;
      currentDy = start + (y - start) * eased;
      el.style.transform = 'translateY(' + currentDy + 'px)';
      if (t < 1) requestAnimationFrame(step);
      else { currentDy = y; el.style.transform = 'translateY(' + y + 'px)'; if (done) done(); }
    }
    requestAnimationFrame(step);
  }

  function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
  function easeOutBack(t) { var c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); }

  el.addEventListener('touchstart', function(e) {
    if (dragging || isInternalDrag(e.target)) return;
    if (el.scrollTop > 0) return;
    if (e.touches.length !== 1) return;
    startY = e.touches[0].clientY;
    dragging = true;
    currentDy = 0;
    el.style.transition = 'none';
  }, { passive: true });

  el.addEventListener('touchmove', function(e) {
    if (!dragging || e.touches.length !== 1) return;
    var dy = e.touches[0].clientY - startY;
    if (dy <= 0) { currentDy = 0; el.style.transform = ''; return; }
    currentDy = Math.min(dy, opts.maxDrag);
    el.style.transform = 'translateY(' + currentDy + 'px)';
    if (opts.onDrag) opts.onDrag(currentDy);
  }, { passive: true });

  el.addEventListener('touchend', function() {
    if (!dragging) return;
    dragging = false;
    el.style.transition = '';
    if (currentDy >= opts.threshold) {
      // close with spring animation
      animateTo(opts.maxDrag, 180, easeOutCubic, function() {
        closeFn && closeFn();
      });
    } else {
      // snap back with spring
      animateTo(0, 300, easeOutBack);
    }
  }, { passive: true });

  el.addEventListener('touchcancel', function() {
    if (dragging) { dragging = false; el.style.transition = ''; animateTo(0, 200, easeOutCubic); }
  }, { passive: true });
}