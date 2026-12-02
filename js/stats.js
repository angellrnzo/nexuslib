// Estadisticas — extraido de app.js (deuda: split)
    function renderizarEstadisticas() {
      var container = document.getElementById('stats-cards-container');
      nexusRenderStatsProfButtons();
      nexusRenderProfileHeader();
      nexusRenderChallenges();
      var pers = (NEXUS.state._personas || []).slice();
      if (NEXUS.state.currentStatsProfile !== 'ambos' && !pers.some(function(p) { return p.key === NEXUS.state.currentStatsProfile; })) {
        NEXUS.state.currentStatsProfile = 'ambos';
      }
      var selPers = NEXUS.state.currentStatsProfile === 'ambos' ? pers :
        pers.filter(function(p) { return p.key === NEXUS.state.currentStatsProfile; });
      var profTitulo = NEXUS.state.currentStatsProfile === 'ambos' ? t('st.todos') :
        (selPers[0] ? nexusPersonaDisplay(selPers[0].label || selPers[0].suffix) : t('st.todos'));

      var catsToProcess = NEXUS.state.currentStatsCategory === 'todas' ? ['Juegos', 'Peliculas_Series', 'Libros', 'Mangas', 'Coleccionables'] : [NEXUS.state.currentStatsCategory];
      var catTitulo = NEXUS.state.currentStatsCategory === 'todas' ? 'Global' : catText(NEXUS.state.currentStatsCategory, 'label');

      let totalElementos = 0;
      var stats = {};
      pers.forEach(function(p) { stats[p.suffix] = { comp: 0, proc: 0, wish: 0, suma: 0, cuenta: 0, horas: 0, horasComp: 0, compHoras: 0 }; });
      let distribucion = { Juegos: 0, 'Cine/Series': 0, Libros: 0, Mangas: 0, Coleccionables: 0 };

      ['Juegos', 'Peliculas_Series', 'Libros', 'Mangas', 'Coleccionables'].forEach(cat => {
        var lista = NEXUS.state.itemsByCategory[cat] || [];
        distribucion[cat === 'Peliculas_Series' ? 'Cine/Series' : (cat === 'Mangas' ? 'Mangas' : (cat === 'Libros' ? 'Libros' : (cat === 'Coleccionables' ? 'Coleccionables' : 'Juegos')))] = lista.length;
      });

      catsToProcess.forEach(cat => {
        var lista = NEXUS.state.itemsByCategory[cat] || [];
        totalElementos += lista.length;

        lista.forEach(it => {
          pers.forEach(function(p) {
            var s = p.suffix, st = stats[s];
            if (it['visible' + s] === false) return; // item privado para mi viewer: no contar
            var est = it['estado' + s] || 'No jugado';
            var nota = Number(it['estrellas' + s]) || 0;
            if (est === 'Completado') st.comp++;
            if (est === 'En proceso') st.proc++;
            if (it['deseado' + s]) st.wish++;
            if (nota > 0) { st.suma += nota; st.cuenta++; }
            var hs = Number(it['horas' + s]) || 0;
            st.horas += hs;
            if (cat === 'Juegos' && est === 'Completado' && hs > 0) { st.horasComp += hs; st.compHoras++; }
          });
        });
      });

      function agg(field) {
        return selPers.reduce(function(acc, p) { return acc + stats[p.suffix][field]; }, 0);
      }
      function aggNota() {
        var suma = 0, cuenta = 0;
        selPers.forEach(function(p) { suma += stats[p.suffix].suma; cuenta += stats[p.suffix].cuenta; });
        return cuenta > 0 ? (suma / cuenta).toFixed(1) : '0.0';
      }
      var valCompletados = agg('comp');
      var valProceso = agg('proc');
      var valDeseados = agg('wish');
      var notaMediaVal = aggNota();
      var valHoras = Math.round(agg('horas') * 10) / 10;

      function barraPersona(p, field) {
        var st = stats[p.suffix];
        var pct = totalElementos > 0 ? Math.round((st[field] / totalElementos) * 100) : 0;
        return '<div class="stat-bar-row">' +
          '<div class="stat-bar-labels"><span style="color:' + p.color + ';">' + nexusPersonaDot(p, 14) + ' ' +
          (multiPers ? vinculosEsc(p.label || p.key) + ': ' : '') + st[field] + '</span><span>' + pct + '%</span></div>' +
          '<div class="stat-bar-track"><div class="stat-bar-fill" style="width:' + pct + '%;background:' + p.color + ';"></div></div>' +
        '</div>';
      }
      var multiPers = selPers.length > 1;
      function barras(field) {
        return selPers.map(function(p) { return barraPersona(p, field); }).join('');
      }
      function lineasNota() {
        return selPers.map(function(p) {
          var st = stats[p.suffix];
          var media = st.cuenta > 0 ? st.suma / st.cuenta : 0;
          var pct = Math.min(100, Math.round(media / 10 * 100));
          return '<div class="nd-row">' +
            '<span class="nd-who">' + nexusPersonaDot(p, 14) + (multiPers ? '<span class="nd-name">' + vinculosEsc(p.label || p.key) + '</span>' : '') + '</span>' +
            '<span class="nd-track"><span class="nd-fill" style="width:' + pct + '%;"></span></span>' +
            '<span class="nd-val">' + svgIcon('i-star-half', 'ico-sm') + ' ' + media.toFixed(1) + '</span>' +
            '<span class="nd-meta">' + st.cuenta + ' ' + t('st.ratings') + '</span></div>';
        }).join('');
      }

      // ---- Phase 3.5A: Release Calendar (wishlist + fecha futura <=90d) ----
      var estrenos = nexusStatsEstrenos(selPers);

      // ---- Phase 3.5B: Balance del año + retos auto ----
      var anioActual = new Date().getFullYear();
      var balance = nexusStatsBalance(selPers, stats, anioActual);

      // ---- horas jugadas (solo si la vista incluye Juegos) ----
      var horasCard = nexusStatsHorasCard(selPers, stats, catsToProcess, valHoras, profTitulo);

      // preservar tarjeta abierta al re-renderizar (cambio de persona/categoría)
      var prevOpenIdx = -1;
      var prevCards = container.querySelectorAll('.stat-card');
      prevCards.forEach(function(c, i) { if (c.classList.contains('open')) prevOpenIdx = i; });
      container.dataset.filter = profTitulo + ' · ' + catTitulo;

      container.innerHTML = [
        nexusStatCard(t('st.total') + ' (' + escaparHTML(catTitulo) + ')', totalElementos, 'st.items', catTitulo, nexusStatsBreakdown(distribucion)),
        horasCard,
        nexusStatCard(t('st.comp'), valCompletados, 'st.compdesc', profTitulo, barras('comp')),
        nexusStatCard(t('st.proc'), valProceso, 'st.procdesc', profTitulo, barras('proc')),
        nexusStatCard(t('st.wish'), valDeseados, 'st.wishdesc', profTitulo, barras('wish')),
        nexusStatCard(t('st.avg'), svgIcon('i-star', 'ico-lg ico-gold') + ' ' + notaMediaVal + ' / 10', 'st.avgdesc', profTitulo, lineasNota()),
        nexusStatCard(t('st.balance') + ' (' + anioActual + ')', valCompletados, 'st.compacc', profTitulo,
          '<div class="br-cols"><div><div class="br-h">' + svgIcon('i-users', 'ico-sm') + ' ' + t('st.balperson') + '</div>' +
          '<div class="br-col-lines">' + balance.lineas + '</div></div>' +
          '<div><div class="br-h">' + svgIcon('i-trophy', 'ico-sm') + ' ' + t('st.retos') + '</div>' +
          '<div class="br-col-lines">' + balance.retos + '</div></div></div>', true),
        nexusStatCard(t('st.upcoming') + ' (' + anioActual + ')', estrenos.count, 'st.upcomingdesc', profTitulo, estrenos.html)
      ].filter(Boolean).join('');

      // desktop: restaurar la tarjeta abierta o abrir la primera (Total) por defecto
      if (nexusStatsIsDesktop()) {
        var cards = container.querySelectorAll('.stat-card');
        var target = (prevOpenIdx >= 0 && cards[prevOpenIdx]) ? cards[prevOpenIdx] : cards[0];
        if (target) { target.classList.add('open'); nexusStatsSyncDetail(target); }
      }
    }

    // tarjeta de estadisticas: titulo, valor, subtitulo (desc + perfil/cat)
    // y contenido desplegable
    function nexusStatCard(titulo, valor, descKey, subRight, inner, wide) {
      return '<div class="stat-card' + (wide ? ' stat-card-wide' : '') + '" data-act="toggleStatCard" data-self>' +
        '<div class="stat-card-header">' +
          '<div class="stat-card-title">' + titulo + '</div>' +
          '<span class="stat-toggle-lbl">' + t('st.expand') + ' ' + svgIcon('i-chevron-down', 'ico-sm') + '</span>' +
        '</div>' +
        '<div class="stat-card-value">' + valor + '</div>' +
        '<div class="stat-card-sub"><span>' + t(descKey) + '</span><span>' + escaparHTML(subRight) + '</span></div>' +
        '<div class="stat-accordion-content"><div class="sac-inner">' + inner + '</div></div>' +
      '</div>';
    }

    // desglose por categoria dentro de la tarjeta "Total"
    function nexusStatsBreakdown(distribucion) {
      return '<div style="font-size:11px;color:var(--muted);margin-bottom:2px;">' + t('st.breakdown') + '</div>' +
        '<div class="stat-detail-line">' + svgIcon('i-gamepad', 'ico-sm') + ' ' + escaparHTML(catText('Juegos', 'label')) + ': <strong>' + distribucion.Juegos + '</strong></div>' +
        '<div class="stat-detail-line">' + svgIcon('i-film', 'ico-sm') + ' ' + escaparHTML(catText('Peliculas_Series', 'label')) + ': <strong>' + distribucion['Cine/Series'] + '</strong></div>' +
        '<div class="stat-detail-line">' + svgIcon('i-book', 'ico-sm') + ' ' + escaparHTML(catText('Libros', 'label')) + ': <strong>' + distribucion.Libros + '</strong></div>' +
        '<div class="stat-detail-line">' + svgIcon('i-manga', 'ico-sm') + ' ' + escaparHTML(catText('Mangas', 'label')) + ': <strong>' + distribucion.Mangas + '</strong></div>' +
        '<div class="stat-detail-line">' + svgIcon('i-star', 'ico-sm') + ' ' + escaparHTML(catText('Coleccionables', 'label')) + ': <strong>' + distribucion.Coleccionables + '</strong></div>' +
        nexusStatsCatBar(distribucion);
    }

    // barra apilada por categoria + leyenda (dentro del detalle de Total)
    function nexusStatsCatBar(distribucion) {
      var total = Object.keys(distribucion).reduce(function(a, k) { return a + (distribucion[k] || 0); }, 0);
      if (!total) return '';
      var segs = [
        ['Juegos', 'var(--accent)', 'i-gamepad'],
        ['Cine/Series', 'var(--talmai-color)', 'i-film'],
        ['Libros', 'var(--gold)', 'i-book'],
        ['Mangas', '#34d399', 'i-manga'],
        ['Coleccionables', '#8b5cf6', 'i-star']
      ];
      var bar = '', leg = '';
      segs.forEach(function(s) {
        var n = distribucion[s[0]] || 0;
        var pct = Math.round(n / total * 1000) / 10;
        if (!n) return;
        bar += '<i style="width:' + pct + '%;background:' + s[1] + ';"></i>';
        leg += '<span class="scl-item">' + svgIcon(s[2], 'ico-sm') + ' ' + escaparHTML(catText(s[0] === 'Cine/Series' ? 'Peliculas_Series' : s[0], 'label')) + ' <b>' + n + '</b></span>';
      });
      return '<div class="stat-catbar">' + bar + '</div><div class="stat-catbar-legend">' + leg + '</div>';
    }

    // estrenos: wishlist con fecha futura <=90 dias
    function nexusStatsEstrenos(selPers) {
      function nexusParseFecha(f) {
        var m = String(f || '').match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
        if (!m) return null;
        var d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
        return isNaN(d.getTime()) ? null : d;
      }
      var ahora35 = new Date();
      var limite35 = new Date(ahora35.getTime() + 90 * 86400000);
      var proximos35 = [], sinFecha35 = 0;
      ['Juegos', 'Peliculas_Series', 'Libros', 'Mangas', 'Coleccionables'].forEach(function(cat) {
        (NEXUS.state.itemsByCategory[cat] || []).forEach(function(it) {
          var enWishlist = selPers.some(function(p) { return it['deseado' + p.suffix]; });
          if (!enWishlist) return;
          var d = nexusParseFecha(it.fecha);
          if (!d || d < ahora35) { if (!d) sinFecha35++; return; }
          if (d <= limite35) proximos35.push({ it: it, cat: cat, d: d });
        });
      });
      proximos35.sort(function(a, b) { return a.d - b.d; });
      var iconoCat = { Juegos: 'i-gamepad', Peliculas_Series: 'i-film', Libros: 'i-book', Mangas: 'i-manga', Coleccionables: 'i-star' };
      var listaEstrenos = proximos35.slice(0, 12).map(function(x) {
        return '<div class="stat-detail-line">' + svgIcon(iconoCat[x.cat], 'ico-sm') + ' ' +
          '<strong>' + x.d.toLocaleDateString(NEXUS_LANG === 'en' ? 'en-US' : 'es', { day: 'numeric', month: 'short' }) + '</strong> — ' +
          escaparHTML(x.it.titulo) + ' <span class="txt-muted">(' + escaparHTML(catText(x.cat, 'label')) + ')</span></div>';
      }).join('');
      if (proximos35.length > 12) listaEstrenos += '<div class="stat-detail-line txt-muted">' + tf('st.more', { n: proximos35.length - 12 }) + '</div>';
      if (sinFecha35 > 0) listaEstrenos += '<div class="stat-detail-line" style="color:var(--muted);margin-top:4px;">' + svgIcon('i-note', 'ico-sm') + ' ' + tf('st.nofecha', { n: sinFecha35 }) + '</div>';
      if (!listaEstrenos) listaEstrenos = '<div class="stat-detail-line txt-muted">' + t('st.noup') + '</div>';
      return { count: proximos35.length, html: listaEstrenos };
    }

    // balance del año por persona + retos auto-sugeridos
    function nexusStatsBalance(selPers, stats, anioActual) {
      var lineasBalance = selPers.map(function(p) {
        var st = stats[p.suffix];
        var pctWish = (st.comp + st.wish) > 0 ? Math.round((st.comp / (st.comp + st.wish)) * 100) : 0;
        var mediaB = st.cuenta > 0 ? (st.suma / st.cuenta).toFixed(1) : '0.0';
        return '<div class="br-person">' +
          '<div class="br-person-head">' + nexusPersonaDot(p, 14) + ' ' + vinculosEsc(p.label || p.key) + '</div>' +
          '<div class="br-chips">' +
            '<span class="br-chip"><b>' + st.comp + '</b> ' + t('st.comp_lc') + '</span>' +
            '<span class="br-chip"><b>' + st.proc + '</b> ' + t('st.proc_lc') + '</span>' +
            '<span class="br-chip"><b>' + st.wish + '</b> ' + t('st.wish_lc') + '</span>' +
          '</div>' +
          '<div class="br-sub">' + svgIcon('i-star-half', 'ico-sm') + ' ' + mediaB + '/10 · ' +
            '<span class="txt-muted">' + tf('st.backlog', { n: pctWish }) + '</span></div>' +
        '</div>';
      }).join('');
      var retosAuto = selPers.map(function(p) {
        var st = stats[p.suffix];
        var metas = [];
        if (st.wish > 0) metas.push({ txt: tf('st.retowish', { n: Math.min(st.wish, 5) }), ok: false });
        if (st.comp < 10) metas.push({ txt: tf('st.retocomp', { y: anioActual }), ok: false });
        if (st.cuenta > 0 && st.suma / st.cuenta < 7) metas.push({ txt: t('st.retorate'), ok: false });
        if (!metas.length) metas.push({ txt: t('st.retosobra'), ok: true });
        return '<div class="br-person">' +
          '<div class="br-person-head">' + nexusPersonaDot(p, 14) + ' ' + vinculosEsc(p.label || p.key) + '</div>' +
          metas.map(function(m) { return '<div class="br-reto' + (m.ok ? ' ok' : '') + '">' + svgIcon(m.ok ? 'i-check' : 'i-target', 'ico-sm') + ' ' + m.txt + '</div>'; }).join('') +
        '</div>';
      }).join('');
      return { lineas: lineasBalance, retos: retosAuto };
    }

    // tarjeta "Horas Jugadas" — solo cuando la vista incluye Juegos
    function nexusStatsHorasCard(selPers, stats, catsToProcess, valHoras, profTitulo) {
      if (catsToProcess.indexOf('Juegos') === -1) return '';
      var lineasHoras = selPers.map(function(p) {
        var st = stats[p.suffix];
        var h = Math.round(st.horas * 10) / 10;
        var avg = st.compHoras > 0 ? ' <span class="txt-muted">' + tf('st.havg', { h: Math.round(st.horasComp / st.compHoras * 10) / 10 }) + '</span>' : '';
        return '<div class="stat-detail-line">' + nexusPersonaDot(p, 14) + ' ' +
          vinculosEsc(p.label || p.key) + ': <strong>' + h + ' h</strong>' + avg + '</div>';
      }).join('');
      return nexusStatCard(t('st.horas'), svgIcon('i-clock', 'ico-lg') + ' ' + valHoras + ' h', 'st.horasdesc', profTitulo, lineasHoras);
    }
