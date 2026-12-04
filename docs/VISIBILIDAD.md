# Matriz de visibilidad por vínculo — borrador para ajustar

Estado: **aplicada** (migración `35_visibilidad_defaults.sql`, standby + prod).
Este documento es la fuente de verdad de los defaults que alimenta
`default_visibility()` (SQL) y la UI del editor de matriz en Vínculos.

## Capas del sistema (contexto)

- **Matriz por vínculo** (este documento): qué *campos* del tracking ven los
  vínculos, por categoría y dirección (yo → ellos / ellos → yo).
- **Privacidad por item** (ficha del item): toggle `is_private` (veto total,
  en pareja oculta la tarjeta completa) y `shared_with` (selección explícita
  por persona para vínculos no-pareja).

## Campos de la matriz

| Campo (JSON) | Etiqueta UI | Aplica a |
| :--- | :--- | :--- |
| `status` | Estado (No jugado / En proceso / Completado) | Todas |
| `rating` | Valoración (estrellas) | Todas |
| `wishlist` | Deseados | Todas |
| `progress` | Progreso (texto/capítulos) | Todas |
| `notes` | Notas personales | Todas |
| `edition` | Edición/plataforma | Todas |
| `mods` | Mods / configuraciones | Todas (en la práctica solo Juegos usa mods) |
| `horas` | Horas jugadas | Solo Juegos — hoy **nunca se comparte** (ver nota) |

Categorías: `Juegos`, `Peliculas_Series`, `Libros`, `Mangas`, `Coleccionables`.

## Defaults propuestos — Vínculo: Pareja

| Campo | Juegos | Películas/Series | Libros | Mangas | Coleccionables |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Estado | sí | sí | sí | sí | sí |
| Valoración | sí | sí | sí | sí | sí |
| Deseados | sí | sí | sí | sí | sí |
| Progreso | sí | sí | sí | sí | sí |
| Notas | sí | sí | sí | sí | sí |
| Edición | sí | sí | sí | sí | sí |
| Mods | sí | sí | sí | sí | sí |
| Horas | no | — | — | — | — |

> Pareja = catálogo compartido por diseño → todo visible por defecto.
> Solo `is_private` (por item) o destildar explícito lo apaga.

## Defaults propuestos — Vínculo: Amigo

| Campo | Juegos | Películas/Series | Libros | Mangas | Coleccionables |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Estado | sí | sí | sí | sí | sí |
| Valoración | sí | sí | sí | sí | sí |
| Deseados | sí | sí | sí | sí | sí |
| Progreso | no | no | no | no | no |
| Notas | no | no | no | no | no |
| Edición | no | no | no | no | no |
| Mods | no | no | no | no | no |
| Horas | no | — | — | — | — |

## Defaults propuestos — Vínculo: Familia

| Campo | Juegos | Películas/Series | Libros | Mangas | Coleccionables |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Estado | sí | sí | sí | sí | sí |
| Valoración | sí | sí | sí | sí | sí |
| Deseados | no | no | no | no | no |
| Progreso | no | no | no | no | no |
| Notas | no | no | no | no | no |
| Edición | no | no | no | no | no |
| Mods | no | no | no | no | no |
| Horas | no | — | — | — | — |

## Defaults propuestos — Vínculo: Custom

| Campo | Juegos | Películas/Series | Libros | Mangas | Coleccionables |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Estado | no | no | no | no | no |
| Valoración | no | no | no | no | no |
| Deseados | no | no | no | no | no |
| Progreso | no | no | no | no | no |
| Notas | no | no | no | no | no |
| Edición | no | no | no | no | no |
| Mods | no | no | no | no | no |
| Horas | no | — | — | — | — |

> Custom = máximo control: nada compartido hasta que el owner lo active
> en la matriz. Alternativa: copiar los defaults de "amigo" — decidir.

## Dirección

La matriz se guarda por dirección en `library_links.visibility`:

- **Yo → ellos** (`out`): lo que YO expongo de MI tracking.
- **Ellos → yo** (`in`): lo que ELLOS exponen — solo lectura en la UI
  (el owner de esa fila decide; el UPDATE exige ser miembro de su
  biblioteca).

Propuesta: mismos defaults en ambas direcciones (simétrico por tipo de
vínculo). Si quieres direcciones asimétricas, indicarlo.

## Implementación UI (2026-12)

- **"Compartir por tipo"** (modal Vínculos): sección apilada con los 4 tipos;
  cada uno es un dropdown — **estado base: los 4 cerrados** al abrir el
  modal; el contenido de cada uno es independiente. Cada bloque despliega
  la matriz completa
  (categorías × 7 campos) editable.
  Se guarda en `profiles.preferences.visDefaults[link_type]` y se aplica como
  plantilla al crear vínculos (`request_library_link` + accept vía
  `respond_library_link`, override post-RPC en el front).
- **Matriz por persona** (⚙ en Vinculados): mismo componente de matriz
  completa; edita `library_links.visibility` de esa relación concreta.
  Dirección "ellos → yo" se muestra en solo lectura.
- Fallback JS en `nexusVisTypeFallback()` espeja `default_visibility()` —
  mantener ambos sincronizados si cambia la matriz.

## Reglas duras que NO dependen de la matriz

- `is_private` en el item = veto de datos siempre; en pareja además oculta
  la **tarjeta solo a quien no tiene tracking propio** (mig 36): si la
  pareja lo registró ella misma, la ve aunque el otro lo haya privado.
- `shared_with` por item = para vínculos no-pareja, selección explícita de
  personas (vacío = no ven nada de ese item).
- `horas` (playtime) hoy no se comparte con nadie — campo solo-propio.
  Si quieres compartirlo con pareja, hay que cambiar `get_items_merged`
  (línea de `horas{suf}`) además de la matriz.
