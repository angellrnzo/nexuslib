
    // ==================== BULK IMPORT CSV/JSON ====================
    // Extraído de boot.js — parser CSV/JSON + modal de importación.
    // PRE-INIT: _importCategory arriba por si el eval aborta a mitad
    // (funciones hoistean, asignaciones no — ver nota en app.js).
    NEXUS.state._importCategory = 'Juegos';

    var _importSchemas = {
      'Juegos': {
        fields: 'title, category, provider, external_id, status, rating, progress, notes',
        example: '"The Witcher 3",Juegos,steam,292030,completed,10,120,"Juegazo"',
        required: ['title', 'category']
      },
      'Peliculas_Series': {
        fields: 'title, category, provider, external_id, status, rating, progress, notes',
        example: '"Inception",Peliculas_Series,tmdb,movie-27205,completed,9,1,"Obra maestra"',
        required: ['title', 'category']
      },
      'Libros': {
        fields: 'title, category, provider, external_id, status, rating, progress, notes',
        example: '"Dune",Libros,openlibrary,OL267096W,in_progress,8,250,"Voy por el capítulo 12"',
        required: ['title', 'category']
      },
      'Mangas': {
        fields: 'title, category, provider, external_id, status, rating, progress, notes',
        example: '"Chainsaw Man",Mangas,anilist,105778,in_progress,9,45,"Arco del Demonio Control"',
        required: ['title', 'category']
      },
      'Coleccionables': {
        fields: 'title, category, provider, external_id, status, rating, progress, notes, ownership_status, condition, value',
        example: '"LEGO Star Wars AT-AT",Coleccionables,rebrickable,75192,completed,8,1,"Caja sellada",tengo,nuevo_sellado,849.99',
        required: ['title', 'category']
      }
    };

    window.abrirModalImport = function() {
      nexusOverlayOpen('modal-import');
      document.getElementById('import-preview').style.display = 'none';
      document.getElementById('import-file').value = '';
      // Reset a primera categoría
      NEXUS.state._importCategory = 'Juegos';
      updateImportSchema();
    };

    function updateImportSchema() {
      var schema = _importSchemas[NEXUS.state._importCategory];
      if (!schema) return;
      document.getElementById('import-fields-list').textContent = schema.fields;
      document.getElementById('import-example').textContent = schema.example;
      // Actualizar tabs activos
      document.querySelectorAll('.import-tab').forEach(function(tab) {
        var isActive = tab.dataset.cat === NEXUS.state._importCategory;
        tab.classList.toggle('active', isActive);
        tab.setAttribute('aria-selected', isActive);
      });
    }

    // tabs de importación se renderizan dinámicos (nexusRenderCatTabs en
    // app.js) -> dispatcher data-act, no listeners por nodo
    window.importSetCat = function(cat) {
      NEXUS.state._importCategory = cat;
      updateImportSchema();
    };

    window.cerrarModalImport = function() {
      var m = document.getElementById('modal-import');
      if (m) {
        m.style.opacity = '0';
        setTimeout(function() { if (m.style.opacity === '0') m.style.display = 'none'; }, 220);
      }
    };

    // Parser CSV con soporte de comillas: "Título, con coma" y "comilla "" escapada""
    function parseCSVRow(line) {
      var out = [], cur = '', inQ = false;
      for (var i = 0; i < line.length; i++) {
        var ch = line[i];
        if (inQ) {
          if (ch === '"') {
            if (line[i + 1] === '"') { cur += '"'; i++; }
            else inQ = false;
          } else cur += ch;
        } else if (ch === '"') inQ = true;
        else if (ch === ',') { out.push(cur); cur = ''; }
        else cur += ch;
      }
      out.push(cur);
      return out;
    }

    // split de registros CSV respetando comillas: un campo "con \n dentro"
    // no debe romper la fila (el split por \n simple corrompia los datos)
    function splitCSVRecords(text) {
      var recs = [], cur = '', inQ = false;
      for (var i = 0; i < text.length; i++) {
        var ch = text[i];
        if (inQ) {
          cur += ch;
          if (ch === '"') {
            if (text[i + 1] === '"') { cur += '"'; i++; }
            else inQ = false;
          }
        } else if (ch === '"') { inQ = true; cur += ch; }
        else if (ch === '\r') {
          if (text[i + 1] === '\n') i++;
          recs.push(cur); cur = '';
        }
        else if (ch === '\n') { recs.push(cur); cur = ''; }
        else cur += ch;
      }
      if (cur !== '') recs.push(cur);
      return recs.filter(function(r) { return r.trim(); });
    }

    function parseCSV(text) {
      var lines = splitCSVRecords(text);
      if (!lines.length) return [];
      var headers = parseCSVRow(lines[0]).map(function(h) { return h.trim().toLowerCase(); });
      var items = [];
      for (var i = 1; i < lines.length; i++) {
        var vals = parseCSVRow(lines[i]);
        var obj = {};
        headers.forEach(function(h, idx) { obj[h] = (vals[idx] || '').trim(); });
        items.push(obj);
      }
      return items;
    }

    function parseImportFile(file, cb) {
      var reader = new FileReader();
      reader.onload = function(e) {
        try {
          var text = e.target.result;
          // BOM (Excel/Windows) rompe JSON.parse y el header del CSV
          text = String(text).replace(/^\uFEFF/, '');
          var items;
          if (file.name.toLowerCase().endsWith('.json')) {
            items = JSON.parse(text);
            // {"items":[...]} u objetos sueltos -> array de items
            if (!Array.isArray(items)) {
              items = (items && Array.isArray(items.items)) ? items.items : [items];
            }
          } else {
            items = parseCSV(text);
          }
          cb(null, items);
        } catch (err) { cb(err, null); }
      };
      reader.readAsText(file);
    }

    async function processImportChunks(items) {
      var sb = await nexusSb();
      // sin ensureProfile, _nexusLibId puede ser null si el modal se abre
      // antes de que el perfil termine de resolverse
      await nexusEnsureProfile();
      if (!NEXUS.state._nexusLibId) throw new Error(t('err.elemnf'));
      var CHUNK = 50;
      var total = items.length;
      var success = 0, errors = [];
      for (var i = 0; i < total; i += CHUNK) {
        var chunk = items.slice(i, i + CHUNK).map(function(item) {
          // La pestaña de categoria manda: el usuario eligio donde importar
          if (NEXUS.state._importCategory) item.category = NEXUS.state._importCategory;
          return item;
        });
        var { data, error } = await sb.rpc('bulk_import_library_items', {
          p_library_id: NEXUS.state._nexusLibId,
          p_items: chunk
        });
        if (error) {
          errors.push({ index: i, error: error.message });
        } else if (data) {
          success += data.success_count || 0;
          if (Array.isArray(data.errors) && data.errors.length) errors.push(...data.errors);
        }
        document.getElementById('import-progress-bar').style.transform = 'scaleX(' + ((i + chunk.length) / total) + ')';
      }
      return { success, errors };
    }

    document.getElementById('import-dropzone').onclick = function() {
      document.getElementById('import-file').click();
    };

    document.getElementById('import-file').onchange = function(e) {
      var file = e.target.files[0];
      if (!file) return;
      parseImportFile(file, async function(err, items) {
        if (err) { showToast(t('err.prefix') + err.message, 'error'); return; }
        if (!items || !items.length) { showToast(t('imp.empty'), 'warning'); return; }
        document.getElementById('import-preview').style.display = 'block';
        document.getElementById('import-preview-info').textContent = items.length + ' ' + t('imp.detected');
        document.getElementById('import-progress-bar').style.transform = 'scaleX(0)';
        document.getElementById('import-result').textContent = t('imp.processing');
        var result;
        try {
          result = await processImportChunks(items);
        } catch (impErr) {
          var resEl = document.getElementById('import-result');
          resEl.textContent = t('err.prefix') + (impErr && impErr.message ? impErr.message : '');
          resEl.style.color = 'var(--danger-text)';
          showToast(t('err.prefix') + (impErr && impErr.message ? impErr.message : ''), 'error');
          return;
        }
        document.getElementById('import-result').textContent = result.success + ' ' + t('imp.imported') + (result.errors.length ? ' | ' + result.errors.length + ' ' + t('imp.errors') : '');
        document.getElementById('import-result').style.color = result.errors.length ? 'var(--warning)' : 'var(--positive)';
        showToast(result.success + ' ' + t('imp.done'), 'success');
      });
    };
