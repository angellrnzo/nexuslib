# NexusLib — Runbook de respaldo y restauracion

Como reconstruir la base de datos completa desde cero o desde un respaldo.

> `_local/` = la carpeta hermana del repo (`../_local` desde `database/`,
> en la practica `master_nexuslib/_local/`). Nunca commitear.

## Capas de respaldo

| Capa | Que | Frecuencia | Donde |
|---|---|---|---|
| GitHub Action | `pg_dump` schema `public` (custom format) | Semanal (lunes 5AM UTC) + manual | Artifacts del repo (90 dias) |
| Standby Supabase | Espejo vivo automatico | Semanal (mismo workflow) | `uxixiwrvobkulkjkicjm` (us-west-2) — **REPLICA 100% FUNCIONAL**: schema + datos (mirror vivo via `mirror_to_standby.py`) + auth users **con mismos ids y passwords de prod** (migrado 2026-11-29, ver paso 4) + Edge Functions + secrets + auth URLs + SMTP/templates espejo. Workflow verificado E2E 2026-11-26 (run 45730023321 todo verde). Front: `?env=standby` en localhost |
| Local cifrado | JSON.gz + Fernet de todas las tablas | Manual (`backup_local.py`) | `_local/backups/` (NO commitear) |

## Secrets de GitHub Actions (Settings -> Secrets and variables -> Actions)

- `SUPABASE_DB_URL` — `postgres://postgres.<ref>:<pass>@aws-0-us-east-2.pooler.supabase.com:5432/postgres`
- `SUPABASE_DB_PASSWORD` — password del proyecto principal
- `SUPABASE_STANDBY_DB_URL` + `SUPABASE_STANDBY_DB_PASSWORD` — `postgres://postgres.uxixiwrvobkulkjkicjm:<pass>@aws-0-us-west-2.pooler.supabase.com:5432/postgres` (misma pass que el principal)
- Variable `SUPABASE_STANDBY_ENABLED` = `true` para activar el restore al standby

## Restauracion completa (desastre total)

1. **Proyecto nuevo** en Supabase (mismo org, region `us-east-2`, PG17, plan free).
2. **Schema** — automatizado o manual:

   ```bash
   python database/apply_schema.py --project-ref <ref>
   ```

   Aplica en orden `00` a `15` + `17` + `18` + `20` a `39` por pooler (`00`/`01` = bootstrap, no re-correr en sync — usar `--deltas` que aplica `02`+; `06` = optimizacion de `get_items_merged`, reemplaza la funcion de `05`; `08` = `handle_new_user` guarda `profiles.locale`; `09` = cron TTL — tolerante, se auto-omite sin secretos vault; `11`-`15` = bulk import, coleccionables, touches 5D, ficha tecnica, releases+backup; `17` = bulk_import con campos coleccionable; `18` = `notification_log`; `20` = push_subscriptions; `21` = playtime_hours + `get_items_merged` con `horas`; `22` = fixes auditoria: vinculos bidireccionales, is_private en bulk import, `sec_vis` estricto; `23` = `completed_at` + trigger para retos anuales; `24` = dedup de sufijos de persona; `25` = `get_items_merged` con `precioMin*`/`precioHist`/`ttb*`; `26` = `notification_log.kind` admite `pricedrop`; `27` = `get_activity_feed` RPC para graficas de actividad en Estadisticas; `28` = `notaZona`/`viendo` en `get_items_merged`; `29` = `item_couple_fields` (fuente privada de pareja); `30` = `private_couple_access` allowlist Angel+Talmai; `31` = defaults de visibilidad pareja a todo-true en `get_items_merged`/`get_activity_feed`/`default_visibility`; `32` = fixes auditoria-2: allowlist del caller en `is_couple_field_allowed`, fuera policy INSERT directa de `item_touches`, ownership en `set_media_total_chapters`, `send_item_touch` (library_items del destinatario + nota en SU fila + `watching_now` no privado), claim atomico en `respond_item_share`, retry de username en `handle_new_user`, rol owner/editor en `bulk_import`, drop de vistas muertas `v_*_matches`, `cached_releases.announced_at` para dedup de discord-announce, clave `mods` en defaults pareja). `33` = indices de auditoria; `34` = visibilidad pareja por item (`is_private`/`shared_with`/`visible`); `35` = defaults de visibilidad por tipo de vinculo; `36` = `is_private` en pareja oculta la tarjeta solo a quien no registro el item; `37` = `bulk_import` con `is_private` default `false`; `38` = `presente{suf}` exige tracking compartido en vinculos no-pareja (el atajo `t is null` queda solo para pareja); `39` = `bulk_import` con casts robustos (rating/value vacios o con coma decimal -> NULL, `is_private` mapa explicito, `status` acepta etiquetas ES/EN) + revoke public/anon; `40` = `send_item_touch` ya no escribe `shared_note` en la fila propia cuando el destinatario no tiene el item (la nota solo vive en SU `library_items`; antes el fallback me hacia ver mi propia nota como "compartida").
   `16_discord_announce_cron.sql` y `19_notify_users_cron.sql` NO van en apply_schema ni en FILES — son **solo prod** (standby duplicaria anuncios al mismo canal de Discord y notificaciones a los mismos webhooks); ver headers de cada archivo.
   Manual (SQL Editor): mismo orden — `database/legacy/` (phase5b/5f/5g)
   queda subsumido por `05_phase5h_username.sql`, NO correrlo.

3. **Datos** — caminos automatizados:

   - `python database/restore_backup.py --project-ref <ref> --host <pooler>` — restaura el ultimo `.enc` local (descifra con `_local/backup_key.key`, remapea profile ids por username, INSERT ON
     CONFLICT). **Probado: 1093 filas**
   - `python database/apply_schema.py --url <standby> --deltas` — sync de schema (solo 02+, idempotente). **El Action ya lo corre antes del mirror** — un delta nuevo en `database/` se propaga solo al
     standby en el proximo backup semanal
   - `python database/mirror_to_standby.py --source-url <url> --target-url <url>` — espejo vivo source→target (TRUNCATE+INSERT con remap). Es lo que corre el Action semanal.
     **Verificado E2E 2026-11-29** (1101 filas, remap=identidad tras alinear auth ids).
     **OJO:** si hay un usuario nuevo en prod, hay que replicarlo a standby ANTES del
     lunes — el mirror no crea `auth.users`/`profiles` nuevos (WARN + posible FK fail).
   - Desde dump del Action: `pg_restore <url> --data-only --disable-triggers dump.dump`
   - Catalogo (`media_items`/`library_items`): re-ETL desde `database/etl/*.py` si el dump falla

4. **Usuarios auth** — `auth.users` NO viaja en dumps del schema public.
   `python database/sync_auth_users.py --standby-ref <ref> --standby-key <service_role>`
   los recrea via Admin API (password aleatoria + email_confirm -> entran por
   magic link). **Ya corrido en standby: 2 usuarios creados.**

   **Espejo real de usuarios (2026-11-29):** en standby los `auth.users` se migraron
   a los **mismos ids de prod** con el mismo `encrypted_password` — las claves de
   prod funcionan igual en standby y `auth.uid()` matchea `profile_id`. Procedimiento
   (Management API `database/query`, por cada usuario):

   ```sql
   SET session_replication_role = replica;
   UPDATE auth.identities SET user_id='<prod_id>' WHERE user_id='<standby_id>';
   UPDATE auth.users SET id='<prod_id>', encrypted_password='<prod_hash>'
     WHERE id='<standby_id>';
   SET session_replication_role = DEFAULT;
   ```

   `session_replication_role=replica` es necesario porque `identities.user_id` y
   `users.id` tienen FK circular. Limpiar sesiones huérfanas después:
   `DELETE FROM auth.sessions WHERE user_id NOT IN (SELECT id::text FROM auth.users)`.
   **Regla:** alta/baja/cambio de usuario o password en prod -> replicar en standby
   (mismo id). `sync_auth_users.py` queda como fallback para proyecto nuevo desde
   cero (genera ids nuevos; en ese caso hay que re-correr esta migracion de ids).

5. **Edge Functions** — `npx supabase functions deploy <fn> --project-ref <ref>`
   con PAT account-level (guardado en `_local` como `SUPABASE_ADMIN_TOKEN`,
   scope: org angellrnzo, 2 proyectos, Never expiry). Secrets de functions:
   `POST /v1/projects/{ref}/secrets` con `STEAMGRIDDB_API_KEY`/`TMDB_API_KEY`
   (valores en `_local/external_apis.env`). **Standby ya tiene las 3
   deployadas + secrets + auth URLs — E2E verificado 2026-11-25**
   (catalog-search devuelve resultados reales, get_items_merged 251 items).

6. **Frontend** — desde `1154ff8` el front tiene selector de entorno:
   `?env=standby` (solo localhost, persiste en localStorage) o `?env=prod`.
   En GitHub Pages siempre prod — el standby solo se prueba en local.
   Las publishable keys de ambos proyectos van en el bundle (RLS protege).
   Auth del standby ya tiene site_url=Pages + redirects configurados.

## Switch al standby

El standby recibe el mirror semanal y es espejo completo (datos + auth ids +
SMTP/templates). Para apuntar el front a el:

1. **Local (beta):** abrir `index.html?env=standby` — el selector
   (`NEXUS_ENVS` en Index.html) resuelve URL+key y persiste en localStorage.
2. **Produccion (conmutacion real):** cambiar `NEXUS_ENVS.prod` por las
   credenciales del standby en Index.html y deployar — pero como los auth
   users comparten ids+passwords, el switch es transparente para usuarios.
3. Verificar que el standby esta al dia (ultimo run del Action exitoso) y
   que auth URLs del standby tienen Site URL/redirects correctos.
4. Edge Functions: el standby las tiene deployadas; tras un desastre nuevo,
   redeploy con `npx supabase functions deploy <fn> --project-ref <ref>`.

## Backup local cifrado

```bash
python database/backup_local.py            # crea _local/backups/nexuslib_*.json.gz.enc
python database/backup_local.py --verify   # lista tablas del ultimo backup
```

- Clave Fernet en `_local/backup_key.key` — **respaldar aparte** (sin ella el
  .enc es irrecuperable). Guardar copia en gestor de passwords o papel.
- `_local/` nunca se commitea.

## Que NO se respalda (se regenera)

- Schema completo -> `database/*.sql`
- Catalogo base (`media_items`, `library_items` vacios) -> ETLs
- Edge Functions -> `supabase/functions/`
- Secrets -> `_local/supabase_credentials.env` (local) + GitHub Secrets
