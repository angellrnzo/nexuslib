
    // beacon de errores a Supabase (tabla client_errors) — dedup por mensaje,
    // máx 10 reportes por sesión, nunca bloquea ni rompe la app
    // SOLO se envía si el usuario ha dado consentimiento (profiles.preferences.errorReporting === true)
    NEXUS.state._nexusErrSent = {}, NEXUS.state._nexusErrCount = 0;
    function nexusReportError(message, source, stack) {
      try {
        var prof = NEXUS.state._nexusProfile;
        if (!prof || !prof.preferences || prof.preferences.errorReporting !== true) return;
        if (NEXUS.state._nexusErrCount >= 10) return;
        var key = String(message).slice(0, 120);
        if (NEXUS.state._nexusErrSent[key]) return;
        NEXUS.state._nexusErrSent[key] = 1; NEXUS.state._nexusErrCount++;
        // Sanitizar stack: solo líneas del propio código (sin vendor/externals)
        var cleanStack = null;
        if (stack) {
          var lines = String(stack).split('\n').filter(function(l) {
            return l.includes('nexuslib') || l.includes('webpack') || l.includes('localhost') || l.includes('github.io');
          });
          cleanStack = lines.slice(0, 10).join('\n');
        }
        nexusSb().then(function(sb) {
          sb.functions.invoke('client-errors', { body: {
            message: String(message).slice(0, 500),
            source: source || location.origin,
            stack: cleanStack,
            path: location.pathname // sin search params (pueden tener datos sensibles)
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
    // Extraído a js/import.js (parser + modal + bindings)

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

    // Inicializa/resetea (o rellena si hay item) el formulario de coleccionable manual.
    // Reutilizado tanto en #modal-collectible-manual como dentro de #add-sheet en Coleccionables.
    window.nexusInitCmForm = function(item) {
      var m = document.getElementById('modal-collectible-manual');
      NEXUS.state._cmEditId = (item && item.provider === 'manual' && /^manual-[a-z0-9-]+$/i.test(String(item.id || ''))) ? String(item.id) : null;

      ['cm-title','cm-year','cm-theme','cm-num','cm-pieces','cm-barcode','cm-publisher','cm-cover','cm-desc','cm-value','cm-notes'].forEach(function(id) {
        var el = document.getElementById(id); if (el) el.value = '';
      });
      var saveBtn = document.getElementById('cm-save-btn');
      if (saveBtn) saveBtn.disabled = false;

      var editing = !!NEXUS.state._cmEditId;
      var titleEl = m && m.querySelector('.modal-title span');
      if (titleEl) titleEl.textContent = t(editing ? 'cm.edittitle' : 'cm.title');
      if (saveBtn) saveBtn.textContent = t(editing ? 'cm.saveedit' : 'cm.save');

      if (editing) {
        _cmPrefill(item);
      } else {
        document.getElementById('cm-subtype-container').innerHTML = nexusCustomSelectWrap('cm-subtype', _cmSubtypeOpts(), 'lego');
        document.getElementById('cm-ownership-container').innerHTML = nexusCustomSelectWrap('cm-ownership', _cmOwnershipOpts(), 'tengo');
        document.getElementById('cm-condition-container').innerHTML = nexusCustomSelectWrap('cm-condition', _cmConditionOpts(), '');
        document.getElementById('cm-rarity-container').innerHTML = nexusCustomSelectWrap('cm-rarity', _cmRarityOpts(), '');
        initCustomSelect('cm-subtype-dropdown');
        initCustomSelect('cm-ownership-dropdown');
        initCustomSelect('cm-condition-dropdown');
        initCustomSelect('cm-rarity-dropdown');
      }
    };

    window.abrirModalCollectibleManual = function(item) {
      // data-act sin data-args pasa el MouseEvent como item — normalizar
      if (item instanceof Event) item = null;
      // add-sheet de Coleccionables: buscador primero (collectibles-search);
      // el lapiz conmuta a modo manual DENTRO del sheet (con "volver").
      // Con item (edicion) o desde otra categoria el formulario va al modal.
      // Orden: abrir el sheet primero (search mode) y luego conmutar —
      // nexusOpenTopSheet llama a nexusSyncAddSheetMode() sin args.
      if (!item && NEXUS.state.currentCategory === 'Coleccionables' &&
          typeof nexusSyncAddSheetMode === 'function' && typeof nexusOpenTopSheet === 'function') {
        nexusOpenTopSheet('add');
        nexusSyncAddSheetMode('sheet');
        if (typeof window.nexusInitCmForm === 'function') window.nexusInitCmForm(null);
        setTimeout(function() { var inp = document.getElementById('cm-title'); if (inp) inp.focus(); }, 120);
        return;
      }
      if (typeof nexusSyncAddSheetMode === 'function') nexusSyncAddSheetMode('modal');
      nexusOverlayOpen('modal-collectible-manual');
      window.nexusInitCmForm(item);
      setTimeout(function() { var inp = document.getElementById('cm-title'); if (inp) inp.focus(); }, 100);
    };

    window.cerrarModalCollectibleManual = function() {
      NEXUS.state._cmEditId = null;
      var m = document.getElementById('modal-collectible-manual');
      if (m) {
        m.style.opacity = '0';
        setTimeout(function() { if (m.style.opacity === '0') m.style.display = 'none'; }, 220);
      }
      // si el formulario esta reubicado en #add-sheet (modo manual),
      // Cancelar/Guardar dentro del sheet tambien lo cierran
      var fb = document.getElementById('cm-form-body');
      if (fb && fb.closest('#add-sheet') && typeof nexusCloseTopSheet === 'function') {
        nexusCloseTopSheet('add');
      }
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
          var _wasEdit = !!NEXUS.state._cmEditId; // capturar antes de cerrar (resetea _cmEditId)
          cerrarModalCollectibleManual();
          // en modo edición no se pregunta privacidad (ya existe tracking)
          var _privP = (!_wasEdit && typeof nexusAskItemPrivado === 'function')
            ? nexusAskItemPrivado(r.data.media_id, title) : Promise.resolve(false);
          _privP.then(function(priv) {
            if (priv) showToast(t('priv.done'), 'success');
          }).catch(function(e) {
            showToast(t('err.prefix') + (e && e.message || ''), 'error');
          }).finally(function() {
            forzarSincronizacion();
          });
        } else {
          showToast((r.data && r.data.msg) || t('cm.erradd'), 'error');
        }
      } catch (err) {
        showToast(t('err.prefix') + err.message, 'error');
      } finally {
        btn.disabled = false;
        btn.textContent = t('cm.save');
      }
    };

    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('service-worker.js')
          .then(() => console.debug('SW registrado'))
          .catch(err => console.warn('Error en Service Worker:', err));
      });
    }
  