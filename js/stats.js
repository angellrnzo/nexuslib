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
      var notaMediaVal = aggNota();
      var valHoras = Math.round(agg('horas') * 10) / 10;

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
      // ---- balance (datos de items) ----
      var anioActual = new Date().getFullYear();
      var esGlobal = NEXUS.state.currentStatsCategory === 'todas';
      var balance = nexusStatsBalance(selPers, stats, anioActual, esGlobal);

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

      // selector de periodo del resumen (Sem/Mes/Año/Todo) — filtra
      // completados/acciones via feed en nexusStatsRenderActivity
      var period = NEXUS.state.statsPeriod || 'mes';
      if (['sem', 'mes', 'anio', 'todo'].indexOf(period) === -1) period = 'mes';
      NEXUS.state.statsPeriod = period;
      var periodBtns = [['sem', 'yo.sem'], ['mes', 'yo.mes'], ['anio', 'yo.anio'], ['todo', 'yo.todo']].map(function(p) {
        return '<button class="yo-chip' + (p[0] === period ? ' on' : '') + '" data-act="statsPeriodSet" data-args="[' + nexusJQ(p[0]) + ']">' +
          escaparHTML(t(p[1])) + '</button>';
      }).join('');

      function yoSec(titleKey, sub, rightHtml) {
        return '<div class="yo-sec"><span class="yo-q">' + escaparHTML(t(titleKey)) + '</span>' +
          (sub ? '<span class="yo-sec-sub">' + escaparHTML(sub) + '</span>' : '') +
          (rightHtml ? '<span class="yo-sec-r">' + rightHtml + '</span>' : '') + '</div>';
      }
      function yoStat(lbl, valHtml, nid, did) {
        return '<div class="yo-stat"><div class="yo-stat-n"' + (nid ? ' id="' + nid + '"' : '') + '>' + valHtml + '</div>' +
          '<div class="yo-stat-l">' + escaparHTML(lbl) + '</div>' +
          (did ? '<div class="yo-stat-d" id="' + did + '"></div>' : '') + '</div>';
      }

      // 1. Resumen "¿Cómo voy?" — completados/acciones del periodo (feed),
      //    horas y nota media totales
      var resumenCard =
        '<section class="yo-card yo-span2">' +
          yoSec('yo.how', profTitulo + ' · ' + catTitulo, '<span class="yo-period">' + periodBtns + '</span>') +
          '<div class="yo-stats4">' +
            yoStat(t('st.comp_lc'), '—', 'res-comp-n', 'res-comp-d') +
            yoStat(t('st.act'), '—', 'res-act-n', 'res-act-d') +
            yoStat(t('st.horas'), valHoras + ' h', null, null) +
            yoStat(t('st.avg'), notaMediaVal, null, null) +
          '</div>' +
        '</section>';

      // 2. Progreso por estado — segmented + barras por persona
      var progCard =
        '<section class="yo-card' + (nextInner ? '' : ' yo-span2') + '">' +
          yoSec('st.prog', profTitulo) +
          '<div class="yo-seg">' + segBtns + '</div>' + barras(seg) +
        '</section>';

      // 3. "¿Qué sigue?" — solo si hay items en curso/deseados
      var nextInner = nexusStatsNextHtml(catsToProcess, selPers);
      var nextCard = nextInner ?
        '<section class="yo-card yo-span2">' + yoSec('st.next', catTitulo) + nextInner + '</section>' : '';

      // 4. Actividad — siempre visible (feed global; con categoria
      //    filtrada se avisa en el pie del heatmap)
      var actCard =
        '<section class="yo-card yo-span2">' +
          yoSec('st.acttitle', profTitulo, '<span class="yo-heat-days">' + heatDaysBtns + '</span>') +
          '<div class="yo-act-top" id="act-top"></div>' +
          '<div id="act-week-rows"></div>' +
          '<div id="act-week-body"></div>' +
          '<div class="yo-heat-bar"><span class="yo-heat-lbl">' + escaparHTML(t('st.actheat')) + '</span></div>' +
          '<div id="act-heat-body"></div>' +
        '</section>';

      // 5. Balance — personas lado a lado + diferencia + progreso
      var balCard =
        '<section class="yo-card yo-span2">' +
          yoSec('yo.balance', anioActual + ' · ' + profTitulo) +
          '<div class="br-pgrid">' + balance.lineas + '</div>' + balance.vs + balance.prog +
        '</section>';

      container.innerHTML = [resumenCard, progCard, nextCard, actCard, balCard]
        .filter(Boolean).join('');

      nexusStatsLoadActivity(selPers);
    }

    // los ids de los mounts de actividad son unicos en el DOM — lookup directo
    function nexusActEl(id) {
      return document.getElementById(id);
    }
    function nexusActAnyMount() {
      return nexusActEl('act-week-body') || nexusActEl('act-week-rows') || nexusActEl('act-heat-body');
    }

    // ---- feed de actividad (RPC get_activity_feed, cache 60s) ----
    async function nexusStatsLoadActivity(selPers) {
      if (!nexusActAnyMount()) return;
      // token de generacion: si el usuario cambia perfil/categoria mientras
      // el RPC vuela, el render stale se descarta
      var gen = (NEXUS.state._actGen = (NEXUS.state._actGen || 0) + 1);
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
        var topElE = nexusActEl('act-top');
        if (topElE) topElE.innerHTML = '';
      }
    }

    function nexusStatsRenderActivity(rows, selPers) {
      var weekBody = nexusActEl('act-week-body');
      var weekRows = nexusActEl('act-week-rows');
      var heatBody = nexusActEl('act-heat-body');
      if (!weekBody && !heatBody && !weekRows) return;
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
      // heatmap NxN dias (statsActDays: 30/90) — celdas con fecha real para tooltip
      var heatN = (NEXUS.state.statsActDays === 90) ? 90 : 30;
      var heat = [], maxH = 1;
      for (var j = heatN - 1; j >= 0; j--) {
        var kj = keyOff(j);
        var v = dayTot(days[kj]);
        heat.push({ v: v, k: kj });
        if (v > maxH) maxH = v;
      }
      // resumen "¿Cómo voy?": completados/acciones del periodo elegido.
      // El feed cubre 380d — 'anio'/'todo' muestran el total disponible y
      // sin delta (no hay ventana anterior comparable); sem/mes comparan
      // contra la ventana inmediatamente anterior del mismo tamano.
      function winSum(off0, off1) {
        var c = 0, a = 0;
        for (var w = off0; w < off1; w++) {
          var dw = days[keyOff(w)] || {};
          sufs.forEach(function(s) {
            var e = dw[s] || {};
            c += e.d || 0;
            a += (e.u || 0) + (e.d || 0);
          });
        }
        return { c: c, a: a };
      }
      var done30 = winSum(0, 30).c;
      var perDays = { sem: 7, mes: 30, anio: 365, todo: 380 }[NEXUS.state.statsPeriod || 'mes'];
      var resCompN = nexusActEl('res-comp-n'), resActN = nexusActEl('res-act-n');
      if (resCompN && resActN) {
        var cur = winSum(0, perDays);
        resCompN.textContent = cur.c;
        resActN.textContent = cur.a;
        var resCompD = nexusActEl('res-comp-d'), resActD = nexusActEl('res-act-d');
        if (perDays === 7 || perDays === 30) {
          var prev = winSum(perDays, perDays * 2);
          var dc = cur.c - prev.c, da = cur.a - prev.a;
          resCompD.textContent = (dc > 0 ? '+' : '') + dc;
          resCompD.className = 'yo-stat-d ' + (dc > 0 ? 'up' : (dc < 0 ? 'dn' : ''));
          resActD.textContent = (da > 0 ? '+' : '') + da;
          resActD.className = 'yo-stat-d ' + (da > 0 ? 'up' : (da < 0 ? 'dn' : ''));
        } else {
          resCompD.textContent = '';
          resActD.textContent = '';
        }
      }
      var hasData = tot7 > 0 || heat.some(function(c) { return c.v > 0; });
      if (!hasData) {
        if (weekBody) weekBody.innerHTML = '<div class="stat-detail-line txt-muted">' + t('st.actnone') + '</div>';
        if (weekRows) weekRows.innerHTML = '';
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
      // mini-sparks por persona dentro de Balance (30d de actividad)
      (selPers || []).forEach(function(p) {
        var mount = document.querySelector('[data-brspark="' + p.suffix + '"]');
        if (!mount) return;
        var pv = [];
        for (var k = 29; k >= 0; k--) {
          var dkv = days[keyOff(k)] || {};
          pv.push(((dkv[p.suffix] || {}).u || 0) + ((dkv[p.suffix] || {}).d || 0));
        }
        if (!pv.some(function(v) { return v > 0; })) { mount.innerHTML = ''; return; }
        mount.innerHTML = nexusActAreaWrap(pv, '', '', '', null, p.color || 'var(--accent)');
      });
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
      var h = '';
      rows.forEach(function(r) {
        var it = r.it, pk = r.pick, p = pk.p;
        var doing = pk.est === 'En proceso';
        var catIcon = 'i-gamepad';
        (NEXUS.CATS || []).forEach(function(c) { if (c.id === r.cat && c.icon) catIcon = c.icon; });
        var thumb = it.portada
          ? '<img class="nx-thumb" src="' + escaparHTML(it.portada) + '" loading="lazy" decoding="async" referrerpolicy="no-referrer" alt="">'
          : '<div class="nx-thumb nx-thumb-fb">' + svgIcon(catIcon, 'ico') + '</div>';
        // barra de progreso cuando el campo progreso trae un % parseable
        var progHtml = '';
        var pm = String(pk.prog || '').match(/(\d+)\s*%/);
        if (pm) {
          var pp = Math.min(100, parseInt(pm[1], 10));
          progHtml = '<div class="nx-prog"><div class="stat-bar-track"><div class="stat-bar-fill" style="transform:scaleX(' + (pp / 100) + ');background:' + (p.color || 'var(--accent)') + ';"></div></div>' +
            '<div class="nx-pv">' + pp + '%</div></div>';
        }
        h += '<div class="nx-item" data-act="nexusStatsOpenNext" data-args=\'[' + nexusJQ(r.cat) + ',' + nexusJQ(it.id) + ']\'>' +
          thumb +
          '<div class="nx-meta">' +
            '<div class="nx-title">' + escaparHTML(it.titulo || it.title || '') + '</div>' +
            '<div class="nx-sub"><span class="nx-dot" style="background:' + (p.color || 'var(--accent)') + '"></span>' +
              escaparHTML(catText(r.cat, 'label')) +
              (pk.prog ? ' · ' + escaparHTML(pk.prog) : '') + '</div>' +
          '</div>' +
          progHtml +
          '<span class="nx-tag ' + (doing ? 'doing' : 'wish') + '">' + escaparHTML(t(doing ? 'st.doing' : 'st.wishtag')) + '</span>' +
        '</div>';
      });
      return h;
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

    function statsPeriodSet(p) {
      if (['sem', 'mes', 'anio', 'todo'].indexOf(p) === -1) return;
      NEXUS.state.statsPeriod = p;
      renderizarEstadisticas();
    }

    // tap en "¿Qué sigue?": misma navegación que Match — categoría del item
    // + modal. Polling hasta que EL ITEM exista (la categoría puede estar
    // cargando aún — abrirModal haría return silencioso sin el wait)
    function nexusStatsOpenNext(cat, id) {
      if (NEXUS.state.currentCategory !== cat) cambiarCategoria(cat);
      var intentos = 0;
      var timer = setInterval(function() {
        intentos++;
        var lista = NEXUS.state.itemsByCategory[cat];
        var found = lista && lista.some(function(x) { return String(x.id) === String(id); });
        if (found) {
          clearInterval(timer);
          abrirModal(id);
        } else if (intentos > 40) {
          clearInterval(timer);
          showToast && showToast(t('touch.noitem'), 'warning');
        }
      }, 150);
    }
