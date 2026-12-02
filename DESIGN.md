# NexusLib — Convenciones Visuales

> **Estado (2026-12):** la **fuente de verdad del sistema de diseño** es
> [`docs/DISENO.md`](docs/DISENO.md) (tokens, principios, patrones,
> breakpoints, motion, criterio replicable). Este archivo se conserva como
> **referencia detallada de componentes** (barras de controles, inputs,
> iconos, espaciado, modales). Ojo: algunos snippets pueden mostrar
> `rgba()`/valores antiguos — la norma vigente es `color-mix()` con tokens
> (`NORMS.md` §4). Ante conflicto, gana `docs/DISENO.md`.

Convenciones de diseño UI/UX para mantener consistencia visual en nuevos elementos.

## Layout de Controles

### Barras Dobles (search-row + add-row)

- `.controls`: flex-direction column, gap 8px, fondo gradiente azul oscuro
- **Fila 1 (search-row):** `.search-wrapper` (input búsqueda) + `.btn-circle` (filtros) + `.menu-wrap` (menú hamburguesa)
- **Fila 2 (add-row):** `.add-wrapper` (input agregar) + `.action-bar` (botones circulares)
- Cada fila es `.controls-row` con `display:flex`, `align-items:center`, `gap:6px`

### Action-bar

- Contenedor separado para botones de acción: `display:flex`, `gap:6px`, `align-items:center`, `flex-shrink:0`
- Botones dentro usan `.btn-circle` (34x34px, circular)
- Orden: filtros → añadir → manual (si aplica) → menú

## Botones

### Botones Circulares (.btn-circle)

- Tamaño: 34x34px, border-radius: 50%, padding: 0
- Background: `rgba(0,0,0,0.45)`, border: 1.5px `rgba(255,255,255,0.1)`
- `display:inline-flex`, `align-items:center`, `justify-content:center` para centrar iconos
- Hover: `background:rgba(102,192,244,0.15)`, `color:var(--accent)`, `border-color:rgba(102,192,244,0.45)`
- Active: `transform:scale(0.94)`
- z-index: 2 para estar por encima de cajas desplegables

### Botones Trailer (.btn-trailer)

- Tamaño: width 100%, padding 9px 12px, border-radius 8px
- Background: `rgba(102,192,244,0.12)`, border: 1px `rgba(102,192,244,0.35)`
- Color: `var(--accent)`, font-size 12px, font-weight 800
- `display:flex`, `align-items:center`, `justify-content:center`, `gap:6px`
- z-index: 2 para estar por encima de cajas desplegables

### Botones de Toggle (ediciones, reseñas)

- Usan clase `.btn` + `.btn-trailer` para consistencia
- Estado cerrado: morado `rgba(187,134,252,0.08)`, color `var(--mods-text)`
- Estado activo: morado `rgba(187,134,252,0.14)`, border-radius 0 abajo, box-shadow morado
- Manipulación DOM: cambiar icono (`svg use` href) + texto (span.textContent) sin innerHTML

## Inputs

### Inputs de Modal (.modal-input)

- Altura unificada: 38px (de padding variable)
- Padding: `0 12px` (padding vertical 0, manejado por height)
- Background: `rgba(255,255,255,0.06)`, border: 1px `var(--border)`, border-radius: 8px
- Color: `var(--text)`, font-size 13px
- Focus: `border-color:var(--accent)`, `box-shadow:0 0 0 2px rgba(102,192,244,0.2)`

### Custom-Selects

- Usan `nexusCustomSelectWrap` + `initCustomSelect` para estilo uniforme
- Trigger: chevron icon, borde, background semi-transparente
- Menú: hover effects, check icon en seleccionado, z-index `var(--layer-dropdown)`
- Iconos opcionales por opción vía campo `html` (ej. subtipos coleccionables con `.cs-ico`)
- Overflow: `.modal-content.cs-open` permite overflow visible cuando dropdown abierto

### Campos de formulario auxiliares

- `.vinc-field`: inputs/selects inline-styleables del modal vínculos (padding 10px, radius 8px, bg `var(--bg)`, focus ring accent)
- `.modal-input`: inputs de modal coleccionable (altura 38px)
- `.import-tab`: tabs del modal importación (inline-flex + icono `.ico` + label; estado `.active` con `!important` accent)

## Iconos SVG

### Estilo Line Icon

- viewBox: 0 0 24 24
- stroke-width: 2
- stroke-linecap: round, stroke-linejoin: round
- stroke: currentColor (sin fill hardcoded)
- Tamaño consistente: `.ico` 16px, `.ico-sm` 14px (forzado en action-bar)

### Iconos Principales

- `i-add`: signo más limpio (acción principal)
- `i-edit`: lápiz (edición manual)
- `i-manual-add`: documento + plus (añadir manualmente) — UN solo symbol (duplicado eliminado)
- `i-plus`: signo más básico (input add-wrapper)
- `i-search`: lupa (input search-wrapper)
- `i-filter`: filtro (botón filtros)
- `i-menu`: hamburguesa (menú)
- `i-star`: estrella (categoría Coleccionables, "mi edición" `.ed-star`)
- `i-sub-*`: iconos de subtipos coleccionables (lego, figura, funko, tcg, mini, blind, vinilo, otro) + reuso `i-dice`/`i-puzzle`/`i-trophy`

## Estados Visuales

### Hover States

- Todos los elementos interactivos deben tener feedback visual claro
- Botones circulares: cyan más visible (0.15 alpha)
- Inputs: border-color cyan + box-shadow sutil
- Links: text-decoration underline

### Focus States

- Inputs: border-color accent + box-shadow 2px cyan alpha 0.2
- Botones: outline none + box-shadow cyan

### Active States

- Botones circulares: transform scale(0.94)
- Botones trailer: transform scale(0.96), transition-duration var(--t-micro)

## Scrollbar

### Scrollbar Siempre Oculto (norma global)

- **Regla global en `css/app.css` (`*` selector):** `scrollbar-width: none` + `::-webkit-scrollbar { display: none; }`
- Aplica a TODA la app (viewport incluido) — **PROHIBIDO** re-añadir `scrollbar-width`/`::-webkit-scrollbar` por elemento; el scroll sigue funcional (rueda, touch, drag)
- Si un contenedor necesita scroll: `overflow(-y/-x): auto` y ya está — sin reglas extra de scrollbar

## Colores

### Tema Principal

- Accent cyan: `#66c0f4` (var(--accent))
- On-accent: `var(--on-accent)`
- Text: `var(--text)`
- Muted: `var(--muted)`
- Border: `var(--border)`
- Gold: `var(--gold)` (para "mi edición")

### Tokens de texto sobre fondo oscuro (auditoría 2025-XX)

Versiones claras de acentos para texto/labels sobre fondos oscuros — usar SIEMPRE estas en lugar de hex claros hardcodeados:

- `--accent-text: #9fd0f7` — variante clara de accent
- `--mods-text: #e6d4ff` — variante clara de mods (morado)
- `--warning-text: #f4d03f` — variante clara de warning
- `--success-text: #8fe35e` — variante clara de success/positive
- `--wish-text: #ff8fa3` — variante clara de wish
- `--price: #a4d007` — color semántico de precios
- `--danger-text: #ff8585` — ya existía (errores/toasts)
- `--discord: #5865f2` — color de marca Discord (menú, badges)
- `--ink: #000` — negro puro para color-mix de overlays

### Capas (z-index) — escala `--layer-*`

- `--layer-sticky: 600` (header/controles sticky)
- `--layer-tooltip: 700`
- `--layer-dropdown: 900` (search-results, custom-select-menu, menu-panel, filter-panel)
- `--layer-toast: 1000`
- `--layer-modal: 10000`
- `--layer-boot: 99998` (splash `#nexus-boot` — bajo overlays de auth para que el login aparezca durante el fade)
- `--layer-top: 99999` (encima de todo: lightbox, toasts críticos)
- z-index crudos solo para stacking local dentro de componentes (1, 2, 5, 50)
- **PROHIBIDO literales** (`z-index:99999` suelto → token; bug real corregido)

### Ediciones (Libros)

- Botón toggle cerrado: morado `rgba(187,134,252,0.08)`, color `var(--mods-text)`
- Botón toggle activo: morado `rgba(187,134,252,0.14)`, box-shadow morado
- Box #m-editions-box: morado `rgba(187,134,252,0.06)`, border morado
- Elementos internos (.ed-row, .ed-title, etc.): azul/cyan (como antes)
- Botón .ed-mine: gold, float:right (justificado derecha), icono `.ed-star` (i-star, opacity .45 si inactivo)

## Tipografía

### Tamaños de Fuente

- Labels: 11px, font-weight 700, color var(--muted)
- Inputs: 13px, font-size 13px
- Botones circulares: iconos SVG 16px/14px
- Botones trailer: 12px, font-weight 800
- Modal titles: var(--modal-title-size)

### i18n

- Usar `t('key')` para textos traducibles
- Template string: `${t('key')}` en lugar de concatenación `' + t('key') + '`
- Claves i18n: ES y EN en objeto I18N_KEYS

## Espaciado

### Gaps Consistentes

- `.controls-row`: gap 6px
- `.action-bar`: gap 6px
- `.add-wrapper`: column-gap 6px
- `.search-wrapper`: column-gap 6px
- `.ed-custom`: gap 6px

### Padding Consistente

- `.modal-input`: padding 0 12px
- `.btn-trailer`: padding 9px 12px
- `.modal-content`: padding 20px
- `#m-editions-box`: padding 10px 12px

## Alineación

### Flexbox Centrado

- Botones circulares: `display:inline-flex`, `align-items:center`, `justify-content:center`
- Botones trailer: `display:flex`, `align-items:center`, `justify-content:center`, `gap:6px`
- Inputs: height fija + padding horizontal (padding vertical 0)

### Justificación

- Botón .ed-mine: `float:right` para alineación derecha
- Botones action-bar: orden flex (filtros → añadir → manual → menú)

## Transiciones

### Variables Globales

- `--t-fast`: transiciones rápidas
- `--t-base`: transiciones base
- `--t-micro`: transiciones muy rápidas
- `--ease-out`: curva de aceleración

### Uso Consistente

- Todos los elementos interactivos usan transiciones con variables globales
- Hover states: transition var(--t-fast) var(--ease-out)
- Active states: transition-duration var(--t-micro)

## Modales

### Estructura

- `.modal-content`: fondo #182332, border-radius 16px, max-height 90dvh, overflow-y auto
- `.modal-close`: position absolute, top 12px, right 12px, z-index 50
- `.modal-title`: padding-right 52px para espacio del botón cerrar
- Scrollbar: ya cubierto por regla global (no re-añadir por elemento)

### Custom-Selects en Modales

- Usar `nexusCustomSelectWrap` + `initCustomSelect`
- `nexusCSAccSync` togglea `cs-open` en `.modal-content` para liberar overflow
- CSS: `.modal-content.cs-open { overflow: visible }`
- z-index 200 en `.custom-select-menu` dentro de modales

## Responsive

### Media Queries

- Mobile (<600px): controles altura 36px, modal padding 14px, border-radius 16px 16px 0 0
- Desktop: controles altura 34px, modal padding 20px, border-radius 16px

## Accesibilidad

### Focus Visible

- Todos los elementos interactivos deben tener `:focus-visible` con outline/box-shadow
- `.btn-trailer:focus-visible`: outline none + box-shadow cyan
- `.modal-input:focus`: border-color accent + box-shadow cyan

### Reduced Motion

- Respetar `prefers-reduced-motion` para transiciones
- Usar `var(--t-micro)` para transiciones muy rápidas

## Chips, badges y filas de timeline

### Chips tipo pill (.cal-chip)

- Filtros seleccionables: `padding 6px 11px`, `border-radius 20px`, `font-size 11px`, `font-weight 700`
- Hover: borde `color-mix` accent; activo: `background: var(--accent)`, `color: var(--bg)`
- SIEMPRE con `data-act` + `data-args='["valor"]'` — nunca `onclick`

### Badges de fuente (.cal-badge-*)

- Colores de marca de providers como tokens semánticos de datos: `--set-magic`, `--set-pokemon`, `--set-pokemon-text`
- Patrón: `background: color-mix(in srgb, var(--set-x) N%, transparent)` + `border` + `color` del token

### Filas de timeline (.cal-row/.cal-list/.cal-month)

- `.cal-row`: fila item `border 1px var(--border)` + `background: color-mix(in srgb, var(--ink) 30%, transparent)`, `border-radius 10px`, thumb 40x40
- `.cal-month`: header de grupo `font-size 11px`, `letter-spacing .06em`, uppercase, `color: var(--muted)`
- `.cal-title`: ellipsis (`nowrap` + `overflow hidden` + `text-overflow`), `min-width:0` en `.cal-info`

### Secciones de formulario en perfil (.bk-*)

- Texto auxiliar `.bk-desc` (11px muted), fila de botones `.bk-btns` + `.bk-btn` (`flex:1; min-width:140px`)
- Resultados `.bk-res`/`.bk-res-danger`, errores `.bk-err`, avisos `.bk-warn` (danger-text), select `.bk-sel` (13px)
- HTML estático sin inline styles — todo va a clases

## Eventos — delegación única (norma)

PROHIBIDO `onclick=`/`onchange=`/`oninput=` inline. Todo va por `data-act`/`data-args` (click), `data-input`/`data-change`/`data-focus`/`data-keydown`. El dispatcher global en `document` es el único punto de entrada.

## Ejemplos de Uso

### Nuevo Botón Circular

```html
<button class="btn-circle" data-act="miAccion" title="Acción" data-i18n-title="key">
  <svg class="ico"><use href="#i-icono"/></svg>
</button>
```

### Nuevo Input en Modal

```html
<input type="text" class="modal-input" data-i18n-ph="key.placeholder" placeholder="Texto...">
```

### Nuevo Custom-Select en Modal

```html
<div id="select-container"></div>
<script>
nexusCustomSelectWrap(document.getElementById('select-container'), {
  options: [...],
  onChange: function(val) { ... }
});
</script>
```

### Nuevo Toggle Button

```html
<button id="btn-toggle" class="btn btn-trailer" data-act="toggleMiCosa">
  <svg class="ico ico-sm"><use href="#i-icono"/></svg> <span data-i18n="key.label">Texto</span>
</button>
```

```javascript
function toggleMiCosa() {
  var btn = document.getElementById('btn-toggle');
  var span = btn.querySelector('span');
  var svg = btn.querySelector('.ico use');
  // Manipular DOM sin innerHTML
  svg.setAttribute('href', '#i-otro');
  span.textContent = t('key.otro');
}
```

## Estructura de archivos (post-split 2026-12)

El frontend está dividido — código nuevo va al módulo correcto:

- `index.html` (~720 líneas) — solo markup: head, icon sprite SVG, modales
- `css/app.css` (~2k líneas) — TODO el CSS; tokens `:root` al inicio
- `js/core.js` (~1.8k) — env/proyectos, cliente Supabase, auth UI, `nexusBoot`, helpers de perfil/vínculos
- `js/app.js` (~4.4k) — lógica de app: categorías, grid, i18n dicts `STR`, modales, stats, calendario, backup, import, social 5D
- `js/boot.js` (~330) — beacon `client-errors`, resultado import, registro SW
- Orden de carga: `core.js` → `app.js` → `boot.js` con `defer` + preload en `<head>` — mantener la cadena si se añaden scripts

## Boot splash (#nexus-boot)

- Overlay a pantalla completa con logo `NexusLib` + pulso (`--layer-boot`)
- Cubre el arranque hasta que `nexusBoot` resuelve auth → fade-out revela login o app
- Evita flash del esqueleto de la app antes del overlay de login
- Red de seguridad: timeout ~3s restaura visibilidad si el fade no llega (`na-lang-fade`)

## Touch targets

- Interactivos <44px en `pointer:coarse` se elevan a ≥44px (bug real: `.cal-chip` 27px → fix)
- Chips/botones pequeños: verificar `@media (pointer:coarse)` antes de cerrar

## Notas

- Mantener consistencia con tema dark mode + cyan accents
- Usar variables CSS globales para colores, transiciones, z-index
- i18n: todas las claves deben existir en ES y EN
- Scrollbar: cubierto por regla global del proyecto
- Botones circulares: siempre display:inline-flex para centrar iconos
- Inputs: height fija + padding horizontal (padding vertical 0)
- Eventos: PROHIBIDO handlers inline (`onclick=` etc.) — siempre `data-act`/`data-args` + delegación
- HTML estático: sin inline `style=` — extraer a clases del sistema
