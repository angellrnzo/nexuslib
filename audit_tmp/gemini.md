## Hallazgos

### 1. [alta] `js/core.js` (en `vinculosResponder`) â€” La plantilla de visibilidad por tipo nunca se aplica al aceptar vÃ­nculos entrantes
- **DescripciÃ³n**: Al aceptar una solicitud de vÃ­nculo entrante, el cÃ³digo intenta recuperar el `profile_id` de la otra persona desde `window._vincPorPid` para aplicar la plantilla `nexusVisTemplate(myOut.link_type)`. Sin embargo, `window._vincPorPid` se genera en `renderVinculos` filtrando **Ãºnicamente** filas con `status === 'accepted'`. Las solicitudes entrantes tienen `status === 'pending'`, por lo que nunca estÃ¡n en dicho mapa; `pid` queda `null` y la actualizaciÃ³n de visibilidad saliente nunca se ejecuta.
- **Evidencia**:
  ```javascript
  // En renderVinculos:
  links.forEach(function(x) {
    if (x.status !== 'accepted' || !x.other || !x.other.profile_id) return;
    var pid = x.other.profile_id;
    ...
  });
  window._vincPorPid = porPid; // Solo contiene accepted

  // En vinculosResponder:
  var pid = null;
  if (accept) {
    Object.keys(window._vincPorPid || {}).forEach(function(k) {
      var info = window._vincPorPid[k];
      if (info.rows.in && info.rows.in.link_id === linkId) pid = k; // Â¡Nunca coincide!
    });
  }
  ...
  if (accept && pid) { ... } // Inalcanzable para vÃ­nculos que se acaban de aceptar
  ```
- **Fix sugerido**: Indexar en un mapa temporal todas las solicitudes entrantes (`d.links.filter(x => x.direction === 'incoming')`) con su `link_id` y `other.profile_id` (o leerlo de `d.links` directamente en vez de `_vincPorPid`).

---

### 2. [alta] `js/import.js` (en `processImportChunks`) â€” ImportaciÃ³n masiva falla con `p_library_id: null` y crash si `data` es nulo
- **DescripciÃ³n**: `processImportChunks` invoca el RPC `bulk_import_library_items` pasando `p_library_id: NEXUS.state._nexusLibId`, pero ni `abrirModalImport` ni `processImportChunks` llaman a `await nexusEnsureProfile()`. Si el usuario abre el modal antes de que el perfil se haya resuelto, `_nexusLibId` es `null`. AdemÃ¡s, si la llamada RPC no devuelve `error` pero `data` es `null`, la desestructuraciÃ³n y lectura de `data.success_count` lanza `TypeError`.
- **Evidencia**:
  ```javascript
  async function processImportChunks(items) {
    var sb = await nexusSb();
    // FALTA: await nexusEnsureProfile();
    ...
    var { data, error } = await sb.rpc('bulk_import_library_items', {
      p_library_id: NEXUS.state._nexusLibId, // null si no se resolviÃ³ el perfil
      p_items: chunk
    });
    if (error) {
      errors.push({ index: i, error: error.message });
    } else {
      success += data.success_count || 0; // TypeError si data es null/undefined
      if (data.errors && data.errors.length) errors.push(...data.errors);
    }
  }
  ```
- **Fix sugerido**: AÃ±adir `await nexusEnsureProfile();` al inicio de `processImportChunks` y verificar `data` antes de acceder a sus propiedades:
  ```javascript
  await nexusEnsureProfile();
  if (!NEXUS.state._nexusLibId) throw new Error(t('err.elemnf'));
  ...
  if (data) {
    success += data.success_count || 0;
    if (Array.isArray(data.errors)) errors.push(...data.errors);
  }
  ```

---

### 3. [media] `js/core.js` (en `nexusSb`) â€” Race condition en inicializaciÃ³n de sesiÃ³n
- **DescripciÃ³n**: Si varias funciones asÃ­ncronas invocan `nexusSb()` al inicio antes de que `getSession()` resuelva, la primera llamada crea la instancia `_nexusSb` y se suspende en el `await`. Las llamadas concurrentes ven `_nexusSb` definido, se saltan el bloque condicional y retornan el cliente mientras `NEXUS.state._nexusUser` todavÃ­a es `null`.
- **Evidencia**:
  ```javascript
  async function nexusSb() {
    if (!NEXUS.state._nexusSb) {
      NEXUS.state._nexusSb = window.supabase.createClient(...);
      var s = await NEXUS.state._nexusSb.auth.getSession();
      NEXUS.state._nexusUser = (s.data && s.data.session) ? s.data.session.user : null;
    }
    return NEXUS.state._nexusSb;
  }
  ```
- **Fix sugerido**: Usar un patrÃ³n de promesa compartida idÃ©ntico al de `nexusEnsureProfile`:
  ```javascript
  NEXUS.state._nexusSbPromise = null;
  async function nexusSb() {
    if (NEXUS.state._nexusSb) return NEXUS.state._nexusSb;
    if (NEXUS.state._nexusSbPromise) return NEXUS.state._nexusSbPromise;
    NEXUS.state._nexusSbPromise = (async function() {
      var sb = window.supabase.createClient(NEXUS_URL, NEXUS_KEY, { global: { fetch: nexusFetchTimeout } });
      var s = await sb.auth.getSession();
      NEXUS.state._nexusUser = (s.data && s.data.session) ? s.data.session.user : null;
      NEXUS.state._nexusSb = sb;
      return sb;
    })().finally(function() { NEXUS.state._nexusSbPromise = null; });
    return NEXUS.state._nexusSbPromise;
  }
  ```

---

### 4. [media] `js/core.js` (en `guardarCollectibleManual`) â€” Null dereference en manejo de respuesta fallida
- **DescripciÃ³n**: Si la invocaciÃ³n a la edge function `catalog-add` retorna un objeto sin `error` pero con `data: null` o sin la propiedad `success`, el bloque `else` intenta leer `r.data.msg` directamente sin optional chaining ni guard, provocando `TypeError: Cannot read properties of null (reading 'msg')`.
- **Evidencia**:
  ```javascript
  if (r.data && r.data.success) {
    ...
  } else {
    showToast(r.data.msg || t('cm.erradd'), 'error'); // Si r.data es null, lanza excepciÃ³n
  }
  ```
- **Fix sugerido**:
  ```javascript
  showToast((r.data && r.data.msg) || t('cm.erradd'), 'error');
  ```

---

### 5. [media] `js/core.js` / `js/import.js` â€” Null dereferences por ausencia de guards en selectores DOM
- **DescripciÃ³n**:
  - En `nexusRefreshInbox` (`core.js`): se accede directamente a `list.innerHTML` sin verificar `if (!list) return;`. Si el contenedor `#touch-inbox-list` no estÃ¡ renderizado, el script arroja `TypeError` en el bloque `try` y vuelve a arrojarlo en el `catch`.
  - En `cerrarModalCollectibleManual` (`core.js`): no se verifica `if (!m) return;` antes de `m.style.opacity = '0'`.
  - En `cerrarModalImport` (`import.js`): no se verifica `if (!m) return;` antes de `m.style.opacity = '0'`.
  (A diferencia de `cerrarPerfilModal`, `cerrarAjustesModal` y `cerrarVinculosModal` que sÃ­ tienen guard).
- **Evidencia**:
  ```javascript
  // core.js en nexusRefreshInbox:
  var list = document.getElementById('touch-inbox-list');
  list.innerHTML = '<div class="touch-empty">' + t('vinc.loading') + '</div>'; // Sin comprobar list

  // core.js en cerrarModalCollectibleManual:
  var m = document.getElementById('modal-collectible-manual');
  m.style.opacity = '0'; // Crash si no existe m

  // import.js en cerrarModalImport:
  var m = document.getElementById('modal-import');
  m.style.opacity = '0'; // Crash si no existe m
  ```
- **Fix sugerido**: Incluir `if (!el) return;` al inicio de cada funciÃ³n.

---

### 6. [baja] `js/boot.js` / `js/core.js` â€” Promesas sin catch en actualizaciones asÃ­ncronas
- **DescripciÃ³n**: Varias llamadas asÃ­ncronas de actualizaciÃ³n en segundo plano no definen `.catch()`. En situaciones de pÃ©rdida de red transitoria se producen `UnhandledPromiseRejection` que activan innecesariamente el listener global de errores.
- **Evidencia**:
  - `boot.js` (`nexusSetCatPrefs`):
    ```javascript
    sb.from('profiles').update({ preferences: prefs }).eq('id', user.id)
      .then(function(r) { ... }); // Sin .catch()
    ```
  - `boot.js` (`nexusEnsureProfile`):
    ```javascript
    sb.from('profiles').update({ preferences: _prefsT }).eq('id', NEXUS.state._nexusUser.id).then(function() {}); // Sin .catch()
    ```
  - `core.js` (`nexusMisVinculos` al llamar `sb.rpc('get_my_item_shares')`):
    ```javascript
    var rs = await sb.rpc('get_my_item_shares');
    if (!rs.error) out.shares = rs.data || []; // Si la promesa rechaza a nivel red, no estÃ¡ capturada localmente
    ```
- **Fix sugerido**: Encadenar `.catch(function() {})` o envolver en `try/catch` para fallos de red tolerables en segundo plano.

---

### 7. [baja] `js/i18n.js` / `js/core.js` â€” Clave i18n huÃ©rfana en el registro de vÃ­nculos
- **DescripciÃ³n**: La clave `'vis.cat'` estÃ¡ definida en `STR.es` (`'CategorÃ­a'`) y `STR.en` (`'Category'`), pero `vinculosCats()` construye dinÃ¡micamente las etiquetas usando `'cfg.' + id + '.label'`. La clave `'vis.cat'` no es referenciada en ningÃºn archivo JS.
- **Evidencia**:
  - `i18n.js`: `'vis.cat': 'CategorÃ­a'`
  - `core.js`:
    ```javascript
    function vinculosCats() {
      return nexusCatIds().map(function(id) { return [id, 'cfg.' + id + '.label']; });
    }
    ```
- **Fix sugerido**: Eliminar `'vis.cat'` de `STR.es` y `STR.en` o usarla como cabecera si la matriz de visibilidad requiere label de columna.

---

### 8. [baja] `js/boot.js` / `docs/DISENO.md` â€” Inconsistencia de tokens de diseÃ±o en badge de standby
- **DescripciÃ³n**: `DISENO.md` (secciÃ³n 1 y secciÃ³n 8.3) prohÃ­be colores hardcodeados y exige tokens semÃ¡nticos o variables (`var(--warning)` / `var(--warning-text)`). El badge inyectado en `boot.js` para standby utiliza `#ffb400` literal en tres ocasiones dentro de `cssText`.
- **Evidencia**:
  ```javascript
  _envBadge.style.cssText = '...background:color-mix(in srgb,#ffb400 18%,transparent);color:#ffb400;border:1px solid color-mix(in srgb,#ffb400 50%,transparent);...';
  ```
- **Fix sugerido**: Reemplazar `#ffb400` por `var(--warning)` o `var(--warning-text)`.

---

### 9. [baja] `js/core.js` â€” CÃ³digo muerto
- **DescripciÃ³n**:
  - `nexusCatDefaultIds`: funciÃ³n declarada en `core.js` que no es llamada en ninguna parte de la suite.
  - `nexusCategories(onlyVisible)`: declarada y nunca invocada.
  - ParÃ¡metro `persona` en `guardarSharePanel(k, persona)`: no se utiliza en el cuerpo de la funciÃ³n; el dispatcher sÃ³lo envÃ­a `[k]`.
- **Evidencia**:
  ```javascript
  function nexusCatDefaultIds() { return NEXUS.CATS.map(function(c) { return c.id; }); }
  function nexusCategories(onlyVisible) { ... }
  async function guardarSharePanel(k, persona) { ... }
  ```
- **Fix sugerido**: Eliminar las funciones no utilizadas y limpiar la firma de `guardarSharePanel(k)`.

---

## Cobertura

| Archivo / MÃ³dulo | Estado | Notas |
| :--- | :--- | :--- |
| `js/boot.js` | Auditado | Cubre selector de entorno, `nexusSb()`, `nexusCatPrefs()`, `nexusEnsureProfile()`, `nexusShowLogin()`, `nexusShowPasswordReset()`, `nexusBoot()`. |
| `js/core.js` | Auditado | Cubre `nexusApi`, modales de perfil/ajustes, web push, vÃ­nculos, matriz de visibilidad, privacy/share tracking, inbox de actividad y modal manual de coleccionables. |
| `js/i18n.js` | Auditado | Verificada simetrÃ­a 1:1 entre `STR.es` y `STR.en`. Todas las claves consumidas por `t()` y `tf()` en los archivos provistos existen en ambos diccionarios. |
| `js/backup.js` | Auditado | Cubre `exportarBackup()`, `onBackupFileSelected()`, `renderBackupPanel()`, `previsualizarBackup()`, `restaurarBackup()`. Escapado HTML verificado. |
| `js/import.js` | Auditado | Cubre modal de importaciÃ³n, parser CSV RFC 4180 con comillas y salto de lÃ­nea (`splitCSVRecords`), y chunks hacia RPC. |
| `js/tour.js` | Auditado | Cubre Spotlight overlay, positioning, responsive fallback (`nt-sheet`), teardown de listeners y scroll-lock. |
| `docs/DISENO.md` | Auditado | Utilizado como marco de referencia para tokens, active states con `--pc`, responsive y normas de diseÃ±o. |