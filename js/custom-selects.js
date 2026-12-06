// ==================== CUSTOM SELECTS (autocontenido) ====================
// Extraído de app.js — selects accesibles con teclado, aria, delegación.
// Requiere: vinculosEsc (en app.js o global), t() para i18n.

var _nexusCSCheckSVG = '<svg class="check-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';

function nexusCSAccSync(wrap) {
  if (!wrap) return;
  var acc = wrap.closest ? wrap.closest('.player-accordion') : null;
  if (acc) acc.classList.toggle('cs-open', wrap.classList.contains('open'));
  var cont = wrap.closest ? wrap.closest('#tracking-personas') : null;
  if (cont) cont.classList.toggle('cs-open', wrap.classList.contains('open'));
  var modal = wrap.closest ? wrap.closest('#modal-collectible-manual .modal-content') : null;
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

  // delegación: los <li> se regeneran dinámicamente, el listener vive en el wrap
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