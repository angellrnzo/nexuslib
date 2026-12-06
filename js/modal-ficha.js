// Modal Ficha rendering module
// Extracts from app.js to reduce its size

function abrirModal(id) {
  var lista = NEXUS.state.itemsByCategory[NEXUS.state.currentCategory] || [];
  var indexEnFiltrados = NEXUS.state.filteredItems.findIndex(x => String(x.id) === String(id));
  if (indexEnFiltrados !== -1) {
    var paginaRequerida = Math.floor(indexEnFiltrados / NEXUS.state.elementosPorPagina) + 1;
    if (paginaRequerida > NEXUS.state.paginaActual) {
      NEXUS.state.paginaActual = paginaRequerida;
      renderGrid(NEXUS.state.filteredItems);
    }
  }

  var it = lista.find(x => String(x.id) === String(id));
  if (!it) return;

  document.querySelectorAll('.modal-content').forEach(function(el) { el.scrollTop = 0; });
  NEXUS.state.currentItemId = it.id;
  detenerTrailer();

  var btnEditManual = document.getElementById('btn-edit-manual');
  if (btnEditManual) {
    btnEditManual.style.display = (NEXUS.state.currentCategory === 'Coleccionables' && it.provider === 'manual') ? '' : 'none';
  }

  var headerGrid = document.getElementById('m-header-grid');
  headerGrid.className = 'modal-header-grid ' + (NEXUS.state.currentCategory === 'Coleccionables' ? 'collectibles' : (CAT_CONFIG[NEXUS.state.currentCategory].poster ? 'poster' : 'landscape'));

  var mImg = document.getElementById('m-img');
  nexusModalSetImagen(mImg, it);

  var meta = nexusModalSetTexto(it);
  document.getElementById('m-badges').innerHTML = nexusModalBadges(it);
  var esJuegoNexus = nexusModalSetBarras(it);
  nexusModalSetDetalles(it, meta, esJuegoNexus);
  nexusModalSetCapturas(it);
  nexusModalSetEnlaces(it);

  var esLectura = (NEXUS.state.currentCategory === 'Libros' || NEXUS.state.currentCategory === 'Mangas');
  var showProg = (NEXUS.state.currentCategory === 'Peliculas_Series');
  nexusRenderPersonasModal(it, esLectura, showProg);
  nexusSyncShareUI(it);
  nexusRefreshItemPrivacy(it);

  var modsAcc = document.getElementById('mods-accordion');
  modsAcc.style.display = (NEXUS.state.currentCategory === 'Juegos') ? '' : 'none';
  modsAcc.classList.remove('open');
  NEXUS.state._modsCtx = null;
  NEXUS.state._modsList = [];

  nexusInitFuente(it);

  resetearDesplegablesModal();

  var modal = document.getElementById('modal');
  nexusOverlayOpen('modal');
}

function nexusModalSetImagen(mImg, it) {
  mImg.onerror = function() { this.onerror = null; this.src = FALLBACK_SVG; };
  mImg.onload = (NEXUS.state.currentCategory === 'Coleccionables') ? function() {
    var nw = this.naturalWidth, nh = this.naturalHeight;
    if (nw > 0 && nh > 0) {
      var ar = Math.min(Math.max(nw / nh, 0.5), 2);
      this.style.aspectRatio = ar.toFixed(3);
    }
  } : null;
  mImg.style.aspectRatio = '';
  var _olss = nexusCoverSrcset(it.portada);
  mImg.srcset = _olss;
  mImg.sizes = _olss ? '(max-width:600px) 80vw, 340px' : '';
  mImg.src = it.portada || FALLBACK_SVG;
  mImg.alt = it.titulo || '';
  mImg.style.cursor = 'zoom-in';
  mImg.onclick = function() {
    var urls = [];
    if (it.portada && String(it.portada).startsWith('http')) urls.push(nexusCoverFull(it.portada));
    if (it.capturas) {
      it.capturas.split(',').forEach(function(u) {
        u = u.trim();
        if (u.startsWith('http')) { u = nexusCoverFull(u); if (urls.indexOf(u) === -1) urls.push(u); }
      });
    }
    if (urls.length) nexusOpenLightbox(urls, 0);
  };
}

function nexusPriceSpark(hist) {
  var pts = (Array.isArray(hist) ? hist : []).filter(function(p) { return Array.isArray(p); }).map(function(p) {
    return [Date.parse(p[0]), Number(p[1])];
  }).filter(function(p) { return isFinite(p[0]) && isFinite(p[1]); });
  if (pts.length < 2) return '';
  var W = 200, H = 50, P = 2;
  var xs = pts.map(function(p) { return p[0]; });
  var ys = pts.map(function(p) { return p[1]; });
  var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs);
  var y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
  var rx = (x1 - x0) || 1, ry = (y1 - y0) || 1;
  var d = pts.map(function(p, i) {
    var x = P + (p[0] - x0) / rx * (W - 2 * P);
    var y = H - P - (p[1] - y0) / ry * (H - 2 * P);
    return (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1);
  }).join(' ');
  var last = pts[pts.length - 1];
  var lx = P + (last[0] - x0) / rx * (W - 2 * P);
  var ly = H - P - (last[1] - y0) / ry * (H - 2 * P);
  return '<svg class="price-spark" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" aria-hidden="true">' +
    '<path d="' + d + '" fill="none" stroke="var(--accent)" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/>' +
    '<circle cx="' + lx.toFixed(1) + '" cy="' + ly.toFixed(1) + '" r="2.4" fill="var(--accent)"/></svg>';
}

function nexusModalSetTexto(it) {
  var autorTexto = (it.creador && String(it.creador).trim() && String(it.creador).trim().toLowerCase() !== 'undefined')
    ? String(it.creador).trim()
    : ((it.autor && String(it.autor).trim() && String(it.autor).trim().toLowerCase() !== 'undefined')
      ? String(it.autor).trim()
      : t('grid.author'));

  document.getElementById('m-titulo').innerText = it.titulo || t('md.sintitulo');
  document.getElementById('m-dev').innerText = autorTexto;
  var puntLimpia = nexusPuntLimpia(it);
  if (NEXUS.state.currentCategory === 'Juegos') {
    document.getElementById('m-price').innerHTML = escaparHTML(nexusIT(it, 'precio') || '');
    var priceLow = document.getElementById('m-price-low');
    if (it.precioMin) {
      priceLow.innerHTML = svgIcon('i-tag', 'ico-sm') + ' ' +
        escaparHTML(tf('md.pricelow', {
          p: it.precioMin,
          d: it.precioMinDto ? ' (-' + it.precioMinDto + '%)' : '',
          s: it.precioMinShop || '',
          f: it.precioMinFecha || ''
        }));
    } else {
      priceLow.innerHTML = '';
    }
    document.getElementById('m-sparkline').innerHTML = nexusPriceSpark(it.precioHist);
    var finBlock = document.querySelector('.modal-financial-block');
    if (finBlock) {
      var tienePrecio = nexusIT(it, 'precio') || it.precioMin || (it.precioHist && it.precioHist.length > 1);
      finBlock.style.display = tienePrecio ? '' : 'none';
    }
  } else {
    document.getElementById('m-price').innerHTML = '';
    document.getElementById('m-price-low').innerHTML = '';
    document.getElementById('m-sparkline').innerHTML = '';
    var finBlock2 = document.querySelector('.modal-financial-block');
    if (finBlock2) finBlock2.style.display = 'none';
  }
  var genresTxt = nexusIT(it, 'generos');
  document.getElementById('m-genres').innerHTML = svgIcon('i-tag', 'ico-sm') + ' ' + escaparHTML(metaTrList((genresTxt && String(genresTxt).toLowerCase() !== 'undefined') ? genresTxt : t('md.singenres')));
  var descTxt = nexusIT(it, 'descripcion');
  document.getElementById('m-desc').innerText = (descTxt && String(descTxt).toLowerCase() !== 'undefined') ? descTxt : t('md.sindesc');
  var langHint = document.getElementById('m-lang-hint');
  var i18nObj = it.i18n || null;
  var canI18n = (NEXUS.state.currentCategory === 'Juegos' || NEXUS.state.currentCategory === 'Peliculas_Series');
  var hintKey = '';
  if (canI18n) {
    if (i18nObj) {
      if (!i18nObj[NEXUS_LANG]) hintKey = NEXUS_LANG === 'en' ? 'md.nfEn' : 'md.nfEs';
    } else if (it.catalogLang) {
      if (it.catalogLang !== NEXUS_LANG) hintKey = NEXUS_LANG === 'en' ? 'md.nfEn' : 'md.nfEs';
    } else {
      hintKey = 'md.nfAny';
    }
  }
  if (hintKey) {
    langHint.textContent = t(hintKey);
    langHint.hidden = false;
  } else {
    langHint.hidden = true;
    langHint.textContent = '';
  }
  return { autorTexto: autorTexto, puntLimpia: puntLimpia };
}

function nexusModalBadges(it) {
  var punt = nexusPuntLimpia(it);
  var bScore = punt ? '<div class="badge-ver badge-score">★ ' + escaparHTML(punt) + '</div>' : '';
  var cat = NEXUS.state.currentCategory;
  if (cat === 'Juegos') {
    var rawBuild = String(it.buildEstable || it.versionEstable || 'N/A').trim();
    var buildTexto = /^estable:/i.test(rawBuild) ? rawBuild : ('Build: ' + rawBuild);
    var badgeBuild = (rawBuild !== '-' && rawBuild !== 'N/A')
      ? '<div class="badge-ver badge-estable">' + escaparHTML(buildTexto) + '</div>' : '';
    var badgeFecha = (it.fechaEstable && it.fechaEstable !== 'N/A' && it.fechaEstable !== '-')
      ? '<div class="badge-ver badge-patch">' + t('md.fechabuild') + ': ' + escaparHTML(it.fechaEstable) + '</div>'
      : '';
    var badgeBeta = (it.beta && it.beta !== 'N/A' && it.beta !== '-')
      ? '<div class="badge-ver badge-beta">' + t('md.beta') + ': ' + escaparHTML(it.beta) + '</div>'
      : '';
    return badgeBuild + badgeFecha + badgeBeta + bScore;
  }
  if (cat === 'Peliculas_Series') {
    var badges = '';
    if (it.tipo) badges += '<div class="badge-ver badge-patch">' + escaparHTML(metaTr(it.tipo)) + '</div>';
    if (it.estadoEmision && it.estadoEmision !== 'N/A') badges += '<div class="badge-ver badge-estable">' + escaparHTML(metaTr(it.estadoEmision)) + '</div>';
    var extVal = nexusIT(it, 'extension');
    if (extVal) {
      var extTxt = String(it.tipo) === 'Película' && /^\d+$/.test(String(extVal).trim())
        ? extVal + ' min' : extVal;
      badges += '<div class="badge-ver badge-beta">' + escaparHTML(metaTr(extTxt)) + '</div>';
    }
    var plats = nexusIT(it, 'plataformas');
    if (plats) badges += '<div class="badge-ver badge-patch">' + escaparHTML(metaTrList(plats)) + '</div>';
    return badges + bScore;
  }
  if (cat === 'Mangas') {
    var bM = '';
    if (it.demografia) bM += '<div class="badge-ver badge-patch">' + escaparHTML(metaTr(it.demografia)) + '</div>';
    if (it.estadoEmision && it.estadoEmision !== 'N/A') bM += '<div class="badge-ver badge-estable">' + escaparHTML(metaTr(it.estadoEmision)) + '</div>';
    if (it.extension && it.extension !== 'N/A') bM += '<div class="badge-ver badge-beta">' + escaparHTML(it.extension) + '</div>';
    return bM + bScore;
  }
  if (cat === 'Coleccionables') return bScore;
  var b1 = (it.estadoEmision && it.estadoEmision !== 'N/A') ? '<div class="badge-ver badge-estable">' + escaparHTML(metaTr(it.estadoEmision)) + '</div>' : '';
  var b2 = (it.extension && it.extension !== 'N/A') ? '<div class="badge-ver badge-patch">' + escaparHTML(it.extension) + ' ' + escaparHTML(t('md.pags')) + '</div>' : '';
  var b3 = (it.isbn && it.isbn !== 'N/A') ? '<div class="badge-ver badge-beta">ISBN: ' + escaparHTML(it.isbn) + '</div>' : '';
  return b1 + b2 + b3 + bScore;
}

function nexusModalSetBarras(it) {
  var trBar = document.getElementById('m-trailer-bar');
  var admiteTrailer = (NEXUS.state.currentCategory === 'Juegos' || NEXUS.state.currentCategory === 'Peliculas_Series');
  var rawTr = String(it.trailer || '').trim();
  if (admiteTrailer && rawTr.startsWith('http')) {
    NEXUS.state.currentTrailerUrl = rawTr;
    trBar.style.display = 'block';
    document.getElementById('btn-toggle-trailer').innerHTML = svgIcon('i-play', 'ico-sm') + ' ' + t('trail.show');
  } else {
    NEXUS.state.currentTrailerUrl = '';
    trBar.style.display = 'none';
  }

  var updBar = document.getElementById('m-updates-bar');
  var esJuegoNexus = (NEXUS.state.currentCategory === 'Juegos' && /^\d+$/.test(String(it.id || '')));
  updBar.style.display = esJuegoNexus ? 'block' : 'none';

  var edBar = document.getElementById('m-editions-bar');
  edBar.style.display = (NEXUS.state.currentCategory === 'Libros') ? 'block' : 'none';
  if (edBar.style.display === 'block') {
    var ebox = document.getElementById('m-editions-box');
    ebox.style.display = 'none'; ebox.classList.remove('active'); ebox.innerHTML = '';
    var ebtn = document.getElementById('btn-toggle-editions');
    ebtn.classList.remove('active');
    var espan = ebtn.querySelector('span');
    var esvg = ebtn.querySelector('.ico use');
    esvg.setAttribute('href', '#i-book');
    espan.textContent = t('ed.btn');
    NEXUS.state._editionsLoaded = false;
  }
  var revBar = document.getElementById('m-reviews-bar');
  revBar.style.display = esJuegoNexus ? 'block' : 'none';
  if (esJuegoNexus) {
    var xbox = document.getElementById('m-resenas-box');
    xbox.style.display = 'none'; xbox.innerHTML = '';
    var xbtn = document.getElementById('btn-toggle-resenas');
    xbtn.classList.remove('active');
    xbtn.innerHTML = svgIcon('i-star', 'ico-sm') + ' ' + t('rv.btn');
    NEXUS.state._resenasLoaded = false;
  }
  if (esJuegoNexus) {
    var ubox = document.getElementById('m-updates-box');
    ubox.style.display = 'none'; ubox.innerHTML = '';
    var ubtn = document.getElementById('btn-toggle-updates');
    ubtn.classList.remove('active');
    ubtn.innerHTML = svgIcon('i-sync', 'ico-sm') + ' ' + t('upd.hist');
    NEXUS.state._updatesLoaded = false;
  }
  return esJuegoNexus;
}

function nexusModalSetDetalles(it, meta, esJuegoNexus) {
  var puntLimpia = meta.puntLimpia;
  var rows = [[t('md.id'), it.id], [t('md.autor'), meta.autorTexto], [t('md.lanz'), it.fecha], [t('md.editorial'), it.editorial]];
  if (NEXUS.state.currentCategory === 'Juegos') {
    rows.push(
      [t('md.build'), it.buildEstable],
      [t('md.fechabuild'), it.fechaEstable],
      [t('md.beta'), it.beta],
      [t('md.notap'), String(it.notaParche || '').replace(/^\[\d{4}-\d{2}-\d{2}\]\s*/, '')],
      [t('md.modos'), metaTrList(nexusIT(it, 'modos'))],
      [t('md.steamdeck'), metaTr(it.steamdeck)],
      [t('md.dlcs'), it.dlcs],
      [t('md.tags'), metaTrList(nexusIT(it, 'tags'))],
      [t('md.puntuacion'), puntLimpia || 'N/A']
    );
  }
  else if (NEXUS.state.currentCategory === 'Peliculas_Series') {
    var esSerie = String(it.tipo || '') === 'Serie';
    rows.push([t('md.tipo'), metaTr(it.tipo)]);
    if (it.estadoEmision) rows.push([t('md.estatus'), metaTr(it.estadoEmision)]);
    if (esSerie) {
      var se = String(nexusIT(it, 'extension') || '');
      var mTemp = se.match(/(\d+)\s*(?:seasons?|temp)/i);
      var mEps = se.match(/(\d+)\s*eps?/i);
      if (mTemp) rows.push([t('md.temporadas'), mTemp[1]]);
      if (mEps) rows.push([t('md.episodios'), mEps[1]]);
    } else if (it.extension) {
      var mins = parseInt(it.extension, 10);
      rows.push([t('md.duracion'), isFinite(mins) ? mins + ' min' : metaTr(nexusIT(it, 'extension'))]);
    }
    rows.push([t('md.plataformas'), metaTrList(nexusIT(it, 'plataformas'))], [t('md.idioma'), nexusLangName(it.catalogLang)], [t('md.puntuacion'), puntLimpia || 'N/A']);
  }
  else if (NEXUS.state.currentCategory === 'Libros') {
    var capsTotal = obtenerTotalCapitulosItem(it);
    rows.push([t('md.paginas'), it.extension], ['ISBN', it.isbn], [t('md.capstot'), capsTotal > 0 ? capsTotal : 'N/A'], [t('md.estatus'), metaTr(it.estadoEmision)], [t('md.idioma'), nexusLangName(it.catalogLang)], [t('md.puntuacion'), puntLimpia || 'N/A']);
  }
  else if (NEXUS.state.currentCategory === 'Mangas') {
    var capsManga = obtenerTotalCapitulosItem(it);
    rows.push([t('md.tomos'), it.extension], [t('md.capstot'), capsManga > 0 ? capsManga : 'N/A'], [t('md.demografia'), metaTr(it.demografia)], [t('md.estatus'), metaTr(it.estadoEmision)], [t('md.idioma'), nexusLangName(it.catalogLang)], [t('md.puntuacion'), puntLimpia || 'N/A']);
  }

  if (NEXUS.state.currentCategory === 'Coleccionables') {
    document.getElementById('m-details-list').innerHTML = renderFichaColeccionable(it);
  } else {
    document.getElementById('m-details-list').innerHTML = rows
      .filter(r => r[1] && r[1] !== 'N/A' && r[1] !== '-')
      .map(r => '<div class="detail-row"><span class="detail-label">' + r[0] + ':</span><span class="detail-val">' + escaparHTML(r[1]) + '</span></div>')
      .join('');
  }
}

function nexusModalSetCapturas(it) {
  var carWrap = document.getElementById('m-screenshots-container');
  var car = document.getElementById('m-screenshots');
  car.innerHTML = '';
  if (NEXUS.state.currentCategory === 'Juegos' && it.capturas) {
    var urls = it.capturas.split(',').map(u => u.trim()).filter(u => u.startsWith('http'));
    if (urls.length > 0) {
      carWrap.style.display = 'block';
      urls.forEach(u => {
        var img = document.createElement('img');
        img.src = u; img.loading = 'lazy'; img.decoding = 'async'; img.referrerPolicy = 'no-referrer';
        img.onclick = () => nexusOpenLightbox(urls, urls.indexOf(u));
        car.appendChild(img);
      });
      nexusInitCarouselDots(car, document.getElementById('m-screenshots-dots'));
    } else carWrap.style.display = 'none';
  } else carWrap.style.display = 'none';
}

function nexusModalSetEnlaces(it) {
  var b1El = document.getElementById('btn-ext-1');
  var b2El = document.getElementById('btn-ext-2');
  var cat = NEXUS.state.currentCategory;
  b1El.style.display = ''; b2El.style.display = '';
  if (cat === 'Juegos') {
    var steamLang = NEXUS_LANG === 'en' ? 'english' : 'spanish';
    b1El.innerText = t('ext.steam'); b1El.href = 'https://store.steampowered.com/app/' + it.id + '/?l=' + steamLang;
    b2El.innerText = 'SteamDB'; b2El.href = 'https://steamdb.info/app/' + it.id + '/';
  } else if (cat === 'Peliculas_Series') {
    var p = String(it.id).split('-');
    var tmdbUrl = (p[0] === 'movie' || p[0] === 'tv')
      ? 'https://www.themoviedb.org/' + p[0] + '/' + (p[1] || p[0])
      : 'https://www.themoviedb.org/search?query=' + encodeURIComponent(it.titulo);
    b1El.innerText = t('ext.tmdb'); b1El.href = tmdbUrl;
    b2El.innerText = 'JustWatch'; b2El.href = 'https://www.justwatch.com/' + (NEXUS_LANG === 'en' ? 'en' : 'es') + '/buscar?q=' + encodeURIComponent(it.titulo);
  } else if (cat === 'Libros') {
    var bookId = String(it.id || '').trim();
    b1El.innerText = 'Open Library';
    if (/^OL\d+M$/i.test(bookId)) {
      b1El.href = 'https://openlibrary.org/books/' + encodeURIComponent(bookId);
    } else if (/^OL\d+W$/i.test(bookId)) {
      b1El.href = 'https://openlibrary.org/works/' + encodeURIComponent(bookId);
    } else if (/^\d+W$/i.test(bookId)) {
      b1El.href = 'https://openlibrary.org/works/OL' + bookId.toUpperCase();
    } else if (/^\d+M$/i.test(bookId)) {
      b1El.href = 'https://openlibrary.org/books/OL' + bookId.toUpperCase();
    } else {
      b1El.href = 'https://openlibrary.org/search?q=' + encodeURIComponent(it.titulo);
    }
    b2El.innerText = 'Goodreads'; b2El.href = 'https://www.goodreads.com/search?q=' + encodeURIComponent(it.titulo);
  } else if (cat === 'Mangas') {
    var prov = String(it.provider || '');
    var mid = String(it.id || '').trim();
    b1El.innerText = prov === 'anilist' ? t('ext.anilist') : 'MyAnimeList';
    if (prov === 'anilist') {
      b1El.href = 'https://anilist.co/manga/' + mid;
    } else {
      b1El.href = 'https://myanimelist.net/manga/' + mid.replace(/^jikan-/, '');
    }
    b2El.innerText = t('ext.anisearch'); b2El.href = 'https://anilist.co/search/manga?search=' + encodeURIComponent(it.titulo);
  } else if (cat === 'Coleccionables') {
    var cp = String(it.provider || '');
    if (cp === 'discogs') {
      b1El.innerText = 'Discogs'; b1El.href = 'https://www.discogs.com/search/?q=' + encodeURIComponent(it.titulo);
      b2El.style.display = 'none';
    } else if (cp === 'scryfall') {
      b1El.innerText = 'Scryfall'; b1El.href = 'https://scryfall.com/search?q=' + encodeURIComponent(it.titulo);
      b2El.style.display = 'none';
    } else {
      b1El.style.display = 'none'; b2El.style.display = 'none';
    }
  }
}

function nexusRenderPersonasModal(it, esLectura, showProg) {
  var wrap = document.getElementById('tracking-personas');
  if (!wrap) return;
  wrap._paArgs = [it, esLectura, showProg];
  if (!wrap._paMql) {
    wrap._paMql = window.matchMedia('(max-width: 768px)');
    wrap._paMql.addEventListener('change', function() {
      if (wrap.isConnected && wrap._paArgs) nexusRenderPersonasModal.apply(null, wrap._paArgs);
    });
  }
  var pers = nexusItemPersonas(it);
  var itemKey = String(it.id);
  var mismoItem = wrap._paItemId === itemKey;
  wrap._paItemId = itemKey;
  var tabPrevio = mismoItem ? wrap.querySelector('#personas-tabbar .persona-tab.active') : null;
  var activoPrevio = tabPrevio ? tabPrevio.dataset.ptab : null;
  wrap.classList.toggle('single', pers.length === 1);
  var tabsMode = pers.length > 1;
  wrap.classList.toggle('tabs-mode', tabsMode);
  var notaZonaHtml = it.notaZona
    ? '<div class="pa-nota-zona"><span class="pa-nota-lbl">' + escaparHTML(t('pa.notazona')) + '</span>' + svgIcon('i-note', 'ico-sm') + ' ' + escaparHTML(it.notaZona) + '</div>' : '';
  wrap.innerHTML = notaZonaHtml + (tabsMode ?
    '<div id="personas-tabbar" role="tablist">' +
      pers.map(function(p) { return nexusPersonaTabHTML(it, p); }).join('') + '</div>' +
    '<div class="tracking-panels">' +
      pers.map(function(p) {
        return nexusPersonaAccordionHTML(p, esLectura, showProg, tabsMode);
      }).join('') +
    '</div>' :
    pers.map(function(p) {
      return nexusPersonaAccordionHTML(p, esLectura, showProg, tabsMode);
    }).join('')
  );
  nexusPersonasApplyLayout(wrap);
  pers.forEach(function(p) {
    var k = p.key;
    var est = it['estado' + p.suffix] || 'No jugado';
    var pts = it['estrellas' + p.suffix] || 0;
    var wish = Boolean(it['deseado' + p.suffix]);
    var prog = it['progreso' + p.suffix] || '';
    var nota = it['nota' + p.suffix] || '';
    var selEl = document.getElementById('select-estado-' + k);
    if (selEl) {
      selEl.value = est;
      var csWrap = selEl.closest('.custom-select');
      if (csWrap) nexusCSSyncSelect(csWrap);
      initCustomSelect('select-estado-' + k + '-dropdown', function() { guardarTracking(p.suffix); });
    }
    document.getElementById('prog-' + k).value = prog;
    var hb = document.getElementById('horas-' + k);
    if (hb) hb.value = it['horas' + p.suffix] != null ? it['horas' + p.suffix] : '';
    nexusUpdateTtbHint(k, it);
    document.getElementById('note-' + k).value = nota;
    if (esLectura) inicializarCapitulosModal(k, it, prog);
    renderEstrellas('stars-' + k, pts, p.suffix);
    actualizarResumenJugador(k, est, pts, wish, nota);
    var vb = document.getElementById('viendo-' + k);
    if (vb && !p.mine) {
      var vwTs = it['viendo' + p.suffix] ? new Date(it['viendo' + p.suffix]).getTime() : 0;
      if (vwTs && (Date.now() - vwTs) < 12 * 3600 * 1000) {
        vb.style.display = '';
        vb.innerHTML = svgIcon('i-play', 'ico-sm') + ' ' + escaparHTML(tf('pa.viendo', { n: vinculosEsc(p.label || p.key) }));
      }
    }
  });
  if (activoPrevio) nexusPersonaSwitch(activoPrevio);
  nexusSetAccordionVisibility(it);
}

function renderFichaColeccionable(it) {
  var meta = it.meta || {};
  var prov = String(it.provider || '');
  var provNames = {
    vendortools: 'Vendor Tools', discogs: 'Discogs', scryfall: 'Scryfall',
    rebrickable: 'Rebrickable', comicvine: 'Comic Vine', pokemontcg: 'Pokémon TCG',
    boardgamegeek: 'BoardGameGeek', bgg: 'BoardGameGeek', bgdb: 'The Board Game DB', manual: 'Manual'
  };
  var fuente = provNames[prov] || (prov || 'Manual');

  var LBL = {
    es: {
      lego: 'LEGO', juego_mesa: 'Juego de mesa', figura: 'Figura', funko: 'Funko Pop',
      rompecabezas: 'Rompecabezas', tcg: 'TCG (cartas)', miniatura: 'Miniatura',
      blind_box: 'Blind box', vinilo: 'Vinilo', memorabilia: 'Memorabilia', otro: 'Otro',
      tengo: 'Tengo', quiero: 'Quiero', vendido: 'Vendido',
      common: 'Común', uncommon: 'Poco común', rare: 'Rara', ultra_rare: 'Ultra-rara',
      chase: 'Chase / Exclusiva', holo: 'Holo / Foil', first_edition: '1ª edición',
      serialized: 'Serializado', variant: 'Variante',
      new_sealed: 'Nuevo sellado', new_open: 'Nuevo abierto',
      used_good: 'Usado bueno', used_fair: 'Usado regular', damaged: 'Dañado'
    },
    en: {
      juego_mesa: 'Board game', figura: 'Figure', funko: 'Funko Pop',
      rompecabezas: 'Puzzle', tcg: 'TCG (cards)', miniatura: 'Miniature',
      blind_box: 'Blind box', vinilo: 'Vinyl', memorabilia: 'Memorabilia', otro: 'Other',
      tengo: 'Owned', quiero: 'Want', vendido: 'Sold',
      common: 'Common', uncommon: 'Uncommon', ultra_rare: 'Ultra-rare',
      chase: 'Chase / Exclusive', holo: 'Holo / Foil', first_edition: '1st edition',
      serialized: 'Serialized', variant: 'Variant',
      new_sealed: 'New sealed', new_open: 'New opened',
      used_good: 'Used good', used_fair: 'Used fair', damaged: 'Damaged'
    }
  };
  var lbl = function(v) {
    if (v == null || v === '') return '';
    var s = String(v);
    var m = (LBL[NEXUS_LANG] || LBL.es)[s] || LBL.es[s];
    return m || s;
  };

  var COMMON = { subtype: 1, year: 1, theme: 1, pieces: 1, collectorNumber: 1, rarity: 1, publisher: 1, barcode: 1, description: 1 };
  var SKIP = { catalog_lang: 1, i18n: 1, manual: 1, attributes: 1, expansion: 1, tracklist: 1, identifiers: 1, notes: 1 };
  var ATTR_SKIP = { id: 1, name: 1, 'source url': 1, language: 1, languageCode: 1, setCode: 1, expansionSortOrder: 1, scrydexId: 1, printedNumber: 1, variant: 1, nationalPokedexNumbers: 1, flavor_text: 1 };

  function label(k) {
    return String(k).replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, function(c) { return c.toUpperCase(); });
  }
  function fmtVal(v) {
    if (v == null || v === '') return '';
    if (Array.isArray(v)) return v.map(function(x) { return (x && typeof x === 'object') ? JSON.stringify(x) : String(x); }).join(', ');
    if (typeof v === 'object') return Object.keys(v).map(function(a) { return label(a) + ': ' + fmtVal(v[a]); }).join(' · ');
    return String(v);
  }
  function row(l, v) {
    var s = fmtVal(v);
    return s ? '<div class="detail-row"><span class="detail-label">' + escaparHTML(l) + ':</span><span class="detail-val">' + escaparHTML(s) + '</span></div>' : '';
  }
  function section(title, inner) {
    return inner ? '<div class="ficha-sec"><div class="ficha-sec-title">' + escaparHTML(title) + '</div>' + inner + '</div>' : '';
  }

  var out = '';
  out += section(t('md.fuente'), row(t('md.proveedor'), fuente) + (it.id ? row(t('md.id'), it.id) : ''));

  var ficha = '';
  ficha += row(t('md.tipo'), lbl(meta.subtype));
  ficha += row(t('md.anio'), meta.year);
  ficha += row(t('md.tema'), meta.theme);
  ficha += row(t('md.piezas'), meta.pieces);
  ficha += row(t('md.num_coleccion'), meta.collectorNumber);
  ficha += row(t('md.rareza'), lbl(meta.rarity));
  ficha += row(t('md.editorial'), meta.publisher);
  ficha += row(t('md.codigo_barras'), meta.barcode);
  ficha += row(t('md.descripcion'), meta.description);
  out += section(t('md.datos'), ficha);

  if (meta.attributes && typeof meta.attributes === 'object') {
    var attrHtml = '';
    Object.keys(meta.attributes).forEach(function(k) {
      if (ATTR_SKIP[k]) return;
      attrHtml += row(label(k), meta.attributes[k]);
    });
    if (attrHtml) out += section(t('md.attrs'), attrHtml);
  }

  if (meta.identifiers && Array.isArray(meta.identifiers)) {
    var idsHtml = meta.identifiers.map(function(i) {
      return '<div class="detail-row"><span class="detail-label">' + escaparHTML(i.type || 'ID') + ':</span><span class="detail-val">' + escaparHTML(i.value) + '</span></div>';
    }).join('');
    if (idsHtml) out += section(t('md.identificadores'), idsHtml);
  }

  var trackingHtml = '';
  var own = it.ownership ? lbl(it.ownership) : '';
  var cond = it.condicion ? lbl(it.condicion) : '';
  var val = it.valor != null ? it.valor : '';
  if (own) trackingHtml += row(t('md.tenencia'), own);
  if (cond) trackingHtml += row(t('md.condicion'), cond);
  if (val !== '') trackingHtml += row(t('md.valor'), val + ' €');
  if (trackingHtml) out += section(t('md.tracking'), trackingHtml);

  return out;
}