# Epic: Horas jugadas (playtime del usuario)

Estado: **IMPLEMENTADO** (2026-12-01, commit `2015b06`, migración
`database/21_playtime.sql` aplicada en standby + prod).

## Lo implementado

- `user_media_tracking.playtime_hours numeric(7,1)` (nullable, >= 0)
- `get_items_merged` emite `horas<Sufijo>` solo para tracking propio y
  solo en categoría Juegos (no entra en la matriz de visibilidad)
- Ficha de juego: input "Horas jugadas" en el acordeón de persona
  (solo persona propia), guarda con 1 decimal, tope 9999h
- Estadísticas: stat-card "Horas Jugadas" con total + desglose por
  persona (visible cuando el filtro incluye Juegos)
- i18n ES/EN, icono `i-clock` nuevo en el sprite

## Fase 2 pendiente (no implementada)

- Promedio de horas por juego completado.
- Comparativa con `time_to_beat` de IGDB ("lo completaste en Xh vs
  estimado Yh") — IGDB_CLIENT_* ya configurados.
- Reto anual "100 horas en 2026" en la card de retos.

## Objetivo

Registrar cuántas horas ha jugado el usuario cada juego, y mostrarlo en
ficha + Estadísticas (total del año, promedio, top por horas).

## Decisiones tomadas

- **Dato del usuario, no estimado**: columna propia en tracking.
  `time_to_beat` de IGDB (playtime estimado) queda como mejora futura
  opcional — ya tenemos `IGDB_CLIENT_*` configurados, el campo existe.
- Solo categoría **Juegos** (las demás no tienen "horas" natural).

## Cambios necesarios

### 1. Base de datos

- `ALTER TABLE user_media_tracking ADD COLUMN playtime_hours numeric(7,1)`
  — migración `database/21_playtime.sql` (standby + prod).
- `get_items_merged` RPC: añadir `t.playtime_hours` al SELECT y al
  jsonb de salida — la RPC es gigante, tocar con cuidado (es la única
  vía por la que llega el dato a la app).

### 2. Guardado

- Reutilizar el path existente de progreso (`guardarProgreso` en
  core.js / `nexusApi`) — el input de horas convive con el de
  capítulos/páginas solo en Juegos.
- Validación: numérico >= 0, 1 decimal, tope razonable (~9999h).

### 3. UI

- Ficha de juego: input "Horas jugadas" junto al progreso (misma fila
  o sección `ficha-sec`). i18n ES/EN.
- Tarjeta/badge en grid opcional (evaluar: puede saturar — mejor solo
  en ficha + stats).
- Estadísticas: nueva stat-card "Horas jugadas" (total histórico +
  del año en curso si se puede derivar de completed_at proxy).

### 4. Extras opcionales (fase 2)

- Promedio de horas por juego completado.
- Comparativa con `time_to_beat` IGDB ("lo completaste en Xh vs estimado Yh").
- Incluir en retos anuales? ("100 horas en 2026" — ya existe la card).

## Criterios de aceptación

- Input guarda y persiste tras reload (verificar en BD).
- Funciona por persona (tracking es por profile_id — ya aislado).
- RLS intacta (misma tabla, misma policy).
- SW bump + commit beta → validar → merge main.

## Riesgos

- La RPC `get_items_merged` es crítica — un error rompe TODA la app.
  Probar exhaustivamente en standby antes de prod.
- Migración aditiva (columna nullable) = segura, sin backfill.
