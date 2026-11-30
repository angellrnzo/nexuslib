# NexusLib — Mapa de index.html

Guía rápida para encontrar dónde está cada cosa en el código. Si quieres tocar un componente visual, busca su ID/clase aquí y vas directo al HTML/JS/CSS.

## Estructura general

`index.html` ~9.2K líneas (archivo único HTML+CSS+JS):

- Líneas 1-23: `<head>` (meta, umami analytics)
- Líneas 31-2078: CSS (`<style>`) — tokens `:root`, componentes, modales, media queries
- Líneas 2080-2745: HTML estático — header, controles, filtros, grid, menú, icon sprite SVG, perfil/stats, todos los modales
- Líneas 2745-2749: bootstrap Supabase (CDN supabase-js)
- Líneas 2749-4533: `<script>` 1 — adaptador Nexus/Supabase: auth, perfil, vínculos, i18n dicts, helpers de persona
- Líneas 4533-8900: `<script>` 2 — app principal: categorías, grid, filtros, modales, stats, calendario, backup, import, social, delegación de eventos
- Líneas 8900-9226: `<script>` 3 — bulk import (parser CSV/JSON, chunks) + cierre

`search.py` en la raíz busca patrones rápido: `python search.py <patron>`.

---

## 1. CSS — tokens y sistema visual

**`:root` (~línea 34-90):** todos los colores vía tokens `--*` (bg, panel, accent, text, muted, bright, danger, wish, links, mods, set-magic, set-pokemon...). Literales solamente.

**Convenciones clave:**

- Colores SOLO `var(--*)`; alpha vía `color-mix(in srgb, var(--x) N%, transparent)`
- Motion: `--t-fast/base/slow`, `--ease-out/inout/spring`
- Capas: `--layer-toast/dropdown/modal/tooltip/sticky/fab`
- Scrollbar global oculto (norma — no re-añadir por elemento)
- Modales comparten overlay + `.modal-content` (`max-height:90dvh`, scroll interno)
- Media queries: breakpoints 560/480/768/600/640px + `pointer:coarse` + `prefers-reduced-motion`

---

## 2. Header, controles y filtros

**HTML (~2080-2300):** `#top-header`, `.controls` (search-row + add-row), `#inputBuscar`, `#inputAgregar`, `#btn-toggle-filtros`, `#btn-menu`, `#panel-filtros`, action-bar con `.btn-circle`.

**JS:**

- `cambiarCategoria(cat)` ~5506 — cambio de categoría (tabs)
- `cargarCategoria(cat)` ~5577 — carga items vía `get_items_merged` + cache `media_lib_v25_*`
- `filtrarItems()` ~5836+ — búsqueda + filtros persona/estado/deseado/orden/subcat
- `onBuscarInput()` ~5831 — input búsqueda (delegado)
- `toggleMenu()` ~5758, `menuRun(fn)` ~5783 — menú hamburguesa
- `nexusRenderFilterPersonas()` ~4649 — filtros por persona (custom-selects)

---

## 3. Grid de items

**HTML:** `#grid` — tarjetas `.card` generadas por JS.

**JS:** `renderizarGrid`/`filtrarItems` pipeline; `nexusItemCardHTML` (buscar por nombre exacto con grep); virtualización por lotes + `content-visibility`.

---

## 4. Modales

| Modal | ID | HTML ~ | Funciones JS ~ |
|---|---|---|---|
| Detalle item | `#modal` | 2399 | `abrirModal(id)` 6576, `renderFichaColeccionable(it)` 6453 |
| Papelera | `#modal-papelera` | 2542 | papelera functions |
| **Calendario** | `#modal-calendario` | 2551 | `abrirCalendarioLanzamientos` 7801, `calSetFilter` 7862, `cargarCalendarioSets` 7872, `renderCalendarioItemsHtml` 7897, `abrirItemCalendario` 7795 |
| Match pareja | `#modal-match` | 2560 | match functions |
| Vínculos | `#modal-vinculos` | 2586 | `abrirVinculosModal` 3516, `nexusMisVinculos` 3439, `vinculosSolicitar` 3730 |
| Import bulk | `#modal-import` | 2615 | `updateImportSchema` 8971, `parseImportFile` 9153, `processImportChunks` 9171 |
| Manual coleccionable | `#modal-collectible-manual` | 2661 | `abrirModalCollectibleManual`, `guardarCollectibleManual` |

**A11y modal:** bloque ~8187 — Escape cierra el superior, focus trap, `data-act`/`data-stop`/`data-args` delegation global en `document.click`.

---

## 5. Perfil, stats y backup

**HTML:** `#stats-view` con acordeón `.perfil-edit` → sección **Copia de seguridad** (~2353): botones `exportarBackup`/`seleccionarBackupFile`, `#bk-file`, `#bk-panel`.

**JS:**

- `exportarBackup()` ~7973 → RPC `export_library_backup` → descarga JSON
- `onBackupFileSelected` ~8007, `renderBackupPanel` ~8030, `previsualizarBackup` ~8073, `restaurarBackup` ~8088, `onBkModeChange` ~8049
- Stats: `cambiarPerfilStats` ~7358, `cambiarCategoriaStats` ~7366, `renderizarEstadisticas`, Balance y Retos
- Perfil: `togglePerfilEdit` ~3027, `guardarPerfil` ~3052, `copiarInvitePerfil` ~3092

---

## 6. Adaptador Supabase (script 1)

- `nexusSb()` ~2781 — cliente lazy
- `nexusEnsureProfile` ~2791, `nexusMediaId` ~2820, `nexusTrackingUpsert` ~2828
- Auth/landing: `nexusShowLogin` ~3179, `nexusIsRecovery` ~3328, `nexusShowPasswordReset` ~3332, `nexusBoot` ~3369
- `NEXUS_ENVS` ~2753 — prod/standby URLs+keys; `?env=` solo localhost, persiste en localStorage
- Personas: `nexusPersona*` ~2810-2820, `nexusRebuildPersonas` ~4558, `nexusPersonaDot/ChipStyle` ~4631-4649
- Vínculos RPCs: `nexusMisVinculos`, `vinculosSolicitar/Responder`, `nexusSharePanel`, `nexusSendItem`
- Social 5D: touches/inbox functions (buscar `touch`, `inbox`, `nexusRefreshInbox`)

---

## 7. i18n

- `NEXUS_LANG` ~4716 (localStorage `nexus_lang`, default por navegador)
- Dicts `es`/`en` ~4720-5100 (paridad obligatoria — ~800 claves)
- `t(k)` ~5123, `tf(k,vars)` ~5128, `metaTr/metaTrList` ~5161-5166, `catText` ~5186, `cambiarIdioma` ~5194, `nexusSyncLocale` ~5209
- Atributos estáticos: `data-i18n`, `data-i18n-ph`, `data-i18n-title` → `applyStaticI18n()` ~5229

---

## 8. Helpers globales y delegación

- `showToast` ~5255, `debounce` ~5249, `svgIcon` ~5245, `escaparHTML` (buscar), `nexusRun` (RPC wrapper con `_exec` chainable)
- **Delegación:** un solo `document.click` dispatcher lee `data-act` + `data-args` (JSON) + `data-stop`; ídem `data-input`/`data-change`/`data-focus`/`data-keydown`. **Regla: nunca `onclick=` inline.**
- `CACHE_VERSION = 'v25'` ~4711 — bump obligatorio al cambiar shape de items cacheados

---

## 9. Icon sprite SVG

`<symbol id="i-*">` ~2100-2130: `i-gamepad i-film i-book i-manga i-globe` (categorías), `i-calendar` (lanzamientos), `i-download/i-upload` (backup), `i-star`, `i-heart-fill`, `i-x`, `i-add`, `i-edit`, `i-manual-add`, `i-trash`, `i-save`, `i-logout`, `i-search`, `i-chat` (Discord)... Añadir nuevo icono = nuevo `<symbol>` + `<use href="#i-x">`.

---

## Buscar rápido

```bash
python search.py <patron>        # busca en index.html con números de línea
```

| Necesito tocar... | Buscar |
|---|---|
| Tokens/colores | `:root`, `var(--` |
| Un modal | `id="modal-` + tabla §4 |
| Delegación de clicks | `data-act` / dispatcher `document.click` |
| Claves i18n | `'cal.` / `'bk.` / diccionario `es:`/`en:` |
| RPC Supabase | `nexusSb().rpc(` / `functions.invoke(` |
| Cache local | `CACHE_VERSION`, `media_lib_` |
| Edge functions | `supabase/functions/` (repo hermano del HTML) |

---

## Convenciones duras (resumen NORMS)

- Todo texto visible → `t()`/`tf()` o `data-i18n*`; paridad ES=EN
- HTML dinámico con datos externos → `escaparHTML`
- Colores → tokens; nada de `onclick=`/`onchange=` inline
- Migraciones SQL → `database/NN_*.sql` + `apply_schema.py` + prod Y standby
- `main` solo con autorización explícita; trabajo en `beta`
