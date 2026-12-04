// Calendario de lanzamientos — extraido de app.js (deuda: split)
    // ---- CALENDARIO DE LANZAMIENTOS ----
    // Dos fuentes: (a) items propios con fecha de estreno futura
    // (metadata.release_date -> it.fecha, todas las categorías) y
    // (b) sets TCG anunciados (Magic/Pokémon vía releases-calendar).
    // categorías = registry (nexusCatIds, core.js)
    NEXUS.state._calFilter = 'todas';
    NEXUS.state._calSets = null;   // null = sin cargar
    NEXUS.state._calSetsErr = false;
    // PRE-INIT DE ESTADO — todo NEXUS.state._x arriba (ver nota en app.js)
    NEXUS.state._nexusInstallPrompt = null;
    NEXUS.state._calSetsLoading = false;

    function _calParseFecha(f) {
      var m = String(f || '').match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
      if (!m) return null;
      var d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
      return isNaN(d.getTime()) ? null : d;
    }

    function _calUpcomingItems() {
      var hoy = new Date(); hoy.setHours(0, 0, 0, 0);
      var out = [];
      nexusCatIds().forEach(function(cat) {
        (NEXUS.state.itemsByCategory[cat] || []).forEach(function(it) {
          var d = _calParseFecha(it.fecha);
          if (!d || d < hoy) return;
          var wish = Object.keys(it).some(function(k) { return k.indexOf('deseado') === 0 && it[k]; });
          out.push({
            cat: cat, id: it.id, titulo: it.titulo || '', portada: it.portada || '',
            d: d, wish: wish
          });
        });
      });
      out.sort(function(a, b) { return a.d - b.d; });
      return out;
    }

    function abrirItemCalendario(cat, id) {
      cerrarCalendario();
      if (NEXUS.state.currentCategory !== cat) cambiarCategoria(cat);
      // polling hasta que EL ITEM exista en la categoría (no basta con que
      // la lista cargue — si la categoría está vacía o el item se borró,
      // antes se cerraba el calendario en silencio)
      var intentos = 0;
      var timer = setInterval(function() {
        intentos++;
        var lista = NEXUS.state.itemsByCategory[cat];
        var found = lista && lista.some(function(x) { return String(x.id) === String(id); });
        if (found) {
          clearInterval(timer);
          abrirModal(id);
        } else if (intentos > 30) {
          clearInterval(timer);
          showToast && showToast(t('touch.noitem'), 'warning');
        }
      }, 150);
    }

    function abrirCalendarioLanzamientos() {
      var m = document.getElementById('modal-calendario');
      var body = document.getElementById('calendario-body');
      body.innerHTML = '<div class="spinner spinner-center"></div>';
      nexusOverlayOpen('modal-calendario');

      // asegurar que todas las categorías estén cargadas (cache o red)
      var missing = nexusCatIds().filter(function(c) { return !NEXUS.state.itemsByCategory[c]; });
      if (!missing.length) { renderCalendarioView(); return; }
      var pending = missing.length, finished = false;
      var to = setTimeout(finish, 12000);
      function finish() {
        if (finished) return;
        finished = true; clearTimeout(to);
        renderCalendarioView();
      }
      missing.forEach(function(c) {
        var intentos = 0;
        var poll = setInterval(function() {
          intentos++;
          // tope ~10s: si la categoria nunca carga (fallo de red) el poll
          // no puede vivir para siempre — finish() ya renderiza a los 12s
          if (!NEXUS.state.itemsByCategory[c] && intentos <= 40) return;
          clearInterval(poll);
          if (--pending <= 0) finish();
        }, 250);
        try { cargarCategoria(c); } catch (e) { if (--pending <= 0) finish(); }
      });
    }

    function cerrarCalendario() {
      var m = document.getElementById('modal-calendario');
      m.style.opacity = '0';
      setTimeout(() => { if (m.style.opacity === '0') m.style.display = 'none'; }, 220);
    }

    // ---- MODAL INSTALAR APP (PWA) ----
    window.addEventListener('beforeinstallprompt', function(e) {
      e.preventDefault();
      NEXUS.state._nexusInstallPrompt = e;
    });
    window.addEventListener('appinstalled', function() { NEXUS.state._nexusInstallPrompt = null; });

    function nexusIsStandalone() {
      return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    }

    function instBlockHTML(titleKey, stepKeys) {
      var h = '<div class="inst-block"><div class="inst-block-title">' + escaparHTML(t(titleKey)) + '</div><ol class="inst-steps">';
      stepKeys.forEach(function(k) { h += '<li>' + escaparHTML(t(k)) + '</li>'; });
      return h + '</ol></div>';
    }

    function abrirModalInstall() {
      var m = document.getElementById('modal-install');
      var body = document.getElementById('inst-body');
      var btn = document.getElementById('inst-action-btn');
      var already = document.getElementById('inst-already');
      btn.style.display = 'none';
      already.style.display = 'none';
      body.innerHTML = '';

      if (nexusIsStandalone()) {
        already.style.display = 'block';
      } else {
        var ua = navigator.userAgent;
        var isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
        var isAndroid = /Android/i.test(ua);
        var isDesktopChromium = !isIOS && !isAndroid && /Chrome|Chromium|Edg\//.test(ua) && !/Firefox|OPR\//.test(ua);
        var canPrompt = !!NEXUS.state._nexusInstallPrompt;

        if (isIOS) {
          body.innerHTML = instBlockHTML('inst.ios.title', ['inst.ios.s1', 'inst.ios.s2', 'inst.ios.s3']);
        } else if (isAndroid) {
          body.innerHTML = instBlockHTML('inst.and.title', ['inst.and.m1', 'inst.and.m2', 'inst.and.m3']);
          if (canPrompt) btn.style.display = 'flex';
        } else if (isDesktopChromium) {
          body.innerHTML = instBlockHTML('inst.desk.title', ['inst.desk.s1', 'inst.desk.s2']);
          if (canPrompt) btn.style.display = 'flex';
        } else {
          body.innerHTML = '<p class="inst-note">' + escaparHTML(t('inst.other')) + '</p>';
        }
      }

      nexusOverlayOpen('modal-install');
    }

    function cerrarModalInstall() {
      var m = document.getElementById('modal-install');
      m.style.opacity = '0';
      setTimeout(() => { if (m.style.opacity === '0') m.style.display = 'none'; }, 220);
    }

    function instalarApp() {
      if (!NEXUS.state._nexusInstallPrompt) return;
      var p = NEXUS.state._nexusInstallPrompt;
      NEXUS.state._nexusInstallPrompt = null;
      p.prompt();
      p.userChoice.then(function() {});
    }

    function renderCalendarioView() {
      var body = document.getElementById('calendario-body');
      var items = _calUpcomingItems();
      var catsPresent = {};
      items.forEach(function(x) { catsPresent[x.cat] = true; });

      // chips: Todas + categorías con estrenos + Sets TCG
      var chips = '<button class="cal-chip' + (NEXUS.state._calFilter === 'todas' ? ' active' : '') + '" data-act="calSetFilter" data-args=\'' + nexusJQ(['todas']) + "'>" + escaparHTML(t('cal.all')) + '</button>';
      nexusCatIds().forEach(function(c) {
        if (!catsPresent[c]) return;
        chips += '<button class="cal-chip' + (NEXUS.state._calFilter === c ? ' active' : '') + '" data-act="calSetFilter" data-args=\'' + nexusJQ([c]) + "'>" +
          svgIcon(CAT_CONFIG[c].icon, 'ico-sm') + ' ' + escaparHTML(catText(c, 'label')) + '</button>';
      });
      chips += '<button class="cal-chip' + (NEXUS.state._calFilter === 'sets' ? ' active' : '') + '" data-act="calSetFilter" data-args=\'' + nexusJQ(['sets']) + "'>" +
        svgIcon('i-calendar', 'ico-sm') + ' ' + escaparHTML(t('cal.sets')) + '</button>';

      var listHtml = '';
      if (NEXUS.state._calFilter === 'sets') {
        listHtml = renderCalendarioSets();
      } else {
        var lista = items.filter(function(x) { return NEXUS.state._calFilter === 'todas' || x.cat === NEXUS.state._calFilter; });
        listHtml = renderCalendarioItemsHtml(lista);
      }
      body.innerHTML = '<div class="cal-chips">' + chips + '</div>' + listHtml;
    }

    function calSetFilter(f) {
      NEXUS.state._calFilter = f;
      if (f === 'sets' && NEXUS.state._calSets === null && !NEXUS.state._calSetsLoading) {
        cargarCalendarioSets();
        return; // renderCalendarioView se llama al terminar
      }
      renderCalendarioView();
    }

    function cargarCalendarioSets() {
      NEXUS.state._calSetsLoading = true;
      nexusSb().then(function(sb) {
        return sb.functions.invoke('releases-calendar', { body: { lang: NEXUS_LANG } });
      }).then(function(r) {
        if (r.error) throw new Error(r.error.message);
        NEXUS.state._calSets = (r.data && r.data.releases) || [];
        NEXUS.state._calSetsErr = false;
      }).catch(function() {
        // no fijar NEXUS.state._calSets=[] — null permite reintento al volver a pulsar el chip
        NEXUS.state._calSetsErr = true;
      }).then(function() {
        NEXUS.state._calSetsLoading = false;
        renderCalendarioView();
      });
    }

    function reintentarCalendarioSets() {
      NEXUS.state._calSetsErr = false;
      NEXUS.state._calSetsLoading = false;
      calSetFilter('sets');
    }

    function _calMonthLabel(dateObj) {
      return dateObj.toLocaleDateString(NEXUS_LANG === 'en' ? 'en-US' : 'es', { month: 'long', year: 'numeric' });
    }

    function _calDayLabel(dateObj) {
      return dateObj.toLocaleDateString(NEXUS_LANG === 'en' ? 'en-US' : 'es', { day: 'numeric', month: 'short' });
    }

    function renderCalendarioItemsHtml(lista) {
      if (!lista.length) {
        return nexusStateBox('empty', 'i-calendar', t('cal.itemsempty'), '');
      }
      var months = {}, order = [];
      lista.forEach(function(x) {
        var mk = x.d.getFullYear() + '-' + (x.d.getMonth() + 1);
        if (!months[mk]) { months[mk] = []; order.push(mk); }
        months[mk].push(x);
      });
      var h = '<div class="cal-list">';
      order.forEach(function(mk) {
        var first = months[mk][0].d;
        h += '<div><div class="cal-month">' + escaparHTML(_calMonthLabel(first)) + '</div>';
        months[mk].forEach(function(x) {
          var img = x.portada
            ? '<img class="cal-thumb" src="' + escaparHTML(x.portada) + '" alt="" loading="lazy">'
            : '<div class="cal-thumb-ph">' + svgIcon(CAT_CONFIG[x.cat].icon, 'ico-sm') + '</div>';
          h += '<div class="cal-row" role="button" tabindex="0" data-act="abrirItemCalendario" data-args=\'' + nexusJQ([x.cat, String(x.id)]) + '\'>' + img +
            '<div class="cal-info"><div class="cal-title">' + escaparHTML(x.titulo) + '</div>' +
            '<div class="cal-date">' + escaparHTML(_calDayLabel(x.d)) + '</div></div>' +
            (x.wish ? '<span class="cal-wish" title="' + escaparHTML(t('cal.wish')) + '">' + svgIcon('i-heart-fill', 'ico-sm') + '</span>' : '') +
            '<span class="cal-cat">' + svgIcon(CAT_CONFIG[x.cat].icon, 'ico-sm') + ' ' + escaparHTML(catText(x.cat, 'label')) + '</span>' +
            '</div>';
        });
        h += '</div>';
      });
      return h + '</div>';
    }

    function renderCalendarioSets() {
      if (NEXUS.state._calSetsErr) {
        return nexusStateBox('err', 'i-x', t('cal.err'), '', '<button class="sb-action" data-act="reintentarCalendarioSets">' + t('toast.reintentar') + '</button>');
      }
      if (NEXUS.state._calSets === null) {
        return '<div class="spinner spinner-center"></div>';
      }
      var releases = NEXUS.state._calSets || [];
      if (!releases.length) {
        return nexusStateBox('empty', 'i-calendar', t('cal.empty'), t('cal.emptydesc'));
      }
      var months = {}, order = [];
      releases.forEach(function(r) {
        var mk = String(r.release_date || '').slice(0, 7);
        if (!mk) return;
        if (!months[mk]) { months[mk] = []; order.push(mk); }
        months[mk].push(r);
      });
      var h = '<div class="cal-list">';
      order.forEach(function(mk) {
        var label = new Date(mk + '-02T00:00:00').toLocaleDateString(NEXUS_LANG === 'en' ? 'en-US' : 'es', { month: 'long', year: 'numeric' });
        h += '<div><div class="cal-month">' + escaparHTML(label) + '</div>';
        months[mk].forEach(function(r) {
          var d = new Date(String(r.release_date) + 'T00:00:00')
            .toLocaleDateString(NEXUS_LANG === 'en' ? 'en-US' : 'es', { day: 'numeric', month: 'short' });
          var isPokemon = r.source === 'pokemon';
          var img = r.image_url
            ? '<img class="cal-thumb" src="' + escaparHTML(r.image_url) + '" alt="" loading="lazy">'
            : '<div class="cal-thumb-ph">' + svgIcon('i-calendar', 'ico-sm') + '</div>';
          h += '<div class="cal-row">' + img +
            '<div class="cal-info"><div class="cal-title">' + escaparHTML(r.title) + '</div>' +
            '<div class="cal-date">' + escaparHTML(d) + '</div></div>' +
            '<span class="cal-badge ' + (isPokemon ? 'cal-badge-pokemon' : 'cal-badge-magic') + '">' +
              (isPokemon ? 'Pokémon' : 'Magic') + '</span>' +
            (nexusSafeHttpUrl(r.url) ? '<a class="cal-link" href="' + escaparHTML(nexusSafeHttpUrl(r.url)) + '" target="_blank" rel="noopener noreferrer" title="' + escaparHTML(t('cal.ver')) + '">' + svgIcon('i-chevron-right', 'ico-sm') + '</a>' : '') +
            '</div>';
        });
        h += '</div>';
      });
      return h + '</div>';
    }
