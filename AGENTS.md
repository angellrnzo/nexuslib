# NexusLib — reglas del proyecto

Suman a `NORMS.md` y `AGENTS.md` del workspace.

## Normas obligatorias

- **Import parser / `app.js`:** antes de tocar código relacionado con el
  importador (CSV/JSON, `bulk_import`, preview de importación) o con
  `js/app.js` en general, **ofrecer primero** la extracción pendiente del
  parser a `js/import.js` (~900 líneas autocontenidas). Si el usuario la
  aprueba, hacerla en la misma sesión; si la pospone, seguir sin bloquear.

## Diseño web (obligatorio leer antes de tocar UI)

- **`docs/DISENO.md`** — sistema de diseño completo: tokens, patrones de
  componentes, breakpoints, motion y el criterio generalizable. Todo cambio
  visual debe respetarlo; si una decisión se desvía, documentarla ahí.
- **`docs/PRUEBAS.md`** — checklist de verificación pre-deploy (estático,
  DB, live, manual). Correrlo antes de cada merge a `main`.
- Reglas duras del sistema (resumen de DISENO.md §8): i18n ES/EN siempre a la
  par · bump `CACHE_NAME` del SW en cada cambio de assets · `color-mix` con
  tokens (no `rgba()` hardcodeado) · activo = superficie tintada `--pc`
  (nunca bloque claro que oculte textos/iconos) · sin handlers inline ·
  escapar datos de usuario en innerHTML · scrollbar global oculto
  (prohibido re-añadir por elemento) · `overflow-x: clip` (no `hidden`) en
  html/body para no romper `position: sticky`.
- La documentación de diseño se actualiza **solo cuando el usuario lo pida**;
  las normas de este archivo y de DISENO.md aplican siempre.

## No-regresión (antes de tocar lo que ya funciona)

Regla del usuario (2026-12): **no modificar funcionalidad que ya funciona
sin motivo explícito**. Antes de editar código existente:

1. **Entender el comportamiento actual primero** — leer la función completa
   y sus callers; si el flujo no está claro, trazarlo antes de tocar nada.
2. **Cambio mínimo y localizado** — nada de refactors oportunistas ni
   "de paso" dentro del mismo diff. Si el código funciona pero es feo,
   se anota como deuda y se propone aparte.
3. **Verificar el flujo concreto tocado** — no basta con que compile:
   probar el camino exacto que se modificó (en standby si toca DB/UI).
   Checklist completo en `docs/PRUEBAS.md`; E2E amplio en `TESTING.md`.
4. **Documentar la desviación** — si la decisión se aparta de
   `docs/DISENO.md` o de una norma, explicarla en el commit y, si es
   permanente, en el doc correspondiente.

## Roadmap

- **Apps nativas** (wrapper PWA → Android/iOS): producto sólido, sin apuro.
  Evaluar cuando el usuario lo pida — candidata natural: Capacitor o TWA.
