# Funciones SQL — version canonica

Varias funciones se redefinen (`create or replace`) en multiples
migraciones. La version que manda en la BD es la de la migracion mas
reciente de la lista. **Toda migracion futura que toque una de estas
funciones debe copiar el cuerpo desde la version canonica indicada**,
no desde la migracion donde se creo.

| Funcion | Canonica | Notas |
| :--- | :--- | :--- |
| `get_items_merged(text)` | `25_catalog_extras.sql` | incluye `horas` (21) + `sec_vis` (22) + sufijos dedup (24) + `precioMin*`/`precioHist`/`ttb*` (25) |
| `bulk_import_library_items(uuid,jsonb)` | `22_audit_fixes.sql` | `is_private` opt-in; campos coleccionable de 17 |
| `request_library_link(text,link_type,text)` | `22_audit_fixes.sql` | excepcion en conflicto (no exito falso) |
| `respond_library_link(uuid,boolean)` | `22_audit_fixes.sql` | inversa nace `accepted` |
| `get_my_library_links()` | `05_phase5h_username.sql` | expone `link_label` (04) |
| `tg_tracking_completed_at()` + trigger | `23_completed_at.sql` | `completed_at` para retos |

## Regla para nuevas migraciones

- Si redefinen una funcion de la tabla: copiar el cuerpo canonico y
  añadir el cambio encima; actualizar esta tabla.
- `apply_schema.py --deltas` re-corre todo `FILES[2:]` en orden —
  cada archivo debe seguir siendo idempotente.
