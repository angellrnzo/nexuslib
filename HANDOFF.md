# NexusLib — Handoff

> **2026-12-05 — DEPLOY HECHO:** `beta`→`main` merge `f16e0fe`. **Producción = SW v262** en GitHub Pages (verificado en vivo: `core.js` sirve `_nexusSbPromise`/`_vincPendPorLink`, SW `nexuslib-cache-v262`). Incluye: rediseño chrome completo (bottom dock móvil + slim desktop), add-sheet con selector Buscar/Alta manual en Coleccionables, badges de actividad en hamburguesa, fixes de la auditoría multi-modelo (17 hallazgos) y batería E2E verde (estático + DB standby/prod + Playwright desktop/móvil). Functions deployadas a prod: `notify-users`, `releases-calendar`, `discord-announce`, `steam-reviews`. Cuenta E2E prod `devin-test@nexuslib.dev` recreada (id `a859fe5e`, ver `../_local/supabase/TEST_ACCOUNT.txt`). Batería reutilizable en `audit_tmp/e2e_db_battery.py` + `e2e_pw_battery.py` (gitignored).

Estado actual para la próxima sesión (pre-merge, histórico). **Producción = SW v246** (`main`=`a6ac7d4`, GitHub Pages en vivo). **En `beta`, NO deployado:** rediseño completo del chrome (SW v248) — móvil bottom dock + top sheets (spec v2) **más desktop slim ≥769px (spec v3)**, pendiente de **prueba en dispositivo real** antes de merge a `main`. Tag `redisenio` marca el punto del rediseño móvil. Detalle técnico móvil (≤768px): el chrome de control migra a un dock fijo de 60px — `.controls` se oculta (`display:none!important`) y sus nodos se **reubican** vía `nexusSyncChromeLayout` (matchMedia + init): `search-wrapper`/`#btn-toggle-filtros` a los top-sheets/dock, `add-wrapper`+`.action-bar` a `#add-sheet`, `.menu-wrap` al `#dock-menu-slot`. Mismos IDs → handlers intactos, sin duplicar DOM. Sheets = overlays top-anchored en `_ovStack`/`_ovClose`/`_modalCloseMap` + observer `modal-open`. `.category-tabs` arriba con **retracción** al scroll (`is-retracted`; `nexusSyncHeaderSpace` mide `offsetTop/offsetHeight`, transform-independiente); `filter-panel` → bottom-sheet en móvil (`posicionarPanelFiltros` limpia inline top/maxHeight). FAB oculto → item "Actividad" en `menu-panel` con `#touch-menu-badge`; `#dock-menu-badge` replica `vinc-badge`. `tour.js` remapea anchors a los triggers del dock en móvil. i18n: `menu.activity`, `dock.search`, `dock.add`, `dock.addto` (ES+EN). **Desktop ≥769px (spec v3, gateado en `body.nexus-chrome-v2` — sin JS el header viejo de 2 filas sigue intacto):** `.controls` pasa a barra horizontal con `search-wrapper` real (310px ≥1200px / flex 769–1199px) + `#btn-toggle-filtros` + `#btn-add-manual` (visible solo en Coleccionables, toggle existente en `cambiarCategoria`) + `#btn-add-trigger` como CTA sólido `--pcc` (color de categoría — `nexusSyncCatColor` expone `--pc` de la activa en `#app-screen`); `.menu-wrap` cuelga de `.top-header` a la derecha; `add-wrapper`+`.action-bar` viven **siempre** en `#add-sheet` (Add Command Modal centrado 540px/top 66px — el input de añadir es modal en ambos breakpoints, no hay input permanente de añadir); `.controls-row` ocultas; en 769–1199px `flex-wrap`+`order` producen 2 filas (tabs+menú / controles); en vista Yo `.controls` se oculta (`!important`) y quedan tabs+menú. `nexusSyncChromeLayout` usa selectores **sin scope** a `#main-controls-box` (tras el primer move los nodos ya no son descendientes — bug de scope corregido). `.dock-add-cta`/`.dock-badge`/`.top-sheet-*` ahora son reglas globales (el sheet sirve a ambos breakpoints). **Decisión:** add-sheet sin selector de categoría — `inputAgregar` añade a la activa. **Para retomar:** probar en dispositivo (keyboard iOS real, retracción vs `body.offline`, resize con panel/sheet abierto) y merge `beta`→`main`. Spec visual: `master_nexuslib/_local/mockups/nexuslib-ux-v2-bottom-dock.html` (móvil) + `nexuslib-ux-v3-desktop-mobile.html` (desktop). **Pulido visual + estabilización chrome v2/v3/v4 (SW v253, `beta`, sin merge a `main`):** desktop ≥769px alineado en altura/radios (`46px` en `.category-tabs` y `.controls`, `44px` `.menu-wrap` glass); retracción móvil `.is-retracted` ya no cambia `body.paddingTop` en caliente (cero salto de scroll); identidad Buscar (neutro `--accent`) vs Añadir (`--pcc` + `.add-cat-chip` en `#add-sheet-title` + placeholder legible); `nexusInitCmForm` inicializa los 4 custom-selects dentro de `#add-sheet` en Coleccionables con dropdowns en flujo y botones `.pf-btn-*`; `body.offline` adaptado a `nexus-chrome-v2` (deshabilita `#btn-add-trigger` y `#cm-save-btn` + fix selector `[data-args*="forzarSincronizacion"]`); `#grid.poster-mode` a 2 columnas en móvil ≤600px; hover zoom + gradiente de contraste para badges en `.img-container`; `.import-tab`/`.cal-chip`/`.match-tab` activos migrados a superficie tintada `--pc`/`--accent`; triggers de `#modal` agrupados en `.modal-bars-wrap`; vista Yo sin hueco si falta "¿Qué sigue?" (`yo-span2`) + retos con `--pc` por categoría; inline styles de `#import-body`/`#cm-form-body` y hex residuales a CSS/tokens. Antes: **Spec v4 búsqueda (SW v252, `7c62c95`):** cápsula unificada para buscar — `.dock-search-pill` ahora es pozo oscuro radius 14px/42px igual que `.search-wrapper`, `.has-query` marca filtro activo; foco/typing usa `--pcc` (color categoría) en vez de `--accent`; placeholder sigue siendo los textos largos por categoría (el spec pedía "Filtrar {cat}…" — NO aplicado); `.add-wrapper` tintado `--pcc` (18%/borde 40%, expanded 56%+halo) vs pozo neutro de buscar; atajos `/` (enfocar) y `Esc` (limpiar) + kbd hint; **add-sheet manual (`10eba0c`, SW v254 — restaurado a búsqueda-primero):** el sheet abre SIEMPRE en modo búsqueda (Coleccionables tiene `collectibles-search` + fallback `manual:<query>`); el lápiz conmuta a modo manual dentro del sheet (`nexusSyncAddSheetMode('sheet')` — manual solo con force explícito, el form `#cm-form-body` se reubica al `#add-manual-slot`); "Volver a búsqueda" (`nexusAddSheetVolver`), formulario agrupado en 3 `.cm-group` (Identificación/Estado y valor/Detalles — "aire" recomendado por Gemini 3.5-flash; hydrogen 503). La variante v4 de salto directo al formulario se revirtió por brusca. i18n: `tip.add`, `dock.manualhint`, `cm.backsearch`, `cm.g.*` (ES+EN). Fix previo v251 (`7a2491c`): `.bottom-dock` estaba sin estilos en ≥769px (reglas solo en media ≤768px) → pill "Buscar" sin estilo bajo el header; ahora `display:none!important`. Fixes v249-v250: nowrap ≥1200px (flex-wrap envolvía `.controls` a 2ª línea), FAB `!important`, dropdown sugerencias en flujo dentro de sheets. **Pendiente:** probar en dispositivo real (iOS keyboard, retracción vs offline, Coleccionables en add-sheet) antes de merge `beta`→`main`. Antes: **cache local de vínculos — icono de pareja sin flash verde** (SW v246, `3122c1e`): `_vinculosLinks` se restaura de `localStorage.nexus_vinculos_links` en el pre-init de core.js (mismo tratamiento que `nexus_persona_key` para "yo", commit 28b8b77), se re-escribe en cada `nexusMisVinculos` y se borra en `nexusSignOut`. Con items en cache el primer paint ya detecta la pareja → color de género real en vez del fallback verde hasta que llegan los links. Antes: **boton Privacidad de Ajustes redimensionado** (SW v245, `7976cdd`): era `<a>` ghost solo-icono; ahora `pf-btn bk-btn` con icono shield + texto "Ver política"/"View policy" (clave `aj.privacygo` ES/EN), igual que el boton de Idioma. Antes: **toggles deslizables + scroll reset en Ajustes** (SW v244, `5bf48fd`): `.nt-check` ahora es toggle iOS 44×26 con knob deslizante (sigue siendo `<input type=checkbox>` — label y `.checked` intactos); `nexusOverlayOpen` resetea `scrollTop` del `.modal-content` en cada apertura — el scroll ya no persiste al cerrar/reabrir (aplica a los 13 modales). Antes: **deuda pendiente saldada completa** (SW v243, `e860c06`): `.persona-tab.active` con superficie tintada `--pc` (color de persona, DISENO §4 — el tab ahora expone `style="--pc"`); entrada de sheets perfil/ajustes con transition propia 320ms drawer en estado abierto (antes heredaba los 220ms del cierre direccional); mig **40** `send_item_touch` — `shared_note` ya no cae en MI `library_items` cuando el destinatario no tiene el item (me hacia ver mi propia nota como "compartida"; la nota solo vive en SU fila — aplicada prod+standby, en apply_schema/RESTORE); env badge rgba()->color-mix (ultimo rgba no-token). **Correccion:** la "deuda estructural" del parser import.js YA estaba saldada — `js/import.js` existe y esta cargado en index.html, 0 codigo de parser en app.js (la extraccion se hizo en el merge v207; la nota llevaba desactualizada). Deuda abierta tras esto: **ninguna conocida**. Antes: **auditoría 3-agentes — bugs críticos + privacidad + deuda** (SW v241, `240f631`, merge beta→main): `valEl` residual mataba la tarjeta Actividad/deltas/sparklines (ReferenceError tragado por catch); `notify-users` ya no filtra `shared_with` al revés de la mig 34 (no-pareja exige opt-in por item, pareja lo ignora — fuga de notificaciones corregida, redeploy prod+standby); mig **39** `bulk_import` casts robustos (rating/value vacíos o coma decimal → NULL, `is_private` mapa explícito, `status` acepta ES/EN) aplicada a ambas BDs + revoke public/anon; `catalog-add` sin fallback service-role (redeploy ambos); `cambiarCategoria` guard `fromPop` (el MouseEvent de data-act impedía el pushState — back por categorías/estadísticas restaurado); `nexusStatsOpenNext` con polling; `_ovStack` se limpia en el observer de overlays; `nexusSignOut` purga `media_lib_*`; `guardarAjustes` con guard anti-defaults; poll de calendario con tope; CSS: `#ch-edit .ch-input`, `.mini-heat.yo-heat` por especificidad (heatmap ya es grilla 15col), `--talmai-color`, ~60 líneas muertas del acordeón viejo. Deuda resuelta después (v242): max-width inline de los 12 modales → CSS solo ≥769px (sheets full-bleed en tablets); 9 claves i18n `st.*` muertas purgadas (ES+EN). Antes: **fix cierre fluido modal-perfil/ajustes** (SW v240, `4d766f9`): en móvil (≤768px) ambos sheets salen deslizándose por el borde inferior (`translateY(105%)`, curva drawer, 220ms igualada al hide del closer — antes el transform t-slow=320ms quedaba cortado por el display:none de 220ms y se veía "pegado"); el pull-down >90px continúa el gesto hacia abajo de forma natural. `guardarAjustes` ahora cierra el modal tras guardar (paridad con `guardarPerfil`) y se eliminó un `cerrarPerfilEdit` duplicado. Antes: **2ª iteración del rediseño "Yo" — tarjetas planas como el mockup** (SW v239, `47d3673`, merge beta→main): se elimina el sistema de acordeón/split de stats (`.stat-card`, `.sdp-*`, `.stats-split`, `nexusStatsSyncDetail`/`toggleStatCard` — dead code) y la vista queda plana como `_local/tmp/mockup-yo.html`: cabecera identidad + barras vínculos/categorías intactas, luego grid de `.yo-card` — Resumen (selector Sem/Mes/Año/Todo, estado `statsPeriod`), Progreso con segmented comp/proc/wish (estado `statsSeg`, `barras()` compartida), "¿Qué sigue?" items reales, Actividad heatmap 30/90d (`statsActDays`) siempre visible, Balance y Retos. Retos reestructurado: barras de progreso por categoría (`.ch-prog`/`nexusChallengeProgRow`) + editor de metas tras ⚙ que despliega `#ch-edit` inline (`nexusChallengesSave` lee de ahí). Modales perfil/ajustes: toggles de notificaciones se rellenan síncrono desde `_nexusProfile` cacheado (`nexusAjustesFillFields`) antes del await — elimina el "pop" de contenido en la animación de apertura. Antes: **rediseño funcional "Yo"** (SW v238, `fff1ce7`+`75bdb20`): cabecera identidad siempre visible, `#modal-perfil`/`#modal-ajustes` como bottom-sheets registrados en toda la maquinaria de overlays, `nexusStatsNextHtml`/`nexusStatsOpenNext`, heatmap con tooltips. Antes: **auditoría 2ª pasada — fixes de privacidad y robustez** (SW v237, `b87fb6b`): mig **38** `presente{suf}` exige tracking compartido en vínculos no-pareja (atajo `t is null` solo para pareja — un amigo/familia ya no ve que "tienes" items que nunca compartió); self-detection inmune al dedup `_xxxx` vía mapa `_sufUser` sufijo→username (`nexusSufIsMine` + `nexusPersonaOk`); cat prefs con dirty flag `nexus_cat_prefs_dirty` (write remoto fallido ya no revierte en silencio — reintenta en `nexusEnsureProfile`); RESTORE.md al día (00-38). Antes: sheets móviles (SW v236 `ba36a17` — swipe cats bloqueado con inbox/menú abiertos, inbox en `modal-open`, drag 1:1 + touchcancel) y handle de arrastre como norma global (v235 `bc6d06b`). Antes: **auditoría post-deploy del sistema de visibilidad + idioma del dispositivo** (SW v229, `9072669`): fixes del audit 2-agentes — `visTypeGuardar` con guard de perfil y merge que preserva categorías eliminadas, updates de plantilla `await`+error en solicitar/responder vínculo, `#fuente-cands`/`#fuente-empty` se limpian al cambiar de item, fallo del upsert `is_private` ya no se traga; **i18n primera visita**: `NEXUS_LANG` ahora cae a `navigator.language` (en*→EN, resto→ES) cuando no hay `localStorage.nexus_lang` — `profiles.locale` sigue mandando tras login. Antes: **sistema de visibilidad por vínculo completo** (SW v227, migraciones 33-36): prompt "¿privado?" al agregar item (`#modal-confirm` reutilizado), matriz campo×categoría rediseñada — sección "Compartir por tipo" (plantillas en `profiles.preferences.visDefaults`, aplicadas al crear/aceptar vínculos) + matriz completa por persona en Vinculados; semántica pareja definitiva (`presente{suf}` = tab siempre visible, privado solo oculta tarjeta a quien no registró el item); sección Fuente (naranja) limitada a Juegos; fixes de auditoría: toasts sobre modales, `javascript:` URLs bloqueadas, doble-tap wishlist, CSV quote-aware, `catalog-add` ya no bloquea alta si la pareja tiene el item, migraciones 32-33 (índices, RPCs, edge functions). Antes: **categorías modulares + tour spotlight + import.js — EN MAIN** (merge beta→main, SW v207): registry NEXUS.CATS+prefs, tabs dinámicos ×4, modal Categorías (reordenar/drag/presets/reset), modal Ayuda, tour spotlight con sync tourAlways a perfil, js/import.js extraído de boot.js, fixes del audit 3-agentes + fixes post-deploy: scroll-lock tour, pull-down-close vs drag cats, menu secciones+bottom-sheet movil, close cats/ayuda absolute, tourAlways a perfil, reconciliación prefs, import.js .JSON/BOM: registro central `NEXUS.CATS`+`nexusCatIds/VisibleIds/Categories` en core.js; prefs `{order,hidden,presets}` en `profiles.preferences.categories` + cache `nexus_cat_prefs`; tabs nav/stats/match/import renderizados dinámico; modal Categorías (reordenar/ocultar/presets, mín. 1 visible); modal Ayuda/Novedades permanente; tour spotlight propio (js/tour.js, 5 pasos, reemplaza bienvenida+tips; modal-ayuda queda permanente). Antes: **fix pico errores cliente** (`a9bd085`+`c839585`, SW v189): beacon reportó `Cannot set properties of undefined (setting 'f-extra-1-dropdown')` ×10/24h — `NEXUS.state._nexusCSCallbacks` se inicializaba al final de `app.js`; si el eval aborta a mitad, las funciones hoisteadas viven pero el state no. **Barrido completo:** todo `NEXUS.state._x` top-level ahora se pre-inicializa en el bloque superior de cada js (app/core/calendar/boot; backup ya estaba), más guardia lazy en `initCustomSelect`. Antes: **consolidación de documentación** (`docs/README.md` índice nuevo, `DESIGN.md` marcado como referencia — fuente de verdad `docs/DISENO.md`, `TESTING.md`↔`PRUEBAS.md` cruzados, norma **no-regresión** en `AGENTS.md`). Antes: **landing auth + navegación** (SW v187): review de contraste/motion con Gemini aplicada — tab-ind del auth ahora superficie tintada (accent solo en el CTA `.na-btn`, que usa el gradiente accent→mods de `pf-btn-save`), emblema sin float infinito, `naRise` sin scale, placeholders .9 opacidad, duraciones→tokens; **back/gesto → Juegos** desde cualquier categoría (`b1bb239`, Juegos = pantalla por defecto, el back nunca sale de la app); fix modal personas (`e51c21a`, SW v184). Antes: **residuales de AUDIT cerrados** (SW v183): IDs duplicados del panel desktop eliminados (la copia `#sdp-body` lleva prefijo `sdp-` en ids/`url(#)` — `nexusActEl` ahora es `getElementById` directo), a11y — lightbox con aria-labels, tabs de persona con `aria-controls` y en móvil `role="group"`+`aria-expanded` (ya no tablist inválido), `nexusLsSet` cubre también los setItem de caché de `core.js` (aviso único de cuota).  Antes: **limpieza de deuda técnica completa** (SW v182): migración 28 (`get_items_merged` expone `notaZona`=shared_note y `viendo`+suf=watching_now del vinculado, aplicada a prod+standby), frontend ahora muestra la nota compartida como banner y "X viendo ahora" por persona en el acordeón (TTL 12h), `nexusChallengesCounts` con cache 60s+dedupe y `renderizarEstadisticas` con debounce 80ms (las ~5 precargas de categoría ya no disparan queries redundantes), CSS muerto `.btn-add-manual` y claves i18n huérfanas eliminadas. **Decisión `is_private`: se mantiene `true`** en los inserts de toques — son sugerencias privadas que llegan por inbox; marcarlas visibles las filtraría a stats/vistas del vínculo sin consentimiento. Antes: **rediseño completo de Estadísticas + Perfil en producción** (`ba4a341`, SW v181, merge beta→main 2026-12): split desktop lista+panel sticky ≥960px, esqueleto de detalle unificado en las 7 tarjetas de métricas, gráficas de actividad por sección (RPC `get_activity_feed`, migración 27 aplicada a prod+standby), Balance y Retos rediseñado, Retos anuales con editor directo, botones con sistema `--pc` por entidad, Biblioteca Total con barra segmentada. Auditoría pre-deploy completa (2 agentes + checks estáticos/DB/live) — bugs corregidos en `ba4a341`. Documentación nueva: `docs/DISENO.md` (sistema de diseño) + `docs/PRUEBAS.md` (checklist pre-deploy); normas web en `AGENTS.md`. **Wiki de GitHub habilitada** (2026-12): Home + [[Diseño]] + [[Pruebas]] como espejo de `docs/` — la fuente de verdad sigue siendo el repo; actualizar ambas si cambia. Separación de datos verificada: items de biblioteca comunes, tracking/stats independientes por usuario (timestamps espejo de Talmai limpiados a 2020-01-01). Antes: auditoría 4 agentes CERRADA en main (SW v161). Antes: deuda técnica cerrada (split app.js, inline styles→clases, alerta Discord client_errors). Antes: **fase 2 de los epics precios+playtime COMPLETA y en prod** (SW v136, merge `37d22dd` en main, migraciones 25+26 en ambas BDs, functions prod redesplegadas, credenciales IGDB renovadas — ttb verificado: GoW Ragnarök 38.4h/58.7h).
Logs de sesiones anteriores: `HANDOFF_LOG.md`.

## Estado del código

**Rama:** `main` = producción (SW v246); `beta` = rediseño chrome v2/v3 + spec v4 búsqueda + pulido visual (SW v253, pendiente prueba real antes de merge).
**Producción:** GitHub Pages `main` en vivo (SW v246).
**DB:** prod + standby en espejo total (schema 00-40 aplicado en ambos; `get_items_merged` v38 — privado en pareja oculta la tarjeta solo a quien no tiene tracking propio; `bulk_import_library_items` v37 — items importados nacen compartidos, `is_private` default false).
**Frontend:** `index.html` + `css/app.css` + `js/{core,app,boot,i18n,stats,calendar,backup,import,tour,umami}.js`. SW `nexuslib-cache-v246` network-first same-origin. Mapa actualizado en `MAPA.md`.
**Diseño:** `docs/DISENO.md` es la fuente de verdad visual — leer antes de tocar UI.
**Visibilidad:** `docs/VISIBILIDAD.md` = fuente de verdad de la matriz por vínculo (defaults por tipo en `default_visibility()` mig 35 + plantillas personales en `profiles.preferences.visDefaults`; UI "Compartir por tipo" + matriz por persona en modal Vínculos).

## Deploys recientes (histórico)

**Deploy 5 (2026-12, post-revert a `7f29545`):** fixes de modales móvil + cache namespacing.

- **Revert:** se volvió a `7f29545` (force-push) descartando el trabajo de chips SVG de estado
  (introdujo `ReferenceError: est is not defined` que rompía `abrirModal` → fichas no abrían).
- `dba33d6`: `#modal-install` añadido a las 3 reglas CSS de overlay — se renderizaba inline
  sin backdrop (bug venía de `7e9b2e8`, anterior al revert).
- `4fd364f`: bottom-sheet real — `align-items: flex-end` + `border-radius: 16px 16px 0 0`
  en TODOS los modales a ≤768px (antes `center` los centraba pese al estilo sheet).
- `4302f10`: `.modal-close` oculto a ≤768px (pull-down + tap backdrop cubren el cierre);
  `.modal-title` padding-right reducido.
- `79136f4`: **caché namespaced por usuario** — `media_lib_*` en localStorage ahora incluye
  `_nexusUser.id` (`nexusMediaKey`/`nexusMediaTimeKey`); antes dos cuentas en el mismo
  navegador compartían items hasta 12h. Purga única de claves viejas vía flag
  `nexus_cache_uid_purge`. Verificado: CS2 fantasma desapareció del grid.
- Persona tabs: `#personas-tabbar` → `flex-direction: column` a ≤768px (un usuario arriba,
  otro abajo) en vez de fila con overflow.

**Deploy 6 (2026-11-30, `7f023bd`):** repaso completo con 3 agentes (E2E + code review +
deuda técnica) — 8 fixes + a11y quick wins. Bugs: clamp del menú en viewports bajos,
safe-area ≤600px pisado por shorthand, `padding-right` título muerto, persona activa
perdida en re-render por breakpoint, purga de caché por username acotada al uid propio,
refs muertas `#modal-share`. QoL: aria-labels espejo de title, `aria-live` toasts,
`manifest.id`, boot.js console.debug. **Deuda pendiente documentada en AUDIT.md**
(A11y estrellas teclado, slide >4 personas, data-args apóstrofes, CDN sin SRI, errores
Edge Functions al cliente, timeout supabase-js, naming RUN legacy).

**Deploy 7 (`da86dc2`):** segunda pasada de deuda — estrellas por teclado,
slide personas >4 vía JS, `nexusJQ` anti-apóstrofes, tab-btns i18n,
supabase-js@2.119.2 + SRI, `errMsg()` en 8 Edge Functions
(**redeployadas a standby Y prod** —Functions OK, 401 correcto). SW v112.
Queda solo: timeout invokes, rename RUN, quota aviso — documentado.

**Deploy 5b (`871ea07`):** acordeón apilado de personas en móvil — cada `.player-accordion`
se reubica bajo su `.persona-tab` (`nexusPersonasApplyLayout`); abrir un usuario empuja
al siguiente hacia abajo. Re-render auto al cruzar breakpoint. SW v110.

## Regla de trabajo (actualizada 2026-12)

- **NexusLib → todo a `main` directo** una vez validado en standby (usuario lo autorizó: "desde ahora todo a main"). Functions a prod también. Otros repos siguen requiriendo luz verde.
- **Las pruebas que toquen la base de datos se hacen contra el proyecto STANDBY** (`uxixiwrvobkulkjkicjm`, `SUPABASE_STANDBY_*` en `_local/supabase_credentials.env`).
- **Standby = espejo permanente de prod.** Cualquier cambio de config auth/DB en prod se aplica también en standby; usuarios espejo (mismo `id` en `auth.users`).

## Deploys recientes

**Deploy 4 (2026-12, merge `4e77a8f` + `58256ad`):** split del monolito + optimización.
`index.html` 9.306 → 717 líneas; CSS→`css/app.css`, JS→`js/{core,app,boot}.js` con `defer` + preload.
SW v105→v106: same-origin network-first (los assets ya no quedan stale sin bump).
MAPA.md/README.md/search.py actualizados a la estructura nueva.

**Deploy 3 (`5d572df`):** `discord-announce` (anuncios semanales TCG → Discord #anuncios, cron lunes 13:00 UTC solo prod) + try/catch en boot → `client_errors`.

**Deploy 2 (`1ad0449`):** ronda QoL pre-release + provider **The Board Game DB** (`bgdb`, alternativa provisional a BGG — JSON sin key). Functions redeployadas a standby+prod (5). Fixes: catalog-add ya no crea items basura; popstate/pointerdown/Escape top-level; registro de modales unificado; BGG `<thumbnail>` cover.

**Deploy 1 (`ed88773`):** migraciones 11+12+13 aplicadas a prod (verificadas E2E) + merge beta→main.

Historial de commits ya mergeados a main (pre-split, `63f0de9` y anteriores — detalle en HANDOFF_LOG.md):

- **Controles unificados + botones circulares** (`a0efb37` → `9b8a837`): layout restaurado a barras dobles (search-row + add-row). Botones circulares (btn-circle 34x34px) para filtros, añadir, manual, menú. Iconos nuevos: `i-add` (signo+), `i-edit` (lápiz), `i-manual-add` (documento+plus). Action-bar separada con botones circulares.
- **Bug OpenLibrary resuelto** (`0993949`): catalog-add y providers.ts mantienen formato `OL*` completo en external_id (antes recortaba prefijo OL). Verificado: añade Harry Potter correctamente.
- **Inputs unificados + hover mejorado** (`3ab2a01`): .modal-input height 38px unificado, focus box-shadow cyan. .btn-circle:hover cyan más visible.
- **Template string i18n corregido** (`0384517`): search-result-badge usa ${t('toast.addbtn')} en lugar de concatenación literal.
- **Toggle-editions consistente** (`ecef491` → `9b8a837`): manipula DOM (icono+texto) sin innerHTML. Selector SVG corregido (.ico use). display:flex + clase active en box. Scrollbar oculto.
- **Componente ediciones visual** (`7eb1f51` → `f943233`): scroll eliminado, colores morado en box/botón cerrado, azul en elementos internos. Botón .ed-mine justificado derecha (float:right).
- **Modales scroll oculto** (`63f0de9`): .modal-content scrollbar-width:none + ::-webkit-scrollbar display:none. Aplica a todos los modales.
- **Auditoría de diseño + fixes** (`b1c4f34`, `1091f99`): tokens on-dark nuevos (`--accent-text`, `--mods-text`, `--warning-text`, `--success-text`, `--wish-text`, `--price`); hex hardcodeados 42→9 (resto justificados: paletas de datos, negro media, scrollbar, star-off); z-index globales migrados a `--layer-dropdown`; sombras flotantes a `--shadow-popover`/`--shadow-base`; emojis eliminados (5 import-tabs → SVG sprite, 10 subtipos coleccionable → `i-sub-*` + `html` en custom-select, ★/☆ → `i-star`); `:root` duplicados y `will-change` eliminados; `color:white`→`var(--bright)`; focus rings en `.ed-custom`/`.chapter-num-input`/`.modal-close`; touch target chapter-input en `pointer:coarse`; `i-manual-add` duplicado corregido; clases nuevas `.import-tab`, `.vinc-field`, `.cs-ico`, `.ed-star`.
- **Deuda de diseño reducida** (`6e944fe`, `9e951d8`): `body.offline` refactorizado — de lista frágil de ~15 selectores a regla por contenedores (`.modal-content`, `.player-details`, `.perfil-edit`, `.action-bar`, `#search-dropdown`) que cubre controles futuros; navegación/vista quedan libres, `data-stop`/`data-act` preservan barreras. **388 `rgba()` → `color-mix(in srgb, var(--token) N%, transparent)`** (CSS + JS + style attrs); nuevos tokens `--mods-deep` (#9b59b6), `--ink` (#000); fix tokens on-dark auto-referenciados restaurados a literales. **101 `onclick` → `data-act`/`data-args`/`data-self`/`data-stop`** con dispatcher único en `document.click` (evento va siempre último arg; `menuRun` acepta string→`window[fn]`; helpers `menuIrEstadisticas`, `nexusSharePanelHide`). Verificado en standby: tabs, menú, sb-action dinámico. Restan ~16 `rgba()` one-off sin token equivalente.
- **Auditoría de animaciones + handlers restantes** (`a1a1340`, `820ea8b`): duraciones/easings literales → tokens `--t-*`/`--ease-*` (incl. lightbox JS), `transition: all` ×2 → propiedades explícitas. Los 9 handlers `onchange`/`oninput`/`onfocus`/`onkeydown` restantes migrados a delegación por tipo de evento (`data-change`/`data-input`/`data-focus`/`data-keydown`, args JSON con fallback por evento) — **0 handlers inline restantes**. Auditoría animaciones (Gemini+NVIDIA): keyframes 100% compuestos, kill-switch reduced-motion global, shimmer pausado al scroll.
- **Norma global scrollbar oculto** (`aee51d9`, `fa6a21d`): `* { scrollbar-width:none }` + `::-webkit-scrollbar{display:none}` una sola vez; ~30 reglas por elemento eliminadas. Scroll sigue funcional; **PROHIBIDO re-añadir por elemento** (NORMS.md + DESIGN.md). Modal import: close `sticky`→`absolute`, tabs `overflow-x`→`flex-wrap` (Coleccionables ya no se corta).

- **Custom-selects en modal coleccionable** (`77cb996`, `a982ba4`): modal de coleccionable manual ahora usa `nexusCustomSelectWrap` + `initCustomSelect` para subtipo/estado/condición (mismo estilo que resto de app). `nexusCSAccSync` extendido para liberar overflow en modal. CSS: `.modal-content.cs-open` + z-index 200 en menú.
- **Botón manual coleccionables** (`5b9f9fc`): botón "Manual" en controls-row (solo Coleccionables) abre modal con formulario completo: título, subtipo (lego/juego_mesa/figura/funko/rompecabezas/tcg/miniatura/blind_box/vinilo/memorabilia/otro), estado (tengo/quiero/vendido), condición, valor, notas. catalog-add maneja `manual-full:{json}` con upsert en user_media_tracking.
- **Coleccionables manual fallback fix** (`ff72b7a`, `32fd178`): formato `manual:título` consistente entre frontend y catalog-add. Dropdown usa `data-id` attribute en lugar de onclick inline (evita problemas con comillas en títulos). Sin API keys, búsqueda retorna opción manual que crea item con `provider='manual'`.
- **Bulk import con tabs de categoría** (`1c4c5cd`): modal de import ahora tiene menú deslizable con 5 categorías (Juegos, Peliculas_Series, Libros, Mangas, Coleccionables). Cada categoría muestra sus campos esperados y ejemplo CSV. La categoría seleccionada se usa como default si el item no la tiene.
- **Coleccionables** (`database/12_collectibles.sql` + Edge Functions): nueva categoría 'Coleccionables' con provider manual + Rebrickable (lego) + BoardGameGeek (juegos de mesa). Campos ownership_status/condition/value en user_media_tracking. **Deploy DB:** aplicar `12_collectibles.sql` en prod (ya en standby). **Deploy Functions:** `collectibles-search`, `catalog-search`, `catalog-add` ya desplegadas en standby.
- **Bulk import CSV/JSON** (`database/11_bulk_import.sql` + frontend): RPC `bulk_import_library_items` para importar items en lote desde CSV/JSON. Botón "Importar" en menú hamburguesa + modal con dropzone + parser + chunking 50 items + feedback progreso. **Deploy DB:** aplicar `11_bulk_import.sql` en prod (ya en standby, verificado).
- **Modal UX rediseño completo** (`8f24bef` series):

- **Modal UX rediseño completo** (`8f24bef` series):
  - Tabs de persona enriquecidos (spec Gemini): avatar + nombre + mini-resumen en vivo (estado, estrellas, wish, nota) en la tabbar
  - Slide lateral al cambiar de persona (track con `:has()` y `--active-index`, cero JS extra, 60fps GPU)
  - Card unificada con borde/glow estilo Mods, fondo oscuro coherente
  - Toggle: click en tab activo repliega panel; modal abre colapsado (un click siempre abre)
  - Custom-select refinado: bordes más limpios, contraste mejorado, menú pegado al trigger, alineado en panel
  - Fix línea doble entre tabbar y panel (border-bottom transparent, border-top sutil)
- **Landing/auth redesign + landing bilingüe** (`6f04f45`, `5082b77`): overlay rediseñado, chips ES/EN, selector de idioma pre-login, emblema SVG inline.
- **Locale por usuario** (`6f04f45` + `database/08_profile_locale.sql`): signup manda `locale` en metadata; `handle_new_user` lo persiste en `profiles.locale`. **Deploy DB:** aplicar `08_profile_locale.sql` en prod (ya está en standby). Sin él, el front funciona igual pero no persiste el idioma del registro.
- **pg_cron TTL refresh** (`cfa3851`): `catalog-ttl-refresh` Edge Function + `09_ttl_refresh_cron.sql` + vault secrets. **Deploy:** redeploy function a prod, `supabase secrets set` del cron secret en prod, aplicar SQL + vault en prod. Secret en `_local/ttl_cron_secret.txt`.
- **Book Editions Half B** (`3b74dda`, `36dc91f`): "mi edición" en `user_media_tracking.edition` + `10_edition_visibility.sql` (edition en visibility matrix, default OFF, opt-in por vínculo). **Deploy DB:** aplicar `10_edition_visibility.sql` en prod (ya en standby, verificado E2E).
- **Selector de entorno** (`1154ff8`): `?env=standby` solo funciona en localhost (hostname check); en GitHub Pages siempre prod. Las publishable keys de ambos proyectos van en el bundle — es el mismo modelo que ya tenía prod (RLS protege).
- **Auth standby = espejo real de prod (2026-11-29):** los `auth.users` de standby fueron migrados a los mismos ids de prod (`5f40cc6c` angellrnzo, `086bec26` talmai) con el mismo `encrypted_password` — **las claves de prod funcionan igual en standby**. Se usó `session_replication_role=replica` para romper el ciclo FK identities↔users. Ojo: `devin-test@nexuslib.dev` tiene ids distintos por proyecto (e86217a6 prod / 9efb9401 standby) — las cuentas de prueba NO comparten password entre entornos. Si se recrean usuarios en standby, repetir esta migración de ids.
- **Cuenta de prueba standby:** `devin-test@nexuslib.dev` / `TestNexus2026!` (sigue válida solo en standby). La del prod es `devin-test@nexuslib.dev` con otro id — NO borrar ninguna, las usan las pruebas E2E. Registrado en `_local/supabase/TEST_ACCOUNT.txt`.
- **Tercero de prueba standby:** `devin-test2@nexuslib.dev` / `TestNexus2026!` (id `958cefd5`) — sin vínculos ni items; sirve para verificar aislamiento (no debe ver nada de otros). **Depuración 2026-11-29:** se borraron todos los artefactos de prueba social en standby (24 item_touches, 4 shares, 6 links de testers, tracking/items de ambos testers, `recommended_by`/`shared_note` de prueba en usuarios reales). Aislamiento verificado: test2 ve 0 items/0 vínculos/merged vacío. Ojo: los touches insertan `is_private=true` en el tracking del destinatario — **decidido: se mantiene** (sugerencia privada vía inbox).
- **Datos de prueba en standby:** `user_media_tracking.edition` de Анна Каренина tiene "Test Edition" — inocuo, es espejo de pruebas.
- **Phase 5D social layer** (`6e652bc` + `database/13_phase5d_touches.sql`): toques sobre items + inbox de actividad.
  RPCs `send_item_touch` (vínculo aceptado, allowlist por link_type — pareja 11/amigo 6/familia 2/custom 5 —, rate-limit **10/h por remitente**, efectos touch→`user_media_tracking`: interested/save/later→wishlist/status+`recommended_by`, note/miss_you_note→`shared_note`, watching_now/date_night→broadcast efímero 12h en tracking del remitente, react_*/inside→solo fila), `get_my_touches`, `mark_touches_read`, `get_unread_touches_count`.
  Columnas nuevas: `user_media_tracking.recommended_by/watching_now/watching_now_by`, `item_touches.read_at` + policy `touches_sender`.
  UI: FAB inferior-DERECHA (`--layer-fab`, icono i-bell, badge = vínculos+items pendientes+toques no leídos, refresh 30s + focus/visibilitychange) → panel inbox con 2 tabs: **Actividad** (toques, dot unread, click abre item) y **Vínculos** (triage: solicitudes + shares pendientes con Aceptar/Rechazar inline + botón al modal completo); badges por tab; interacciones recíprocas con menú hamburguesa/filtros/buscador, cierre por click-fuera/Escape/atrás. `navigator.setAppBadge` sincroniza el badge del icono PWA. Panel "Toques" en modal de item junto a Compartir/Enviar con chips por link_type + input de nota.
  **Deploy DB:** aplicar `13_phase5d_touches.sql` en prod (ya en standby, E2E multiusuario verificado: devin-test↔talmai↔angellrnzo↔devintest2).
  **Deuda resuelta (mig 28 + frontend):** `shared_note` ahora llega como `notaZona` en `get_items_merged` y se muestra como banner "Nota compartida" sobre las personas; `watching_now` llega como `viendo`+sufijo y se pinta "{vínculo} viendo ahora" por persona con filtro TTL 12h en cliente. Pendiente menor: el ancla prefiere el library_item del REMITENTE si existe (la nota cae en su item, no necesariamente en el del destinatario).

**Ubicación:** `Workspace/master_nexuslib/NexusLib/` — los datos locales
(secretos `.env`, `backup_key.key`, `backups/`) viven en la carpeta
hermana `master_nexuslib/_local/` (los scripts `database/*.py` la
resuelven como `../_local`). No mover ni renombrar.

## Trabajo en esta sesión (UI/UX móvil + Mods + Motion)

### 1. Android scroll flash saga (todos a main)

- `content-visibility` gated a `pointer:fine` + `contain-intrinsic-size: auto 320px` → flash persistía
- `html { background-color: #0b0e14 }` → fix barra de gesto Xiaomi (blanca)
- **Root fix:** `renderGrid` incremental append (no replaceChildren) + `contain: layout style paint` en `.card`
- NVIDIA NIM diagnosis → checkerboarding; aplicado subset seguro: `html { will-change: scroll-position }`, pausa shimmer, bg en `.img-container img`
- `rootMargin` 250→500px, `fetchpriority="high"` en modal img, `.lb-img` dark bg

### 2. Lightbox swipe + back navigation

- Touch swipe nav en lightbox (threshold 50px horizontal)
- `pushState`/`popstate` para que atrás cierre lightbox primero, luego modal
- `.modal-content` `touch-action: pan-x pan-y` (antes solo pan-y bloqueaba carousel)
- Escape handler prioriza lightbox

### 3. Lightbox animación (Gemini)

- Track de 3 slides con `translateX(-100%/0%/-200%)`
- Drag-follow + snap-back >50px
- Animación 280ms ease-out, will-change transform
- Blindado click-tras-swipe

### 4. Shimmer GPU (animaciones 60fps)

- Shimmer refactorizado a `::after` con `translateX` (GPU/compositor)
- Todas las animaciones en transform/opacity (hilo compositor)

### 5. Unified motion system (Gemini)

- Tiers: micro 150ms spring (menú), inline 220ms ease-out (ficha técnica), macro 320ms (filtros)
- Ficha técnica: `details` → grid-rows 0fr→1fr + fade contenido
- Menú hamburguesa: `translateY(-12px)+scale(.95)` origen `top right`
- `.mods-panel` grid-rows (sin max-height mágico)

### 6. Overlay audit (Gemini) — unificación modales

- Bug: `display:none` mismo tick que `opacity:0` mataba transición de salida
- Fixes: modal-vinculos fade 220ms, `.sp-panel` keyframe `spIn`, lightbox fade in/out, menú gap 8→6px

### 7. Mods tracker rediseño (Gemini + adaptación)

- Tabs internas Mis Mods / Agregar (evita muro de contenido)
- Chips de búsqueda scrolleables (Nexus/Workshop/CurseForge/Google)
- Skeleton loader con shimmer GPU
- Acordeón por versión con grid-rows
- Botón pressed: iluminar borde (sin scale) → bordes estables
- Estado abierto: glow suavizado (anillo 1px + sombra oscura)
- Colores: paleta morada (`--mods`) preservada
- Fuentes uniformadas: contenido 12px, badges/meta 10px

### 8. Acordeones grid-rows (eliminados max-height mágicos)

- `.player-details`: max-height 760px → grid-rows + wrapper `.pd-inner`
- `.stat-card`: max-height 420/560px → grid-rows + wrapper `.sac-inner` (7 cards)
- Bug crítico: `grid-template-rows: 0fr` = `minmax(auto,0fr)` → padding impedía colapso
- Fix: `minmax(0,0fr)` en mods, perfil-edit, player-details, stat-card, ficha técnica
- Artefactos: border-top transparent en cerrado → visible solo al abrir

### 9. Menu hamburguesa apertura instantánea

- De `display:none`→`flex` a `visibility/opacity/pointer-events` + transform
- El panel siempre montado → apertura sin layout+paint del primer frame
- Quitado `will-change` (causaba capa GPU permanente → bordes engrosados en Android)
- Sombra suavizada (0 10px 28px .6)

### 10. Perfil edit: apertura instantánea + botón copiar alineado

- `togglePerfilEdit` abría tras 2 llamadas de red → ahora abre inmediato, datos async
- Botón copiar: 40×40px en móvil (acompaña input)
- Migrado a grid-rows (sin max-height mágico)

### 11. Modal visual en móvil

- `--layer-modal`: 800 → 10000 (pasa por encima de header, menú, barras)
- Móvil: `align-items: flex-end` → `center` (centrado vertical en pantalla)
- `border-radius: 16px` completo (antes solo superiores redondeadas)
- Scroll oculto (`scrollbar-width: none` + webkit-scrollbar)
- Padding superior reducido (12px + handle 8px vs 20px + 10px)

### 12. Icono SVG (Gemini)

- Diseñado y guardado en `icono.svg` (no aplicado aún)
- 3 tarjetas apiladas (libros, cine, nodo Nexus) con gradientes cyan/púrpura
- Listo para futuro favicon/PWA

### 13. Regla reinstaurada

- **Trabajo:** todo va a `beta` primero
- **Promoción:** `main` solo con autorización explícita del usuario
- Versión estable actual en producción: `ed88773` (merge beta→main 2026-12-01)

## Documentación actualizada

- `AUDIT.md` — registro de bugs + checklist
- `NORMS.md` — normas por tipo
- `DESIGN.md` — tokens y specs del proyecto
- `TESTING.md` — checklist E2E (~93 puntos)
- `CHANGELOG.md` — todas las mejoras

## Comandos útiles

```bash
# Servidor local
cd C:/Users/angellrnzo/Documents/Workspace/master_nexuslib/NexusLib
python -m http.server 8960   # standby: http://localhost:8960/?env=standby

# Diferencias ramas
git log --oneline -3 beta main
git rev-parse main beta origin/main origin/beta
```

## Estado actual (2026-12-01, histórico pre-split)

**Último commit de esa etapa:** `04bb049` en `beta` — calendario de lanzamientos TCG + backup de biblioteca. (El estado vivo está arriba; esto es detalle de sesión.)

**Nuevas features (`04bb049`, migración `15_releases_backup.sql` en standby+prod):**

- **Calendario de lanzamientos**: modal `#modal-calendario` desde menú hamburguesa con DOS fuentes — (a) items propios con `metadata.release_date` futura en TODAS las categorías (it.fecha, chips de filtro por categoría, click abre el modal del item) y (b) chip "Sets TCG" lazy → edge fn `releases-calendar` → `cached_releases` (Magic vía Scryfall `/sets`, Pokémon vía pokemontcg.io `/v2/sets` — API muy inestable: retries×3 + paginación; lazy refresh si cache >24h, sin cron). Pokémon aún no tiene sets 2027 → hoy solo Magic (correcto). Ojo al generar `data-args` en HTML strings: `data-args='…'` con comilla simple de cierre — `"` suelto rompe el attr (bug real corregido).
- **Backup biblioteca**: RPCs `export_library_backup()` / `import_library_backup(p_backup, p_mode, p_dry_run)` — JSON `{version:1, exported_at, entries[]}` keyed por `(category,provider,external_id)`; merge (default, no borra) / replace (wipe+reimport, doble click de confirmación en UI) / dry-run preview. Sección "Copia de seguridad" en el acordeón de perfil (`#perfil-edit`). Verificado en vivo: export 264 entries, previews correctos.
- Iconos sprite nuevos: `i-calendar`, `i-shield`.

**Auditoría 2026-12 (3 agentes + test en vivo :8960):**

- Bugs corregidos (`d9e5d89`): `manual-full:` truncado a 300 chars (guardado manual roto), catalog-add→collectibles-search con service_role (401 → alta por texto caía a manual basura; ahora reenvía JWT usuario), ids VT/rebrickable/bgg sin formato canónico, alias bgg/boardgamegeek duplicaba items, TTL-refresh hinchaba batch con Coleccionables sin refrescarlas, toApiId corrompía ids googlebooks-/jikan-, fetches sin timeout (ahora AbortSignal 15s), placeholders Coleccionables vacíos, parseCSV sin comillas, nexusRun._exec {success:false} resuelto = fallo silencioso, VINCULOS_CATS sin Coleccionables
- i18n (`bc8da11`): modales import + manual coleccionable 100% ES/EN (~70 claves cm.*/imp.*), opciones select por idioma, 'Leer ↗'→t('ed.read')
- Deuda rgba (`bc8da11`): ~15 literales → color-mix; nuevo token --panel-deep; quedan 6 rgba() justificados

**Deuda pendiente conocida:**

- ~~will-change/z-index~~ — `will-change` quitado de `.tracking-panels` (queda en shimmer/lb-track que sí animan); `z-index:99999` ×3 → token `--layer-top`; `onerror=` inline ×5 → delegación capture (`error` no burbujea) — TODO verificado en vivo 2026-12-01
- ~~onerror ×3 + ~20 handlers~~ — ya no quedan atributos inline; solo `.onclick=` en JS dinámico (login overlay) que es legítimo
- ~~claves i18n muertas~~ — limpiadas 2026-12-01 (17 claves ×2 idiomas: bk.mode, btn.add/import, tip.import, toast.coming/nocolec, cat.collectdesc/Estadisticas, ed/upd/rv.err, mods.loading, vinc.inprofile, land.f1-4d). OJO: muchas claves parecen muertas pero se usan vía concatenación (`t('rv.t'+i)`, `'cfg.'+cat+'.'+field`, mapas `VINCULOS_LINK_TYPES`→`lt.*`) — verificar siempre antes de borrar
- ~~bulk_import~~ — migración `17_bulk_import_fields.sql` aplicada en standby+prod (2026-12-01): RPC acepta `ownership_status`/`condition`/`value` por item, validados contra el CHECK de la columna; schema del modal Coleccionables actualizado
- external_id no único por categoría — **verificado 2026-12-01: NO refactorizar.** El unique `(category, provider, external_id)` ya existe y cada provider usa una convención consistente (prefijado en collectibles API, sin prefijo en ETL); normalizar a "sin prefijo" exigiría migración de datos + tocar providers.ts sin ganancia real — deuda cerrada como "by design"
- RESTORE.md desactualizado (dice 00-08, real es 00-16)
- **APIs externas (2026-12-01):** `GOOGLE_BOOKS_API_KEY` + `IGDB_CLIENT_ID`/`IGDB_CLIENT_SECRET` configuradas en prod+standby (IGDB = app Twitch "NexusLib-IGDB", OAuth client credentials verificado contra api.igdb.com; es fallback de Juegos tras Steam+RAWG). `OMDB_API_KEY`/`DISCOGS_TOKEN` pospuestos (TMDB cubre pelis, consumer key/secret cubren Discogs). Resto ya tenian key: RAWG, TMDB, Jikan/MAL, OpenLibrary, TVmaze, SteamGridDB, ComicVine, VendorTools, BGG, BGDB, Rebrickable

**Deploys recientes:**

- `collectibles-search`, `catalog-add`, `catalog-search`, `catalog-ttl-refresh`, `item-refresh` deployados en standby + prod
- Secrets en ambos entornos: `VENDOR_TOOLS_KEY/SECRET`, `DISCOGS_CONSUMER_KEY/SECRET`
- Migración `14_collectibles_ficha.sql` aplicada en standby **y prod**: `get_items_merged` emite `provider`, `meta` (metadata jsonb completo), `ownership`/`condicion`/`valor` para Coleccionables
- `CACHE_VERSION` = `v25` (obligatorio: las cachés v24 no tienen meta/provider)

**Ficha técnica Coleccionables (verificada en vivo standby):**

- `renderFichaColeccionable` en el modal: secciones Fuente / Datos del ítem / Atributos por provider / Datos / Tu ejemplar
- Charizard (VT): HP, tipos, ataques, habilidades, flavor_text, debilidad, retreat, regulation mark
- Random Access Memories (Discogs): géneros, estilos, tracklist con artistas, barcode/EAN, notas — enriquecido vía botón "Reparar" (`item-refresh` ahora soporta Coleccionables)
- Emeritus (Scryfall): rareza, colores, precios EUR/USD/TIX, finishes, collector number
- Modal: aspect-ratio dinámico según proporción real de imagen (clamp 1:2–2:1)
- Búsqueda Discogs: top-8 resultados enriquecidos con portadas Deezer (`cover_xl`, sin API key)
- Alta manual ampliada: año, colección/set, nº colección, rareza, piezas, barcode/EAN, editorial, portada URL, descripción → todo cae en `media_items.metadata` (sin cambio de schema)
- Descripciones por fuente (`8dd78ef`): Discogs `notes` ya no va entero a `description` — limpia+trunca ~700 chars al modal y el texto íntegro queda en `metadata.notes` → sección "Notas" de la ficha; Scryfall cubre `card_faces` (double-faced); `flavor_text` VT deduplicado de Atributos. Items viejos se arreglan con "Reparar"

**Providers de coleccionables — verificados en vivo (standby):**

- Vendor Tools ✓ — funko-pop, pokemon, lego, comic-books. external_id `game:expSlug:cardSlug` (VT no tiene GET /cards/{id}: detalle es `/expansions/{exp}/cards/{card}`). Search `?name=`; metadata rica (HP, ataques, rarity, barcode…) persistida vía merge de `meta.metadata` en `flatMetaToRow`
- Discogs ✓ — OAuth 1.0a PLAINTEXT. Search NO trae imágenes; el detalle `/releases/{id}` sí (cover_url se resuelve al añadir)
- Rebrickable (LEGO) ✓ · Scryfall (Magic) ✓ · Comic Vine (comics, ruidoso) ✓
- BGG — aplicación en aprobación · Pokémon TCG API — deprecated (Vendor Tools lo cubre)

**Ojo:** `collectibles-search/index.ts` tiene providers INLINE (no usa `_shared/providers.ts`) — hay que editar ambos lados al tocar providers de coleccionables.

## Notificaciones + Retos anuales (beta, 2026-12)

Epica en curso — commits beta `d4a27a7`→`b631849`, **sin merge a main aún**.

**F1 — Ajustes en perfil** (`d4a27a7`): sección "Notificaciones" en editar perfil.
Toggles `releases`/`reminders`/`partner` + URL de webhook Discord →
`profiles.preferences.notifications` (merge, no pisa otras claves). SW v115.

**F2 — `notify-users` edge fn** (`8bdced1`): cron diario. Por usuario con canal
configurado envía UN mensaje Discord consolidado: lanzamientos de wishlist
(`cached_releases` ∩ títulos, ventana 14d), recordatorios semanales de
`in_progress` estancados >14d (dedup por semana ISO), actividad de pareja
(links accepted, items compartidos, `is_private=false` + `shared_with`).
Dedup en `notification_log` (migración `18`). SQL cron: `19_notify_users_cron.sql`.

**F3 — Web Push** (`d72c46c`): VAPID keys generadas (pública en secrets + GET de
`push-subscribe`, privada solo secret). Tabla `push_subscriptions` (migración `20`,
RLS propia). Fn `push-subscribe` (GET key / POST upsert|remove). `notify-users`
envía el mismo resumen por push vía `_shared/webpush.ts` (**vendored**
deno-web-push MIT — `npm:web-push` NO corre en Deno, WORKER_ERROR). SW handlers
`push`+`notificationclick`. Toggle "Notificaciones del navegador" en perfil.
Verificado standby: subscribe API OK, notify-users 200.

**F4 — Retos anuales** (`b631849`): card en vista Estadísticas. Metas por
categoría/año en `preferences.challenges[YYYY]`; progreso = items
`status=completed` con `updated_at` del año en curso (limitación: no hay
`completed_at`, updated_at es proxy). Edición inline, sin modal.

**F5 — Evaluación datos extra (hecha, sin código nuevo):**

- Coleccionables BGG: YA muestra designers/artists/publishers/mechanics/
  complexity/rating/year vía `meta` genérico en ficha (verificado en BD).
- Precio: solo existe para juegos Steam (`metadata.price`); sin API gratuita
  fiable para libros/mangas/cine → no viable.
- Horas jugadas del usuario: requiere columna en `user_media_tracking` +
  redefinir `get_items_merged` (gigante) + UI + stats → epic propio propuesto.
- Playtime estimado (IGDB `time_to_beat`): 4 capas (provider→flatMetaToRow→
  RPC→ficha) → pospuesto.

**Deploy a producción (2026-12-01, `926f1ae`):** merge beta→main + migraciones
`18`+`20` en prod + deploy `notify-users`+`push-subscribe` + secrets VAPID prod
(**par NUEVO generado para prod**, distinto de standby — correcto, son
por-proyecto) + vault `notify_users_url` + cron `19` programado (diario 14:00 UTC).
Smoke test prod OK (`notified:0` — nadie tiene webhook/push aún en prod).
**Pendiente usuario:** pegar su webhook Discord en el perfil de PROD
(las preferences no se comparten standby↔prod) y/o activar push ahí.
Además en beta→main entró: modal-confirm estilizado, retos rediseñados
(details colapsable + editor ordenado + embeds Discord en notify-users),
interruptor maestro `nt.enabled`, fixes nt-row/ch-* de la review.

## Roadmap

- **Apps nativas** (PWA → Android/iOS, p. ej. Capacitor/TWA): sin apuro, evaluar cuando el usuario lo pida. Detalle en `AGENTS.md`.

## Tareas pendientes

- **Campo "fuente" privado de pareja (IMPLEMENTADO 2026-12, migración `29_item_couple_fields.sql` standby+prod):** dato único en la ficha base del item, visible/editable SOLO por los dos perfiles del link `pareja` aceptado — ningún otro miembro de biblioteca lo ve jamás aunque tenga el mismo juego. Implementación prevista: tabla dedicada tipo `item_couple_fields` (media_item_id + library_link_id + valor) con RLS limitada a los dos perfiles del link (NUNCA columna en `media_items`/`library_items`, que son filas compartidas) + campo en modal de item condicionado a tener pareja aceptada + i18n. **Conectores verificados (2026-12):** `skidrowcodex.net` y `fitgirl-repacks.site` son WordPress con REST API pública `/wp-json/wp/v2/posts?search=<título>` — CORS abierto (acepta origen pages.dev), sin auth, consultable directo desde el navegador sin proxy. Plan (alcance acordado con el usuario): botones "Buscar en SkidrowCodex/FitGirl" en la sección Fuente → `?search=<título>` devuelve candidatos → el usuario ELIGE el enlace más reciente a mano (sin scoring automático) → guardar la URL como fuente. Best-effort: si la API falla se ocultan los botones y queda el campo manual. Ojo: son APIs no oficiales — pueden romperse si cambian tema/Cloudflare. **AnkerGames/SteamRip (2026-12):** `ankergames.net` = Laravel+Livewire sin REST, PERO las fichas usan slug predecible `/game/{slug-del-titulo}` — verificado: título real → 200, inexistente → 404. Conector viable best-effort: generar slug del título → GET verificar 200 → (opcional) comparar `<title>` de la página para confirmar → ofrecer enlace. Sin búsqueda real: si el slug no cuadra, no hay candidato que mostrar (el usuario puede poner la URL a mano). `steamrip.com` = anti-bot agresivo pero `/?s=<query>` SÍ responde HTML real con resultados (verificado) — no scrapeable fiable, PERO sirve como deep-link: botón "Buscar en SteamRip" abre `steamrip.com/?s=<titulo>` en pestaña nueva y el usuario copia el enlace del post elegido (flujo manual aceptado por el usuario). Quedan SkidrowCodex+FitGirl (WP REST limpio) + AnkerGames (slug-guess) + SteamRip (deep-link manual). **IMPLEMENTADO (2026-12, SW v215):** migración `30_fuente_access.sql` restringe la feature a una allowlist `private_couple_access` (seed Angel+Talmai; en standby también devin-test/devin-test2 para pruebas) — pareja aceptada sin allowlist NO ve la sección. **Diseño aprobado (mockup `mockup-fuente.html`):** acordeón patrón `mods-accordion` bajo Mods y antes de Reparar/Papelera en `.action-buttons`, acento naranja `#fb923c` (token nuevo `--fuente`; dorado `--gold` queda reservado a puntuaciones). Badge personalizado por perfil: `Tu&Talmai` en la vista de Angel, `Tu&Angel` en la de Talmai — las fuentes son "para conseguir el juego", aplican aunque el otro no lo tenga fichado. Contador numérico en el botón como `mods-count`. Sin pareja aceptada la sección NO se renderiza. Pendiente: implementar tabla+RLS+UI+i18n+conectores.
- **Discord (2026-12-01):** COMPLETO. Guild `1576770191440744549`, bot "NexusLib" — token en `_local/discord_bot_token.txt` + secrets prod/standby. Canales nuevos creados por API: 🔊・VOZ, 🎬・Sala de Cine (voz), 💡・recomendaciones, 🏷️・ofertas-y-chollos, 🎯・meta-del-ano, 💬・sugerencias-foro, 🏆・roles; `#tcg-drops` (`1577243843156377600`) en 🃏・COLECCIONABLES recibe anuncios TCG (lun 13:00 UTC, `discord-announce` solo-prod). Rol **@Moderador** creado (`1577252364329680927`). Webhook personal por usuario en perfil (opt-in). Invite `https://discord.gg/UKPUUABgZP`.
- **Auditoría profunda (2026-12-01):** 2 agentes (deuda técnica + bugs funcionales). Fixes en `b7176b4`+`3906b08` (main): XSS en panel visibilidad, `apply_schema` incluía mal migraciones, `discord-announce` duplicaba en borde semanal, SW same-origin. Migración **`22_audit_fixes.sql`** (standby+prod): vínculos bidireccionales reales (`respond_library_link` inversa nace accepted + reparación de pending huérfanas), `request_library_link` ya no da éxito falso, `bulk_import` respeta `is_private` opt-in, `get_items_merged.sec_vis` estricto (match/stats sin falsos positivos). Frontend: Stats y Match incluyen Coleccionables, match exige ≥2 personas, controles remotos `inert`, radio "Todos" funcional, import fuerza categoría de pestaña, ownership "—", progreso `Cap.` no se corrompe. **Refactors en `beta` (deuda, uno a uno):** 1) `nexusApi` → promesas puras (`e1454df`). 2) overlays → `nexusOverlayOpen`/`nexusCloseOverlay` + stack LIFO para popstate (`27c9db7`). 3) `NEXUS_MODE` muerto eliminado — flag + ~20 guards + rama v1 Apps Script fuera (`7d017b3`). 4) funciones dios extraídas: `abrirModal` (~260→50 líneas, helpers `nexusModalSet*`) y `renderizarEstadisticas` (~270→110 líneas, helpers `nexusStatCard`/`nexusStatsEstrenos`/`nexusStatsBalance`/`nexusStatsHorasCard`/`nexusStatsBreakdown`) (`df33b7e`). 5) **estado global plano → `NEXUS.state`** en 5 etapas (`a4cbddb`→`1f0606b`): `const NEXUS = { state: {} }` en core.js; ~445 refs migradas — auth/sesión, UI de core, navegación/lista, features (stats/mods/match/cal/install/overlay) y resto mutable (`_personas`, lightbox, import, errores boot). Solo quedan vars top-level las constantes de configuración. 6) CSS inline repetido → utilidades en app.css (`60bbc60`): ~40 `style=` consolidados; quedan one-offs/dinámicos/display-toggles. 7) `notify-users` prefetch global — O(1) queries por tabla en lotes de 200 en vez de ~6 por usuario (`2e3887a`, deploy standby OK, prod pendiente). Migración **`24_persona_suffix_dedup.sql`** (standby+prod): sufijos de persona con desempate `_`+4hex del pid cuando initcap colisiona (username vacío→display_name, variantes de capitalización) — evita que `estadoX`/`visibleX` de dos vínculos se pisen. **Cola de refactors CERRADA.** **Workflow:** cambios quedan en `beta` hasta confirmación del usuario para merge a `main`.
- **APIs externas (2026-12-01):** `GOOGLE_BOOKS_API_KEY` + `IGDB_CLIENT_ID`/`IGDB_CLIENT_SECRET` configuradas en prod+standby (IGDB = app Twitch "NexusLib-IGDB", OAuth client credentials verificado contra api.igdb.com; es fallback de Juegos tras Steam+RAWG). `OMDB_API_KEY`/`DISCOGS_TOKEN` pospuestos (TMDB cubre pelis, consumer key/secret cubren Discogs). Resto ya tenian key: RAWG, TMDB, Jikan/MAL, OpenLibrary, TVmaze, SteamGridDB, ComicVine, VendorTools, BGG, BGDB, Rebrickable
- **Comic Vine:** usuario busca alternativa para figuras (actual devuelve cómics, no figuras) — Vendor Tools comic-books ya cubre cómics
- **BGG:** `BGG_TOKEN` configurado — provider activo. `bgdb` (The Board Game DB) es complemento sin key con portadas/rating/rank
- **Monitoreo:** errores de init reportan a `client_errors` — **automático**: `notify-users` postea a Discord `#errores-clientes` si hay ≥10 en 24h (secret `DISCORD_ERRORS_CHANNEL_ID`)
- **Items de test:** usuario `devin-test` eliminado de prod y standby (2026-12). `devin-test2` sigue en standby para pruebas de vínculos — borrar si molesta

---

¿Necesitás el detalle de sesiones pasadas? → `HANDOFF_LOG.md`.
