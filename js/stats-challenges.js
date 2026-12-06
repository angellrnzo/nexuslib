// Stats & Challenges module
// Extracts from app.js to reduce its size

function cambiarCategoriaStats(cat) {
  NEXUS.state.currentStatsCategory = cat;
  document.querySelectorAll('.stats-cat-btn').forEach(b => {
    b.classList.toggle('active', b.getAttribute('data-statcat') === cat);
  });
  renderizarEstadisticas();
}

function nexusRenderStatsProfButtons() {
  var wrap = document.getElementById('stats-prof-buttons');
  if (!wrap) return;
  var h = '<button class="stats-prof-btn' + (NEXUS.state.currentStatsProfile === 'ambos' ? ' active' : '') +
    '" data-prof="ambos" data-act="cambiarPerfilStats" data-args="[\'ambos\']">' +
    svgIcon('i-users', 'ico-sm') + ' ' + t('st.todos') + '</button>';
  (NEXUS.state._personas || []).forEach(function(p) {
    h += '<button class="stats-prof-btn' + (NEXUS.state.currentStatsProfile === p.key ? ' active' : '') +
      '" style="--pc:' + (p.color || 'var(--accent)') + '" data-prof="' + p.key + '" data-act="cambiarPerfilStats" data-args="[\'' + p.key + '\']">' +
      nexusProfIcon(p) + ' <span class="stat-prof-name">' + vinculosEsc(nexusPersonaDisplay(p.label || p.key)) + '</span></button>';
  });
  wrap.innerHTML = h;
}

async function nexusRenderProfileHeader() {
  var card = document.getElementById('stats-profile-card');
  if (!card) return;
  try {
    await nexusEnsureProfile();
    var p = NEXUS.state._nexusProfile || {};
    var nombre = p.display_name || t('vinc.user');
    var user = NEXUS.state._nexusUser || {};
    var totItems = 0;
    nexusCatIds().forEach(function(c) { totItems += (NEXUS.state.itemsByCategory[c] || []).length; });
    var nVinc = Math.max(0, (NEXUS.state._personas || []).length - 1);
    card.innerHTML =
      '<div class="stats-profile-avatar">' + escaparHTML(nombre[0] || 'U') + '</div>' +
      '<div class="stats-profile-info">' +
        '<div class="stats-profile-name">' + escaparHTML(nombre) + '</div>' +
        '<div class="stats-profile-user">' + (p.username ? '@' + escaparHTML(p.username) : '') + '</div>' +
        (user.email ? '<div class="stats-profile-email">' + escaparHTML(user.email) + '</div>' : '') +
        '<div class="yo-id-chips">' +
          '<span class="yo-chip">' + svgIcon('i-book', 'ico-sm') + ' ' + totItems + '</span>' +
          (nVinc > 0 ? '<span class="yo-chip">' + svgIcon('i-users', 'ico-sm') + ' ' + nVinc + '</span>' : '') +
        '</div>' +
      '</div>' +
      '<div class="stats-profile-actions">' +
        '<button class="btn" data-act="abrirPerfilModal" data-self>' + t('st.edit') + '</button>' +
        '<button class="btn" data-act="abrirAjustesModal" data-self title="' + escaparHTML(t('aj.title')) + '">' + svgIcon('i-settings', 'ico-sm') + '</button>' +
      '</div>';
  } catch (e) { card.innerHTML = ''; }
}

function nexusChallengeCats() { return nexusCatIds(); }
function chYear() { return new Date().getFullYear(); }

async function nexusChallengesCounts() {
  var c = NEXUS.state._chCounts;
  if (c && c.val !== undefined && (Date.now() - c.ts) < 60000) return c.val;
  if (c && c.p) return c.p;
  var p = nexusChallengesCountsFetch();
  NEXUS.state._chCounts = { ts: Date.now(), p: p };
  try {
    var v = await p;
    NEXUS.state._chCounts = { ts: Date.now(), val: v };
    return v;
  } catch (e) {
    NEXUS.state._chCounts = null;
    throw e;
  }
}

async function nexusChallengesCountsFetch() {
  var sb = await nexusSb();
  var yearStart = new Date(chYear(), 0, 1).toISOString();
  var r = await sb.from('user_media_tracking')
    .select('media_item_id, playtime_hours')
    .eq('profile_id', NEXUS.state._nexusUser.id)
    .eq('status', 'completed')
    .gte('completed_at', yearStart);
  if (r.error || !r.data || !r.data.length) return {};
  var ids = [...new Set(r.data.map(function(x) { return x.media_item_id; }))];
  var catById = {};
  for (var i = 0; i < ids.length; i += 200) {
    var m = await sb.from('media_items').select('id,category').in('id', ids.slice(i, i + 200));
    (m.data || []).forEach(function(x) { catById[x.id] = x.category; });
  }
  var counts = {}, seen = {};
  r.data.forEach(function(x) {
    if (seen[x.media_item_id]) return;
    seen[x.media_item_id] = 1;
    var cat = catById[x.media_item_id];
    if (!cat) return;
    counts[cat] = (counts[cat] || 0) + 1;
    if (cat === 'Juegos') counts._horas = Math.round(((counts._horas || 0) + (Number(x.playtime_hours) || 0)) * 10) / 10;
  });
  return counts;
}

function nexusChallengesGoals() {
  var p = NEXUS.state._nexusProfile || {};
  var ch = (p.preferences && p.preferences.challenges) || {};
  return ch[chYear()] || {};
}

var CH_HORAS = '_horas';

function nexusChallengeEditRow(cat, goals, counts, isHoras) {
  var cObj = null;
  (NEXUS.CATS || []).forEach(function(c) { if (c.id === cat) cObj = c; });
  var cfg = isHoras ? { icon: 'i-clock', pc: 'var(--gold)' } : (cObj || CAT_CONFIG[cat] || {});
  var label = isHoras ? t('ch.horas') : catText(cat, 'label');
  var color = isHoras ? 'var(--gold)' : (cfg.pc || 'var(--mods)');
  var hint = t('ch.have').replace('{n}', (isHoras ? counts[CH_HORAS] : counts[cat]) || 0) + (isHoras ? ' h' : '');
  return '<label class="ch-editrow" style="--pc:' + color + ';">' +
    '<span class="ch-cat">' + svgIcon(cfg.icon || 'i-tag', 'ico-sm') + '<span class="ch-cat-t">' + escaparHTML(label) + '</span></span>' +
    '<span class="ch-edit-r">' +
      '<input type="number" min="0" max="' + (isHoras ? '99999' : '999') + '" step="1" class="na-in ch-input" data-chcat="' + cat + '" value="' + ((isHoras ? goals[CH_HORAS] : goals[cat]) || '') + '" placeholder="0">' +
      '<span class="ch-edit-hint">' + escaparHTML(hint) + '</span>' +
    '</span>' +
  '</label>';
}

function nexusChallengeProgRow(cat, goals, counts) {
  var isHoras = cat === CH_HORAS;
  var cObj = null;
  (NEXUS.CATS || []).forEach(function(c) { if (c.id === cat) cObj = c; });
  var cfg = isHoras ? { icon: 'i-clock', pc: 'var(--gold)' } : (cObj || { icon: 'i-tag', pc: 'var(--accent)' });
  var goal = goals[cat] || 0;
  var done = isHoras ? (counts[CH_HORAS] || 0) : (counts[cat] || 0);
  var pct = goal > 0 ? Math.min(100, Math.round(done / goal * 100)) : 0;
  var label = isHoras ? t('ch.horas') : catText(cat, 'label');
  var color = isHoras ? 'var(--gold)' : (cfg.pc || 'var(--accent)');
  var unit = isHoras ? ' h' : '';
  return '<div class="ch-r" style="--pc:' + color + ';">' +
    '<div class="ch-rl"><span class="ch-rl-l">' + svgIcon(cfg.icon || 'i-tag', 'ico-sm') + escaparHTML(label) + '</span>' +
    '<span class="ch-rl-v"><b>' + Math.round(done * 10) / 10 + unit + '</b> / ' + goal + unit + '</span></div>' +
    '<div class="stat-bar-track"><div class="stat-bar-fill" style="transform:scaleX(' + (pct / 100) + ');background:' + color + ';"></div></div>' +
  '</div>';
}

async function nexusRenderChallenges() {
  var card = document.getElementById('ch-card');
  if (!card) return;
  var progEl = document.getElementById('ch-prog');
  var editEl = document.getElementById('ch-edit');
  if (!progEl || !editEl) return;
  try {
    await nexusEnsureProfile();
    var goals = nexusChallengesGoals();
    var counts = {};
    try { counts = await nexusChallengesCounts(); } catch (e) {}
    var yr = document.getElementById('ch-year');
    if (yr) yr.textContent = chYear();
    var active = nexusChallengeCats().filter(function(c) { return (goals[c] || 0) > 0; });
    var hasHoras = (goals[CH_HORAS] || 0) > 0;
    var goalCats = active.concat(hasHoras ? [CH_HORAS] : []);
    var td = 0, tg = 0;
    goalCats.forEach(function(c) {
      td += c === CH_HORAS ? (counts[CH_HORAS] || 0) : (counts[c] || 0);
      tg += goals[c] || 0;
    });
    var tot = document.getElementById('ch-total');
    if (tot) tot.textContent = tg > 0 ? Math.round(td) + '/' + tg + ' · ' + Math.round(td / tg * 100) + '%' : '';
    progEl.innerHTML = goalCats.length
      ? goalCats.map(function(c) { return nexusChallengeProgRow(c, goals, counts); }).join('')
      : '<div class="ch-empty">' + escaparHTML(t('ch.nogoal').replace('{year}', chYear())) + '</div>';
    editEl.innerHTML =
      '<div class="ch-editbox">' +
      '<div class="ch-edit-head">' + svgIcon('i-target', 'ico-sm') + escaparHTML(t('ch.editing').replace('{year}', chYear())) + '</div>' +
      nexusChallengeCats().map(function(c) { return nexusChallengeEditRow(c, goals, counts, false); }).join('') +
      nexusChallengeEditRow(CH_HORAS, goals, counts, true) +
      '<div class="bk-btns ch-edit-btns">' +
        '<button type="button" class="pf-btn pf-btn-save bk-btn" data-act="nexusChallengesSave">' + escaparHTML(t('ch.save')) + '</button>' +
      '</div>' +
      '</div>';
    if (!card._chBound) {
      card._chBound = true;
      try { editEl.hidden = localStorage.getItem('nexus_ch_edit') !== '1'; } catch (e) { editEl.hidden = true; }
    }
  } catch (e) { }
}

function nexusChToggleEdit() {
  var editEl = document.getElementById('ch-edit');
  if (!editEl) return;
  editEl.hidden = !editEl.hidden;
  try { localStorage.setItem('nexus_ch_edit', editEl.hidden ? '0' : '1'); } catch (e) {}
}

async function nexusChallengesSave() {
  var body = document.getElementById('ch-edit');
  if (!body || !NEXUS.state._nexusUser) return;
  var goals = {};
  body.querySelectorAll('.ch-input').forEach(function(inp) {
    var v = parseInt(inp.value, 10);
    if (v > 0) goals[inp.dataset.chcat] = v;
  });
  try {
    var sb = await nexusSb();
    var prefs = Object.assign({}, (NEXUS.state._nexusProfile && NEXUS.state._nexusProfile.preferences) || {});
    var ch = Object.assign({}, prefs.challenges || {});
    if (Object.keys(goals).length) ch[chYear()] = goals; else delete ch[chYear()];
    prefs.challenges = ch;
    var r = await sb.from('profiles').update({ preferences: prefs }).eq('id', NEXUS.state._nexusUser.id);
    if (r.error) throw new Error(r.error.message);
    NEXUS.state._nexusProfile.preferences = prefs;
    showToast && showToast(t('toast.profile'), 'success');
  } catch (e) {
    showToast && showToast(t('err.prefix') + (e.message || ''), 'error');
    return;
  }
  nexusRenderChallenges();
}

NEXUS.state.currentMatchCategory = 'Juegos';
function abrirMatchModal() {
  nexusCatIds().forEach(c => precargarCategoriaSilenciosa(c));
  var modal = document.getElementById('modal-match');
  nexusOverlayOpen('modal-match');
  renderMatchGrid(NEXUS.state.currentMatchCategory);
}

function cerrarMatchModal() {
  var modal = document.getElementById('modal-match');
  modal.style.opacity = '0';
  setTimeout(() => { if (modal.style.opacity === '0') modal.style.display = 'none'; }, 220);
}

function cambiarMatchCat(cat) {
  NEXUS.state.currentMatchCategory = cat;
  document.querySelectorAll('.match-tab').forEach(b => {
    b.classList.toggle('active', b.getAttribute('data-matchcat') === cat);
  });
  renderMatchGrid(cat);
}

function seleccionarMatchItem(cat, id) {
  cerrarMatchModal();
  if (NEXUS.state.currentCategory !== cat) {
    cambiarCategoria(cat);
  }
  abrirModal(id);
}

function renderMatchGrid(cat) {
  var gridEl = document.getElementById('match-grid');
  var lista = NEXUS.state.itemsByCategory[cat] || [];

  var matches = lista.filter(it => {
    var set = {};
    nexusScanItemPersonas(it, set);
    var sufs = Object.keys(set).filter(function(s) { return it['visible' + s] !== false; });
    if (sufs.length < 2) return false;
    var allPend = true, allDeseado = true;
    sufs.forEach(s => {
      var est = it['estado' + s] || 'No jugado';
      if (est !== 'No jugado') allPend = false;
      if (!it['deseado' + s]) allDeseado = false;
    });
    return allPend || allDeseado;
  });

  if (matches.length === 0) {
    gridEl.innerHTML = '<p class="match-empty">' + t('match.none') + '</p>';
    return;
  }

  gridEl.innerHTML = matches.map(it => '\
    <div class="match-card" data-act="seleccionarMatchItem" data-args=\'["' + cat + '","' + it.id + '"]\'>\
      <img src="' + escaparHTML(it.portada) + '" srcset="' + nexusCoverSrcset(it.portada) + '" sizes="(max-width:600px) 50vw, 300px" loading="lazy" decoding="async" referrerpolicy="no-referrer" alt="' + escaparHTML(it.titulo) + '">\
      <div class="match-card-body">\
        <div class="match-card-title">' + escaparHTML(it.titulo) + '</div>\
        <div style="font-size:10px;color:var(--accent);margin-top:auto;display:inline-flex;align-items:center;gap:4px;">' + svgIcon('i-heart-fill', 'ico-sm ico-wish') + t('match.coinc') + '</div>\
      </div>\
    </div>').join('');
}