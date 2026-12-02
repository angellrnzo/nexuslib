
    // beacon de errores a Supabase (tabla client_errors) — dedup por mensaje,
    // máx 10 reportes por sesión, nunca bloquea ni rompe la app
    NEXUS.state._nexusErrSent = {}, NEXUS.state._nexusErrCount = 0;
    // PRE-INIT DE ESTADO — todo NEXUS.state._x arriba (ver nota en app.js)
    NEXUS.state._importCategory = 'Juegos';
    NEXUS.state._cmEditId = null; // external_id del manual en edición (null = alta nueva)
    function nexusReportError(message, source, stack) {
      try {
        if (NEXUS.state._nexusErrCount >= 10) return;
        var key = String(message).slice(0, 120);
        if (NEXUS.state._nexusErrSent[key]) return;
        NEXUS.state._nexusErrSent[key] = 1; NEXUS.state._nexusErrCount++;
        nexusSb().then(function(sb) {
          sb.functions.invoke('client-errors', { body: {
            message: String(message).slice(0, 1000),
            source: source || location.href,
            stack: stack ? String(stack).slice(0, 8000) : null,
            userAgent: navigator.userAgent,
            path: location.pathname + location.search
          }}).catch(function() {});
        }).catch(function() {});
      } catch (e) {}
    }
    window.addEventListener('error', (e) => {
      console.error('[NexusLib] Error:', e.message, e.filename, e.lineno);
      nexusReportError(e.message, e.filename + ':' + e.lineno, e.error && e.error.stack);
    });
    window.addEventListener('unhandledrejection', (e) => {
      console.error('[NexusLib] Promesa rechazada:', e.reason);
      var r = e.reason;
      nexusReportError(r && r.message ? r.message : String(r), null, r && r.stack);
    });

    // ==================== BULK IMPORT CSV/JSON ====================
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

    // Event listeners para tabs
    document.querySelectorAll('.import-tab').forEach(function(tab) {
      tab.addEventListener('click', function() {
        NEXUS.state._importCategory = this.dataset.cat;
        updateImportSchema();
      });
    });

    window.cerrarModalImport = function() {
      var m = document.getElementById('modal-import');
      m.style.opacity = '0';
      setTimeout(function() { if (m.style.opacity === '0') m.style.display = 'none'; }, 220);
    };

    // ===== COLECCIONABLE MANUAL =====
    var _cmIco = function(id){ return '<svg class="ico ico-sm cs-ico"><use href="#' + id + '"/></svg>'; };
    // Opciones como funciones: se regeneran en cada apertura con t() del idioma activo
    var _cmSubKeys = ['lego','juego_mesa','figura','funko','rompecabezas','tcg','miniatura','blind_box','vinilo','memorabilia','otro'];
    var _cmSubIco = { lego:'i-sub-lego', juego_mesa:'i-dice', figura:'i-sub-figura', funko:'i-sub-funko', rompecabezas:'i-puzzle', tcg:'i-sub-tcg', miniatura:'i-sub-mini', blind_box:'i-sub-blind', vinilo:'i-sub-vinilo', memorabilia:'i-trophy', otro:'i-sub-otro' };
    var _cmSubtypeOpts = function() {
      return _cmSubKeys.map(function(k) {
        var lbl = t('cm.st.' + k);
        return { v: k, text: lbl, html: _cmIco(_cmSubIco[k]) + ' ' + lbl };
      });
    };
    var _cmOwnershipOpts = function() {
      return [{ v: '', text: '—' }].concat(['tengo','quiero','vendido'].map(function(k) { return { v: k, text: t('cm.o.' + k) }; }));
    };
    var _cmRarityOpts = function() {
      var keys = ['common','uncommon','rare','ultra_rare','chase','holo','first_edition','serialized','variant'];
      return [{ v: '', text: '—' }].concat(keys.map(function(k) { return { v: k, text: t('cm.r.' + k) }; }));
    };
    var _cmConditionOpts = function() {
      var keys = ['new_sealed','new_open','used_good','used_fair','damaged'];
      return [{ v: '', text: '—' }].concat(keys.map(function(k) { return { v: k, text: t('cm.c.' + k) }; }));
    };

    // Rellena el formulario con los datos de un item manual existente
    function _cmPrefill(item) {
      var meta = item.meta || {};
      var setVal = function(id, v) { var el = document.getElementById(id); if (el) el.value = (v == null ? '' : v); };
      setVal('cm-title', item.titulo || '');
      setVal('cm-year', meta.year || '');
      setVal('cm-theme', meta.theme || '');
      setVal('cm-num', meta.collectorNumber || '');
      setVal('cm-pieces', meta.pieces || '');
      setVal('cm-barcode', meta.barcode || '');
      setVal('cm-publisher', meta.publisher || '');
      setVal('cm-cover', item.portada || '');
      setVal('cm-desc', meta.description || '');
      var valorNum = parseFloat(String(item.valor || '').replace(/[^\d.,-]/g, '').replace(',', '.'));
      setVal('cm-value', isFinite(valorNum) ? valorNum : '');
      // nota personal de MI persona (las notas son por perfil vinculado)
      var mySuf = '';
      try {
        var ps = (typeof nexusItemPersonas === 'function') ? nexusItemPersonas(item) : [];
        var mine = ps.filter(function(p) { return p.mine; })[0] || ps[0];
        mySuf = mine ? mine.suffix : '';
      } catch (e) {}
      setVal('cm-notes', item['nota' + mySuf] || item.nota || '');

      // selects: valores guardados (subtype/año van en meta; ownership/condicion/valor en tracking)
      document.getElementById('cm-subtype-container').innerHTML = nexusCustomSelectWrap('cm-subtype', _cmSubtypeOpts(), meta.subtype || 'otro');
      document.getElementById('cm-ownership-container').innerHTML = nexusCustomSelectWrap('cm-ownership', _cmOwnershipOpts(), item.ownership || '');
      document.getElementById('cm-condition-container').innerHTML = nexusCustomSelectWrap('cm-condition', _cmConditionOpts(), item.condicion || '');
      document.getElementById('cm-rarity-container').innerHTML = nexusCustomSelectWrap('cm-rarity', _cmRarityOpts(), meta.rarity || '');
      initCustomSelect('cm-subtype-dropdown');
      initCustomSelect('cm-ownership-dropdown');
      initCustomSelect('cm-condition-dropdown');
      initCustomSelect('cm-rarity-dropdown');
    }

    window.abrirModalCollectibleManual = function(item) {
      var m = document.getElementById('modal-collectible-manual');
      nexusOverlayOpen('modal-collectible-manual');
      NEXUS.state._cmEditId = (item && item.provider === 'manual' && /^manual-[a-z0-9-]+$/i.test(String(item.id || ''))) ? String(item.id) : null;

      // Reset form
      ['cm-title','cm-year','cm-theme','cm-num','cm-pieces','cm-barcode','cm-publisher','cm-cover','cm-desc','cm-value','cm-notes'].forEach(function(id) {
        var el = document.getElementById(id); if (el) el.value = '';
      });
      document.getElementById('cm-save-btn').disabled = false;

      var editing = !!NEXUS.state._cmEditId;
      var titleEl = m.querySelector('.modal-title span');
      if (titleEl) titleEl.textContent = t(editing ? 'cm.edittitle' : 'cm.title');
      document.getElementById('cm-save-btn').textContent = t(editing ? 'cm.saveedit' : 'cm.save');

      if (editing) {
        _cmPrefill(item);
      } else {
        // Inicializar custom-selects
        document.getElementById('cm-subtype-container').innerHTML = nexusCustomSelectWrap('cm-subtype', _cmSubtypeOpts(), 'lego');
        document.getElementById('cm-ownership-container').innerHTML = nexusCustomSelectWrap('cm-ownership', _cmOwnershipOpts(), 'tengo');
        document.getElementById('cm-condition-container').innerHTML = nexusCustomSelectWrap('cm-condition', _cmConditionOpts(), '');
        document.getElementById('cm-rarity-container').innerHTML = nexusCustomSelectWrap('cm-rarity', _cmRarityOpts(), '');
        initCustomSelect('cm-subtype-dropdown');
        initCustomSelect('cm-ownership-dropdown');
        initCustomSelect('cm-condition-dropdown');
        initCustomSelect('cm-rarity-dropdown');
      }

      setTimeout(function() { document.getElementById('cm-title').focus(); }, 100);
    };

    window.cerrarModalCollectibleManual = function() {
      NEXUS.state._cmEditId = null;
      var m = document.getElementById('modal-collectible-manual');
      m.style.opacity = '0';
      setTimeout(function() { if (m.style.opacity === '0') m.style.display = 'none'; }, 220);
    };

    window.guardarCollectibleManual = async function() {
      var title = document.getElementById('cm-title').value.trim();
      if (!title) { showToast(t('cm.errtitle'), 'warning'); return; }
      
      var btn = document.getElementById('cm-save-btn');
      btn.disabled = true;
      btn.textContent = t('cm.saving');
      
      try {
        var sb = await nexusSb();
        await nexusEnsureProfile();
        
        // Leer valores de los custom-selects (hidden inputs)
        var subtype = document.getElementById('cm-subtype').value;
        var ownership = document.getElementById('cm-ownership').value;
        var condition = document.getElementById('cm-condition').value;
        var rarity = document.getElementById('cm-rarity').value;
        var value = parseFloat(document.getElementById('cm-value').value) || null;
        var notes = document.getElementById('cm-notes').value.trim() || null;
        var _gv = function(id) { var v = document.getElementById(id).value.trim(); return v || null; };
        var _gn = function(id) { var v = parseFloat(document.getElementById(id).value); return isFinite(v) && v > 0 ? v : null; };
        
        var ficha = {
          title: title,
          subtype: subtype,
          year: _gn('cm-year'),
          theme: _gv('cm-theme'),
          collectorNumber: _gv('cm-num'),
          rarity: rarity || null,
          pieces: _gn('cm-pieces'),
          barcode: _gv('cm-barcode'),
          publisher: _gv('cm-publisher'),
          coverUrl: _gv('cm-cover'),
          description: _gv('cm-desc'),
          ownership_status: ownership || null,
          condition: condition || null,
          value: value,
          notes: notes
        };
        if (NEXUS.state._cmEditId) ficha.external_id = NEXUS.state._cmEditId;

        var payload = {
          category: 'Coleccionables',
          idOrUrlOrName: (NEXUS.state._cmEditId ? 'manual-edit:' : 'manual-full:') + JSON.stringify(ficha),
          lang: NEXUS_LANG
        };
        
        var r = await sb.functions.invoke('catalog-add', { body: payload });
        
        if (r.error) {
          var ctx = r.error.context;
          if (ctx && typeof ctx.json === 'function') {
            try { var j = await ctx.json(); if (j && j.msg) throw new Error(j.msg); } catch(e) { if (!(e instanceof SyntaxError)) throw e; }
          }
          throw new Error(r.error.message);
        }
        
        if (r.data && r.data.success) {
          showToast(r.data.msg || t('cm.added'), 'success');
          cerrarModalCollectibleManual();
          forzarSincronizacion();
        } else {
          showToast(r.data.msg || t('cm.erradd'), 'error');
        }
      } catch (err) {
        showToast(t('err.prefix') + err.message, 'error');
      } finally {
        btn.disabled = false;
        btn.textContent = t('cm.save');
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

    function parseCSV(text) {
      var lines = text.split(/\r?\n/).filter(function(l) { return l.trim(); });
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
          var items;
          if (file.name.endsWith('.json')) {
            items = JSON.parse(text);
            if (!Array.isArray(items)) items = [items];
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
        } else {
          success += data.success_count || 0;
          if (data.errors && data.errors.length) errors.push(...data.errors);
        }
        document.getElementById('import-progress-bar').style.width = Math.round(((i + chunk.length) / total) * 100) + '%';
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
        document.getElementById('import-progress-bar').style.width = '0%';
        document.getElementById('import-result').textContent = t('imp.processing');
        var result = await processImportChunks(items);
        document.getElementById('import-result').textContent = result.success + ' ' + t('imp.imported') + (result.errors.length ? ' | ' + result.errors.length + ' ' + t('imp.errors') : '');
        document.getElementById('import-result').style.color = result.errors.length ? 'var(--warning)' : 'var(--positive)';
        showToast(result.success + ' ' + t('imp.done'), 'success');
      });
    };

    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('service-worker.js')
          .then(() => console.debug('SW registrado'))
          .catch(err => console.warn('Error en Service Worker:', err));
      });
    }
  