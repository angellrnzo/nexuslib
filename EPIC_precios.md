# Epic: Precio histórico / alertas de precio

Estado: PROPUESTO (pedido 2026-12-01).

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
