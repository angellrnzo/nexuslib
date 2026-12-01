# Epic: Precio histórico / alertas de precio

Estado: **Fase 1 IMPLEMENTADA** (2026-12-01, commit `c885623`).

## Implementado

- `ITAD_API_KEY` en secrets prod+standby (IsThereAnyDeal, shop Steam=61)
- `providers.ts`: `itadLowForApp()` — lookup appid→UUID + historylow,
  enganchado en `obtenerMetadataSteam` solo si el juego está en tienda.
  Metadata nueva: `price_low`, `price_low_regular`, `price_low_cut`,
  `price_low_date`, `price_low_shop`, `itad_id`.
- `get_items_merged` emite `precioMin`, `precioMinFecha`, `precioMinShop`,
  `precioMinDto` (solo Juegos).
- Ficha: línea "mín. histórico: USD X (-N%) · tienda · fecha" bajo el
  precio actual. i18n ES/EN.
- Funciones redeployadas prod+standby: catalog-add, item-refresh,
  catalog-ttl-refresh, catalog-search, collectibles-search.

## Fase 2 — COMPLETA (EN PROD)

- Sparkline de precios (`/games/history/v2` → `price_history` → `precioHist` → SVG background).
- Alerta "bajó de precio" en notify-users (`pricedrop`, dedup migración 26, toggle `notifications.prices`).
- Nota: el dato llega al hacer refresh de metadata del item
  (item-refresh / re-búsqueda) — items ya catalogados sin `price_low`
  lo ganan en el próximo refresh.

## Contexto

- El provider Steam YA guarda `precio` actual en `media_items.metadata`
  (`providers.ts:699` — `price_overview.final_formatted` de la Store
  API oficial, sin key).
- "Precio histórico" = mínimo histórico, gráfica de precios, alerta
  de oferta. **Steam NO tiene API oficial de histórico** — hace falta
  un agregador.

## Opción recomendada: IsThereAnyDeal (ITAD)

- API gratuita con key propia: https://isthereanydeal.com/developer
- Endpoints útiles: `/games/{id}/prices` (histórico por tienda),
  `/games/lookup` (steam appid → ITAD id), vale deals.
- Flujo: lookup steam appid → obtener histórico → guardar
  `lowest_price` + `lowest_date` en metadata.

## Cambios necesarios

### 1. Provider (edge functions)

- Nuevo provider `itad` en `_shared/providers.ts` o enrichment
  post-fetch solo para items con `provider='steam'` (o appid conocido).
- Guardar en `media_items.metadata`: `price_history` (top N puntos o
  solo low), `lowest_price`, `lowest_date`.
- Secret `ITAD_API_KEY` en prod+standby.

### 2. UI ficha

- Sección "Precio" en ficha de Juegos: precio actual (ya existe),
  mínimo histórico + fecha, y opcionalmente sparkline SVG de los
  últimos N meses (sin librerías — polyline simple).

### 3. Opcional fase 2

- Alerta en notify-users: "tu wishlist bajó de precio" — requiere
  snapshot periódico de precios (cron que refresque metadata de
  wishlist Steam) + dedup en notification_log.

## Alternativas descartadas

- **SteamDB**: sin API pública estable, requiere scraping con cookies
  (frágil, ToS gris).
- **Steam Store API sola**: solo precio actual, sin histórico.

## Criterios de aceptación

- Ficha de un juego Steam muestra mínimo histórico con fecha.
- Sin key configurada, la app sigue igual (provider opcional).
- Coste: ITAD free tier ~5000 calls/día — suficiente para wishlist.

## Estado (2026-12-01, beta)

- **Fase 1 — mínimo histórico: EN PROD.** `itadLowForApp` en
  `_shared/providers.ts` (lookup appid→ITAD + historylow), metadata
  `price_low*`, RPC emite `precioMin*`, línea en ficha.
- **Fase 2a — historial: HECHO (standby).** `itadLowForApp` también
  guarda `price_history` ([[fecha, amount],...] últimos ~12 meses,
  shop Steam=61) en `metadata.price_history`; migración
  `25_catalog_extras.sql` hace que `get_items_merged` lo emita como
  `precioHist`.
- **Fase 2b — sparkline: HECHO.** `nexusPriceSpark` en `js/app.js`
  dibuja SVG polyline en `#m-price` bajo el precio (clase
  `.price-spark`, CSS en `app.css`). Solo si hay ≥2 puntos.
- **Fase 2c — alerta: HECHO (standby).** `notify-users` compara
  `metadata.price_amount` (precio actual Steam USD) vs
  `price_low_amount` en items wishlist de Juegos: alerta
  "en su mínimo histórico" si `cur <= low` y `cut >= 15%`
  (evita falsos positivos de juegos cuyo mínimo es su launch).
  Dedup `pricedrop|low:{mid}:{fecha}:{monto}` en notification_log.
  Toggle `nt-prices` ("Ofertas de precio") en el panel de
  notificaciones — pref `prices`, default ON.
- **Estado:** EN PROD (merge 37d22dd). Migración 26 (`pricedrop` en notification_log) aplicada en ambas BDs.
