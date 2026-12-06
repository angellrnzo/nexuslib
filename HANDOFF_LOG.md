# NexusLib — Log de sesiones (archivo)

> Bloques append-only movidos de `HANDOFF.md` para mantenerlo
> liviano. Orden: más reciente arriba.

---

## 2026-12-06 — Testeo NexusLib desde navegador interno Gentle Shell (localhost:8960, cuenta Angel/@angellrnzo)

- **T15 Calendario de lanzamientos (S10.3): PASS.** releases-calendar funciona en vivo. Modal con chips Todas/Juegos/Cine y Series/Sets TCG, items agrupados por mes (Diciembre 2026, Enero 2027, Febrero 2027, Abril 2027), cada item con título, fecha y categoría.
- **T16 Backup de biblioteca (S10.4): PASS parcial.** "Descargar copia" ejecutado sin errores visibles en UI (descarga silenciosa de archivo JSON). Contenido del JSON no verificable desde el navegador interno.
- **T12 catalog-search (S10): FAIL.** Buscar "Celeste" desde "Añadir" devolvió "Edge Function returned a non-2xx status code" — sin resultados de búsqueda. **Bug real:** catalog-search Edge Function falla. releases-calendar sí funciona (ver T15).
- **T17 Regresión (S11):** Sin errores de consola adicionales detectados durante la sesión. La app sigue funcionando (grid de 153+ items carga, menú, perfil, ajustes OK).
- **Sesión probada:** cuenta Angel (@angellrnzo, angellrnzo@gmail.com), 153 items completados, modo standby.

---

## 2026-12-06 — Testeo completo NexusLib (flujo robusto ODD + skills)

- **Flujos verificados en vivo (localhost:8960, ?env=standby, cuenta devin-test):** T1 smoke test (servidor arriba, 11 JS válidos, SW/CSS/manifest 200), T2 auth login OK, T3 biblioteca 5 categorías (Juegos con 4 items, resto empty-state, buscar filtra, añadir por categoría), T4 tracking persona (estado/progreso/estrella/deseado/nota rápida), T5 Mods Tracker (validación, guardar, borrar, buscadores Nexus/Workshop/CurseForge/Google), T6 modal item (ficha/tráiler/updates/reseñas/capturas/Mods/Steam-SteamDB/papelera/Reparar), T7 vínculos (matriz Yo→X editable, X→Yo solo lectura, tipos Pareja/Familia/Amigo/Personalizado), T8 estadísticas (perfil/¿Cómo Voy?/Progreso/¿Qué Sigue?/Actividad heatmap/Balance/Retos/Editar perfil), T9 i18n ES→EN (UI completa traducida).
- **Verificación estática del subagente gentle-ai-explore:** T10 Offline/PWA (banner offline, cola offline, lecturas caché, SW v270, manifest instalable), T11 Responsive (360px, inputs ≥16px, bottom-sheet, atrás Android, reduced-motion, focus-trap, touch targets ≥44px), T12 Edge Functions/datos (no ejecutable sin Supabase cloud+JWT; artefactos verificados), T13 Coleccionables (búsqueda multi-provider, manual 15 campos, ownership/condition/value, ficha EN), T14 Social 5D (toques, inbox, dots, bottom-sheet, aislamiento devin-test2), T15 Calendario (menú, items propios agrupados, chips categoría+TCG, click abre ficha).
- **Pendiente (no ejecutable en este entorno):** T16 Backup (backup.js con export/import dry-run/merge/replace verificado estáticamente), T17 Regresión (bugs conocidos de AUDIT.md ya fixados: CACHE_VERSION v25+uid namespace, is_private/shared_with, visible{Sufijo} filtrado).
- **Skills activadas para el flujo:** gentle-ai, modern-web-guidance, cognitive-doc-design, comment-writer, issue-creation, work-unit-commits, judgment-day, rdd-defect-workflow.
- **Feature doc:** `odd/tasks/nexuslib-testeo.md` creado con 19 tareas (15 done, 4 pendientes por entorno).
- **No se hicieron commits:** solo verificación/read-only. Sin bugs nuevos encontrados.

---

## 2026-12-03 — Stats split desktop (beta, pendiente validación)

- **Diseño aprobado tras 3 mockups + consulta Gemini:** lista vertical de stat-cards + panel de detalle sticky a la derecha en ≥960px (primera tarjeta Total abierta por defecto); móvil conserva acordeón inline. Selectores de persona/categoría intactos.
- **Implementación:** `index.html` (.stats-split + #stats-detail-panel), `css/app.css` (layout split, .stat-card.open::before, hover translateX, .stat-catbar, .stats-cards-grid muerto eliminado, custom-select más rápido/anclado), `js/app.js` (nexusPersonaDot → SVG plano sin círculo GLOBAL, toggleStatCard dual-mode, nexusStatsSyncDetail/ClearDetail/cerrarStatDetail, listener matchMedia), `js/stats.js` (reorden tarjetas, prevOpenIdx restore, dataset.filter, nexusStatsCatBar), `i18n.js` (st.select ES/EN). SW v162.
- **Commits beta:** `b807e7c` + `64abadf`. **NO mergeado a main** — usuario pidió ver cómo queda primero.
- **Gráficas time-series (heatmap/semanal/sparkline) NO implementadas:** `user_media_tracking` es RLS solo-propia y `get_items_merged` no emite timestamps por persona — requiere RPC nuevo (fase 2).
- **Mockups de diseño** en raíz del repo (dashboard_mock*.html, stats_redesign_mock.html) — untracked, candidatos a borrar.
- **Mejoras Gemini aplicadas:** orden de tarjetas, indicador activo, filtro visible en panel, empty state, hover micro-interacción, catbar.

---

## 2026-12-02 — Modal por categorías + navegación Perfil + auditoría 4 agentes

- **Modal reestructurado:** badges superiores por categoría (★ puntuación visible sin abrir ficha — era la queja "la nota no aparece" porque solo vivía en el acordeón cerrado); ficha técnica enriquecida (Idioma/Estatus/Capítulos por categoría, Puntuación en Juegos). Filas Películas/Series: Tipo, Estatus, Temporadas+Episodios (series) o Duración (películas), Plataformas, Idioma, Puntuación.
- **Navegación Perfil:** `pushState({nexusStats:1})` al entrar a Estadísticas → `popstate` vuelve a `_prevMediaCat` (fallback Juegos); animación push/pop `stats-enter`/`stats-exit` (panel fijo translateX, `100vw` para salir del todo en desktop). Retos anuales cerrados por defecto.
- **Bug crítico prod:** refs eager a `cerrarCalendario`/`cerrarModalInstall` en `_modalCloseMap`/bottom-sheet (cargan después en el split) → `ReferenceError` en eval mataba todo app.js top-level → biblioteca vacía. Fix: wrappers lazy. Lección en AUDIT.md.
- **Auditoría con 4 agentes** (animaciones, modal, i18n, bugs post-split): fixes — token en timeout stats-exit (re-entrada <300ms → pantalla en blanco), guardas `opacity==='0'` en 5 cierres de modales, `@keyframes fadeIn` definido, `gridCardIn`→`gridCardInNext`, enlaces externos provider-aware (Coleccionables rama propia, Mangas anilist/jikan correcto, TMDB fallback a búsqueda, Libros IDs sin prefijo OL, Steam `?l=` por idioma), ficha filtra `'-'`, badge Build oculto sin dato, `catText()` en stats/calendar, `META_TR` +~40 entradas, `st.wish_lc`, `res.manualnf`, `md.pags/idioma/estatus/temporadas/episodios`. Bugs funcionales post-split: **limpios** (verificación exhaustiva de ~200 getElementById, 78 data-act, orden de carga).
- **SW v161.** Todo en `main`.

---

## 2026-12-01 — Epics f2 + repaso 3 agentes + deuda técnica CERRADA + docs al día

- **Epics fase 2 COMPLETOS y en prod:** playtime (promedio h/completado, reto anual `_horas`, `time_to_beat` IGDB + comparativa en ficha) y precios (historial ITAD `/games/history/v2` → `metadata.price_history`, sparkline background 5% en bloque financiero, alerta `pricedrop` en notify-users con dedup + toggle UI). Migraciones **25** (`catalog_extras`) y **26** (`pricedrop_kind`) en standby+prod. Credenciales IGDB renovadas (secret `i856e54b...` → Twitch client credentials, POST a `id.twitch.tv`); scoring de match por título (exacto > diff palabras > orden) arregló "Deluxe Edition" sin ttb.
- **Repaso con 3 agentes:** bug ALTO `guardarTracking` borraba estrellas (MouseEvent como `estrellasOverride` — patrón dispatcher `data-act`), MEDIA `abrirItemCalendario` setTimeout fijo → polling, fixes visuales (caja vacía bloque financiero, touch-target steppers, auto-zoom iOS, grid-2 responsive, contraste). SW real bump a v141 (los v136-v140 nunca aplicaron tras un revert).
- **Deuda técnica cerrada:** split `app.js` → `js/i18n.js`+`stats.js`+`calendar.js`+`backup.js` (app.js ~3.970); inline styles→clases (3 clusters); fetch timeout 60s supabase-js; `nexusLsSet` cuota LS; teclado APG en tabs personas; debounce rAF MutationObserver; ComicVine fuera de search figuras; docs drift corregidos (MAPA/AUDIT/EPIC/HANDOFF/FUNCTIONS/RESTORE/README/CHANGELOG).
- **Monitoreo:** `client_errors` spike ≥10/24h → embed Discord `#errores-clientes` (canal `1577362900232708134`, secret `DISCORD_ERRORS_CHANNEL_ID` en ambos proyectos, `notify-users` cron diario).
- **Reverts:** reorganización modal estilo Gemini revertida (`ca245d1`) por romper apertura desde grilla; reaplicado solo sparkline+punto final y hint TTB 2 niveles (`3e134b6`+). Bloque precio reorganizado después a gusto del usuario (badges / financiero / sparkline background).
- **`AGENTS.md` nuevo** (normas proyecto: ofrecer split import parser antes de tocarlo; roadmap apps nativas Capacitor sin apuro). `master_nexuslib/` raíz limpiada — temporales a `_local/` (indexados en `SOLO_LOCAL.txt`).
- **client_errors prod:** limpio desde 2026-12-01.

## 2026-11-29/30 — Deploy infra + UI massiva + Coleccionables + Social 5D + Calendario/Backup/Discord

Batch grande (~130 commits). Resumen por tema:

- **Infra deploy (11-28 noche):** selector `?env=standby` solo-localhost (persistente en localStorage), `profiles.locale` + landing bilingüe, Book Editions Half B (`user_media_tracking.edition` + `10_edition_visibility.sql`), `catalog-ttl-refresh` + pg_cron diario (`09_ttl_refresh_cron.sql` + vault), auth standby migrado a ids/passwords de prod (espejo real), checklist beta→main en HANDOFF.
- **UI/UX massiva (11-29):** controles unificados barras dobles + botones circulares, custom-selects en modal coleccionable, **norma global scrollbar oculto** (prohibido re-añadir por elemento), ~388 `rgba()`→`color-mix` tokens, 101 `onclick`→delegación `data-act`, handlers change/input/focus/keydown→delegación, duraciones/easings→tokens motion, chips de persona tintados por vínculo, stat-pills ordenadas, fixes mods/estrellas/foco modal.
- **Social layer 5D:** toques en items + inbox de actividad (FAB, pestañas Actividad/Vínculos, bottom-sheet móvil), badge PWA vía Badging API, dots no-leido + pushState, fixes interacciones inbox. Migración `13_phase5d_touches.sql`.
- **Coleccionables providers:** Vendor Tools multi-catalog (Funko, Pokémon, LEGO, Comics), Discogs OAuth + portadas Deezer, BGG xmlapi2 con Bearer token, metadata extra persistida en `media_items.metadata`, **ficha técnica por fuente** (migración `14_collectibles_ficha.sql`: `get_items_merged` emite `provider`/`meta`/ownership) + formulario manual ampliado (15 campos) + descripciones saneadas por fuente (notas Discogs→ficha, oracle_text doble-face Scryfall, flavor_text VT). `CACHE_VERSION` v25.
- **Auditoría E2E (3 agentes + test en vivo):** ~15 bugs corregidos — `manual-full:` truncado a 300 chars (guardado manual nunca funcionaba), catalog-add→collectibles-search con service_role (401 → fallback manual basura), ids VT/BGG sin formato canónico, `bgg`/`boardgamegeek` alias duplicaban items, TTL-refresh inanición Coleccionables + `toApiId` corrompía ids, 27 fetches sin timeout, `parseCSV` comas entrecomilladas, `nexusRun._exec` tragaba `{success:false}`, `VINCULOS_CATS` sin Coleccionables, placeholders vacíos, ~70 claves i18n modales Import/Manual ES/EN, deuda rgba→tokens (`--panel-deep`).
- **Calendario + Backup + Discord:** edge fn `releases-calendar` (lazy refresh >24h, Scryfall sets + pokemontcg paginado con retries) → `cached_releases`; modal con items propios de fecha futura en todas las categorías + chips filtro + chip TCG sets lazy; backup `export/import_library_backup` (migración `15_releases_backup.sql`: merge/replace + dry-run + validación schema) en Perfil; Discord server "NexusLib" creado por API (categorías INFO/COMUNIDAD, canales, reglas+bienvenida fijadas, invite permanente `discord.gg/UKPUUABgZP` en menú).
- **Review diseño (Gemini+NORMS):** badges TCG hex→tokens `--set-*`, inline styles sección backup→clases `.bk-*`.
- **Hallazgo prod:** migraciones **11, 12, 13 NO aplicadas en prod** (14 y 15 sí) — `export_library_backup` falla en prod hasta aplicar 12. Orden de deploy documentado en HANDOFF §"Pendiente de deploy".

## Sesión UI — dropdowns custom en TODOS los filtros (commit `384acfc`, SW v93)

- `initCustomSelect(id, onChange)` reescrito: delegación de clicks en el wrap
  (los `<li>` se regeneran sin perder listeners), callback por wrapper,
  idempotente vía `dataset.csInit`, cierra otros dropdowns abiertos.
- Helpers nuevos: `nexusCSMenuHTML`, `nexusCustomSelectWrap`,
  `nexusCSSyncSelect`, `nexusSyncPanelCustomSelects`, `nexusCSRebuildMenu`,
  `nexusCSCloseOthers`. Patrón: hidden input conserva el id que lee
  `filtrarItems`; wrapper id = `<hiddenId>-dropdown`.
- `nexusRenderFilterPersonas` ahora genera custom-selects para
  `filter-est-*`/`filter-nota-*` y reconstruye menús de `filter-deseado`
  (todos/cualquiera/ninguno/solo:key/all) y `filter-orden`
  (az/za/recientes/nota:key/puntuacion) — opciones por persona restauradas.
- `configurarFiltrosCategoria` genera custom-selects para `f-extra-1/2/3`
  en las 4 categorías; en Películas f-extra-1 setea `fSubcat` antes de filtrar.
- Eliminado `<select id="filter-orden">` nativo duplicado; corregidos valores
  inválidos (`deseado`→`cualquiera`, `recent`→`recientes`).
- `resetFiltros` llama `nexusSyncPanelCustomSelects()` para actualizar labels.
- `.custom-select-menu` fondo opaco `#0d1322` (sin transparencia).
- Verificado en vivo: 9 custom-selects en panel, 0 selects nativos,
  selección filtra, reset sincroniza labels.

## Sesión UI — autocomplete + foco mods (commits `128951e`, `6283c89`, `18ad3d4`, SW v96)

- Foco mods: `.custom-select-trigger:focus-visible{outline:none}` (el
  "amarillo" era el focus ring default del browser); `#fuente-dropdown.open`
  borde morado discreto; `.mods-form input/textarea:focus` glow morado sutil.
- Autocomplete: debounce 300ms, umbral 2 chars,
  `autocompletarAgregarInput()` abre el dropdown con "Searching..." apenas
  se teclea (sin Enter). `.search-results-dropdown` fondo opaco #0d1322,
  top calc(100%+4px), animacion nexusDdDrop.
- VERIFICADO: el "no sugiere / debo dar Enter" del usuario era el service
  worker cacheando index.html viejo — tras unregister+reload funciona.
  Regla: para probar cambios de UI, Ctrl+Shift+R o desregistrar SW.

## Sesión UI — barra agregar unificada (commit `3440f47`, SW v97)

- Barra de agregar ahora es UN solo contenedor bordeado: filtro + menu +
  plus + input + clear + add dentro de `.add-wrapper` (patron
  `search-header-bar` de la muestra del usuario).
- `.add-collapse`: botones nav colapsan animados (width/flex/opacity/
  transform) al expandir — equivalente a `.is-searching .nav-trigger`.
- `.add-wrapper .btn-circle` = 30px dentro de la barra; `.add-plus` clickeable.
- `expanded` usa anillo `0 0 0 3px rgba(102,192,244,.16)` + glow.
- Eliminado `.right-controls`/`#right-ctrls`; `activarModoBusquedaAgregar`
  ya no lo referencia y llama `cerrarMenuPanel()` al activar.
- Verificado: colapso 30px->0 con opacity, regresa al cerrar, ring visible.

## Sesión UI — barras unificadas geometria muestra (commit `f5a6729`, SW v98)

- Ambas barras (`.search-wrapper` filtro + `.add-wrapper` agregar) con la
  geometria de la muestra: border-radius 14px, border 1.5px, anillo
  `0 0 0 3px rgba(102,192,244,.16)` al estar activas.
- Barra superior de busqueda: nuevo `btn-clear-search` (visible solo con
  texto via `.has-text`), `syncSearchClearBtn()` y `limpiarBusquedaFiltro()`
  (limpia input + filtrarItems + refocus). `cambiarCategoria` sincroniza.

## Sesión UI — fix click-fuera + animaciones nav (commit `cba3e3e`, SW v99)

- BUG FIX: el click global solo cerraba la barra de agregar si
  `#search-dropdown` tenia `.open` — si la barra estaba `expanded` sin
  dropdown abierto (foco sin resultados), el click fuera no hacia nada.
  Ahora cierra cuando `add-wrapper-box.expanded` y el click cae fuera.
- Botones nav: transiciones opacity 180ms / transform 240ms spring
  (mismo ease-out de la muestra), `:active scale(0.94)`, y bloque
  `prefers-reduced-motion` para toda la familia de controles.

## Sesión estándares UI/UX (commit `2ff4f3d`, SW v100)

- Lineamientos del usuario archivados en `docs/standards/` (3 docs:
  manual de coincidencia de elementos, instrucciones dev UI/UX, guía
  de diseño web). Son la referencia oficial para futuros cambios UI.
- Barra agregar según guía §4: cierre fuera con `pointerdown` +
  `Escape`; ELIMINADOS closers por scroll/touchmove (prohibidos) y el
  `pushState` en focus (desincronizaba popstate / doble "Atrás").
- `guardarSharePanel` ahora actualiza `itemsByCategory` + `privado{Suf}`
  de mi persona + localStorage, y pasa el item real a
  `nexusSyncShareUI` (antes pasaba `{id}` falso → botón nunca cambiaba).
- `nexusRebuildPersonas` escanea TODOS los items (antes solo 3 por
  categoría — bug de personas tardías).
- `estadoEmision`: `NEXUS_EMISION_MAP` + `nexusCanonEmision`/
  `nexusEmisionMatch` — filtra ES/EN ("Airing"≈"En emisión",
  "Finished"≈"Finalizado/a") en Peliculas_Series y Mangas.
- Viewport sin `user-scalable=no` (accesibilidad, zoom permitido).
- i18n: `mods.saved`, `chap.autoapi/auto/unknown/manual` y badges
  "Fecha Build"/"Beta" migrados a STR.es/STR.en.
- Pendiente de los docs (no implementado aún): delegación de eventos
  data-*/onclick en TODAS las plantillas (refactor grande), agrupación
  visual por elemento común, STR duplicados=0 verificado, ~resto de
  literales hardcodeados.

## Estándares por flujo (docs/standards/POR-FLUJO.md)

- Nuevo índice operativo: reglas por flujo (barras, filtros/custom-
  selects, grid/tarjetas, modal, share/privacidad, i18n/tema, motion)
  - checklist rápido. Las 3 guías fuente quedan en docs/standards/.
- NORMS.md del workspace suma §12 con las reglas transversales
  (pointerdown+Escape, prohibido scroll/touchmove closers y pushState
  en focus, orden backend→memoria→localStorage→UI, mapas canónicos,
  custom-selects, reduced-motion).

## 2026-11-28 — Auditoría multi-provider (NVIDIA + Gemini + OpenRouter)

- Auditoría completa del JS por bloques (18 bloques ~250 líneas,
  frontera de función) y del CSS por secciones con modelos gratuitos.
- Pipeline: extraer → bloquear → lote → verificar contra código →
  aplicar. ~85% de hallazgos eran falsos positivos.
- 8 fixes JS + 1 CSS aplicados (commits 9bed403, d1785c4, 06ccc27,
  ec34f96, f01dd3e): custom-select listeners globales, fallback HLS,
  ensureProfile lock, nexusPersona trim, clipboard catch,
  guardarPerfil anti doble-submit, share UI seq check, escaparHTML
  falsy, body 100dvh.
- Orquestación documentada en Workspace/.devin/skills/free-models/
  (matriz providers, límites reales, lecciones de campo).
- agent-kit/ creado en Workspace raíz: paquete portable del sistema
  de agente para otra persona (guía + skills + templates AGENTS/NORMS).

## 2026 - Sesión i18n metadata + mejoras modal

- Metadata multi-idioma ES/EN desplegada (ver HANDOFF.md sección 13):
  i18n.{es,en} + catalog_lang en media_items.metadata, chip
  .lang-hint cuando falta el idioma activo, catalog-add auto-repara
  items viejos. SQL en ambas bases, 7 edge functions en prod+standby.
- Fix chip: visible tambien en items legacy sin i18n (md.nfAny);
  .lang-hint a ancho completo del modal.
- Auditoría visual del modal con Gemini flash-lite: 4 fixes CSS
  aplicados (title padding, mods-panel scroll 400px, focus-visible
  btn-trailer, targets tactiles 40px). Cache bumps: v23 items / SW v102.
- Token SUPABASE_ACCESS_TOKEN renovado en _local (el viejo estaba
  revocado); deploy via npx supabase functions deploy.---

## 2026-12-01 — UX boot/idioma/logout + Discord reorganizado + prod al día

- **Boot splash `#nexus-boot`**: cubre el arranque hasta que auth resuelve (adiós flash de esqueleto antes del login); `nexusHideBoot()` llamado desde `nexusInitApp`/`nexusShowLogin`/`nexusShowPasswordReset`.
- **Fix doble reload por idioma**: `cambiarIdioma` actualizaba `profiles.locale` sin await → `nexusSyncLocale` revertía en boot (parpadeo). Ahora espera el update (race 2s) + `nexusFadeReload()` (fade-out 200ms) compartido con `nexusSignOut`.
- **Cerrar sesión en menú hamburguesa** (antes solo en panel perfil) — `menuRun nexusSignOut`, icono `i-logout` danger, reutiliza `pf.logout`.
- **Discord reorganizado por categorías web**: 📢 INFO (reglas/anuncios/bienvenida) · 💬 COMUNIDAD (general/off-topic/sugerencias/bugs) · 🎮 JUEGOS (#juegos) · 📺 VIDEO (#series #anime #doramas) · 📚 LECTURA (#libros #mangas) · 🃏 COLECCIONABLES (#coleccionables). Posiciones fijadas vía PATCH bulk.
- **Prod DB completada**: migraciones 11+12+13 aplicadas a prod (`vkmgnwnlceycauleluwl`) — `bulk_import_library_items`, columnas ownership/condition/value/watching_now*, 4 funciones 5D, policies. Verificado E2E en prod: `export_library_backup` OK (2 entries cuenta test), `bulk_import_library_items` OK.
- **SW bump v103** para purgar cachés stale (fix `menu.discord` literal por clave i18n faltante).
- Fixes previos del día: icono Discord oficial Clyde + token `--discord`, clave `menu.discord` ES/EN, revisión Gemini+NORMS de calendario/backup (tokens `--set-*`, clases `.bk-*`), test E2E sintético completo standby.



## 2026-12-01 (noche)
- Discord: token bot rotado+verificado; #tcg-drops creado y DISCORD_CHANNEL_ID actualizado (prod+standby). Reorg de canales: bot sin Manage Channels → pasos manuales pendientes (arrastrar tcg-drops a categoria, crear canales del plan Gemini).
- APIs: GOOGLE_BOOKS_API_KEY + IGDB_CLIENT_ID/SECRET configuradas prod+standby (IGDB = fallback auto en busqueda Juegos).
- Epic horas jugadas extraido a EPIC_playtime.md.
- Revision con agente: 12 hallazgos → fixeados 8 (dedup partner, paginacion, batching, guards, push race, SW claim); merge a main 7760e5c; notify-users redeployado prod+standby.

## 2026-12-01 (cierre)
- Deploy: beta->main 971e2c7 (Mods centrado + deuda tecnica + playtime). notify-users redeployado prod. DISCORD_CHANNEL_ID -> tcg-drops del usuario (1577243843156377600); huerfano borrado.
- Playtime IMPLEMENTADO: migracion 21 en standby+prod, input horas en ficha Juegos (solo persona propia), stat-card Horas Jugadas, i18n ES/EN. EPIC_playtime.md actualizado.
- Discord: bot NO puede crear rol Moderador (sin Manage Roles). Usuario debe dar Manage Roles (+Manage Messages/Kick/Ban si quiere que modere) al rol NexusLib en Server Settings -> Roles, o crear el rol a mano.
- Roadmap abierto: playtime fase 2 (time_to_beat IGDB, promedio, reto horas), precio historico Steam, rol Moderador (esperando perms), reorg canales Discord (canales del plan Gemini pendientes), APIs opcionales OMDB.

## 2026-12-01 (noche 2)
- Discord reorg COMPLETA via API: categoria VOZ + Sala de Cine (voz), recomendaciones/ofertas-y-chollos/meta-del-ano/sugerencias-foro en COMUNIDAD, roles en INFO. Todos renombrados con emoji. PATCH/POST funcionan (Manage Channels confirmado; DELETE huerfano OK).
- Moderador: bot tiene MANAGE_ROLES pero no puede crear rol con perms que el no tiene (subset rule) -> usuario debe dar al rol NexusLib: Manage Messages, Kick, Ban, Moderate Members, Manage Nicknames; luego se crea @Moderador por API. Alternativa: crearlo a mano.
- Playtime verificado E2E a nivel DB: get_items_merged emite horas<Sufijo> (12.5 en Gloomhaven devintest2 standby). Pendiente verificacion visual en app.
- Epic precios -> EPIC_precios.md: precio actual ya existe; historico requiere IsThereAnyDeal API key (gratis) — spec lista.

## 2026-12-01 (noche 3)
- @Moderador rol creado en Discord (1577252364329680927). Canales nuevos creados via API.
- ITAD precio historico FASE 1 en prod: ITAD_API_KEY configurada, provider steam enriquece con price_low*, RPC emite precioMin*, ficha muestra min historico. c885623->main c54e689. Funciones catalog-* redeployadas.

## 2026-12-04 (auditoria multi-modelo)
- Auditoria completa repartida entre Gemini x3 (gemini-api) + Kilo beam (opencode); NIM fallo x2 por permisos de rutas externas en opencode -> para la proxima bateria usar NIM con cwd dentro del repo (anotado en AGENTS.md workspace).
- 17 hallazgos verificados y corregidos en beta 5b94388 (SW v262): skeleton stale, focus trap _ovStack, lightbox _ovStack, Enter/Espacio en dock pill, AnkerGames noSave, catsSave->renderCatTabs, swipe con sheets, race nexusSb, vinculosResponder pendientes, import guards, notify-users null, releases-calendar dia actual, discord-announce hardcode+null url, steam-reviews timeout, tokens CSS, i18n vis.cat, btn-trailer.
- Functions deployadas a prod: notify-users, releases-calendar, discord-announce, steam-reviews (--project-ref, SUPABASE_ACCESS_TOKEN de _local/supabase_credentials.env).
- Descartados como falsos positivos: null-derefs de kilo (IDs estaticos en index.html), nexusSharePanel (existe en core.js), toApiId divergente (mismo resultado), Scryfall <=today (timestamp salva), funciones "muertas" (si se usan).
