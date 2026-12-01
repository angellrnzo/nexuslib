# NexusLib — Mapa del frontend

Guía rápida para encontrar dónde está cada cosa. El frontend está **dividido en archivos** (split 2026-12, antes era un `index.html` monolítico de ~9.3K líneas):

| Archivo | Líneas | Contenido |
|---|---|---|
| `index.html` | ~843 | Solo markup: head, icon sprite SVG, header, grid, todos los modales |
| `css/app.css` | ~2.238 | Todo el CSS (tokens `:root`, componentes, media queries) |
| `js/core.js` | ~1.929 | Entorno/proyectos, cliente Supabase, auth UI, `nexusBoot`, perfil/vínculos helpers |
| `js/i18n.js` | ~463 | Diccionario i18n ES/EN (`STR`) — extraído de app.js |
| `js/stats.js` | ~216 | Estadísticas: renderizarEstadisticas + tarjetas |
| `js/calendar.js` | ~287 | Calendario de lanzamientos (items propios + sets TCG) |
| `js/backup.js` | ~152 | Backup/export-import JSON de la biblioteca |
| `js/app.js` | ~3.970 | App principal: categorías, grid, filtros, modales, social 5D |
| `js/boot.js` | ~374 | Beacon de errores → `client-errors`, resultado de import, registro del service worker |
| `js/umami.js` | ~1 |
| `service-worker.js` | ~55 | Cache `nexuslib-cache-vNNN` — network-first same-origin, CDN nunca cacheado |

Carga: `css/app.css` en `<head>`; `js/core.js` → `js/i18n.js` → `js/app.js` → `js/stats.js` → `js/calendar.js` → `js/backup.js` → `js/boot.js` (+ `js/umami.js` analítica) con `defer` (orden garantizado). Preload de los JS en `<head>`.

`search.py` en la raíz busca patrones en los archivos: `python search.py <patron>`.

---

## 1. CSS — tokens y sistema visual (`css/app.css`)

**`:root`:** todos los colores vía tokens `--*` (bg, panel, accent, text, muted, bright, danger, wish, links, mods, set-magic, set-pokemon, discord, layer-*, t-*). Literales solamente.

**Convenciones clave:**

- Colores SOLO `var(--*)`; alpha vía `color-mix(in srgb, var(--x) N%, transparent)`
- Motion: `--t-fast/base/slow`, `--ease-out/inout/spring`
- Capas: `--layer-*` incluyendo `--layer-top` y `--layer-boot`
- Scrollbar global oculto (norma — no re-añadir por elemento)
- Modales comparten overlay + `.modal-content` (`max-height:90dvh`, scroll interno)
- Media queries: breakpoints 560/480/768/600/640px + `pointer:coarse` + `prefers-reduced-motion`

---

## 2. `index.html` — markup estático

- `<head>`: meta/OG, manifest, preconnects, fonts (print→all), preload de los 3 JS
- Icon sprite SVG: `<symbol id="i-*">` — `i-gamepad i-film i-tv i-book i-manga i-discord i-dice...` (añadir icono = nuevo `<symbol>` + `<use href="#i-x">`)
- `#nexus-boot` — splash de arranque (logo pulsante hasta que auth resuelve)
- `#offline-banner`, header, `.controls` (búsqueda/añadir/filtros), `#panel-filtros`, `#grid`, menú hamburguesa, `#stats-view`
- Modales: `#modal` (detalle), `#modal-papelera`, `#modal-calendario`, `#modal-match`, `#modal-vinculos`, `#modal-import`, `#modal-collectible-manual`

---

## 3. `js/core.js` — núcleo / auth / Supabase

- `NEXUS_ENVS` ~5 — prod/standby URLs+keys; `?env=` solo localhost, persiste en `localStorage`; hosts públicos siempre prod
- `nexusSb()` — cliente lazy de Supabase
- `nexusEnsureProfile`, `nexusMediaId`, `nexusTrackingUpsert`
- Auth/landing: `nexusShowLogin` ~434, `nexusIsRecovery`, `nexusShowPasswordReset`, `nexusBoot` ~626 (try/catch → errores a `client_errors`)
- Perfil/vínculos helpers: `nexusPersona*`, `nexusRebuildPersonas`, `abrirVinculosModal` ~778, `nexusMisVinculos`, `vinculosSolicitar/Responder`, `nexusSharePanel`, `nexusSendItem`
- Social 5D: touches/inbox (`touch`, `inbox`, `nexusRefreshInbox`)

---

## 4. `js/app.js` — app principal

**Arranque:** `CATEGORY_ORDER` ~2, `NEXUS_LANG` ~184, `STR` dicts `es`/`en` ~187-620 (**paridad obligatoria — 518 claves**), `CACHE_VERSION = 'v25'` ~179, `nexusInitApp` ~783, boot en ~779.

**Categorías/grid:** `cambiarCategoria` ~988, `cargarCategoria`/`precargarCategoriaSilenciosa` ~898, `filtrarItems` (debounced) ~718, `toggleMenu` ~1240.

**i18n:** `applyStaticI18n` ~694, `t()`/`tf()`/`metaTr*`/`catText`/`cambiarIdioma`/`nexusSyncLocale` — buscar por nombre.

**Modales:** `abrirModal` ~2081, `renderFichaColeccionable` ~1958, calendario `abrirCalendarioLanzamientos` ~3306, backup `exportarBackup` ~3484, import parser y chunks (final del archivo), `abrirVinculosModal` está en core.

**A11y/UX global:** listeners top-level (popstate cierra modales, click fuera, Escape, focus trap, scroll-lock, bottom-sheet, lightbox, swipe) — registrados fuera de `nexusInitApp` a propósito (un fallo de init no debe matarlos).

**Delegación:** `document.addEventListener('click')` dispatcher lee `data-act` + `data-args` + `data-stop`; ídem `data-input`/`data-change`/`data-focus`/`data-keydown`. **Regla: nunca `onclick=` inline.** `onerror=` de `<img>` va por delegación capture.

**Custom-selects:** `initCustomSelect`/`nexusCustomSelectWrap` — los `<select>` visibles se envuelven; el hidden input dispara `change` sintético.

---

## 5. `js/boot.js` — arranque tardío

- `nexusReportError` — beacon a edge function `client-errors` (dedup, máx 10/sesión)
- Resultado del import bulk + `parseImportFile` (CSV/JSON)
- Registro del service worker (`load` event)

---

## 6. Service worker (`service-worker.js`)

- `CACHE_NAME = 'nexuslib-cache-vNNN'` — **bump en cada deploy** que toque assets
- Precache: index.html, css, 3 js, manifest, iconos
- Fetch: **same-origin GET → network-first** (fresco tras deploy, cache fallback offline); **externo → siempre red** (nunca cachear APIs/CDN)

---

## Buscar rápido

```bash
python search.py <patron>        # busca en index.html + js/ + css/ con números de línea
```

| Necesito tocar... | Buscar |
|---|---|
| Tokens/colores | `css/app.css` → `:root`, `var(--` |
| Un modal | `id="modal-` en index.html + tabla de funciones arriba |
| Delegación de clicks | `data-act` / dispatcher `document.addEventListener('click'` |
| Claves i18n | `STR = {` en app.js — paridad `es:`/`en:` obligatoria |
| RPC Supabase | `nexusSb().rpc(` / `functions.invoke(` |
| Cache local | `CACHE_VERSION`, `media_lib_` |
| Auth/login | `js/core.js` → `nexusShowLogin`, `nexusBoot` |
| Edge functions | `supabase/functions/` |
| Errores en prod | tabla `client_errors` (beacon en boot.js) |

---

## Convenciones duras (resumen NORMS)

- Todo texto visible → `t()`/`tf()` o `data-i18n*`; paridad ES=EN (518=518)
- HTML dinámico con datos externos → `escaparHTML`
- Colores → tokens; nada de `onclick=`/`onchange=` inline
- Migraciones SQL → `database/NN_*.sql` + `apply_schema.py` + prod Y standby
- Deploy: `beta` → validar en standby → `main` (GitHub Pages); functions a ambos proyectos
