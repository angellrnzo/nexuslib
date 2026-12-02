# Pruebas — NexusLib

Checklist de verificación usado en la auditoría pre-deploy (2026-12, main
`ba4a341`). Repetible en cada release. Marcar cada punto antes de mergear
a `main`.

---

## 1. Estático (local, sin red)

```bash
cd master_nexuslib/NexusLib
# Sintaxis de todos los JS
for f in js/*.js; do node --check "$f"; done
# Llaves CSS balanceadas + variables definidas (script rápido en node)
# Paridad i18n ES/EN + claves t() usadas vs definidas (ver comandos en git log)
```

- [ ] `node --check` OK en los 8 `js/*.js`
- [ ] Llaves de `css/app.css` balanceadas
- [ ] Variables `var(--x)` usadas sin definir → solo las inline por JS
  (`--pc`, `--pa`, `--cc`, `--stats-exit-top`) — `--radius-md` tiene fallback
- [ ] i18n: 0 claves solo-ES / solo-EN; 0 claves `t()` usadas sin definir
- [ ] SW: `CACHE_NAME` bump + todos los assets del precache existen en disco
- [ ] IDs estáticos de `index.html` presentes; los "faltantes" de
  `getElementById` son creados dinámicamente (verificar antes de reportar)

## 2. Funcional DB (prod, con JWT simulado por pooler)

```python
# _local/supabase_credentials.env -> SUPABASE_DB_PASSWORD
# host aws-0-us-east-2.pooler.supabase.com, user postgres.<PROJECT_REF>
# truco: set request.jwt.claims = '{"sub":"<uid>"}' antes de llamar
#   get_items_merged / get_activity_feed / RPCs con auth.uid()
```

- [ ] `get_items_merged('<cat>)` devuelve items para cada usuario
- [ ] `get_activity_feed(30)` devuelve `{suf,day,upd,done}` correctos por persona
- [ ] Privacidad: items `is_private` de A no exponen datos de A a B
- [ ] Visibilidad por vínculo: la actividad de vinculados respeta la matriz
  `library_links.visibility` y `owner_library_id`
- [ ] `completed_at`/`done` acotado a la ventana `p_days`

## 3. Live (GitHub Pages)

```bash
B=https://angellrnzo.github.io/nexuslib
curl -s -o /dev/null -w "%{http_code}" $B/            # 200
curl -s $B/service-worker.js | grep CACHE_NAME        # versión nueva
curl -s $B/css/app.css | grep -c "var(--pc"           # CSS nuevo servido
curl -s -X POST $SUPABASE_URL/rest/v1/rpc/get_activity_feed \
  -H "apikey: $ANON" -d '{"p_days":30}'                # {"message":"not authenticated"} = existe y auth-gate OK
```

- [ ] Todos los assets del precache → HTTP 200
- [ ] SW servido con la versión del commit
- [ ] RPCs responden (aunque sea con error de auth — prueba que existen)

## 4. Manual (navegador del usuario)

- [ ] Login → grid de items por categoría
- [ ] Mi perfil → Estadísticas: split desktop (≥960px) / acordeón móvil
- [ ] Tarjetas stats abren/cierran, panel sticky, restauran estado
- [ ] Retos anuales abre/cierra, editor con inputs alineados, guardar persiste
- [ ] Gráficas de actividad (necesita `?env=standby` en localhost hasta que el
  usuario tenga datos; en prod ya funciona con datos reales)
- [ ] Botones seleccionados: tinte por entidad, iconos legibles
- [ ] Cambiar idioma ES/EN sin claves crudas visibles
- [ ] Recarga forzada (Ctrl+Shift+R) trae la versión nueva del SW

## 5. Post-deploy DB

- [ ] Migraciones nuevas aplicadas a **prod y standby** (verificar
  `pg_proc`/tablas, no solo el archivo)
- [ ] Edge Functions redeployadas si cambiaron (`supabase functions deploy`)
- [ ] Cron jobs activos (`select * from cron.job`)
