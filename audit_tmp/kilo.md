## Hallazgos

- [alta] js/app.js:790-807 — `inicializarGestosSwipe` accede a `.style.display` de modales sin null-check (`modal`, `modal-papelera`, ..., `touch-inbox`); si alguno no existe en DOM, null deref al tocar la pantalla. Evidencia: `document.getElementById('modal').style.display === 'flex'`. Fix sugerido: helper `nexusIsOpen(id)` con guard `var el = ...; return !!el && el.style.display === 'flex'`.

- [alta] js/app.js:946-949 — popstate: `panelFiltros.classList.contains('open')` sin guard; `panelFiltros` puede ser null. Evidencia: `var panelFiltros = document.getElementById('panel-filtros'); ... else if (panelFiltros.classList.contains('open'))`. Fix sugerido: `panelFiltros && panelFiltros.classList.contains('open')`.

- [alta] js/app.js:1021-1026 — keydown Escape: `document.getElementById('add-wrapper-box').classList.contains('expanded')` sin null-check. Fix sugerido: guardar en variable y comprobar.

- [media] js/app.js:1090-1093 — `cerrarBusquedaAgregar` hace `input.value = ''` y `document.getElementById('search-dropdown').classList.remove` sin guards; `input`/`dd` pueden ser null tras reubicación chrome. Fix sugerido: guards tempranos.

- [media] js/app.js:1141-1144 — `cambiarCategoria` asume `panel` y `btn-toggle-filtros` existen (`panel.classList.contains`). Fix sugerido: guards.

- [media] js/app.js:1834-1839 — `filtrarItems` accede a `inputBuscar` y `btn-toggle-filtros` sin null; puede romper tras chrome layout. Fix sugerido: guards + early return.

- [media] js/app.js:2055-2061 — `nexusHeartBurst` hace `card.querySelector('.img-container').appendChild(hb)` sin guard; null deref si la card no tiene contenedor. Fix sugerido: `var ic = ...; if (ic) ic.appendChild(hb);`.

- [media] js/app.js:2099-2106 — listeners touchend/dblclick/click se recrean en cada renderGrid; posible duplicación y leaks en paginación. Fix sugerido: delegación o cleanup previo.

- [baja] js/app.js:770 — `showToast` declara `var t` que shadowea la función global `t()` dentro del scope; frágil. Fix sugerido: renombrar a `toastEl`.

- [baja] js/app.js:990-1020 — pointerdown global hace `panel.classList` sin guard para `panel-filtros`; si el nodo falta, error. Fix sugerido: guard.

- [baja] js/app.js:2062-2073 — `nexusToggleDeseadoCard` llama `filtrarItems()` síncrono tras mutar item; re-render completo en cada doble-tap (UX móvil). dudoso si es problema real.

## Cobertura

Auditado js/app.js líneas 1-2700 (estado NEXUS, chrome layout/dock/top-sheets, filtros, renderGrid, modales detalle parte 1). No se modificó código. Hallazgos limitados a ese rango; verificación de callers no exhaustiva.
