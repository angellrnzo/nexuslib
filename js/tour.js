// ==================== TOUR SPOTLIGHT (primera vez) ====================
// Overlay propio — NO usa nexusOverlayOpen/_ovStack/modal-open: el tour
// resalta chrome del header y modal-open ocultaría .top-header (css:84).
// Scroll-lock propio via body.nexus-tour-lock. Sin pushState: el back no
// interfiere. Funciones top-level = globales para el dispatcher data-act.

var NEXUS_TOUR = { activo: false, idx: 0, pasos: [], wrap: null };

var NEXUS_TOUR_PASOS = [
  { sel: '#cat-tabs-nav',      t: 'tour.s1.t', x: 'tour.s1.x' },
  { sel: '#inputBuscar',       t: 'tour.s2.t', x: 'tour.s2.x' },
  { sel: '#btn-add-trigger',   t: 'tour.s3.t', x: 'tour.s3.x' },
  { sel: '#btn-toggle-filtros',t: 'tour.s4.t', x: 'tour.s4.x' },
  { sel: '#btn-menu',          t: 'tour.s5.t', x: 'tour.s5.x' }
];

function nexusTourEl() { return NEXUS_TOUR.wrap; }

function nexusTourStart() {
  if (NEXUS_TOUR.activo) return;
  NEXUS.state._nexusTourRan = true; // evita re-disparos (p.ej. sync de perfil)
  var wrap = document.createElement('div');
  wrap.id = 'nexus-tour';
  wrap.setAttribute('role', 'dialog');
  wrap.setAttribute('aria-modal', 'false');
  wrap.innerHTML =
    '<div class="nt-rect nt-top"></div><div class="nt-rect nt-right"></div>' +
    '<div class="nt-rect nt-bottom"></div><div class="nt-rect nt-left"></div>' +
    '<div class="nt-block"></div>' +
    '<div class="nt-ring"></div>' +
    '<div class="nt-bubble">' +
      '<div class="nt-head"><span class="nt-step"></span></div>' +
      '<div class="nt-title"></div>' +
      '<div class="nt-text" aria-live="polite"></div>' +
      '<div class="nt-actions">' +
        '<button type="button" class="nt-btn nt-btn-ghost" data-act="nexusTourPrev"></button>' +
        '<button type="button" class="nt-btn nt-btn-ghost" data-act="nexusTourSkip"></button>' +
        '<button type="button" class="nt-btn nt-btn-primary" data-act="nexusTourNext"></button>' +
      '</div>' +
    '</div>';
  document.body.appendChild(wrap);
  NEXUS_TOUR.activo = true;
  NEXUS_TOUR.idx = 0;
  NEXUS_TOUR.pasos = NEXUS_TOUR_PASOS;
  NEXUS_TOUR.wrap = wrap;
  // scroll-lock en html+body (mismo patrón que modal-open: html tiene
  // overflow-x:clip y el overflow de body solo no bloquea el viewport)
  document.documentElement.classList.add('nexus-tour-lock');
  document.body.classList.add('nexus-tour-lock');
  // marcar al INICIAR: un reload por cambio de idioma no debe repetir el tour
  if (typeof nexusMarkOnboarded === 'function') nexusMarkOnboarded();
  // las tabs pueden estar retráctiles por scroll: el spotlight las necesita
  var _th = document.querySelector('.top-header');
  if (_th) _th.classList.remove('is-retracted');
  if (typeof nexusSyncHeaderSpace === 'function') nexusSyncHeaderSpace();
  nexusTourRenderChrome();
  nexusTourGo(0);
  window.addEventListener('resize', nexusTourReposition);
  window.addEventListener('orientationchange', nexusTourReposition);
  document.addEventListener('keydown', nexusTourKey, true);
}

function nexusTourRenderChrome() {
  var w = nexusTourEl();
  if (!w) return;
  w.querySelector('.nt-btn[data-act="nexusTourPrev"]').textContent = t('tour.back');
  w.querySelector('.nt-btn[data-act="nexusTourSkip"]').textContent = t('tour.skip');
  w.querySelector('.nt-btn[data-act="nexusTourNext"]').textContent = t('tour.next');
}

function nexusTourGo(i) {
  if (!NEXUS_TOUR.activo) return;
  var n = NEXUS_TOUR.pasos.length;
  if (i < 0 || i >= n) { nexusTourFinish(); return; }
  NEXUS_TOUR.idx = i;
  var paso = NEXUS_TOUR.pasos[i];
  var w = nexusTourEl();
  w.querySelector('.nt-step').textContent = (i + 1) + ' / ' + n;
  w.querySelector('.nt-title').textContent = t(paso.t);
  w.querySelector('.nt-text').textContent = t(paso.x);
  w.querySelector('.nt-btn[data-act="nexusTourPrev"]').style.visibility = i === 0 ? 'hidden' : 'visible';
  w.querySelector('.nt-btn[data-act="nexusTourNext"]').textContent =
    (i === n - 1) ? t('tour.done') : t('tour.next');
  requestAnimationFrame(function() { requestAnimationFrame(nexusTourPosition); });
}

function nexusTourAnchor() {
  var paso = NEXUS_TOUR.pasos[NEXUS_TOUR.idx];
  if (!paso) return null;
  // <=768px los inputs viven dentro de los top-sheets (cerrados durante
  // el tour): el spotlight apunta al trigger del dock que los abre
  var sel = paso.sel;
  if (window.matchMedia('(max-width: 768px)').matches) {
    if (sel === '#inputBuscar') sel = '#btn-search-trigger';
    else if (sel === '#btn-add') sel = '#btn-add-trigger';
  }
  var el = document.querySelector(sel);
  if (!el || !el.getBoundingClientRect) return null;
  var r = el.getBoundingClientRect();
  if (!r.width && !r.height) return null;
  return { el: el, r: r };
}

function nexusTourPosition() {
  if (!NEXUS_TOUR.activo || !NEXUS_TOUR.wrap) return;
  var a = nexusTourAnchor();
  if (!a) { nexusTourNext(); return; } // ancla ausente -> skip silencioso
  var r = a.r, vw = window.innerWidth, vh = window.innerHeight;
  var pad = 8;
  var L = Math.max(0, r.left - pad), T = Math.max(0, r.top - pad);
  var R = Math.min(vw, r.right + pad), B = Math.min(vh, r.bottom + pad);
  if (R <= L) R = L + 1;
  if (B <= T) B = T + 1;
  var q = function(s) { return nexusTourEl().querySelector(s); };
  if (!nexusTourEl().classList.contains('nt-ready')) {
    // primer pintado: revelar con fade (evita flash de rects en 0,0)
    requestAnimationFrame(function() { nexusTourEl().classList.add('nt-ready'); });
  }
  q('.nt-top').style.cssText = 'left:0;top:0;width:' + vw + 'px;height:' + T + 'px';
  q('.nt-right').style.cssText = 'left:' + R + 'px;top:' + T + 'px;width:' + Math.max(0, vw - R) + 'px;height:' + (B - T) + 'px';
  q('.nt-bottom').style.cssText = 'left:0;top:' + B + 'px;width:' + vw + 'px;height:' + Math.max(0, vh - B) + 'px';
  q('.nt-left').style.cssText = 'left:0;top:' + T + 'px;width:' + L + 'px;height:' + (B - T) + 'px';
  // bloquea interacción en el hueco: los anchors no deben abrir paneles
  // que queden bajo el overlay durante el tour
  q('.nt-block').style.cssText = 'left:' + L + 'px;top:' + T + 'px;width:' + (R - L) + 'px;height:' + (B - T) + 'px';
  q('.nt-ring').style.cssText = 'left:' + (L - 3) + 'px;top:' + (T - 3) + 'px;width:' + (R - L + 6) + 'px;height:' + (B - T + 6) + 'px';
  // el anillo hereda el border-radius del ancla (btn-circle → círculo)
  try { q('.nt-ring').style.borderRadius = getComputedStyle(a.el).borderRadius || ''; } catch (e) {}
  nexusTourPlaceBubble(L, T, R, B, vw, vh);
}

function nexusTourPlaceBubble(L, T, R, B, vw, vh) {
  var w = nexusTourEl();
  var bub = w.querySelector('.nt-bubble');
  var bw = bub.offsetWidth || 300, bh = bub.offsetHeight || 140;
  var gap = 14, m = 12;
  bub.className = 'nt-bubble'; // reset side classes
  if (vw <= 768) {
    // bottom-sheet: burbuja anclada abajo, el spotlight marca el chrome
    bub.style.left = m + 'px';
    bub.style.right = m + 'px';
    bub.style.top = 'auto';
    bub.style.bottom = 'calc(16px + env(safe-area-inset-bottom))';
    bub.style.width = 'auto';
    bub.classList.add('nt-sheet');
    return;
  }
  var spaceB = vh - B - gap, spaceT = T - gap, spaceR = vw - R - gap, spaceL = L - gap;
  var side = 'nt-below';
  if (bh <= spaceB) side = 'nt-below';
  else if (bh <= spaceT) side = 'nt-above';
  else if (bw <= spaceR) side = 'nt-right';
  else if (bw <= spaceL) side = 'nt-left';
  else side = (spaceB >= spaceT) ? 'nt-below' : 'nt-above'; // fallback: el mayor
  bub.classList.add(side);
  var left, top;
  if (side === 'nt-below' || side === 'nt-above') {
    left = Math.max(m, Math.min((L + R) / 2 - bw / 2, vw - bw - m));
    top = side === 'nt-below' ? B + gap : T - bh - gap;
    if (top < m) top = m;
    if (top + bh > vh - m) top = vh - bh - m;
    // caret: % horizontal apuntando al centro del ancla, con clamp 15-85%
    var cx = ((L + R) / 2 - left) / bw * 100;
    bub.style.setProperty('--caret-x', Math.max(15, Math.min(85, cx)) + '%');
  } else {
    top = Math.max(m, Math.min((T + B) / 2 - bh / 2, vh - bh - m));
    left = side === 'nt-right' ? R + gap : L - bw - gap;
    if (left < m) left = m;
    if (left + bw > vw - m) left = vw - bw - m;
    var cy = ((T + B) / 2 - top) / bh * 100;
    bub.style.setProperty('--caret-y', Math.max(15, Math.min(85, cy)) + '%');
  }
  bub.style.left = left + 'px';
  bub.style.top = top + 'px';
  bub.style.right = 'auto';
  bub.style.bottom = 'auto';
  bub.style.width = 'auto';
}

function nexusTourReposition() { if (NEXUS_TOUR.activo) nexusTourPosition(); }

function nexusTourNext() {
  if (!NEXUS_TOUR.activo) return;
  nexusTourGo(NEXUS_TOUR.idx + 1);
}
function nexusTourPrev() {
  if (!NEXUS_TOUR.activo) return;
  nexusTourGo(NEXUS_TOUR.idx - 1);
}
function nexusTourSkip() { nexusTourFinish(); }
function nexusTourFinish() {
  if (!NEXUS_TOUR.activo) return;
  NEXUS_TOUR.activo = false;
  window.removeEventListener('resize', nexusTourReposition);
  window.removeEventListener('orientationchange', nexusTourReposition);
  document.removeEventListener('keydown', nexusTourKey, true);
  document.documentElement.classList.remove('nexus-tour-lock');
  document.body.classList.remove('nexus-tour-lock');
  var w = NEXUS_TOUR.wrap;
  NEXUS_TOUR.wrap = null;
  if (w) {
    w.classList.add('nt-out');
    setTimeout(function() { if (w.parentNode) w.parentNode.removeChild(w); }, 220);
  }
}
function nexusTourKey(e) {
  if (!NEXUS_TOUR.activo) return;
  if (e.key === 'Escape') { e.stopPropagation(); nexusTourFinish(); }
}
