# NexusLib — Convenciones Visuales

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
- Estado cerrado: morado `rgba(187,134,252,0.08)`, color `#d9c2ff`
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
- Menú: hover effects, check icon en seleccionado, z-index 200 en modales
- Overflow: `.modal-content.cs-open` permite overflow visible cuando dropdown abierto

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
- `i-manual-add`: documento + plus (añadir manualmente)
- `i-plus`: signo más básico (input add-wrapper)
- `i-search`: lupa (input search-wrapper)
- `i-filter`: filtro (botón filtros)
- `i-menu`: hamburguesa (menú)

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

### Scrollbar Oculto (visual)

- `scrollbar-width: none` (Firefox)
- `::-webkit-scrollbar { display: none }` (Chrome/Safari)
- Aplicar a: `.modal-content`, `#m-editions-box`, otros contenedores con scroll
- Scroll funcional pero barra oculta visualmente

## Colores

### Tema Principal

- Accent cyan: `#66c0f4` (var(--accent))
- On-accent: `var(--on-accent)`
- Text: `var(--text)`
- Muted: `var(--muted)`
- Border: `var(--border)`
- Gold: `var(--gold)` (para "mi edición")

### Ediciones (Libros)

- Botón toggle cerrado: morado `rgba(187,134,252,0.08)`, color `#d9c2ff`
- Botón toggle activo: morado `rgba(187,134,252,0.14)`, box-shadow morado
- Box #m-editions-box: morado `rgba(187,134,252,0.06)`, border morado
- Elementos internos (.ed-row, .ed-title, etc.): azul/cyan (como antes)
- Botón .ed-mine: gold, float:right (justificado derecha)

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
- Scrollbar oculto: scrollbar-width none + ::-webkit-scrollbar display none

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

## Ejemplos de Uso

### Nuevo Botón Circular

```html
<button class="btn-circle" onclick="accion()" title="Acción">
  <svg class="ico"><use href="#i-icono"/></svg>
</button>
```

### Nuevo Input en Modal

```html
<input type="text" class="modal-input" placeholder="Texto...">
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
<button id="btn-toggle" class="btn btn-trailer" onclick="toggle()">
  <svg class="ico ico-sm"><use href="#i-icono"/></svg> <span>Texto</span>
</button>
```

```javascript
function toggle() {
  var btn = document.getElementById('btn-toggle');
  var span = btn.querySelector('span');
  var svg = btn.querySelector('.ico use');
  // Manipular DOM sin innerHTML
  svg.setAttribute('href', '#i-otro');
  span.textContent = t('key');
}
```

## Notas

- Mantener consistencia con tema dark mode + cyan accents
- Usar variables CSS globales para colores, transiciones, z-index
- i18n: todas las claves deben existir en ES y EN
- Scrollbar oculto: aplicar scrollbar-width:none + ::-webkit-scrollbar display:none
- Botones circulares: siempre display:inline-flex para centrar iconos
- Inputs: height fija + padding horizontal (padding vertical 0)
