# Diseño web — NexusLib

Sistema de diseño de la app (PWA oscura, vanilla HTML/CSS/JS). Este documento
es la fuente de verdad visual: cualquier cambio de UI debe respetarlo. La
sección 9 recoge el criterio **generalizable** a otros proyectos.

Última actualización: 2026-12 (stats split + retos + sistema de botones `--pc`).

---

## 1. Principios

1. **Dark-first.** Todo fondo es de la familia oscura (`--bg` → `--panel-deep`).
   Nunca bloques claros de contenido.
2. **Superficie tintada, no bloque sólido.** El estado "seleccionado/activo" de
   un botón NO es un fondo claro lleno: es un fondo oscuro tintado con el color
   de la entidad + borde del mismo color + glow sutil. Los textos quedan
   `--bright`/`--text` y los SVG conservan su color propio. Regla nacida de un
   bug real: el activo en celeste sólido forzaba iconos a casi-negro y "escondía"
   textos y SVGs de persona.
3. **El color tiene significado.** Cada entidad (persona, categoría) tiene su
   color vía `--pc` (custom property inline). Los estados se tiñen con ESE color,
   no siempre con `--accent`.
4. **Las formas no cambian entre estados.** Inactivo/hover/activo solo varían
   color, borde y sombra — nunca tamaño, radio ni posición (salvo micro
   `translateY(-1px)` en activos de barra).
5. **Aire interno, no externo.** Los elementos dentro de una tarjeta respiran
   (`gap`/`padding` generosos); los contenedores externos van compactos y con
   separación uniforme (10px entre secciones de Perfil).
6. **Un esqueleto, muchas particularidades.** Las tarjetas de métricas de
   Estadísticas comparten el mismo detalle: `[filas por persona]` →
   `[marco de gráfica .sd-chart]` → `[pie .sd-foot con leyenda horizontal]`.

---

## 2. Tokens (`css/app.css` → `:root`)

### Color

| Token | Valor | Uso |
| :--- | :--- | :--- |
| `--bg` | `#0b0e14` | Fondo de app |
| `--ink` | `#000000` | Superficies más profundas / sombras |
| `--panel` | `#1b2838` | Paneles base |
| `--panel-deep` | `#101824` | Fondos de tarjetas, tintes de activo |
| `--accent` | `#66c0f4` | Acento principal (celeste) |
| `--accent-text` | `#9fd0f7` | Texto accent sobre oscuro |
| `--mods` / `--mods-text` | `#bb86fc` / `#e6d4ff` | Acento secundario (morado) |
| `--muted` | `#a0aec0` | Texto secundario / inactivo |
| `--bright` | `#ffffff` | Texto principal sobre oscuro |
| `--text` | `#c7d5e0` | Texto cuerpo |
| `--on-accent` | `#0b0e14` | Texto sobre fondos accent CLAROS (CTAs) |
| `--gold` | `#ffd700` | Logros, ratings, pico de gráficas |
| `--success` / `--success-text` | `#5ba32b` / `#8fe35e` | Éxito |
| `--danger` / `--danger-text` | `#c93b3b` / `#ff8585` | Error/peligro |
| `--warning` / `--warning-text` | `#d6a918` / `#f4d03f` | Avisos |
| `--wish` / `--wish-text` | `#ff4d6d` / `#ff8fa3` | Deseados |
| `--links` | `#7ee0a3` | Vínculos / positivo suave |
| `--price` | `#a4d007` | Precios |
| `--discord` | `#5865f2` | Marca Discord |
| `--angel-color` | `#f59e0b` | Persona Angel (ámbar) |
| `--talmai-color` | `#f472b6` | Persona Talmai (rosa) |

### Movimiento

| Token | Valor |
| :--- | :--- |
| `--t-micro` / `--t-fast` / `--t-base` / `--t-slow` | 100 / 150 / 220 / 320 ms |
| `--t-pop` | 260 ms |
| `--ease-out` | `cubic-bezier(0.22, 1, 0.36, 1)` |
| `--ease-inout` | `cubic-bezier(0.4, 0, 0.2, 1)` |
| `--ease-spring` | `cubic-bezier(0.34, 1.56, 0.64, 1)` |

### Radios y sombras

| Token | Valor |
| :--- | :--- |
| `--radius-sm/base/lg/pill` | 8 / 12 / 16 px / 9999px |
| `--shadow-sm/base/popover/glow` | `0 2px 8px` / `0 6px 20px` / `0 16px 48px` / glow accent |

### Capas (z-index)

`--layer-tooltip:700` · `--layer-sticky:600` · `--layer-dropdown:900` ·
`--layer-fab:950` · `--layer-toast:1000` · `--layer-modal:10000` ·
`--layer-boot:99998` · `--layer-top:99999`

---

## 3. Tipografía e iconos

- `font-family: inherit` en controles; pesos 600-800 para labels/botones,
  10-13px en UI compacta. Números con `font-variant-numeric: tabular-nums`.
- Iconos: **SVG sprite** `<svg class="ico ico-sm"><use href="#i-..."/></svg>`,
  `stroke/fill: currentColor` → heredan el color del texto/botón.
- Icono de persona: glyph plano con color de vínculo (`nexusProfIcon` /
  `nexusPersonaDot`) — **sin círculo contenedor**, global en toda la app.
- Todo texto visible pasa por `t()`/`tf()` de `js/i18n.js` — ES y EN siempre
  a la par (verificar paridad de claves al añadir).

---

## 4. Color por entidad (`--pc`)

Patrón: el botón/elemento expone `style="--pc:<color>"` y el CSS del estado
activo usa `var(--pc, var(--accent))`. Fallback accent si no hay entidad.

- **Personas**: color del vínculo (`p.color`, inline desde
  `nexusRenderStatsProfButtons`). Default `#7ee0a3` si no hay color.
- **Categorías** (paleta fija, igual en toda la app):

| Categoría | Color |
| :--- | :--- |
| Juegos | `#66c0f4` |
| Cine/Series (`Peliculas_Series`) | `#a78bfa` |
| Libros | `#34d399` |
| Mangas | `#fb7185` |
| Coleccionables | `#ffd700` |

---

## 5. Patrones de componentes

### 5.1 Botones selector (barras de categorías/personas)

Aplica a `.tab-btn`, `.stats-prof-btn`, `.stats-cat-btn`:

```css
/* base */
border: 1px solid transparent; border-radius: <forma propia>;
background: transparent; color: var(--muted);
/* hover */
background: color-mix(in srgb, var(--accent) 8%, transparent); color: var(--bright);
/* activo — superficie tintada */
background: color-mix(in srgb, var(--pc, var(--accent)) 16%, var(--panel-deep));
color: var(--bright);
border-color: color-mix(in srgb, var(--pc, var(--accent)) 60%, transparent);
box-shadow: 0 0 14px color-mix(in srgb, var(--pc, var(--accent)) 25%, transparent),
            inset 0 1px 0 color-mix(in srgb, var(--bright) 6%, transparent);
transform: translateY(-1px);
```

- El icono SVG **nunca** se fuerza a un color único en activo: conserva el
  suyo (`currentColor` del span o inline de persona).
- En móvil las barras pueden colapsar a solo-iconos (`font-size:0`) — el
  contraste del icono es crítico: por eso el activo es oscuro+tintado y no
  claro.

### 5.2 Botones de acción (`.btn-circle`, `.btn-add-cta`, `.btn-clear-search`)

- `.btn-circle` inactivo: fondo `ink 45%`, borde `bright 10%`, color texto.
- `.btn-circle.active`: misma superficie tintada accent (16% sobre
  `panel-deep`) + borde accent + `color: var(--accent-text)`.
- `.btn-circle.has-filters`: borde/punto accent (indicador de filtros activos;
  el punto vuelve a `--accent` también en activo).
- `.btn-add-cta.has-text`: CTA primario — aquí SÍ fondo accent sólido +
  `--on-accent` (es acción principal, no selector).
- `.btn-clear-search:hover`: tinte `--danger` (la X limpia = destructivo suave).

### 5.3 Botones de formulario (`.pf-btn-*`)

- `.pf-btn-save`: gradiente `accent → mods` + `--on-accent` (CTA de guardar).
- `.pf-btn-danger`: `danger 14%` + `--danger-text` + borde `danger 35%`;
  hover `danger 24%` + borde `--danger`.
- `.pf-btn-ghost`: `bright 4%` + `--muted`; hover `bright 8%` + `--bright`.

### 5.4 Tarjetas y superficies

- Fondo tarjeta: `linear-gradient(180deg, panel 95%, panel-deep 95%)` o
  tintes `ink 35-45%` para sub-superficies (`.br-person` = `ink 35%`,
  `.ch-editbox` = `ink 35%` + borde accent 22%).
- Marcos de gráfica: `.sd-chart` — fondo `ink`-tintado oscuro, borde sutil,
  radio 10-12px. Toda gráfica va dentro.
- Barras de progreso: track `ink 45%` + fill con color de entidad; alturas
  5-7px, `border-radius` completo.

### 5.5 Esqueleto de detalle de Estadísticas

```
[filas por persona: dot + nombre + valor + % + barra de color]
[div.sd-chart — marco de la gráfica]
[div.sd-foot — leyenda horizontal + resumen a la derecha]
```

Aplica a: Esta semana, Horas Jugadas, Completados, En proceso, Deseados,
Nota media, Balance y Retos, Biblioteca Total. Las tarjetas sin gráfica por
persona usan el mismo `.sd-chart` para su desglose.

### 5.6 Retos anuales (`#ch-card`)

- Tarjeta `.yo-card.ch-card` con barras de progreso por categoría
  (`.ch-prog`/`.ch-rbar`, `nexusChallengeProgRow`) + botón ⚙ en el
  encabezado que despliega el editor **dentro de la misma tarjeta**
  (`#ch-edit`, colapsado por defecto).
- Editor enmarcado `.ch-editbox`: cabecera "Metas para {año}", filas
  `.ch-editrow` (icono+categoría | input 84px | hint "llevas N" 84px),
  botones Guardar/Restablecer (`nexusChallengesSave`).
- Inputs: `#ch-edit .ch-input` fija 84×34px — **necesario** porque `.na-in`
  del login se inyecta después y pisa `width:100%/height:48px`.
- Año automático (`chYear()` = año actual); metas por año en
  `preferences.challenges[año]`.

### 5.7 Inputs y formularios

- Altura unificada 34-38px según contexto; `border-radius` 10-14px.
- Focus: `border-color: var(--accent)` + ring `0 0 0 3px accent 16%`.
- `.na-in` (login) es global — cualquier input nuevo que la use hereda
  `width:100%;height:48px`; neutralizar con regla de mayor especificidad
  si rompe un layout.

---

## 6. Responsive y breakpoints

| Ancho | Comportamiento |
| :--- | :--- |
| `≥960px` | Estadísticas en **split**: lista de tarjetas izquierda + panel detalle sticky derecha (`stats-detail-panel`). Breakpoint JS = `matchMedia('(min-width: 960px)')` y CSS `@media (min-width:960px)` — deben coincidir. |
| `≤768px` | Modales como bottom-sheet (`align-items:flex-end`, radio superior), `.modal-close` oculto, tabbar de personas apilada. |
| `≤640px` | `.br-cols` una columna; grids a 1 col. |
| `≤600/560/480px` | Ajustes de padding/tamaños menores. |
| `pointer: coarse` | Touch targets ≥44px, hover desactivado donde aplica. |
| `prefers-reduced-motion` | Kill-switch global: animaciones off. |

**Bottom-sheet (≤768px) — norma global:**

- Toda hoja inferior comparte: overlay `align-items:flex-end` sin padding,
  `border-radius:16px 16px 0 0`, entrada `translateY(48px)→0` con
  `--ease-drawer`, `padding-bottom` con `safe-area`, X/`.modal-close`
  ocultos.
- **Handle de arrastre único** — la regla `.modal-content::before,
  .menu-panel::before, .touch-inbox-card::before` en `app.css`
  (36×4px, `border-radius:2px`, `bright 28%`, `margin:0 auto 8px`,
  sticky top). Un sheet nuevo se suma a esa lista; prohibido duplicar
  el estilo por componente.
- **Cierre por gesto** — pull-down >90px (touchstart/move/end, solo si el
  contenido está scrolleado arriba) + tap en backdrop + Escape/popstate.
  Patrón en `app.js` (`.modal-content`, `menu-panel`) y `core.js`
  (`touch-inbox-card`).

**Regla crítica de scroll:** `html/body` usan `overflow-x: clip` — NUNCA
`hidden` (crea scroll container y mata `position: sticky`).

**Scrollbars:** ocultos globalmente (`scrollbar-width:none` +
`::-webkit-scrollbar{display:none}`). PROHIBIDO re-añadir por elemento.

---

## 7. Motion

- Solo `transform`/`opacity` (compositor, 60fps). Prohibido animar
  `width/height/top/left` en caliente.
- Duraciones solo vía tokens `--t-*`; easing vía `--ease-*`.
- Interacciones: `:active { transform: scale(0.94-0.97) }` con
  `--t-micro`.
- Gráficas de stats: área con degradado + gridlines punteadas + pico en
  `--gold`; entrada escalonada sutil en barras (`animation-delay` por índice).

---

## 8. Normas duras del proyecto (web)

1. **i18n ES/EN obligatorio** — toda cadena visible por `t()`/`tf()`; añadir
   la clave en ambos idiomas en el mismo commit.
2. **Bump `service-worker.js` `CACHE_NAME`** en cada cambio de assets
   (`nexuslib-cache-vNNN`) — la PWA sirve network-first pero el precache lo
   exige.
3. **`color-mix(in srgb, var(--token) N%, transparent)`** en vez de `rgba()`
   hardcodeado; tokens antes que literales.
4. **Sin handlers inline** — `data-act`/`data-input`/`data-keydown` +
   dispatcher único.
5. **Escapar todo dato de usuario** en innerHTML (`vinculosEsc`/`escaparHTML`).
6. **Iconos SVG del sprite**, no emojis ni imágenes sueltas.
7. **Un icono = un significado** — reutilizar `i-*` antes de crear símbolos.
8. Al tocar `index.html`/`css`/`js` verificar `node --check` en los JS
   tocados y balance de llaves en CSS.

---

## 9. Criterio general (replicable a otros proyectos)

Versión corta del sistema, aplicable a cualquier web/PWA oscura:

1. **Tokens primero**: definir `bg/ink/panel/panel-deep`, `accent`,
   `accent-text`, `on-accent`, `muted/bright/text`, semánticos
   (success/danger/warning), y una rampa `t-*`/`ease-*`. Nunca hardcodear.
2. **Activo = tinte, no sólido**: `bg = color-mix(entidad 16%, panel-deep)`,
   `border = entidad 60%`, `text = bright`, `iconos conservan su color`.
   Reserva el fondo accent sólido SOLO para CTAs primarios.
3. **Entidad = `--pc`**: cada persona/categoría/tenant expone su color como
   custom property inline; los componentes la consumen con fallback.
4. **Un esqueleto por familia**: definir el patrón de detalle (filas → marco
   → pie) y reutilizarlo en todas las tarjetas del mismo dominio.
5. **Fondos en dos niveles**: superficie `ink 35-45%` para sub-bloques,
   `panel-deep` para la tarjeta, `panel` para la app — jerarquía por
   oscuridad, no por bordes llamativos.
6. **Responsive por contenido**: split desktop con panel sticky, acordeón
   móvil; breakpoints únicos documentados y compartidos JS↔CSS.
7. **Motion en transform/opacity**, duraciones tokenizadas,
   `prefers-reduced-motion` respetado.
8. **i18n + tokens + SW bump** como checklist de cada cambio visual.
