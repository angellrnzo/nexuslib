// ==================== STEPPERS +/- para input[type=number] ====================
// Extraído de app.js — botones discretos que respetan min/max/step y disparan change.
// MutationObserver cubre inputs renderizados después (acordeones, editores, modales).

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
  // transferir márgenes del input al wrap: si quedan dentro, el
  // align-items:stretch estira los botones incluyendo el margen
  // y quedan más altos que el input visible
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