# Changelog

All notable changes to NexusLib are documented here.
Format based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).
Deploy versions for the Apps Script web app are noted per entry.

## [Unreleased]

### Added (2026-12-03 — stats split desktop, en beta)

- **Perfil/Estadísticas split desktop** — ≥960px: tarjetas en columna vertical (~380px) + panel de detalle sticky a la derecha; primera tarjeta (Total) abierta por defecto; estado abierto preservado al cambiar persona/categoría; listener `matchMedia` resincroniza al cruzar breakpoint. Móvil: acordeón inline sin cambios.
- **Tarjetas reordenadas** — Total, Horas, Completados, En proceso, Deseados, Nota media, Balance+Retos (wide), Estrenos.
- **Barra apilada por categoría** — `.stat-catbar` + leyenda dentro del detalle de Total.
- **Persona sin círculo** — `nexusPersonaDot` ahora glyph SVG plano con `stroke`=color de vínculo (global: chips, badges, stats, tracking, filtros).
- **Panel detalle** — título + filtro activo (`profTitulo · catTitulo`) + botón cerrar; empty state con icono; animación fade 140ms.

### Fixed (2026-12-03 — stats split, en beta)

- **custom-select** — menú más rápido (120/160ms) y `top: calc(100% - 4px)` para montarse sobre el borde del trigger (antes flotaba como cuadro suelto con scale 0.98).
- CSS muerto `.stats-cards-grid` eliminado.

### Added (2026-12-02 — modal por categorías + auditoría 4 agentes)

- **Modal badges por categoría** — puntuación de catálogo visible arriba como badge `★` en todas las categorías (antes solo dentro de la ficha técnica cerrada); badges reescritos: Películas/Series (tipo/estatus/temporadas·episodios o duración/plataformas), Mangas (demografía/estatus/tomos), Libros (estatus/páginas/ISBN), Juegos (+score metacritic).
- **Ficha técnica enriquecida** — `Idioma` (catalog_lang → nombre propio) en Películas/Libros/Mangas, `Estatus`+`Capítulos totales` en Mangas y Libros, `Puntuación` en Juegos; claves i18n `md.estatus/temporadas/episodios/idioma/pags` ES+EN.
- **Navegación Perfil** — `pushState`/`popstate`: el botón atrás del navegador saca de Estadísticas a la última categoría visitada; animación push/pop (`stats-enter`/`stats-exit`) con panel fijo que se desliza a la derecha revelando la categoría.
- **Retos anuales** — card cerrada por defecto (persiste preferencia `nexus_ch_open`).

### Fixed (2026-12-02 — auditoría 4 agentes)

- **Biblioteca vacía en prod** — `_modalCloseMap`/bottom-sheet referenciaban `cerrarCalendario`/`cerrarModalInstall` eager tras el split (calendar.js carga después) → `ReferenceError` en eval mataba todo el top-level de app.js. Wrappers lazy.
- **stats-exit** — timeout sin guarda podía ocultar la vista si se re-entraba a Perfil <300ms; token de generación + check `view-stats`.
- **Cierres de modales** — 5 `setTimeout` sin guarda de reapertura (confirm/match/papelera/calendario/install) → guarda `opacity==='0'`.
- **Enlaces externos del modal** — Coleccionables heredaba href del modal anterior (rama propia Discogs/Scryfall/manual); Mangas generaba MAL con ID de AniList (provider-aware: anilist.co / MAL real para Jikan); Películas/Series fallback TMDB 404 → búsqueda por título; Libros aceptan IDs `267096W` sin prefijo OL; Steam store `?l=` por idioma.
- **Ficha técnica** — filtra `'-'` además de `'N/A'` (adiós `Build: -`/`Beta: -`); badge Build oculto sin dato; badge Libros con unidad (`320 pág.`); badge `Build:` de Juegos ya no siempre visible.
- **CSS** — `@keyframes fadeIn` definido (tabbar móvil lo usaba sin definir); `gridCardIn`→`gridCardInNext` (referencia muerta); `translateX(100%)`→`100vw` en stats enter/exit (en desktop el panel asomaba); `scroll-behavior` cubierto por reduced-motion.
- **i18n** — stats.js/calendar.js etiquetas de categoría vía `catText()`; core.js "Elemento sin título"/"Manual (no encontrado en APIs)" → `t()`; `mods.noname` y demografía de tarjeta manga traducidas; `META_TR` +~40 entradas (géneros de libros, tags Steam, estados, demografías); `'wishlist'` → `st.wish_lc`.

### Added (2026-12-01 — epics fase 2 + monitoreo)

- **Playtime f2** — promedio de horas por juego completado en Estadísticas; reto anual de horas (pseudo-meta `_horas`); `time_to_beat` de IGDB en metadata + comparativa en ficha (estimación vs horas propias, hint en 2 niveles).
- **Precios f2** — historial de precios ITAD (`/games/history/v2`) persistido en `metadata.price_history`; sparkline SVG como background semi-transparente (5%) del bloque financiero en la ficha; alerta "mínimo histórico" en `notify-users` (wishlist Juegos, dedup `pricedrop`, toggle "Ofertas de precio").
- **Monitoreo `client_errors`** — `notify-users` postea embed a Discord `#errores-clientes` si hay ≥10 errores en 24h (secret `DISCORD_ERRORS_CHANNEL_ID`).
- **IGDB/Twitch OAuth** — `time_to_beat` vía client credentials (POST token, scoring de match por título).

### Changed (2026-12-01 — deuda técnica cerrada)

- **Split `app.js`** — `js/i18n.js` (diccionario STR ~463 líneas), `js/stats.js`, `js/calendar.js`, `js/backup.js` extraídos; `app.js` ~3.970 líneas. SW precache/preload actualizados.
- **Bloque financiero del modal** — reorganizado: badges de versión arriba, precio + mínimo histórico + sparkline integrados; oculto si no hay datos.
- **Inline styles → clases** — clusters `.dd-msg*`, `.pa-btn-*`, `.chap-hdr*`, `.vinc-row*`, `.spinner-center`, `.detail-row-col`.
- **Runtime hardening** — fetch custom con `AbortController` 60s para supabase-js; `nexusLsSet` con toast de cuota localStorage; navegación por teclado en tabs de personas (APG); debounce `requestAnimationFrame` en MutationObserver de steppers.
- **Providers** — ComicVine eliminado del search de figuras (devolvía volúmenes de cómic); providers inline son search-layer, `_shared` es detail-layer.

### Fixed (2026-12-01 — auditorías)

- **`guardarTracking` borraba estrellas** — el dispatcher `data-act` pasaba el MouseEvent como `estrellasOverride`; guard `typeof === 'number'`.
- **`abrirItemCalendario`** — `setTimeout` 400ms fijo → polling cada 150ms (paridad con `nexusTouchOpen`).
- **`manejarAgregar`** — MouseEvent como `silencioso` → normalizado a boolean.
- **`resetFiltros`** — mismo patrón: evento truthy saltaba `filtrarItems()`; "Limpiar Filtros" no restauraba la vista.
- **Header fantasma bajo modal** — `.top-header`/`.filter-panel`/`.menu-panel` con `visibility:hidden` cuando `html.modal-open` (z-index 600 quedaba tras overlay 10000).
- **`notification_log.kind`** — CHECK constraint sin `'pricedrop'` → migración `26_pricedrop_kind.sql` (sin ella el upsert rompía el dedup de TODOS los tipos).
- **CSS responsive/a11y** — steppers 34px en `pointer:coarse`, inputs 16px en móvil (iOS zoom), `.grid-2` colapsa ≤560px, `var(--on-accent)` en botón guardar, `var(--warning-text)` en vez de `#ffd479`.

### Added (2026-11-29/30 — release candidate beta→main)

- **Coleccionables providers completos** — `collectibles-search` ahora agrega Vendor Tools (Funko, Pokémon, LEGO, Comics), Discogs (OAuth) y BoardGameGeek (xmlapi2 Bearer); portadas Deezer para resultados Discogs; metadata de providers persistida en `media_items.metadata`; `provider`/`meta`/ownership emitidos por `get_items_merged` (migración `14_collectibles_ficha.sql`).
- **Ficha técnica por fuente** — el modal de Coleccionables renderiza datos específicos por provider: Scryfall (rareza, colores, precios, finishes, collector number), Discogs (tracklist con artistas, barcode, notas íntegras en sección propia), Vendor Tools (HP, ataques, habilidades, debilidad, flavor text), manual (campos completos).
- **Formulario coleccionable manual ampliado** — 15 campos (subtipo, año, tema, nº colección, rareza, piezas, barcode, editorial, portada, descripción, ownership, condición, valor, notas) con custom-selects y placeholders i18n.
- **Social layer 5D** — toques en items + inbox de actividad (FAB, pestañas Actividad/Vínculos, bottom-sheet móvil), badge PWA vía Badging API, dots de no-leído (migración `13_phase5d_touches.sql`).
- **Calendario de lanzamientos** — modal desde menú hamburguesa con items propios de fecha de estreno futura en todas las categorías (chips de filtro por categoría, click abre la ficha) + chip "TCG sets" lazy: edge function `releases-calendar` con cache `cached_releases` (Magic vía Scryfall, Pokémon vía pokemontcg.io) y refresh >24h (migración `15_releases_backup.sql`).
- **Backup de biblioteca** — sección "Copia de seguridad" en Perfil: export JSON versionado `{version, exported_at, entries[]}` (264 campos por item: media + library_items + tracking completo) e import con modos *merge*/*replace*, vista previa dry-run con contadores y validación de schema (mismos RPCs de la migración 15).
- **Discord community** — server "NexusLib" configurado por API (categorías INFO/COMUNIDAD, #reglas #anuncios #bienvenida #general #off-topic #coleccionables #sugerencias #bugs, reglas+bienvenida fijadas); invite permanente en el menú hamburguesa.
- **Bulk import CSV/JSON** — RPC `bulk_import_library_items` + modal con tabs por categoría, dropzone, parser y feedback de progreso (migración `11_bulk_import.sql`).

### Fixed (2026-11-29/30 — auditoría E2E con agentes)

- **`manual-full:` truncado a 300 chars** — el guardado de coleccionable manual con metadata completa nunca funcionaba (`JSON.parse` fallaba); cap ahora 20KB solo para ese prefijo + validación `meta.title`.
- **catalog-add → collectibles-search con service_role** — `requireUser` rechazaba con 401 y todo alta por texto caía a un item manual basura; ahora reenvía el JWT del usuario.
- **Ids de providers sin formato canónico** — VT/BGG emitían ids que el fetcher resolvía como *otro* item silenciosamente; todos canónicos ahora. Alias `bgg`/`boardgamegeek` duplicaban `media_items`.
- **TTL-refresh** — Coleccionables ocupaban el batch sin refrescarse (inanición) y `toApiId` corrompía ids `googlebooks-`/`jikan-`; 27 fetches de providers sin timeout → `AbortSignal.timeout(15s)`.
- **Descripciones por fuente saneadas** — notas Discogs (4789 chars con markup) ya no inundan el modal (van íntegras a la ficha); Scryfall double-faced lee `card_faces[]`; VT `flavor_text` deduplicado de Atributos.
- **Frontend** — `parseCSV` corrupto con comas entrecomilladas; `nexusRun._exec` tragaba `{success:false}` (guardados silenciosos); `VINCULOS_CATS` sin Coleccionables; placeholders de Coleccionables vacíos; claves crudas en ficha traducidas ES/EN.
- **`data-args` mal generado** en chips del calendario (comilla simple de cierre ausente) — los filtros no aplicaban.
- **i18n** — modales Import + Coleccionable manual 100% ES/EN (~70 claves, paridad verificada).

### Changed (2026-11-29/30 — deuda técnica y diseño)

- **Delegación total de eventos** — 101 `onclick` inline → `data-act`/`data-args`/`data-stop`; handlers `onchange`/`oninput`/`onfocus`/`onkeydown` → delegación por tipo de evento. 0 handlers inline restantes.
- **Color system** — ~388 `rgba()` → `color-mix(in srgb, var(--token) N%, transparent)`; nuevos tokens `--panel-deep`, `--set-magic`, `--set-pokemon`, `--set-pokemon-text`; hex hardcodeados restantes justificados (paletas de datos, negro media).
- **Motion tokens** — duraciones/easings literales → `--t-*`/`--ease-*` (incl. lightbox JS); auditoría de animaciones: keyframes 100% compuestos, kill-switch `prefers-reduced-motion` global.
- **Norma global scrollbar oculto** — `* { scrollbar-width:none }` + `::-webkit-scrollbar{display:none}` una vez; PROHIBIDO re-añadir por elemento.
- **`CACHE_VERSION` v25** — invalida cachés `media_lib_*` que guardaban items sin `provider`/`meta` (escritas antes de la migración 14).
- **Discord link permanente** sustituye al invite temporal.

### Improved (web verifications 2026-11-27)

- Service Worker: navegaciones ahora network-first con fallback a cache (estandar web.dev/MDN) — el HTML ya no queda stale tras un deploy; assets siguen cache-first.
- OpenLibrary: User-Agent identificado (app + repo URL) en TODOS los fetchers de providers.ts y book-editions — antes iban sin UA (rate limit base 1 req/s, riesgo de block). Email de contacto incluido
  (<angellrnzo@gmail.com>) -> rate limit OL 3x activo.
- Verificado sin cambios: Steam appdetails sigue keyless/vivo; AniList en rate limit degradado 30 req/min (uso actual muy por debajo); pg_cron+pg_net disponibles en Supabase free tier (scheduler TTL
  refresh ya no esta bloqueado por plataforma).

### Fixed (critical visual regression)

- `:root` CSS vars quedaron auto-referenciadas (`--text: var(--text)`) tras el sweep de tokens -> todo el texto invisible (negro sobre fondo oscuro). Valores literales restaurados; SW v61.

### Security (RLS hardening)

- library_links: la policy 'for all' permitia al lado invitado UPDATE/DELETE sobre la fila del owner (auto-aceptar links, exponer visibility/tracking ajeno). Nueva migracion 07_links_rls_fix.sql con
  policies granulares: SELECT ambos lados, UPDATE/DELETE solo owner_library_id, INSERT denegado (solo RPCs security definer). Aplicada a prod.
- Editor de visibilidad: la direccion 'in' (lo que el otro comparte) ahora es solo lectura — el owner es quien controla su exposicion.

### Fixed (Edge Functions audit)

- i18n capa 2 completada: steam-updates y book-editions aceptan lang (updates/news en ingles, idiomas de ediciones EN); steam-reviews devuelve tier_idx language-neutral y el frontend lo traduce via
  STR.
- Frontend pasa lang: NEXUS_LANG a las 3 functions que faltaban; toLocaleString/toLocaleDateString ya no hardcodean 'es'.
- catalog-add: check "ya existe" ahora usa el external_id canonico post-metadata — re-anadir por ISBN o MAL ya no miente "Anadido!".
- Hardening: query/idOrUrlOrName con cap de longitud en catalog-search/catalog-add.

### Fixed (visual/responsive audit)

- Tracking accordion: single-persona items now span full modal width (`.tracking-container.single`).
- Match modal grid: `minmax(110px,1fr)` under 600px so phones get 2 columns instead of 1.
- `.stat-detail-line`: `overflow-wrap:anywhere` prevents overflow with long unbroken titles.
- Unified residual `#ff6b6b` rgba values to `--danger-text` (#ff8585).

### Added (i18n ES/EN — Phase 2.5 complete)

- Full UI internationalization: `STR` dictionary (338 keys, ES/EN parity), `t()`/`tf()` interpolation, `data-i18n`/`data-i18n-ph`/`data-i18n-title` static pass, `catText()` per-category
  labels/placeholders.
- Language toggle (English/Español) in the hamburger menu; persisted in `localStorage nexus_lang`.
- `metaTr()`/`metaTrList()` render-time translation of closed-vocabulary metadata (genres, platforms, statuses, demographics) — DB keeps canonical Spanish.
- Edge Functions `catalog-search`/`catalog-add`/`item-refresh` accept `lang` and fetch provider metadata in the UI language (Steam `l=`, TMDB `language=`, OL fields); frontend sends `NEXUS_LANG`.
- `TESTING.md`: absolute E2E checklist (~90 checkpoints) for the pre-deploy round.

### Changed (UI/UX iteration — beta)

- Profile editing is now an inline accordion (`.perfil-accordion`) instead of a modal: public name + editable unique username, centered invite-code field with copy button, sign-out/save actions.
- Unified "accordion-unit" pattern for expandable sections: `.player-accordion` (per-persona, accent = persona color), `.mods-accordion` and `.perfil-accordion` (single bordered container,
  section-colored ring+glow when open). Trailer/updates/reviews bars unchanged.
- Stats: "Balance y Retos" card spans full grid width with two columns; card details respect the persona selector and hide redundant persona names when a single persona is selected.

### Changed (Mods Tracker UI refinement — 2026-11-26)

- Layout reorganizado: Nombre/Fuente/Versión en fila de 3 columnas proporcional (2fr 1.2fr 1fr), URL full-width debajo, Notas full-width debajo. Responsive: apilar en 1 columna bajo 600px.
- Espaciado uniforme: gap 10px vertical/horizontal, padding inputs 10px 12px, notas min-height 80px (expandible).
- Botón Guardar mod: validación en tiempo real (deshabilitado hasta Nombre+URL llenos, Nota opcional), estado apagado (opacity 0.4), hover funcional con glow morado y borde visible.
- Acordeón Mods: animación reforzada al abrir (box-shadow glow), botón "Mods" del acordeón con estilo morado consistente.
- Bordes/buttons: uniformidad con acordeón (border-radius 12px, borde sutil, hover glow sin ring 0 0 0 1px para evitar doble borde).
- Icono papelera en mods: hover con fondo rojo y texto rojo (ya implementado).

### Changed (Uniformidad visual general — 2026-11-26)

- Unificación de gaps en contenedores principales a 10px: `tracking-container`, `action-buttons`, `stats-bar`, `filter-group`, `stats-profile-actions`, `pf-grid-2`, `pf-invite-row`, `stats-view`.
- Gaps internos compactos (4-6px) se mantienen para chips, iconos y labels compactos — mejor densidad visual en secciones densas.
- Share button renamed to "Vínculos" with green accent matching the menu.
- Responsive hardening: dynamic header spacing (`nexusSyncHeaderSpace`), 16px inputs on mobile (iOS zoom fix), larger touch targets, bottom-sheet modals with scroll-lock.
- Multi-provider cover `srcset`/`sizes` (OpenLibrary `-S/-M/-L`, TMDB `w342–w780`, Steam header/capsule) via `nexusCoverSrcset`/`nexusCoverFull`; Cine/Series sub-filter moved into the filter panel
  ("Tipo" group).
- Supabase GitHub integration configured (prod + standby → `main`): Edge Functions auto-deploy on merge; manual deploy no longer needed.
- Dead Apps Script path removed from `RUN` (`RUN = nexusRun`); Sheets code frozen in `WebAPP.legacy.gs`.
- Supabase free-tier pause handling: `cargarCategoria` detects wake/network errors, shows `err.pause` state and auto-retries once after 35 s.
- Fixed: global string replacements had poisoned `STR` dictionary values with self-referencing `t()` calls (would have crashed the whole script at runtime); restored literals.
- Fixed: `nexusRun._exec` returned `undefined`, so post-call chaining `RUN.method(...).withFailureHandler(fn)` threw a TypeError — tracking error toasts never fired. `_exec` now returns a chainable
  promise; all 11 methods return it.
- i18n sweep 2: stats-bar pills (`Mostrando`/`Deseados`/`completados`), remaining `toast.savefail` literals.
- Visual token unification: new CSS vars `--muted`, `--bright`, `--danger-text`, `--links`, `--mods`, `--on-accent`, `--positive`; ~44 style contexts migrated from hardcoded hexes. JS color data
  (persona palette, badge colors, review scale) intentionally kept as hex for alpha-suffix concatenation. Dead symbols `i-check`/`i-stats` removed.
- Bug sweep 3: username change now clears `media_lib_*` caches and reloads (persona suffixes derive from username — stale cache showed wrong personas); stats aggregation respects `visible{Persona}`
  privacy flag (private items no longer counted); Match modal filters out personas hidden from viewer; `Error:` prefixes in share/send panels via `t('err.prefix')`.

### Added (shell PWA — pre-launch checklist)

- `robots.txt` + `sitemap.xml` for the GitHub Pages shell.
- `404.html` custom error page matching the app theme.
- Meta description + Open Graph/Twitter card tags in `index.html` (social preview uses `icons/icon-512.png`).
- `window.onerror` / `unhandledrejection` logging in the shell.
- `icons/icon-192.png` is now a real 192×192 render (was a 512×512 file mislabeled in the manifest; 18.9 KB vs 33.5 KB).
- Service worker cache bumped to `v5` so clients pick up the new shell.

### Planned (see `AppScript/road.md`)

- ~~Phase 2 motion system~~ — DONE (snap+dots, spring easing, lightbox, a11y, optimistic UI, state boxes)
- ~~Phase 2.5 i18n~~ — DONE (see Added above; pending: user EN review)
- ~~Phase 3~~ — DONE (`fetchAll`, health check, offline read-only, Mods Tracker, Steam Reviews, Update History, Book Editions verified)
- ~~Phase 3.5~~ — DONE (release calendar + Balance y Retos stats)
- ~~Phase 4: Supabase migration~~ — DONE (v2 en producción desde 2026-11-28; beta acumula features post-cut)
- Phase 4+ residual: TOTP 2FA opcional, zona compartida (communal library per link), Capacitor APK
- ~~Phase 7 candidates~~ — Coleccionables DONE (2026-11-29); Podcasts (RSS episodic) sigue candidato

## [1.9.0] — 2026-11-21

### Fixed

- Android back button on the top search now dismisses progressively: closes keyboard → removes focus → only then exits the app (was: exited immediately).
- Patch-note dates (`[YYYY-MM-DD]` prefixes) hidden in the game detail modal; raw data preserved in the Sheet.
- Detail/trash/match modals reset scroll position to top on open and close.
- `line-clamp` standard property added alongside `-webkit-line-clamp` for card titles.

### Changed

- PWA icons relocated to `icons/` directory; service-worker cache bumped to `nexuslib-cache-v4`.
- Roadmap reorganized with explicit v1→v2 cut-over rule (Phase 4 = the cut) and benchmark analysis vs Backloggd/Trakt.

## [1.8.x] — earlier

### Added

- Game Mods Tracker spec (per-user mod lists per game, version-grouped, Nexus/Workshop/CurseForge/URL sources) — documented, pending implementation.
- Steam review statistics spec (5-block diverging chart + 30-day trend, store-page scraping since `appreviews` endpoint is dead).
- Per-relationship library linking spec (link_type tags + per-link visibility matrix + per-item `is_private`) for v2.

[Unreleased]: https://github.com/angellrnzo/nexuslib/compare/main...HEAD
[1.9.0]: https://github.com/angellrnzo/nexuslib/releases/tag/v1.9.0
