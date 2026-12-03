// Backup/export-import de biblioteca — extraido de app.js (deuda: split)
    // ---- BACKUP DE BIBLIOTECA (export/import JSON) ----
    NEXUS.state._bkData = null;
    NEXUS.state._bkArmed = false;

    function exportarBackup() {
      nexusSb().then(function(sb) { return sb.rpc('export_library_backup'); })
        .then(function(r) {
          if (r.error) throw new Error(r.error.message);
          var payload = r.data || {};
          var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
          var a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = 'nexuslib-backup-' + new Date().toISOString().slice(0, 10) + '.json';
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(function() { URL.revokeObjectURL(a.href); }, 5000);
          showToast(t('bk.downloaded'), 'success');
        })
        .catch(function(err) {
          showToast(t('bk.err') + ': ' + (err && err.message ? err.message : ''), 'error');
        });
    }

    function seleccionarBackupFile() {
      var inp = document.getElementById('bk-file');
      if (inp) inp.click();
    }

    // el script se evalúa tras el HTML, así que #bk-file ya existe
    (function() {
      var inp = document.getElementById('bk-file');
      if (inp && inp.dataset.bkBound !== '1') {
        inp.dataset.bkBound = '1';
        inp.addEventListener('change', onBackupFileSelected);
      }
    })();

    function onBackupFileSelected(e) {
      var f = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!f) return;
      var reader = new FileReader();
      reader.onload = function() {
        try {
          var data = JSON.parse(reader.result);
          if (!data || data.version !== 1 || !Array.isArray(data.entries)) {
            throw new Error('schema');
          }
          NEXUS.state._bkData = data;
          NEXUS.state._bkArmed = false;
          renderBackupPanel(data);
        } catch (err) {
          var p = document.getElementById('bk-panel');
          if (p) { p.style.display = 'block'; p.innerHTML = '<div class="bk-res bk-res-danger">' + escaparHTML(t('bk.errfile')) + '</div>'; }
          showToast(t('bk.errfile'), 'error');
        }
      };
      reader.readAsText(f);
    }

    function renderBackupPanel(data) {
      var p = document.getElementById('bk-panel');
      if (!p) return;
      var d = data.exported_at ? new Date(data.exported_at).toLocaleDateString(NEXUS_LANG === 'en' ? 'en-US' : 'es') : '—';
      p.style.display = 'block';
      p.innerHTML =
        '<div class="bk-info">' + escaparHTML(tf('bk.fileinfo', { v: data.version, d: d, n: data.entries.length })) + '</div>' +
        '<div class="bk-row">' +
          nexusCustomSelectWrap('bk-mode', [
            { v: 'merge', text: t('bk.mode.merge') },
            { v: 'replace', text: t('bk.mode.replace') }
          ], 'merge') +
          '<button class="pf-btn" data-act="previsualizarBackup"><svg class="ico ico-sm"><use href="#i-search"/></svg> ' + escaparHTML(t('bk.preview')) + '</button>' +
          '<button class="pf-btn pf-btn-danger" id="bk-restore-btn" data-act="restaurarBackup"><svg class="ico ico-sm"><use href="#i-upload"/></svg> ' + escaparHTML(t('bk.restore')) + '</button>' +
        '</div>' +
        '<div id="bk-res"></div>' +
        '<div id="bk-warn" class="bk-warn" style="display:none;">' + escaparHTML(t('bk.warnreplace')) + '</div>';
      initCustomSelect('bk-mode-dropdown');
    }

    function onBkModeChange() {
      var sel = document.getElementById('bk-mode');
      var warn = document.getElementById('bk-warn');
      var btn = document.getElementById('bk-restore-btn');
      var isReplace = sel && sel.value === 'replace';
      if (warn) warn.style.display = isReplace ? 'block' : 'none';
      if (btn) {
        btn.innerHTML = '<svg class="ico ico-sm"><use href="#i-upload"/></svg> ' +
          escaparHTML(isReplace ? t('bk.confirmreplace') : t('bk.restore'));
      }
      NEXUS.state._bkArmed = false;
    }

    function _bkResultHtml(res) {
      if (!res) return '';
      var parts = [tf('bk.res', { a: res.library_items_added || 0, u: (res.library_items_updated || 0) + (res.tracking_updated || 0), s: res.skipped || 0 })];
      if (res.errors && res.errors.length) {
        parts.push('<div class="bk-err">' +
          res.errors.slice(0, 5).map(function(x) { return escaparHTML(x.entry + ': ' + x.error); }).join('<br>') +
          (res.errors.length > 5 ? '<br>…' : '') + '</div>');
      }
      return parts.join('');
    }

    function previsualizarBackup() {
      if (!NEXUS.state._bkData) return;
      var mode = (document.getElementById('bk-mode') || {}).value || 'merge';
      var res = document.getElementById('bk-res');
      if (res) { res.className = 'bk-res'; res.innerHTML = escaparHTML(t('bk.previewing')); }
      nexusSb().then(function(sb) {
        return sb.rpc('import_library_backup', { p_backup: NEXUS.state._bkData, p_mode: mode, p_dry_run: true });
      }).then(function(r) {
        if (r.error) throw new Error(r.error.message);
        if (res) res.innerHTML = _bkResultHtml(r.data);
      }).catch(function(err) {
        if (res) { res.className = 'bk-res bk-res-danger'; res.innerHTML = escaparHTML(err && err.message ? err.message : t('bk.err')); }
      });
    }

    function restaurarBackup() {
      if (!NEXUS.state._bkData) return;
      var mode = (document.getElementById('bk-mode') || {}).value || 'merge';
      var res = document.getElementById('bk-res');
      // replace exige doble click (armado) — la primera vez solo avisa
      if (mode === 'replace' && !NEXUS.state._bkArmed) {
        NEXUS.state._bkArmed = true;
        var btn = document.getElementById('bk-restore-btn');
        if (btn) btn.innerHTML = '<svg class="ico ico-sm"><use href="#i-trash"/></svg> ' + escaparHTML(t('bk.confirmreplace'));
        if (res) { res.className = 'bk-res bk-warn'; res.style.display = 'block'; res.innerHTML = escaparHTML(t('bk.warnreplace')); }
        return;
      }
      if (res) { res.className = 'bk-res'; res.innerHTML = escaparHTML(t('bk.restoring')); }
      nexusSb().then(function(sb) {
        return sb.rpc('import_library_backup', { p_backup: NEXUS.state._bkData, p_mode: mode, p_dry_run: false });
      }).then(function(r) {
        if (r.error) throw new Error(r.error.message);
        showToast(t('bk.done'), 'success');
        NEXUS.state._bkData = null; NEXUS.state._bkArmed = false;
        setTimeout(nexusFadeReload, 900);
      }).catch(function(err) {
        if (res) { res.className = 'bk-res bk-res-danger'; res.innerHTML = escaparHTML(t('bk.err') + ': ' + (err && err.message ? err.message : '')); }
        showToast(t('bk.err'), 'error');
      });
    }

    // change delegation para el select de modo: el hidden input del
    // custom-select no lleva data-change (nexusCustomSelectWrap es
    // compartido) — listener directo por id, una vez por sesion
    document.addEventListener('change', function(e) {
      if (e.target && e.target.id === 'bk-mode') onBkModeChange();
    });
