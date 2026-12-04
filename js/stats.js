// Estadisticas — extraido de app.js (deuda: split)
    // debounce: entrar a Estadisticas precarga 5 categorias y cada fetch
    // re-dispara el render — agrupar las rafagas en un solo render
    var _statsRenderTimer = null;
    function renderizarEstadisticas() {
      if (_statsRenderTimer) return;
      _statsRenderTimer = setTimeout(function() {
        _statsRenderTimer = null;
        nexusStatsRenderNow();
      }, 80);
    }
    function nexusStatsRenderNow() {
      var container = document.getElementById('stats-cards-container');
      var pers = (NEXUS.state._personas || []).slice();
      if (NEXUS.state.currentStatsProfile !== 'ambos' && !pers.some(function(p) { return p.key === NEXUS.state.currentStatsProfile; })) {
        NEXUS.state.currentStatsProfile = 'ambos';
      }
      nexusRenderStatsProfButtons();
      nexusRenderProfileHeader();
      nexusRenderChallenges();
      var selPers = NEXUS.state.currentStatsProfile === 'ambos' ? pers :
        pers.filter(function(p) { return p.key === NEXUS.state.currentStatsProfile; });
      var profTitulo = NEXUS.state.currentStatsProfile === 'ambos' ? t('st.todos') :
        (selPers[0] ? nexusPersonaDisplay(selPers[0].label || selPers[0].suffix) : t('st.todos'));

      var catsToProcess = NEXUS.state.currentStatsCategory === 'todas' ? nexusCatIds() : [NEXUS.state.currentStatsCategory];
      var catTitulo = NEXUS.state.currentStatsCategory === 'todas' ? 'Global' : catText(NEXUS.state.currentStatsCategory, 'label');

      let totalElementos = 0;
      var stats = {};
      pers.forEach(function(p) { stats[p.suffix] = { comp: 0, proc: 0, wish: 0, suma: 0, cuenta: 0, horas: 0, horasComp: 0, compHoras: 0 }; });
      let distribucion = {};

      nexusCatIds().forEach(cat => {
        var lista = NEXUS.state.itemsByCategory[cat] || [];
        distribucion[cat] = (distribucion[cat] || 0) + lista.length;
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
      var totEnSeguimiento = valCompletados + valProceso + valDeseados;

      function barraPersona(p, field) {
        var st = stats[p.suffix];
        var pct = totalElementos > 0 ? Math.round((st[field] / totalElementos) * 100) : 0;
        return '<div class="stat-bar-row">' +
          '<div class="stat-bar-labels"><span style="color:' + p.color + ';">' + nexusPersonaDot(p, 14) + ' ' +
          (multiPers ? vinculosEsc(p.label || p.key) + ': ' : '') + st[field] + '</span><span>' + pct + '%</span></div>' +
          '<div class="stat-bar-track"><div class="stat-bar-fill" style="transform:scaleX(' + (pct / 100) + ');background:' + p.color + ';"></div></div>' +
        '</div>';
      }
      var multiPers = selPers.length > 1;
      var FIELD_LC = { comp: 'st.comp_lc', proc: 'st.proc_lc', wish: 'st.wish_lc' };
      // esqueleto comun: filas por persona + zona de grafica + pie con leyenda
      function barras(field) {
        var rows = selPers.map(function(p) { return barraPersona(p, field); }).join('');
        var sumF = selPers.reduce(function(a, p) { return a + (stats[p.suffix][field] || 0); }, 0) || 1;
        var bar = '', leg = '';
        selPers.forEach(function(p) {
          var v = stats[p.suffix][field] || 0;
          var pct = Math.round(v / sumF * 1000) / 10;
          if (v > 0) bar += '<i style="width:' + pct + '%;background:' + p.color + ';"></i>';
          leg += '<span class="sd-lg"><i class="act-dot" style="background:' + p.color + ';"></i>' +
            vinculosEsc(p.label || p.key) + ' <b>' + pct + '%</b></span>';
        });
        return rows +
          '<div class="sd-chart"><div class="share-bar">' + bar + '</div></div>' +
          '<div class="sd-foot"><span class="sd-legend">' + leg + '</span>' +
          '<span><b>' + Math.round(sumF) + '</b> ' + t(FIELD_LC[field] || 'st.items') + '</span></div>';
      }
      function lineasNota() {
        return selPers.map(function(p) {
          var st = stats[p.suffix];
          var media = st.cuenta > 0 ? st.suma / st.cuenta : 0;
          var pct = Math.min(100, Math.round(media / 10 * 100));
          return '<div class="nd-row">' +
            '<span class="nd-who">' + nexusPersonaDot(p, 14) + (multiPers ? '<span class="nd-name">' + vinculosEsc(p.label || p.key) + '</span>' : '') + '</span>' +
            '<span class="nd-track"><span class="nd-fill" style="transform:scaleX(' + (pct / 100) + ');"></span></span>' +
            '<span class="nd-val">' + svgIcon('i-star-half', 'ico-sm') + ' ' + media.toFixed(1) + '</span>' +
            '<span class="nd-meta">' + st.cuenta + ' ' + t('st.ratings') + '</span></div>';
        }).join('');
      }

      // ---- actividad + balance (feed global de 380d) ----
      var anioActual = new Date().getFullYear();
      var esGlobal = NEXUS.state.currentStatsCategory === 'todas';
      var sparkMount = esGlobal ? '<div class="sd-chart" id="act-spark-body"></div>' : '';
      var balance = nexusStatsBalance(selPers, stats, anioActual, esGlobal);
      var horasCard = nexusStatsHorasCard(selPers, stats, catsToProcess, valHoras, profTitulo, sparkMount);

      // segmented control de Progreso (comp/proc/wish en una sola tarjeta)
      var seg = NEXUS.state.statsSeg || 'comp';
      if (['comp', 'proc', 'wish'].indexOf(seg) === -1) seg = 'comp';
      NEXUS.state.statsSeg = seg;
      var segBtns = ['comp', 'proc', 'wish'].map(function(f) {
        return '<button class="yo-seg-b' + (f === seg ? ' on' : '') + '" data-act="statsSegSet" data-args=\'["' + f + '"]\'>' +
          escaparHTML(t(f === 'wish' ? 'st.segwish' : 'st.' + f)) + '</button>';
      }).join('');

      // heatmap: ventana 30/90d (estado + re-render sin refetch)
      var heatDays = NEXUS.state.statsActDays || 30;
      if (heatDays !== 90) heatDays = 30;
      NEXUS.state.statsActDays = heatDays;
      var heatDaysBtns = [30, 90].map(function(d) {
        return '<button class="yo-chip' + (d === heatDays ? ' on' : '') + '" data-act="statsActDays" data-args="[' + d + ']">' + d + 'd</button>';
      }).join('');

      // ---- bloque resumen "¿Cómo voy?" (siempre visible, no acordeon) ----
      function yoStat(lbl, val, deltaId) {
        return '<div class="yo-stat"><div class="yo-stat-n">' + val + '</div>' +
          '<div class="yo-stat-l">' + escaparHTML(lbl) + '</div>' +
          (deltaId ? '<div class="yo-stat-d" id="' + deltaId + '"></div>' : '') + '</div>';
      }
      var resumenHtml =
        '<div class="yo-resumen">' +
          '<div class="yo-res-head"><span class="yo-q">' + escaparHTML(t('yo.how')) + '</span>' +
            '<span class="yo-res-sub">' + escaparHTML(profTitulo + ' · ' + catTitulo) + '</span></div>' +
          '<div class="yo-stats4">' +
            yoStat(t('st.comp_lc'), valCompletados, 'res-comp-delta') +
            yoStat(t('st.proc_lc'), valProceso, null) +
            yoStat(t('st.wish_lc'), valDeseados, null) +
            yoStat(t('st.avg'), notaMediaVal, null) +
          '</div>' +
        '</div>';

      // ---- bloque "¿Qué sigue?" — items reales en curso / deseados ----
      var nextHtml = nexusStatsNextHtml(catsToProcess, selPers, catTitulo);

      // tarjeta Actividad: racha + semana + heatmap — siempre visible
      // (el feed es global; con categoria filtrada se avisa en el pie)
      var actCard = nexusStatCard(t('st.acttitle'), '<span id="act-val">—</span>', 'st.actdesc', profTitulo,
        '<div class="yo-act-top" id="act-top"></div>' +
        '<div id="act-week-rows"></div>' +
        '<div id="act-week-body"></div>' +
        '<div class="yo-heat-bar"><span class="yo-heat-lbl">' + t('st.actheat') + '</span>' +
          '<span class="yo-heat-days">' + heatDaysBtns + '</span></div>' +
        '<div id="act-heat-body"></div>',
        true, 'act');

      // tarjeta Progreso: segmented comp/proc/wish + barras por persona
      var progCard = nexusStatCard(t('st.prog'), totEnSeguimiento, 'st.progdesc', profTitulo,
        '<div class="yo-seg">' + segBtns + '</div>' + barras(seg), null, 'prog');

      // tarjeta Balance: personas lado a lado + diferencia + progreso
      var balanceCard = nexusStatCard(t('st.balance') + ' (' + anioActual + ')', valCompletados, 'st.compacc', profTitulo,
        '<div class="br-pgrid">' + balance.lineas + '</div>' + balance.vs + balance.prog, true, 'balance');

      // preservar tarjetas abiertas al re-renderizar (cambio de persona/categoria/seg)
      var prevOpenKeys = [];
      container.querySelectorAll('.stat-card.open').forEach(function(c) {
        if (c.dataset.stat) prevOpenKeys.push(c.dataset.stat);
      });
      container.dataset.filter = profTitulo + ' · ' + catTitulo;

      container.innerHTML = [
        resumenHtml,
        nexusStatCard(t('st.total') + ' (' + escaparHTML(catTitulo) + ')', totalElementos, 'st.items', catTitulo,
          '<div class="sd-chart">' + nexusStatsBreakdown(distribucion) + '</div>', null, 'total'),
        progCard,
        nextHtml,
        actCard,
        horasCard,
        nexusStatCard(t('st.avg'), svgIcon('i-star', 'ico-lg ico-gold') + ' ' + notaMediaVal + ' / 10', 'st.avgdesc', profTitulo, lineasNota(), null, 'avg'),
        balanceCard
      ].filter(Boolean).join('');

      // desktop: restaurar la tarjeta abierta (por clave, no por indice —
      // el set de tarjetas cambia con la categoria) o abrir Total por defecto
      // solo la primera vez; si el usuario cerro el panel, respetarlo
      if (nexusStatsIsDesktop()) {
        var target = null;
        if (prevOpenKeys.length) target = container.querySelector('.stat-card[data-stat="' + prevOpenKeys[0] + '"]');
        if (!target && !NEXUS.state._statsPanelClosed) target = container.querySelector('.stat-card[data-stat="total"]') || container.querySelector('.stat-card');
        if (target) { target.classList.add('open'); nexusStatsSyncDetail(target); }
      } else {
        // movil: el acordeon permite varias abiertas — restaurarlas todas
        prevOpenKeys.forEach(function(k) {
          var c = container.querySelector('.stat-card[data-stat="' + k + '"]');
          if (c) c.classList.add('open');
        });
      }

      nexusStatsLoadActivity(selPers);
    }

    // los ids del detalle son unicos: la copia del panel desktop lleva
    // prefijo sdp- (ver nexusStatsSyncDetail) — lookup directo
    function nexusActEl(id) {
      return document.getElementById(id);
    }
    function nexusActAnyMount() {
      return nexusActEl('act-week-body') || nexusActEl('act-week-rows') || nexusActEl('act-spark-body') || nexusActEl('act-heat-body');
    }

    // ---- feed de actividad (RPC get_activity_feed, cache 60s) ----
    async function nexusStatsLoadActivity(selPers) {
      if (!nexusActAnyMount()) return;
      // token de generacion: si el usuario cambia perfil/categoria mientras
      // el RPC vuela, el render stale se descarta
      var gen = (NEXUS.state._actGen = (NEXUS.state._actGen || 0) + 1);
      var valEl = document.getElementById('act-val');
      try {
        var st = NEXUS.state._actFeed;
        if (!st || (Date.now() - st.ts) > 60000) {
          var sb = await nexusSb();
          var r = await sb.rpc('get_activity_feed', { p_days: 380 });
          if (r.error) throw new Error(r.error.message);
          NEXUS.state._actFeed = { ts: Date.now(), rows: r.data || [] };
        }
        if (gen === NEXUS.state._actGen) nexusStatsRenderActivity(NEXUS.state._actFeed.rows, selPers);
      } catch (e) {
        if (gen !== NEXUS.state._actGen) return;
        var wb = nexusActEl('act-week-body');
        var wr = nexusActEl('act-week-rows');
        if (wb) wb.innerHTML = '<div class="stat-detail-line txt-muted">' + t('st.actnone') + '</div>';
        if (wr) wr.innerHTML = '';
        if (valEl) valEl.textContent = '—';
      }
    }

    function nexusStatsRenderActivity(rows, selPers) {
      var weekBody = nexusActEl('act-week-body');
      var weekRows = nexusActEl('act-week-rows');
      var sparkBody = nexusActEl('act-spark-body');
      var heatBody = nexusActEl('act-heat-body');
      if (!weekBody && !sparkBody && !heatBody && !weekRows) return;
      var valEl = document.getElementById('act-val');
      var sufs = (selPers || []).map(function(p) { return p.suffix; });
      var pcolor = {};
      (selPers || []).forEach(function(p) { pcolor[p.suffix] = p.color || 'var(--accent)'; });

      // mapa day -> suf -> {u,d}
      var days = {};
      (rows || []).forEach(function(r) {
        if (sufs.indexOf(r.suf) === -1) return;
        var d = days[r.day] || (days[r.day] = {});
        var s = d[r.suf] || (d[r.suf] = { u: 0, d: 0 });
        s.u += Number(r.upd) || 0;
        s.d += Number(r.done) || 0;
      });
      function keyOff(off) {
        var d = new Date();
        d.setUTCDate(d.getUTCDate() - off);
        return d.toISOString().slice(0, 10);
      }
      function dayTot(dd) {
        var t = 0;
        sufs.forEach(function(s) { t += ((dd || {})[s] || {}).u || 0; });
        return t;
      }
      // ultimos 7 dias
      var week = [], tot7 = 0;
      for (var i = 6; i >= 0; i--) {
        var k = keyOff(i), dd = days[k] || {};
        var t7 = dayTot(dd); tot7 += t7;
        week.push({ k: k, dd: dd, tot: t7 });
      }
      if (valEl) valEl.textContent = tot7;
      // heatmap NxN dias (statsActDays: 30/90) — celdas con fecha real para tooltip
      var heatN = (NEXUS.state.statsActDays === 90) ? 90 : 30;
      var heat = [], maxH = 1;
      for (var j = heatN - 1; j >= 0; j--) {
        var kj = keyOff(j);
        var v = dayTot(days[kj]);
        heat.push({ v: v, k: kj });
        if (v > maxH) maxH = v;
      }
      // completados 30d vs 30d anteriores (delta del resumen)
      var done30 = 0, donePrev = 0;
      for (var j2 = 0; j2 < 60; j2++) {
        var dd2 = days[keyOff(j2)] || {};
        var ddn = 0;
        sufs.forEach(function(s) { ddn += ((dd2[s] || {}).d) || 0; });
        if (j2 < 30) done30 += ddn; else donePrev += ddn;
      }
      var resDelta = document.getElementById('res-comp-delta');
      if (resDelta) {
        var dd = done30 - donePrev;
        resDelta.textContent = (dd > 0 ? '+' : '') + dd;
        resDelta.className = 'yo-stat-d ' + (dd > 0 ? 'up' : (dd < 0 ? 'dn' : ''));
      }
      // sparkline 12 meses
      var months = {};
      (rows || []).forEach(function(r) {
        if (sufs.indexOf(r.suf) === -1 || !r.day) return;
        var mk = String(r.day).slice(0, 7);
        months[mk] = (months[mk] || 0) + (Number(r.upd) || 0) + (Number(r.done) || 0);
      });
      var mkeys = [];
      var now = new Date();
      for (var m = 11; m >= 0; m--) {
        var md = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - m, 1));
        mkeys.push(md.toISOString().slice(0, 7));
      }
      var mvals = mkeys.map(function(k) { return months[k] || 0; });

      var hasData = tot7 > 0 || maxH > 1 || mvals.some(function(v) { return v > 0; });
      if (valEl) valEl.textContent = hasData ? tot7 : '0';
      if (!hasData) {
        if (weekBody) weekBody.innerHTML = '<div class="stat-detail-line txt-muted">' + t('st.actnone') + '</div>';
        if (weekRows) weekRows.innerHTML = '';
        if (sparkBody) sparkBody.innerHTML = '';
        if (heatBody) heatBody.innerHTML = '';
        var topEl0 = nexusActEl('act-top');
        if (topEl0) topEl0.innerHTML = '';
      } else {
        // mejor dia de la semana + racha actual (dias consecutivos con actividad)
        var best = week[0];
        week.forEach(function(w) { if (w.tot > best.tot) best = w; });
        var bestName = new Date(best.k + 'T00:00:00Z')
          .toLocaleDateString(NEXUS_LANG === 'en' ? 'en-US' : 'es-ES', { weekday: 'long' });
        var streak = 0;
        for (var sOff = (dayTot(days[keyOff(0)]) > 0 ? 0 : 1); sOff < 400; sOff++) {
          if (dayTot(days[keyOff(sOff)]) > 0) streak++; else break;
        }
        var weekNote = tf('st.weeknote', { d: bestName, n: best.tot, s: streak });
        // chips superiores: racha + acciones de la semana
        var topEl = nexusActEl('act-top');
        if (topEl) {
          topEl.innerHTML =
            '<span class="yo-chip on yo-streak">' + svgIcon('i-zap', 'ico-sm') + ' ' + tf('st.streakn', { n: streak }) + '</span>' +
            '<span class="yo-chip">' + svgIcon('i-bell', 'ico-sm') + ' ' + tot7 + ' ' + t('st.act') + '</span>';
        }
        // filas por persona (mismo patron que Horas/Completados): nombre +
        // total 7d a la izquierda, % a la derecha, barra con color de persona
        if (weekRows) {
          weekRows.innerHTML = (selPers || []).map(function(p) {
            var tp = 0;
            week.forEach(function(w) { tp += ((w.dd[p.suffix] || {}).u) || 0; });
            var pp = tot7 > 0 ? Math.round(tp / tot7 * 100) : 0;
            return '<div class="stat-bar-row">' +
              '<div class="stat-bar-labels"><span style="color:' + (p.color || 'var(--accent)') + ';">' +
              nexusPersonaDot(p, 14) + ' ' + vinculosEsc(p.label || p.key) + ': <strong>' + tp + '</strong></span>' +
              '<span>' + pp + '%</span></div>' +
              '<div class="stat-bar-track"><div class="stat-bar-fill" style="transform:scaleX(' + (pp / 100) + ');background:' + (p.color || 'var(--accent)') + ';"></div></div>' +
            '</div>';
          }).join('');
        }
        if (weekBody) weekBody.innerHTML =
          '<div class="sd-chart">' + nexusActWeekAreaHtml(week, sufs, pcolor) + '</div>' +
          '<div class="sd-foot"><span>' + weekNote + '</span><span><b>' + tot7 + '</b> ' + t('st.act') + '</span></div>';
        if (sparkBody) sparkBody.innerHTML = nexusActSparkWrapHtml(mvals, mkeys);
        if (heatBody) {
          var locH = NEXUS_LANG === 'en' ? 'en-US' : 'es-ES';
          heatBody.innerHTML =
            '<div class="mini-heat yo-heat">' + heat.map(function(c) {
              var lvl = c.v === 0 ? '' : (c.v / maxH <= 0.33 ? ' l1' : (c.v / maxH <= 0.66 ? ' l2' : ' l3'));
              var dTxt = new Date(c.k + 'T00:00:00Z').toLocaleDateString(locH, { day: 'numeric', month: 'short' });
              return '<i class="' + lvl.trim() + '" title="' + escaparHTML(dTxt) + ' — ' + c.v + '"></i>';
            }).join('') + '</div>' +
            '<div class="heat-scale" style="margin-top:8px;"><i>' + t('st.actless') + '</i>' +
            '<b class="hs-0"></b><b class="hs-1"></b><b class="hs-2"></b><b class="hs-3"></b>' +
            '<i>' + t('st.actmost') + '</i></div>' +
            '<div class="chart-note">' + tf('st.actdone', { n: done30 }) + '</div>' +
            (NEXUS.state.currentStatsCategory !== 'todas'
              ? '<div class="chart-note txt-muted">' + escaparHTML(t('st.actglobal')) + '</div>' : '');
        }
      }
      // mini-sparks por persona dentro de Balance y Retos (30d de actividad)
      var openCard0 = document.querySelector('#stats-cards-container .stat-card.open');
      (selPers || []).forEach(function(p) {
        var mount = (openCard0 && openCard0.querySelector('[data-brspark="' + p.suffix + '"]')) ||
          document.querySelector('[data-brspark="' + p.suffix + '"]');
        if (!mount) return;
        var pv = [];
        for (var k = 29; k >= 0; k--) {
          var dkv = days[keyOff(k)] || {};
          pv.push(((dkv[p.suffix] || {}).u || 0) + ((dkv[p.suffix] || {}).d || 0));
        }
        if (!pv.some(function(v) { return v > 0; })) { mount.innerHTML = ''; return; }
        mount.innerHTML = nexusActAreaWrap(pv, '', '', '', null, p.color || 'var(--accent)');
      });
      // si una tarjeta con graficas sigue abierta, resincronizar el panel
      var openCard = document.querySelector('#stats-cards-container .stat-card.open');
      if (openCard && openCard.querySelector('#act-week-body, #act-week-rows, #act-spark-body, #act-heat-body')) {
        nexusStatsSyncDetail(openCard);
      }
    }

    // grafica de area generica (mismo lenguaje que la sparkline de Horas):
    // degradado, gridlines, pico dorado y etiquetas en el pie.
    // `series` (opcional): [{vals, color}] dibuja una linea por persona.
    // `color` (opcional): color de la linea/area principal (default accent)
    function nexusActAreaWrap(vals, lblStart, lblEnd, peakText, series, color) {
      var W = 200, H = 44, base = H - 3;
      var col = color || 'var(--accent)';
      var max = Math.max.apply(null, vals.concat([1])), min = Math.min.apply(null, vals);
      var rng = (max - min) || 1;
      var pts = vals.map(function(v, i) {
        var x = 4 + (i / (vals.length - 1 || 1)) * (W - 8);
        var y = base - 6 - ((v - min) / rng) * (H - 14);
        return { x: x, y: y, v: v };
      });
      var line = pts.map(function(p) { return p.x.toFixed(1) + ',' + p.y.toFixed(1); }).join(' ');
      var area = 'M' + pts[0].x.toFixed(1) + ',' + base + ' L' + line.split(' ').join(' L') + ' L' + pts[pts.length - 1].x.toFixed(1) + ',' + base + ' Z';
      var peak = pts[0];
      pts.forEach(function(p) { if (p.v > peak.v) peak = p; });
      var uid = 'spk' + Math.random().toString(36).slice(2, 8);
      // series por persona: mismos puntos x, escala compartida con el total
      var seriesSvg = '';
      if (series && series.length) {
        series.forEach(function(s) {
          var sp = (s.vals || []).map(function(v, i) {
            var x = 4 + (i / (vals.length - 1 || 1)) * (W - 8);
            var y = base - 6 - ((v - min) / rng) * (H - 14);
            return x.toFixed(1) + ',' + y.toFixed(1);
          }).join(' ');
          seriesSvg += '<polyline fill="none" stroke="' + (s.color || 'var(--accent)') + '" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" points="' + sp + '"/>';
        });
      }
      return '<div class="spark-wrap">' +
        '<svg class="spark" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none">' +
        '<defs><linearGradient id="' + uid + '" x1="0" y1="0" x2="0" y2="1">' +
        '<stop offset="0%" stop-color="' + col + '" stop-opacity="0.28"/>' +
        '<stop offset="100%" stop-color="' + col + '" stop-opacity="0"/></linearGradient></defs>' +
        '<line x1="0" y1="12" x2="' + W + '" y2="12" stroke="var(--border)" stroke-width="1" stroke-dasharray="3 4"/>' +
        '<line x1="0" y1="28" x2="' + W + '" y2="28" stroke="var(--border)" stroke-width="1" stroke-dasharray="3 4"/>' +
        '<path d="' + area + '" fill="url(#' + uid + ')"/>' +
        (seriesSvg || '<polyline fill="none" stroke="' + col + '" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" points="' + line + '"/>') +
        '<circle cx="' + peak.x.toFixed(1) + '" cy="' + peak.y.toFixed(1) + '" r="3" fill="var(--gold)" stroke="var(--panel)" stroke-width="1.5"/>' +
        '</svg>' +
        '<div class="spark-foot"><span>' + escaparHTML(lblStart || '') + '</span>' +
        '<span class="sf-peak">' + (peakText || '') + '</span>' +
        '<span>' + escaparHTML(lblEnd || '') + '</span></div>' +
      '</div>';
    }

    // sparkline 12m: area con degradado + pico destacado + etiquetas de meses
    function nexusActSparkWrapHtml(vals, mkeys) {
      // etiquetas de meses extremos (corto, con anio si difiere del actual)
      function mLbl(mk) {
        var parts = String(mk).split('-');
        var d = new Date(Number(parts[0]), Number(parts[1]) - 1, 1);
        var loc = NEXUS_LANG === 'en' ? 'en-US' : 'es-ES';
        var lbl = d.toLocaleDateString(loc, { month: 'short' });
        return (Number(parts[0]) !== new Date().getFullYear() ? parts[0] + ' ' : '') + lbl;
      }
      var realMax = Math.max.apply(null, vals);
      var pi = realMax > 0 ? vals.indexOf(realMax) : -1;
      var peakMonth = (mkeys && mkeys.length && pi >= 0 && pi < mkeys.length) ? mLbl(mkeys[pi]) : '';
      return nexusActAreaWrap(vals,
        mkeys && mkeys.length ? mLbl(mkeys[0]) : '',
        mkeys && mkeys.length ? mLbl(mkeys[mkeys.length - 1]) : '',
        realMax > 0 ? tf('st.actpeak', { n: realMax, m: peakMonth }) : '');
    }

    // "Esta semana": misma grafica de area + una linea de color por persona
    function nexusActWeekAreaHtml(week, sufs, pcolor) {
      var loc = NEXUS_LANG === 'en' ? 'en-US' : 'es-ES';
      function dLbl(k) {
        return new Date(String(k) + 'T00:00:00Z').toLocaleDateString(loc, { weekday: 'short' });
      }
      var vals = week.map(function(w) { return w.tot; });
      // solo personas con actividad en la semana (las que estan en 0 no
      // dibujan linea plana — su fila ya muestra el 0)
      var series = (sufs || []).map(function(s) {
        return { vals: week.map(function(w) { return ((w.dd[s] || {}).u) || 0; }), color: (pcolor || {})[s] || 'var(--accent)' };
      }).filter(function(s) { return s.vals.some(function(v) { return v > 0; }); });
      if (!series.length) series = null;
      var realMax = Math.max.apply(null, vals.concat([0]));
      var pi = realMax > 0 ? vals.indexOf(realMax) : -1;
      var peakDay = (pi >= 0 && week[pi]) ? new Date(week[pi].k + 'T00:00:00Z').toLocaleDateString(loc, { weekday: 'long' }) : '';
      return nexusActAreaWrap(vals,
        week.length ? dLbl(week[0].k) : '',
        week.length ? dLbl(week[week.length - 1].k) : '',
        realMax > 0 ? tf('st.actpeak', { n: realMax, m: peakDay }) : '',
        series);
    }

    // tarjeta de estadisticas: titulo, valor, subtitulo (desc + perfil/cat)
    // y contenido desplegable
    function nexusStatCard(titulo, valor, descKey, subRight, inner, wide, statKey) {
      return '<div class="stat-card' + (wide ? ' stat-card-wide' : '') + '" data-act="toggleStatCard" data-self' +
        (statKey ? ' data-stat="' + statKey + '"' : '') + '>' +
        '<div class="stat-card-header">' +
          '<div class="stat-card-title">' + titulo + '</div>' +
          '<span class="stat-toggle-lbl">' + t('st.expand') + ' ' + svgIcon('i-chevron-down', 'ico-sm') + '</span>' +
        '</div>' +
        '<div class="stat-card-value">' + valor + '</div>' +
        '<div class="stat-card-sub"><span>' + t(descKey) + '</span><span>' + escaparHTML(subRight) + '</span></div>' +
        '<div class="stat-accordion-content"><div class="sac-inner">' + inner + '</div></div>' +
      '</div>';
    }

    // desglose por categoria dentro de la tarjeta "Total" (spec Gemini):
    // barra segmentada + grid de chips con cantidad y % del total.
    // Itera el registry NEXUS.CATS (color pc + icono) — una categoría nueva
    // entra sola, sin listas paralelas que mantener
    function nexusStatsBreakdown(distribucion) {
      var cats = (typeof nexusCategories === 'function') ? nexusCategories() : [];
      var total = cats.reduce(function(a, c) { return a + (distribucion[c.id] || 0); }, 0);
      if (!total) return '';
      var bar = '', chips = '';
      cats.forEach(function(c) {
        var n = distribucion[c.id] || 0;
        var pct = Math.round(n / total * 1000) / 10;
        var col = c.pc || 'var(--accent)';
        if (n > 0) bar += '<i style="width:' + pct + '%;background:' + col + ';" title="' + escaparHTML(catText(c.id, 'label')) + ': ' + n + '"></i>';
        chips += '<div class="tc-chip" style="--cc:' + col + ';">' +
          '<span class="tc-info">' + svgIcon(c.icon, 'ico-sm') + '<span>' + escaparHTML(catText(c.id, 'label')) + '</span></span>' +
          '<span class="tc-data"><b>' + n + '</b><i>' + pct + '%</i></span>' +
        '</div>';
      });
      return '<div class="tc-bar">' + bar + '</div><div class="tc-grid">' + chips + '</div>';
    }

    // balance del año por persona + barra de progreso global.
    // (los "retos automáticos" heurísticos se retiraron: competían con las
    // metas anuales reales del ch-card y confundían — ver rediseño "Yo")
    function nexusStatsBalance(selPers, stats, anioActual, esGlobal) {
      var lineasBalance = selPers.map(function(p) {
        var st = stats[p.suffix];
        var pctWish = (st.comp + st.wish) > 0 ? Math.round((st.comp / (st.comp + st.wish)) * 100) : 0;
        var mediaB = st.cuenta > 0 ? (st.suma / st.cuenta).toFixed(1) : '0.0';
        var hrs = Math.round((st.horas || 0) * 10) / 10;
        return '<div class="br-person" style="border-left-color:' + (p.color || 'var(--accent)') + ';">' +
          '<div class="br-person-head">' + nexusPersonaDot(p, 14) + ' ' + vinculosEsc(p.label || p.key) + '</div>' +
          '<div class="br-chips">' +
            '<span class="br-chip"><b>' + st.comp + '</b> ' + t('st.comp_lc') + '</span>' +
            '<span class="br-chip"><b>' + st.proc + '</b> ' + t('st.proc_lc') + '</span>' +
            '<span class="br-chip"><b>' + st.wish + '</b> ' + t('st.wish_lc') + '</span>' +
          '</div>' +
          '<div class="br-sub">' + svgIcon('i-star-half', 'ico-sm') + ' ' + mediaB + '/10 · ' +
            hrs + 'h · <span class="txt-muted">' + tf('st.backlog', { n: pctWish }) + '</span></div>' +
          (esGlobal ? '<div class="br-actspark" data-brspark="' + p.suffix + '"></div>' : '') +
        '</div>';
      }).join('');
      // diferencia directa cuando hay exactamente 2 personas visibles
      var vs = '';
      if (selPers.length === 2) {
        var a = stats[selPers[0].suffix], b = stats[selPers[1].suffix];
        var dComp = Math.abs(a.comp - b.comp), dH = Math.abs(Math.round((a.horas - b.horas) * 10) / 10);
        var dMedia = a.cuenta && b.cuenta ? Math.abs(a.suma / a.cuenta - b.suma / b.cuenta).toFixed(1) : null;
        vs = '<div class="bal-vs">' + svgIcon('i-users', 'ico-sm') + ' ' +
          tf('st.baldiff', { c: dComp, h: dH }) +
          (dMedia ? ' · ' + tf('st.baldiffmedia', { m: dMedia }) : '') + '</div>';
      }
      // barra de progreso: completados vs total en seguimiento
      var totTrack = 0, totComp = 0;
      selPers.forEach(function(p) {
        var st = stats[p.suffix];
        totTrack += st.comp + st.proc + st.wish;
        totComp += st.comp;
      });
      var progPct = totTrack > 0 ? Math.round(totComp / totTrack * 100) : 0;
      var prog = '<div class="br-prog"><div class="br-prog-labels"><span>' + svgIcon('i-trophy', 'ico-sm') + ' ' + t('st.progshare') + '</span>' +
        '<span class="br-prog-val"><b>' + progPct + '%</b> · ' + totComp + '/' + totTrack + '</span></div>' +
        '<div class="stat-bar-track"><div class="stat-bar-fill" style="transform:scaleX(' + (progPct / 100) + ');background:linear-gradient(90deg,var(--accent),var(--gold));"></div></div></div>';
      return { lineas: lineasBalance, vs: vs, prog: prog };
    }

    // tarjeta "Horas Jugadas" — solo cuando la vista incluye Juegos
    function nexusStatsHorasCard(selPers, stats, catsToProcess, valHoras, profTitulo, extraInner) {
      if (catsToProcess.indexOf('Juegos') === -1) return '';
      var totalH = selPers.reduce(function(acc, p) { return acc + (stats[p.suffix].horas || 0); }, 0) || 1;
      var totCH = 0, totHComp = 0;
      selPers.forEach(function(p) { totCH += stats[p.suffix].compHoras || 0; totHComp += stats[p.suffix].horasComp || 0; });
      var lineasHoras = selPers.map(function(p) {
        var st = stats[p.suffix];
        var h = Math.round(st.horas * 10) / 10;
        var pct = Math.min(100, Math.round(st.horas / totalH * 100));
        var avg = st.compHoras > 0 ? ' <span class="txt-muted">' + tf('st.havg', { h: Math.round(st.horasComp / st.compHoras * 10) / 10 }) + '</span>' : '';
        return '<div class="stat-bar-row">' +
          '<div class="stat-bar-labels"><span style="color:' + p.color + ';">' + nexusPersonaDot(p, 14) + ' ' +
          vinculosEsc(p.label || p.key) + ': <strong>' + h + ' h</strong>' + avg + '</span><span>' + pct + '%</span></div>' +
          '<div class="stat-bar-track"><div class="stat-bar-fill" style="transform:scaleX(' + (pct / 100) + ');background:' + p.color + ';"></div></div>' +
        '</div>';
      }).join('');
      var footHoras = totCH > 0
        ? '<div class="sd-foot"><span>' + svgIcon('i-star-half', 'ico-sm') + ' ' +
          tf('st.havg', { h: Math.round(totHComp / totCH * 10) / 10 }) + '</span>' +
          '<span><b>' + valHoras + '</b> h</span></div>'
        : '';
      return nexusStatCard(t('st.horas'), svgIcon('i-clock', 'ico-lg') + ' ' + valHoras + ' h', 'st.horasdesc', profTitulo, lineasHoras + (extraInner || '') + footHoras, null, 'horas');
    }

    // ---- rediseño "Yo": helpers ----

    // "¿Qué sigue?": items en curso o deseados por las personas seleccionadas.
    // Devuelve '' si no hay nada — el bloque no se renderiza vacío.
    function nexusStatsNextHtml(catsToProcess, selPers) {
      var rows = [];
      catsToProcess.forEach(function(cat) {
        (NEXUS.state.itemsByCategory[cat] || []).forEach(function(it) {
          var pick = null;
          selPers.forEach(function(p) {
            if (pick) return;
            var s = p.suffix;
            if (it['visible' + s] === false) return;
            var est = it['estado' + s] || 'No jugado';
            var des = !!it['deseado' + s];
            if (est === 'En proceso' || des) {
              pick = { p: p, est: est, des: des, prog: it['progreso' + s] || '' };
            }
          });
          if (pick) rows.push({ cat: cat, it: it, pick: pick });
        });
      });
      if (!rows.length) return '';
      // en curso primero, deseados después; tope 6 para no inflar la vista
      rows.sort(function(a, b) {
        var ra = a.pick.est === 'En proceso' ? 0 : 1, rb = b.pick.est === 'En proceso' ? 0 : 1;
        return ra - rb;
      });
      rows = rows.slice(0, 6);
      var h = '<div class="yo-next">' +
        '<div class="yo-res-head"><span class="yo-q">' + escaparHTML(t('st.next')) + '</span>' +
          '<span class="yo-res-sub">' + rows.length + '</span></div>';
      rows.forEach(function(r) {
        var it = r.it, pk = r.pick, p = pk.p;
        var doing = pk.est === 'En proceso';
        var catIcon = 'i-gamepad';
        (NEXUS.CATS || []).forEach(function(c) { if (c.id === r.cat && c.icon) catIcon = c.icon; });
        var thumb = it.portada
          ? '<img class="nx-thumb" src="' + escaparHTML(it.portada) + '" loading="lazy" decoding="async" referrerpolicy="no-referrer" alt="">'
          : '<div class="nx-thumb nx-thumb-fb">' + svgIcon(catIcon, 'ico') + '</div>';
        h += '<div class="nx-item" data-act="nexusStatsOpenNext" data-args=\'["' + nexusJQ(r.cat) + '",' + nexusJQ(it.id) + ']\'>' +
          thumb +
          '<div class="nx-meta">' +
            '<div class="nx-title">' + escaparHTML(it.titulo || it.title || '') + '</div>' +
            '<div class="nx-sub"><span class="nx-dot" style="background:' + (p.color || 'var(--accent)') + '"></span>' +
              escaparHTML(catText(r.cat, 'label')) +
              (pk.prog ? ' · ' + escaparHTML(pk.prog) : '') + '</div>' +
          '</div>' +
          '<span class="nx-tag ' + (doing ? 'doing' : 'wish') + '">' + escaparHTML(t(doing ? 'st.doing' : 'st.wishtag')) + '</span>' +
        '</div>';
      });
      return h + '</div>';
    }

    function statsSegSet(f) {
      if (['comp', 'proc', 'wish'].indexOf(f) === -1) return;
      NEXUS.state.statsSeg = f;
      renderizarEstadisticas();
    }

    function statsActDays(d) {
      if (d !== 90) d = 30;
      NEXUS.state.statsActDays = d;
      renderizarEstadisticas();
    }

    // tap en "¿Qué sigue?": misma navegación que Match — categoría del item
    // + modal (el modal resuelve por currentCategory)
    function nexusStatsOpenNext(cat, id) {
      if (NEXUS.state.currentCategory !== cat) cambiarCategoria(cat);
      abrirModal(id);
    }
