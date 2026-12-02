# NexusLib — Auditorías de código

Registro de bugs encontrados en sweeps + checklist reutilizable para futuras
revisiones. Complementa `TESTING.md` (E2E manual) — esto es revisión estática.

## Bugs encontrados (historial)

| Commit | Sev | Bug | Detección | Fix |
|---|---|---|---|---|
| `3843afc` | crítico | URL JustWatch con expresión JS dentro del template literal → href literal roto | grep de URLs | template literal correcto `/es/`/`/en/` |
| `3843afc` | crítico | `t()` inyectado dentro del dict `STR` (auto-referencia `'err.x': t('err.x')`) → runtime fatal al evaluar el objeto | paridad dict + grep de valores | restaurar literales ES |
| `57fe19c` | alto | `nexusRun._exec` retornaba `undefined` → `.withFailureHandler()` post-call = TypeError; toasts de error de tracking nunca funcionaron | lectura de chaining | `_exec` retorna promesa encadenable; 11 métodos con `return` |
| `b02ccfb` | alto | Cambio de username no limpiaba caché `media_lib_*` → sufijos de persona stale 12h | razonamiento sobre generadores de sufijo | clear cache + reload + toast |
| `b02ccfb` | medio | Stats agregaban `estado*/deseado*/estrellas*` sin respetar `visible{Sufijo}===false` → fuga de privacidad en Balance/Nota Media | auditoría privacidad | filtro por flag en aggregate |
| `b02ccfb` | medio | Match modal ignoraba `visible===false` de la otra persona | idem | mismo filtro |
| `9fd8ac6` | medio | `steam-updates`/`steam-reviews`/`book-editions` ignoraban `lang` → updates/tier/idiomas siempre en español | auditoría i18n capa 2 | `lang` param + `tier_idx` + `langName` bilingüe |
| `9fd8ac6` | bajo | `catalog-add` check "ya existe" usaba ID crudo → ISBN/MAL nunca coincidían con `external_id` canónico | traza de normalización | check autoritativo post-metadata |
| `9fd8ac6` | bajo | `toLocaleString('es')`/`toLocaleDateString('es')` hardcodeados ×3 | grep de locales | `NEXUS_LANG === 'en' ? 'en-US' : 'es'` |
| `812d135` | bajo | `.tracking-container` 1fr 1fr fijo → 1 persona ocupaba media columna | auditoría responsive | clase `.single` dinámica |
| `812d135` | bajo | `.match-grid` minmax(150px) → 1 columna en móvil | idem | minmax(110px) bajo 600px |
| `812d135` | bajo | `.stat-detail-line` sin `overflow-wrap` → overflow con títulos largos | idem | `overflow-wrap:anywhere` |
| fix `:root` | **crítico** | vars auto-referenciadas en `:root` tras sweep de tokens (--text: var(--text)) -> TODO el texto invisible | reporte visual usuario | valores literales restaurados en `:root` |
| `1e27dc5` | **crítico** | Policy `links_owner for all` → lado invitado podía UPDATE/DELETE la fila del owner: auto-aceptar vínculos, exponer `visibility`/tracking ajeno | auditoría RLS cruzada | `07_links_rls_fix.sql` aplicada a prod; editor 'in' read-only |
| `d9e5d89` | **alto** | `manual-full:{json}` truncado a 300 chars en `external_id` → `JSON.parse` fallaba → **guardado manual de coleccionables nunca funcionó** | test E2E en vivo | cap 20KB solo para prefijo `manual-full:` + validación `meta.title` |
| `d9e5d89` | **alto** | catalog-add llamaba `collectibles-search` con service_role → `requireUser` 401 → todo alta por texto caía a item manual basura | auditoría edge functions | reenvía JWT del usuario |
| `d9e5d89` | medio | Providers emitían `external_id` sin formato canónico (VT/BGG) → fetcher resolvía OTRO item silenciosamente; alias `bgg`/`boardgamegeek` duplicaban `media_items` | auditoría providers | ids canónicos + alias unificado |
| `d9e5d89` | medio | TTL-refresh: Coleccionables ocupaban batch sin refrescar (inanición) + `toApiId` corrompía ids `googlebooks-`/`jikan-`; 27 fetches sin timeout | auditoría edge functions | categoría en batch + fix toApiId + `AbortSignal.timeout(15s)` |
| `8dd78ef` | medio | Todo el texto del provider caía en `description`: notas Discogs 4789 chars con markup inundaban el modal; Scryfall double-faced con `oracle_text` en `card_faces[]` → descripción vacía | revisión visual usuario | description corta limpia + notas íntegras en ficha + card_faces |
| `d9e5d89` | bajo | `parseCSV` split naïve rompía campos con comas entrecomilladas | auditoría frontend | parser con comillas |
| `d9e5d89` | bajo | `nexusRun._exec` tragaba `{success:false}` resuelto → guardados fallaban en silencio sin toast | test E2E | `{success:false}` tratado como rechazo |
| `d9e5d89` | bajo | `VINCULOS_CATS` sin Coleccionables → no se podía compartir la categoría | auditoría matriz visibilidad | añadida (jsonb genérico) |
| `bc8da11` | bajo | ~15 literales `rgba()` restantes + modales Import/Manual con strings hardcodeados ES | auditoría i18n+deuda | tokens `color-mix`/`--panel-deep` + ~70 claves ES/EN |
| `181a471` | bajo | `data-args` generado con `JSON.stringify()+ '\>'` producía HTML malformado → chips del calendario no filtraban | test E2E | cierre de atributo corregido |
| sesión 11-29 | **crítico** | Cache `media_lib_v24_*` servía items sin `provider`/`meta` tras migración 14 → ficha técnica vacía pese a RPC correcto | test E2E | `CACHE_VERSION` → v25 (invalida caches viejas) |
| sesión 11-30 | alto | **Prod sin migraciones 11/12/13** — `export_library_backup` falla (`column t.ownership_status does not exist`); funciones 14/15 aplicadas sobre schema incompleto | verificación directa prod | orden de deploy documentado en HANDOFF (aplicar 11-13 antes del merge) |
| sesión 11-30 | alto | `#modal-install` faltaba en 3 selectores CSS de overlay → se renderizaba inline sin backdrop ni centrado | test E2E modales | añadido a los 3 grupos (base/reveal/media-query) |
| sesión 11-30 | alto | `ReferenceError: est is not defined` en `nexusPersonaAccordionHTML` → `abrirModal` moría y ninguna ficha abría | test E2E fichas | revert a `7f29545` + trabajo de chips SVG descartado |
| sesión 11-30 | medio | Caché `media_lib_*` sin uid → dos cuentas en mismo navegador compartían items hasta 12h (CS2 fantasma) | reporte usuario + verificación BD | keys `media_lib_v25_<uid>_<cat>` + purga única de formato viejo |
| sesión 11-30 | medio | Cierres de modales sin guarda `opacity==='0'` → un `setTimeout` pendiente ocultaba un modal recién reabierto | revisión estática | guarda en `cerrarMatchModal/Papelera/Calendario/ModalInstall` |
| sesión 11-30 | bajo | Modales desbordaban en móvil: `align-items:center` los centraba pese a estilo bottom-sheet | reporte usuario | `flex-end` + radio 16px abajo + X oculta ≤768px |
| sesión 11-30 | bajo | `menu-panel` sin clamp inferior → "Cerrar sesión" cortado en viewports ~700px | test E2E 390×700 | clamp de `top` tras `classList.add('open')` |
| sesión 11-30 | bajo | `@media ≤600px` `padding:14px` pisaba `padding-bottom` con `env(safe-area-inset-bottom)` → contenido bajo home indicator iPhone | revisión estática | shorthand separado, safe-area restaurado |
| sesión 11-30 | bajo | `.modal-title` `padding-right:48px` en ≤600px reservaba hueco para la X ya oculta | revisión estática | 8px igual que ≤768px |
| sesión 11-30 | bajo | Re-render de personas por breakpoint perdía la persona activa (rotación cerraba el panel) | revisión estática | `activoPrevio` capturado y re-aplicado tras rebuild |
| sesión 11-30 | bajo | Purga de caché por cambio de username borraba claves `media_lib_*` de TODOS los usuarios del navegador | revisión estática | filtro por `uid` propio |
| sesión 11-30 | bajo | `#modal-share` muerto en selectores CSS + CLOSERS JS (elemento no existe) | revisión estática | refs eliminadas |
| sesión 11-30 | **alto** | BGG search siempre vacío: `type=boardgame,video,...` → BGG responde `<error Invalid type>` (el tipo correcto es `videogame`); además faltaba `boardgameexpansion` en `thing` | test E2E coleccionables | type list corregido en 3 sitios; BGG_TOKEN actualizado en standby+prod |
| sesión 11-30 | medio | Detalle BGG devolvía solo título+año (portada null, sin stats) → fichas de juegos de mesa pobres vs bgdb | revisión metadata | stats=1 + links tipados: portada, descripción, players, créditos, mecánicas, rating/bayes/weight/rank |
| sesión 11-30 | bajo | `bgdb` y `bgg` devolvían el mismo juego como items distintos (providers diferentes) | test E2E | `buscarBGDB` solo corre sin `BGG_TOKEN` (fallback) |
| sesión 12-01 | **alto** | `guardarTracking` borraba las estrellas al editar progreso — dispatcher `data-act` pasaba el MouseEvent como `estrellasOverride` y la RPC lo guardaba `null` | auditoría agentes (repaso) | guard `typeof estrellasOverride === 'number'` |
| sesión 12-01 | **alto** | `notification_log.kind` CHECK sin `'pricedrop'` → upsert fallaba y rompía el dedup de TODOS los tipos de notificación | auditoría edge functions | migración `26_pricedrop_kind.sql` (standby+prod) |
| sesión 12-01 | medio | `abrirItemCalendario` con `setTimeout(400ms)` fijo → fallaba en silencio si la categoría no estaba en caché | auditoría agentes | polling cada 150ms hasta que cargue (paridad `nexusTouchOpen`) |
| sesión 12-01 | medio | `resetFiltros` recibía el MouseEvent como `noRender` (truthy) → "Limpiar Filtros" reseteaba valores pero no re-renderizaba ni quitaba `has-filters` | reporte usuario + repro | guard `typeof noRender !== 'boolean'` |
| sesión 12-01 | medio | Header "fantasma" bajo modal abierto: `.top-header` z-index 600 quedaba tras overlay 10000 → botón filtros con icono invisible | reporte visual usuario | `visibility:hidden` en header/paneles cuando `html.modal-open` |
| sesión 12-01 | bajo | `manejarAgregar` recibía MouseEvent como `silencioso` → toast "addreq" no salía | auditoría agentes | normalización a boolean |
| sesión 12-01 | bajo | `nexusPriceSpark` crasheaba con elementos no-array en `precioHistory` | auditoría agentes | filter defensivo |
| sesión 12-01 | bajo | ComicVine en search de figuras devolvía volúmenes de cómic, no figuras | revisión providers | provider eliminado del search de figuras (VendorTools ya cubre) |
| sesión 12-01 | bajo | Bloque financiero del modal quedaba como caja vacía visible sin precio/mínimo/sparkline | auditoría visual | JS oculta el bloque si no hay datos |
| sesión 12-01 | **crítico** | **Prod roto: biblioteca y vínculos vacíos** — `_modalCloseMap`/`CLOSERS` referenciaban `cerrarCalendario`/`cerrarModalInstall` eager en eval; al moverse a `calendar.js` (carga después de app.js) → `ReferenceError` en eval → todo el código posterior no corría (`_nexusCSCallbacks` undefined → initCustomSelect crasheaba → init abortado) | reporte usuario (móvil) + client_errors + repro con página de test | wrappers lazy `function() { cerrarX(); }` en ambos mapas |
| sesión 12-01 | bajo | Steppers 24px < touch target móvil; inputs <16px → auto-zoom iOS; `.grid-2` sin colapso ≤560px | auditoría visual | 34px en `pointer:coarse`, 16px inputs móvil, grid 1 col |

## Patrones que ya nos mordieron (lecciones)

- **Replaces globales de i18n**: nunca correr `str.replace` sobre todo el
  archivo — muerde dentro del propio dict `STR`. Verificar siempre que los
  valores del dict sigan siendo literales.
- **Expresiones JS dentro de template literals**: `'...' + (expr)` dentro de
  backticks queda literal. `node --check` NO lo detecta.
- **Chaining post-call**: cualquier método que retorne objeto necesita `return`
  explícito o el chain muere en silencio.
- **`for all` en RLS**: revisar siempre qué lado de una relación puede mutar.
- **Dispatcher `data-act`**: siempre concatena el `MouseEvent` como último
  arg — todo handler con parámetros posicionales DEBE normalizar tipos
  (`typeof x === 'number'/'boolean'`). Morderá silenciosamente: el evento
  es truthy y se cuela como override/flag. Ya pasó 3 veces (guardarTracking,
  resetFiltros, manejarAgregar).
- **CHECK constraints en tablas de log**: un `kind` nuevo en el código sin
  migración que amplíe el CHECK rompe el upsert y, si está en el mismo
  statement que el dedup, tumba el dedup de TODOS los tipos.
- **Split de módulos con refs eager en top-level**: las function
  declarations se hoistean DENTRO de su archivo, no entre archivos.
  Cualquier literal/array/mapa evaluado en eval-time que referencie una
  función de un `<script>` posterior → `ReferenceError` → TODO el código
  top-level posterior muere en silencio (las funciones siguen "existiendo"
  por hoisting — los síntomas aparecen lejos del fallo). Regla: en mapas
  de callbacks usar SIEMPRE wrappers `function() { fn(); }`.
  SELECT amplio + UPDATE/DELETE por rol, nunca ambos lados.
- **Vars CSS auto-referenciadas**: una custom property que se referencia a si misma
  (--x: var(--x)) es circular = invalida -> el color cae a unset (texto negro
  invisible). Nacio del sweep de tokens que reemplazo hex DENTRO de las
  definiciones :root. Verificar siempre que cada --token: tenga valor literal.
- **Checks de duplicados con ID crudo**: normalizar al formato canónico de
  almacenamiento ANTES de comparar (`isbn:`/`mal-`/`OL`/`al-` prefixes).
- **Datos de privacidad en agregados**: cualquier `stats{}`/`match`/lista que
  itere items debe filtrar `visible{Sufijo} === false`.
- **Payloads grandes por columnas con cap**: `external_id`/`metadata` con
  `varchar(300)` truncan JSON serializado en silencio — verificar el cap del
  schema antes de meter blobs (bug `manual-full:`).
- **Service role vs requireUser**: una edge function que escribe con service
  role NO puede ser llamada "como" por otra con el JWT del usuario — pasar el
  token del usuario, no la service key, cuando el callee exige `requireUser`.
- **Caché local versionada**: todo cambio de shape en items devueltos por RPC
  exige bump de `CACHE_VERSION` — el localStorage viejo enmascara el fix.
- **Atributos HTML generados en JS**: `data-args='` + `JSON.stringify` + cierre
  manual de comilla rompe el atributo — usar template con comilla explícita.
- **Esquema prod ≠ standby**: verificar SIEMPRE las migraciones aplicadas en
  ambos proyectos antes de promover — una función puede existir y fallar por
  columnas ausentes (verificación: `information_schema` + llamada real).

## Checklist de auditoría futura

### 1. i18n

```bash
# paridad ES/EN del dict (debe dar diff vacío)
python -c "import re,io; s=io.open('js/app.js',encoding='utf-8').read(); \
es=s[s.find('es: {'):s.find('en: {')]; en=s[s.find('en: {'):]; \
print(set(re.findall(r\"'([^']+)':\",es)) ^ set(re.findall(r\"'([^']+)':\",en)))"

# valores del dict que se autlo-referencian (bug STR)
grep -rn "': *t('" js/

# strings en español hardcodeados en JS (excluir dict ES y valores canonicos DB)
grep -rn "'[A-ZÁÉÍÓÚ][a-záéíóú]* [a-z]" js/ | grep -v "app.js:1[0-9][0-9]:" | grep -v "app.js:2[0-9][0-9]:" | grep -v "app.js:3[0-9][0-9]:" | grep -v "app.js:4[0-9][0-9]:" | grep -v "app.js:5[0-9][0-9]:" | grep -v "app.js:6[0-2][0-9]:"
```

Verificar también: `data-i18n`/`data-i18n-ph`/`data-i18n-title` sin clave en
dict; `metaTr` cubre géneros/plataformas nuevos de APIs; functions aceptan
`lang` cuando devuelven texto localizado.

### 2. JS / runtime

```bash
# sintaxis de los JS
for f in js/core.js js/app.js js/boot.js; do node --check $f; done

# funciones llamadas que no existen
grep -o "onclick=\"[a-zA-Z_]*" index.html | sort -u   # vs function declarations

# getElementById a IDs inexistentes
grep -rho "getElementById('[^']*'" js/ index.html | sort -u
```

Patrones extra: `JSON.parse` sin try/catch; `setInterval` sin cleanup;
listeners duplicados; `innerHTML` con datos de API sin `escaparHTML`.

### 3. Edge Functions (`supabase/functions/`)

```bash
deno check supabase/functions/*/index.ts
```

Checklist por función nueva/modificada:

- `requireUser(req)` antes de cualquier lógica (todas)
- `lang` whitelist `body.lang === 'en' ? 'en' : 'es'` si devuelve texto
- Validación de inputs: categoría whitelist, appid `^\d+$`, caps de longitud
- Nunca devolver secrets ni valores de `Deno.env`
- Errores: `{ error|success:false, msg }` shape consistente con lo que el
  frontend espera
- Compatibilidad: cambios aditivos (campos extra, params opcionales) — el
  frontend viejo debe seguir funcionando

### 4. SQL / RLS

```bash
# policies por tabla (revisar 'for all' y lados de relaciones)
grep -n "create policy" database/*.sql
```

Por cada tabla con relación usuario↔usuario:

- SELECT: ¿qué lados necesitan ver? (mínimo necesario)
- INSERT/UPDATE/DELETE: ¿solo el dueño del recurso o también el otro lado?
- Funciones `security definer`: ¿tienen `set search_path = public`? ¿validan
  `auth.uid()`? ¿`revoke all ... from public, anon` + `grant ... authenticated`?
- Vistas `security_invoker` vs definer: la matriz de visibilidad debe ser
  server-side (ver `v_cross_library_matches`)
- Tablas nuevas → RLS habilitado + policies + entrada en `apply_schema.py`

### 5. Drift frontend ↔ backend

```bash
# RPCs llamados vs definidos
grep -rho "rpc('[a-z_]*'" js/ index.html supabase/functions/ | sort -u
grep -rhn "function public\." database/*.sql | grep -o "public\.[a-z_]*" | sort -u

# Edge Functions invocadas vs carpetas
ls supabase/functions/
grep -rho "functions.invoke('[a-z-]*'" js/ index.html | sort -u
```

### 6. SW / PWA

- `index.html` cambió → bump `nexuslib-cache-vNN` en `service-worker.js`
- `urlsToCache` solo assets estáticos; nunca meter respuestas de API
- `manifest.json` icons existen en `icons/`

### 4b. CSS vars (check mecanico — bug real 2026-11-27)

```python
# self-references: --x: var(--x)  ->  debe dar vacio
import re, glob
for f in glob.glob('**/*.html', recursive=True) + glob.glob('**/*.css', recursive=True):
    s = open(f, encoding='utf-8', errors='ignore').read()
    for m in re.finditer(r'(--[\w-]+)\s*:\s*([^;{}]+)', s):
        name, val = m.group(1), m.group(2)
        if ('var(' + name + ')') in val:
            print('SELF-REF', f, name)
```

Verificar ademas que todo `var(--x)` usado en CSS exista en `:root` y que
cada `--token:` tenga valor literal o alias a otro token definido.

### 7. Visual / responsive

- grids `minmax(Xpx,1fr)`: ¿cabe 1 item solo? (caso `.tracking-container.single`)
- breakpoints 560/480/768/600/640 + `pointer:coarse` + `prefers-reduced-motion`
- `toLocaleString`/`toLocaleDateString` siempre con locale dinámico
- inline `style=` con colores → preferir vars `--*` cuando exista token

### 8. Privacidad (`visible{Sufijo}` / `is_private` / `shared_with`)

Todo aggregate, lista, modal o badge que itere items de otras personas debe
respetar los flags. Barrido rápido:

```bash
grep -rn "estado\|deseado\|estrellas\|progreso" js/ index.html | grep -v "visible"
```

Revisar manualmente cada hit en contexto de stats/match/share.

## Deuda conocida (repaso sesión 11-30, post-fixes)

Aplicado en `7f023bd`: safe-area ≤600px, padding título, clamp menú,
persona activa en re-render, purga por uid, `#modal-share` muerto,
aria-labels icon-buttons, `aria-live` en toasts, `manifest.id`,
`console.log`→debug en SW register.

Aplicado en `da86dc2` (segunda pasada): estrellas operables por teclado
(role/tabindex/Enter-Espacio vía `data-keydown`), slide de personas con
>4 tabs (`--active-index` por JS en `nexusPersonaSwitch`), `data-args`
apóstrofes → helper `nexusJQ` (`&#39;`), titles de `tab-btn` por i18n,
supabase-js fijado `@2.119.2` + SRI, Edge Functions con `errMsg()`
(8 funcs, standby+prod).

**Pendiente (priorizado):**

- **A11y residual**: ~~botones dinámicos sin aria-label~~ resuelto
  (lightbox close/prev/next + `aria-controls`/`aria-expanded` en tabs de
  persona; `mod-act` y search-results ya tenían nombre accesible);
  ~~`role="tablist"` contiene `.player-accordion` en móvil~~ resuelto
  (en ≤768px el bar pasa a `role="group"` y cada tab a botón con
  `aria-expanded` — los acordeones ya no son "tabs").
- **QoL**: ~~`supabase-js` sin timeout~~ resuelto (`nexusFetchTimeout`
  en `core.js`); ~~`RUN`/`nexusRun`~~ ya no existe; ~~aviso de cuota
  localStorage~~ resuelto (`nexusLsSet` avisa una vez con toast
  `toast.lsquota` — los setItem de caché de `core.js` también lo usan);
  ~~IDs duplicados panel desktop~~ resuelto (la copia en `#sdp-body`
  lleva prefijo `sdp-` en ids y `url(#)` — la tarjeta es la única
  fuente de verdad, `nexusActEl` simplificado a `getElementById`).

## Estado de cobertura

Áreas auditadas al 2026-11-27: i18n dict + refs, XSS/escapes, chaining RPC,
privacidad stats/match, visual/responsive, Edge Functions (7/7), RLS completo,
RPC drift, auth flows, SW/manifest, backup workflow, share/send flow,
verificaciones web (OL UA/rate limits, AniList 30rpm, Steam appdetails,
pg_cron free tier), espejo standby verificado en vivo (datos + schema).

No auditado aún: `database/etl/` (scripts ETL), `database/legacy/`,
`AppScript/` (congelado, no aplica), `sync_auth_users.py`,
`mirror_to_standby.py` lógica interna, `restore_backup.py`.
