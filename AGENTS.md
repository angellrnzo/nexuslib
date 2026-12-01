# NexusLib — reglas del proyecto

Suman a `NORMS.md` y `AGENTS.md` del workspace.

## Normas obligatorias

- **Import parser / `app.js`:** antes de tocar código relacionado con el
  importador (CSV/JSON, `bulk_import`, preview de importación) o con
  `js/app.js` en general, **ofrecer primero** la extracción pendiente del
  parser a `js/import.js` (~900 líneas autocontenidas). Si el usuario la
  aprueba, hacerla en la misma sesión; si la pospone, seguir sin bloquear.

## Roadmap

- **Apps nativas** (wrapper PWA → Android/iOS): producto sólido, sin apuro.
  Evaluar cuando el usuario lo pida — candidata natural: Capacitor o TWA.
