# Testeo de NexusLib — flujo robusto ODD

> Test exhaustivo de la PWA NexusLib en entorno standby, recorriendo TESTING.md bloque por bloque, reportando hallazgos y corrigiendo bugs encontrados.

## Specs

S1 — Auth y sesión: overlay landing, login, signup, magic link, recuperación, persistencia, cierre de sesión, acciones protegidas tras logout.
S2 — Biblioteca — CRUD por categoría: grid carga, buscar, agregar desde búsqueda externa, agregar item existente, editar, papelera, scroll infinito. Para Juegos, Películas/Series, Libros, Mangas, Coleccionables.
S3 — Tracking por persona: acordeón, estado, progreso, estrellas, deseado, 2+ personas, selector en estadísticas, sección remota solo lectura, item privado del vinculado.
S3.1 — Mods Tracker (Juegos): acordeón, buscadores web, formulario 3 columnas, responsive móvil, validación, guardar, lista por versión, borrar.
S4 — Modal de item — ficha y paneles: modal abre/cierra, ficha técnica, géneros chips, botones externos, tráiler, mods, updates, ediciones, reseñas, compartir, enviar, match, stats-bar.
S5 — Vínculos (social): badge, modal vínculos, enviar solicitud, recibir solicitud, editor matriz, dirección Yo→X y X→Yo, elementos compartidos, username único.
S6 — Estadísticas: card perfil, editar perfil, nota media, barras por persona, Balance y Retos, Próximos Estrenos, stats ES/EN.
S7 — i18n ES ⇄ EN: toggle, localStorage, overlay auth EN, modales EN, vínculos EN, stats EN, ficha EN, toasts EN, metadata lang=en, review traducciones.
S8 — Offline y PWA: offline banner, lecturas cacheadas, escrituras offline, conexión restablecida, SW actualiza, manifest instalable, health check.
S9 — Responsive y micro-interacciones: 360px, inputs ≥16px móvil, modales bottom-sheet, acordeones, atrás Android, reduced-motion, focus-trap, touch targets ≥44px.
S10 — Edge Functions y datos: catalog-search/add/refresh, collectibles-search, releases-calendar, backup import/export, bulk_import, steam/book-editions/health, RPCs, RLS.
S10.1 — Coleccionables: búsqueda multi-provider, alta por texto, ficha Scryfall/Discogs/VT/manual, descripción corta, manual 15 campos, ownership/condition/value, ficha EN.
S10.2 — Social 5D: toque llega al inbox, pestañas Actividad/Vínculos, dots no-leído, bottom-sheet móvil, aislamiento.
S10.3 — Calendario de lanzamientos: menú, items propios agrupados, chips categoría + TCG sets, click abre ficha, wishlist badge, cierre X/Esc/backdrop.
S10.4 — Backup de biblioteca: descargar JSON, preview, dry-run, replace doble confirmación, merge idempotente, archivo corrupto.
S11 — Regresión y bugs conocidos: nexusRun callbacks, suf tracking propio, privacidad opt-in, caché SW, consola limpia.

## Tasks

T1 — Smoke test y carga inicial (S1, S8) — route: inline — commit: none (verificación)
T2 — Auth y sesión (S1) — route: inline — commit: none
T3 — Biblioteca CRUD por categoría (S2) — route: inline — commit: none
T4 — Tracking por persona (S3) — route: inline — commit: none
T5 — Mods Tracker (S3.1) — route: inline — commit: none
T6 — Modal de item y paneles (S4) — route: inline — commit: none
T7 — Vínculos sociales (S5) — route: inline — commit: none
T8 — Estadísticas (S6) — route: inline — commit: none
T9 — i18n ES/EN (S7) — route: inline — commit: none
T10 — Offline y PWA (S8) — route: inline — commit: none
T11 — Responsive y micro-interacciones (S9) — route: inline — commit: none
T12 — Edge Functions y datos (S10) — route: inline — commit: none
T13 — Coleccionables detalle (S10.1) — route: inline — commit: none
T14 — Social 5D (S10.2) — route: inline — commit: none
T15 — Calendario de lanzamientos (S10.3) — route: inline — commit: none
T16 — Backup de biblioteca (S10.4) — route: inline — commit: none
T17 — Regresión y bugs conocidos (S11) — route: inline — commit: none
T18 — Corrección de bugs encontrados — route: inline — commit: por work unit si aplica
T19 — Actualizar HANDOFF.md y HANDOFF_DETALLE.md — route: inline — commit: docs

## Log

L1 — "hagamos un testeo de nexus lib analiza que hay" — usuario solicitó testeo completo de NexusLib.
L2 — Smoke test OK: servidor localhost:8960, modo standby, todos los archivos JS válidos, SW/CSS/manifest 200, página carga con controles visibles.
L3 — Features activadas para flujo robusto: gentle-ai, modern-web-guidance, cognitive-doc-design, comment-writer, issue-creation, work-unit-commits, judgment-day, rdd-defect-workflow.