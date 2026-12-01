'use strict';
/* ═══════════════════════════════════════════════
   Остров 8 — клиентская логика SPA
   ═══════════════════════════════════════════════ */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n) => Number(n || 0).toLocaleString('ru-RU');
const ruDate = (d) => { if (!d) return '—'; const [y, m, dd] = String(d).slice(0, 10).split('-'); return `${dd}.${m}.${y}`; };
const ruDateTime = (iso) => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }); };

async function api(path, opts = {}) {
  const res = await fetch(path, opts);
  if (!res.ok) {
    let msg = 'Ошибка запроса';
    try { msg = (await res.json()).error || msg; } catch (_) { /* не JSON */ }
    throw new Error(msg);
  }
  return res.json();
}
const apiJson = (path, method, body) =>
  api(path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

const state = {
  stats: null,
  aptFilter: { building: 'all', status: '', keys: '', q: '', sort: 'number', page: 1, perPage: 50 },
  aptList: [],
  keysList: [],
  keysQuery: '',
  keysBuilding: '',
  selected: new Set(),
  currentApt: null,
  importRows: [],
};

/* ═══════════════ РОУТЕР ═══════════════ */
const PAGE_TITLES = {
  dashboard: 'Сводка по объекту',
  apartments: 'Помещения · папки по корпусам',
  keys: 'Реестр выдачи ключей',
  scanner: 'Сканер QR-этикеток',
  import: 'Импорт и отчёты',
};
function go(route) { location.hash = '#/' + route; }
function currentRoute() {
  const h = location.hash.replace(/^#\/?/, '').split('?')[0];
  return PAGE_TITLES[h] ? h : 'dashboard';
}
function applyRoute() {
  const route = currentRoute();
  $$('.page').forEach((p) => p.classList.toggle('active', p.dataset.page === route));
  $$('.nav-item').forEach((b) => b.classList.toggle('active', b.dataset.route === route));
  $('#topbarTitle').textContent = PAGE_TITLES[route];
  $('#sidebar').classList.remove('open');
  if (route !== 'scanner') stopCamera();
  if (route === 'dashboard') loadDashboard();
  else if (route === 'apartments') loadApartments();
  else if (route === 'keys') loadKeys();
  else if (route === 'import') { /* статика */ }
  else if (route === 'scanner') showScannerSupport();
}
window.addEventListener('hashchange', applyRoute);

document.addEventListener('click', (e) => {
  const goto = e.target.closest('[data-goto]');
  if (goto) { e.preventDefault(); go(goto.dataset.goto); }
});
$('#burger').addEventListener('click', () => $('#sidebar').classList.toggle('open'));
$$('.nav-item').forEach((b) => b.addEventListener('click', () => go(b.dataset.route)));

/* ═══════════════ ТОСТ ═══════════════ */
let toastTimer = null;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 3400);
}

/* ═══════════════ ДАШБОРД ═══════════════ */
async function loadDashboard() {
  try {
    const [stats, act] = await Promise.all([api('/api/stats'), api('/api/activity')]);
    state.stats = stats;
    $('#heroIssued').textContent = fmt(stats.issued);
    $('#heroIssuedPct').textContent = `${stats.issuedPct}% из ${fmt(stats.total)} помещений`;
    $('#navCount').textContent = fmt(stats.total);

    // KPI
    $('#kpiGrid').innerHTML = `
      <div class="kpi green"><div class="kpi-label">Ключи выданы</div><div class="kpi-value">${fmt(stats.issued)}<small> / ${fmt(stats.total)}</small></div><div class="kpi-sub"><b>${stats.issuedPct}%</b> помещений передано собственникам</div></div>
      <div class="kpi amber"><div class="kpi-label">Готовы к выдаче</div><div class="kpi-value">${fmt(stats.ready)}</div><div class="kpi-sub">Можно приглашать на получение ключей</div></div>
      <div class="kpi red"><div class="kpi-label">Открытые дефекты</div><div class="kpi-value">${fmt(stats.openDefects)}</div><div class="kpi-sub">Устранено за всё время: <b>${fmt(stats.closedDefects)}</b></div></div>
      <div class="kpi"><div class="kpi-label">В работе / ремонт</div><div class="kpi-value">${fmt(stats.work)}</div><div class="kpi-sub">С замечаниями, не выданы: <b>${fmt(stats.defect)}</b></div></div>`;

    // Корпуса
    $('#buildingCards').innerHTML = stats.buildings.map((b) => {
      const reserve = b.building === 0;
      const name = reserve ? 'Резерв · № 398' : `Корпус ${b.building}`;
      return `<div class="building${reserve ? ' reserve' : ''}">
        <div class="building-badge"><small>${reserve ? 'РЕЗ' : 'КОРП'}</small><b>${reserve ? '398' : b.building}</b></div>
        <div class="building-info">
          <div class="building-name">${esc(name)} <span class="building-range">кв. ${esc(b.range)}</span></div>
          <div class="building-nums"><span>Всего: <b>${fmt(b.total)}</b></span><span>Выдано: <b>${fmt(b.issued)}</b></span><span>Готовы: <b>${fmt(b.ready)}</b></span><span>Дефекты: <b>${fmt(b.openDefects)}</b></span></div>
          <div class="pbar"><span style="width:${b.issuedPct}%"></span></div>
          <div class="building-foot"><span>Выдача ключей — <b>${b.issuedPct}%</b></span><button data-goto="apartments" data-building="${b.building}">Открыть папку →</button></div>
        </div>
      </div>`;
    }).join('');
    $$('#buildingCards [data-building]').forEach((btn) => btn.addEventListener('click', () => {
      state.aptFilter.building = btn.dataset.building;
      state.aptFilter.page = 1;
      go('apartments');
    }));

    // Донат
    renderDonut(stats.donut, stats.total);

    // Бары по месяцам
    const max = Math.max(...stats.monthly.map((m) => m.n), 1);
    $('#monthlyBars').innerHTML = stats.monthly.map((m) => `
      <div class="bar" title="${esc(m.label)}: выдано ${m.n}"><div class="bar-val">${m.n || ''}</div><div class="bar-fill" style="height:${Math.max(3, Math.round((m.n / max) * 72))}px"></div><div class="bar-lab">${esc(m.label)}</div></div>`).join('');

    // Активность
    $('#activityList').innerHTML = act.activity.map((a) => `
      <li><time>${ruDateTime(a.ts)}</time><span class="activity-tag ${esc(a.type)}">${esc(tagLabel(a.type))}</span><span>${a.apt ? `<a href="#" data-open-apt="${a.apt}">Кв. №${a.apt}</a> · ` : ''}${esc(a.text)}</span></li>`).join('');
    $$('#activityList [data-open-apt]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); openDrawer(Number(a.dataset.openApt)); }));
  } catch (err) {
    toast('Не удалось загрузить сводку: ' + err.message);
  }
}
const tagLabel = (t) => ({ keys: 'ключи', defect: 'дефект', photo: 'фото', note: 'заметка', status: 'статус', import: 'импорт', bulk: 'массово' }[t] || t);

function renderDonut(segments, total) {
  const svg = $('#donutSvg');
  const C = 2 * Math.PI * 52;
  let offset = 0;
  const arcs = segments.map((s) => {
    const frac = total ? s.value / total : 0;
    const len = frac * C;
    const el = `<circle cx="70" cy="70" r="52" fill="none" stroke="${s.color}" stroke-width="17" stroke-dasharray="${Math.max(len - 1.5, 0)} ${C - Math.max(len - 1.5, 0)}" stroke-dashoffset="${-offset}" transform="rotate(-90 70 70)" stroke-linecap="round" opacity="0.95"/>`;
    offset += len;
    return el;
  }).join('');
  svg.innerHTML = `<circle class="donut-track" cx="70" cy="70" r="52" fill="none" stroke-width="17"/>${arcs}
    <text x="70" y="66" text-anchor="middle" style="font:600 30px Fraunces,Georgia,serif;fill:#0e332c">${fmt(total)}</text>
    <text x="70" y="86" text-anchor="middle" style="font:800 8.5px Manrope,sans-serif;letter-spacing:.12em;fill:#6a756d">ПОМЕЩЕНИЙ</text>`;
  $('#donutLegend').innerHTML = segments.map((s) => `<li><span class="sw" style="background:${s.color}"></span>${esc(s.label)} <small>· ${fmt(s.value)}</small></li>`).join('');
}

/* ═══════════════ ПОМЕЩЕНИЯ ═══════════════ */
const STATUS_META = {
  work: { label: 'В работе', cls: 'work' },
  ready: { label: 'Готова к выдаче', cls: 'ready' },
  defect: { label: 'С замечаниями', cls: 'defect' },
};
const statusPill = (a) => (a.issued ? '<span class="pill issued">Ключи выданы</span>' : `<span class="pill ${STATUS_META[a.status]?.cls || 'work'}">${STATUS_META[a.status]?.label || a.status}</span>`);

async function loadApartments() {
  try {
    if (!state.stats) state.stats = await api('/api/stats');
    renderFolders();
    const f = state.aptFilter;
    const params = new URLSearchParams();
    if (f.building !== 'all') params.set('building', f.building);
    if (f.status) params.set('status', f.status);
    if (f.keys) params.set('keys', f.keys);
    if (f.q) params.set('q', f.q);
    params.set('sort', f.sort);
    const data = await api('/api/apartments?' + params.toString());
    state.aptList = data.apartments;
    if (f.page > Math.max(1, Math.ceil(data.apartments.length / f.perPage))) f.page = 1;
    renderApartmentRows();
  } catch (err) {
    toast('Ошибка загрузки помещений: ' + err.message);
  }
}
function renderFolders() {
  const s = state.stats;
  const total = s ? s.total : 614;
  const get = (b) => (s ? s.buildings.find((x) => x.building === b) : null);
  const folders = [
    { id: 'all', name: 'Все помещения', sub: `${fmt(total)} шт` },
    { id: '1', name: 'Корпус 1', sub: `кв. 1–224 · ${get(1) ? get(1).total : 224} шт` },
    { id: '2', name: 'Корпус 2', sub: `кв. 225–397 · ${get(2) ? get(2).total : 173} шт` },
    { id: '3', name: 'Корпус 3', sub: `кв. 399–614 · ${get(3) ? get(3).total : 216} шт` },
    { id: '0', name: '№ 398', sub: 'резерв · 1 шт' },
  ];
  $('#folderTabs').innerHTML = folders.map((f) => `<button class="folder${String(state.aptFilter.building) === f.id ? ' active' : ''}" data-folder="${f.id}">${esc(f.name)}<small>${esc(f.sub)}</small></button>`).join('');
  $$('#folderTabs .folder').forEach((btn) => btn.addEventListener('click', () => {
    state.aptFilter.building = btn.dataset.folder;
    state.aptFilter.page = 1;
    loadApartments();
  }));
}
function visibleSlice() {
  const f = state.aptFilter;
  const start = (f.page - 1) * f.perPage;
  return state.aptList.slice(start, start + f.perPage);
}
function renderApartmentRows() {
  const f = state.aptFilter;
  const slice = visibleSlice();
  const tbody = $('#aptRows');
  tbody.innerHTML = slice.map((a) => `
    <tr data-apt="${a.number}" class="${a.building === 0 ? 'reserved' : ''}">
      <td class="th-check"><input type="checkbox" class="row-check" data-num="${a.number}" ${state.selected.has(a.number) ? 'checked' : ''} aria-label="Выбрать кв. ${a.number}"></td>
      <td class="td-num">${a.number}</td>
      <td>${esc(a.buildingLabel)}<span class="td-sub">${esc(a.section)}</span></td>
      <td>${a.floor || '—'}</td>
      <td>${a.area ? a.area.toFixed(1) + ' м²' : '—'}</td>
      <td>${statusPill(a)}</td>
      <td>${a.openDefects > 0 ? `<span class="count-badge">${a.openDefects}</span>` : '<span class="count-badge zero">0</span>'}</td>
      <td>${a.keys ? `<span class="td-act">${esc(a.keys.act)}</span><span class="td-sub">${ruDate(a.keys.date)} · ${esc(a.keys.fio.split(' ').slice(0, 2).join(' '))}</span>` : '—'}</td>
      <td>${a.photoCount > 0 ? `<span class="count-badge photo">${a.photoCount}</span>` : '—'}</td>
    </tr>`).join('');
  const total = state.aptList.length;
  const pages = Math.max(1, Math.ceil(total / f.perPage));
  const start = total === 0 ? 0 : (f.page - 1) * f.perPage + 1;
  const end = Math.min(total, f.page * f.perPage);
  $('#tableInfo').textContent = `Показано ${start}–${end} из ${fmt(total)} помещений`;
  $('#pageInfo').textContent = `${f.page} / ${pages}`;
  $('#prevPage').disabled = f.page <= 1;
  $('#nextPage').disabled = f.page >= pages;
  $$('#aptRows tr[data-apt]').forEach((tr) => tr.addEventListener('click', (e) => {
    if (e.target.closest('.row-check')) return;
    openDrawer(Number(tr.dataset.apt));
  }));
  $$('#aptRows .row-check').forEach((cb) => cb.addEventListener('change', () => {
    const n = Number(cb.dataset.num);
    if (cb.checked) state.selected.add(n); else state.selected.delete(n);
    renderBulkBar();
  }));
  renderBulkBar();
}
function renderBulkBar() {
  const bar = $('#bulkBar');
  const n = state.selected.size;
  bar.hidden = n === 0;
  $('#bulkCount').textContent = n;
  const pageNums = visibleSlice().map((a) => a.number);
  $('#checkAll').checked = pageNums.length > 0 && pageNums.every((n) => state.selected.has(n));
}
let searchTimer = null;
$('#aptSearch').addEventListener('input', (e) => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => { state.aptFilter.q = e.target.value.trim(); state.aptFilter.page = 1; loadApartments(); }, 250);
});
$('#fltStatus').addEventListener('change', (e) => { state.aptFilter.status = e.target.value; state.aptFilter.page = 1; loadApartments(); });
$('#fltKeys').addEventListener('change', (e) => { state.aptFilter.keys = e.target.value; state.aptFilter.page = 1; loadApartments(); });
$('#fltSort').addEventListener('change', (e) => { state.aptFilter.sort = e.target.value; state.aptFilter.page = 1; loadApartments(); });
$('#prevPage').addEventListener('click', () => { if (state.aptFilter.page > 1) { state.aptFilter.page -= 1; renderApartmentRows(); } });
$('#nextPage').addEventListener('click', () => { state.aptFilter.page += 1; renderApartmentRows(); });
$('#checkAll').addEventListener('change', (e) => {
  for (const a of visibleSlice()) { if (e.target.checked) state.selected.add(a.number); else state.selected.delete(a.number); }
  renderApartmentRows();
});
$('#bulkClear').addEventListener('click', () => { state.selected.clear(); renderApartmentRows(); });
$('#bulkReady').addEventListener('click', () => bulkAction('ready', 'Отмечено готовыми к выдаче'));
$('#bulkIssue').addEventListener('click', () => bulkAction('issue', 'Ключи оформлены (ФИО: «Не указан»)'));
async function bulkAction(action, msg) {
  if (!state.selected.size) return;
  try {
    const r = await apiJson('/api/bulk', 'POST', { action, numbers: [...state.selected] });
    toast(`${msg}: ${r.updated} помещений`);
    state.selected.clear();
    state.stats = null;
    loadApartments();
  } catch (err) { toast('Ошибка: ' + err.message); }
}

/* ═══════════════ РЕЕСТР ВЫДАЧИ КЛЮЧЕЙ ═══════════════ */
async function loadKeys() {
  try {
    const data = await api('/api/apartments?keys=issued&sort=issued-date');
    state.keysList = data.apartments;
    renderKeys();
  } catch (err) { toast('Ошибка реестра: ' + err.message); }
}
function renderKeys() {
  const q = state.keysQuery.toLowerCase();
  let list = state.keysList.filter((a) => {
    if (state.keysBuilding && a.building !== Number(state.keysBuilding)) return false;
    if (!q) return true;
    return [String(a.number), a.keys?.act, a.keys?.fio, a.keys?.phone].join(' ').toLowerCase().includes(q);
  });
  const last30 = state.keysList.filter((a) => a.keys && (Date.now() - new Date(a.keys.date).getTime()) / 86400000 <= 30).length;
  const total = state.stats ? state.stats.total : 614;
  $('#keysKpis').innerHTML = `
    <div class="kpi green"><div class="kpi-label">Всего выдано</div><div class="kpi-value">${fmt(state.keysList.length)}<small> / ${fmt(total)}</small></div><div class="kpi-sub"><b>${Math.round((state.keysList.length / total) * 1000) / 10}%</b> помещений объекта</div></div>
    <div class="kpi amber"><div class="kpi-label">За последние 30 дней</div><div class="kpi-value">${fmt(last30)}</div><div class="kpi-sub">Выдачи по актам за месяц</div></div>
    <div class="kpi"><div class="kpi-label">Осталось выдать</div><div class="kpi-value">${fmt(total - state.keysList.length)}</div><div class="kpi-sub">Помещений без отметки о выдаче</div></div>`;
  $('#keysRows').innerHTML = list.map((a) => `
    <tr data-apt="${a.number}">
      <td class="td-num">${a.number}</td>
      <td>${esc(a.buildingLabel)}<span class="td-sub">${esc(a.section)}${a.floor ? ' · этаж ' + a.floor : ''}</span></td>
      <td>${ruDate(a.keys.date)}</td>
      <td class="td-act">${esc(a.keys.act)}</td>
      <td>${esc(a.keys.fio)}</td>
      <td>${esc(a.keys.phone || '—')}</td>
      <td><a class="act-link" href="/act/${a.number}" target="_blank" rel="noopener" onclick="event.stopPropagation()">Акт →</a></td>
    </tr>`).join('') || '<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:30px">Ничего не найдено</td></tr>';
  $('#keysInfo').textContent = `В реестре: ${fmt(list.length)} актов`;
  $$('#keysRows tr[data-apt]').forEach((tr) => tr.addEventListener('click', () => openDrawer(Number(tr.dataset.apt))));
}
let keysSearchTimer = null;
$('#keysSearch').addEventListener('input', (e) => { clearTimeout(keysSearchTimer); keysSearchTimer = setTimeout(() => { state.keysQuery = e.target.value.trim(); renderKeys(); }, 200); });
$('#keysBuilding').addEventListener('change', (e) => { state.keysBuilding = e.target.value; renderKeys(); });

/* ═══════════════ DRAWER — КАРТОЧКА ПОМЕЩЕНИЯ ═══════════════ */
const drawer = $('#drawer');
const overlay = $('#drawerOverlay');
function closeDrawer() {
  drawer.classList.remove('open');
  overlay.classList.remove('open');
  drawer.setAttribute('aria-hidden', 'true');
  document.body.style.overflow = '';
  state.currentApt = null;
}
async function openDrawer(n) {
  state.currentApt = n;
  drawer.classList.add('open');
  overlay.classList.add('open');
  drawer.setAttribute('aria-hidden', 'false');
  document.body.style.overflow = 'hidden';
  $('#drawerBody').innerHTML = '<div class="empty-note" style="padding:30px;text-align:center">Загрузка карточки…</div>';
  try {
    const apt = await api('/api/apartments/' + n);
    renderDrawer(apt);
  } catch (err) {
    $('#drawerBody').innerHTML = `<div class="empty-note">Не удалось открыть помещение: ${esc(err.message)}</div>`;
  }
}
async function refreshDrawer() {
  if (!state.currentApt) return;
  try { renderDrawer(await api('/api/apartments/' + state.currentApt)); } catch (_) { /* тихо */ }
}
function renderDrawer(apt) {
  $('#drawerKicker').textContent = apt.building === 0 ? 'Резерв · нумерация по заданию' : `${apt.buildingLabel} · ${apt.section}`;
  $('#drawerTitle').textContent = `Квартира № ${apt.number}`;
  $('#drawerMeta').textContent = apt.building === 0
    ? 'Номер не распределён между корпусами'
    : `${apt.floor || '—'} этаж · ${apt.area ? apt.area.toFixed(1) + ' м²' : '—'} · ${apt.rooms || '—'}-комн.`;
  $('#drawerBody').innerHTML = `
    ${sectionStatus(apt)}
    ${sectionKeys(apt)}
    ${sectionDefects(apt)}
    ${sectionPhotos(apt)}
    ${sectionNotes(apt)}`;
  bindDrawerEvents(apt);
}
const sectionStatus = (apt) => `
  <div class="d-section">
    <h3>Статус помещения</h3>
    <div class="seg" id="segStatus">
      ${['work', 'ready', 'defect'].map((s) => `<button data-status="${s}" class="${apt.status === s ? 'active' : ''}">${STATUS_META[s].label}</button>`).join('')}
    </div>
  </div>`;
const sectionKeys = (apt) => {
  if (apt.keys) {
    const k = apt.keys;
    return `<div class="d-section">
      <h3>Выдача ключей <span class="h-count" style="background:var(--ok-soft);color:var(--ok)">выдано</span></h3>
      <div class="keys-box">
        <div class="keys-act">${esc(k.act)}</div>
        <div class="keys-line"><b>${esc(k.fio)}</b>${k.phone ? ' · ' + esc(k.phone) : ''}</div>
        <div class="keys-line">Дата выдачи: ${ruDate(k.date)}</div>
        <div class="keys-by">Выдал: ${esc(k.by || '—')}</div>
        <div class="keys-actions">
          <a class="btn btn-dark btn-sm" href="/act/${apt.number}" target="_blank" rel="noopener">Печать акта</a>
          <button class="btn btn-ghost btn-sm" id="btnCancelKeys">Отменить выдачу</button>
        </div>
      </div>
    </div>`;
  }
  const today = new Date().toISOString().slice(0, 10);
  return `<div class="d-section">
    <h3>Выдача ключей</h3>
    <form id="keysForm" class="keys-form">
      <div class="full"><label for="kFio">ФИО получателя *</label><input class="input" id="kFio" required placeholder="Иванова Мария Сергеевна" autocomplete="off"></div>
      <div><label for="kPhone">Телефон</label><input class="input" id="kPhone" placeholder="+7 (900) 000-00-00" autocomplete="off"></div>
      <div><label for="kDate">Дата выдачи</label><input class="input" id="kDate" type="date" value="${today}"></div>
      <div class="full"><label for="kAct">Номер акта</label><input class="input" id="kAct" placeholder="Автоматически, если пусто (АК-2026-…)" autocomplete="off"></div>
      <div class="full"><button type="submit" class="btn btn-primary" style="width:100%;justify-content:center">Оформить выдачу ключей</button></div>
    </form>
  </div>`;
};
const sectionDefects = (apt) => `
  <div class="d-section">
    <h3>Дефекты и замечания <span class="h-count">${apt.defects.filter((d) => !d.done).length} откр.</span></h3>
    <div class="defect-list">
      ${apt.defects.map((d) => `<label class="defect-item${d.done ? ' done' : ''}"><input type="checkbox" data-defect-toggle="${d.id}" ${d.done ? 'checked' : ''}><span class="text">${esc(d.text)}</span><button class="defect-del" data-defect-del="${d.id}" title="Удалить">✕</button></label>`).join('') || '<div class="empty-note">Замечаний нет — помещение чистое.</div>'}
    </div>
    <form class="add-line" id="defectForm"><input class="input" id="defectText" placeholder="Новое замечание… (например: скол на плитке)" autocomplete="off"><button class="btn btn-dark" type="submit">Добавить</button></form>
  </div>`;
const sectionPhotos = (apt) => `
  <div class="d-section">
    <h3>Фотографии и сканы <span class="h-count">${apt.photos.length}</span></h3>
    <label class="photo-drop" for="photoInput">＋ Добавить фото / скан<br><small>камера телефона или файлы · можно несколько · подпись к каждому фото</small></label>
    <input type="file" id="photoInput" accept="image/*" capture="environment" multiple hidden>
    <div class="photo-grid">
      ${apt.photos.map((p) => `
        <figure class="photo-card">
          <img src="/uploads/${esc(p.file)}" alt="Фото помещения № ${apt.number}" loading="lazy" data-lightbox="/uploads/${esc(p.file)}" data-cap="${esc(p.caption || 'Фото № ' + apt.number)}">
          <figcaption>
            ${p.sample ? '<span class="photo-sample">пример</span>' : ''}
            <textarea class="photo-cap" data-photo-cap="${p.id}" rows="2" placeholder="Подпись к фото…">${esc(p.caption)}</textarea>
            <div class="photo-foot"><span class="photo-date">${ruDateTime(p.createdAt)}</span><button class="photo-del" data-photo-del="${p.id}" title="Удалить фото">🗑</button></div>
          </figcaption>
        </figure>`).join('')}
    </div>
  </div>`;
const sectionNotes = (apt) => `
  <div class="d-section">
    <h3>Заметки <span class="h-count">${apt.notes.length}</span></h3>
    <div class="note-list">
      ${apt.notes.map((n) => `<div class="note-item">${esc(n.text)}<time>${ruDateTime(n.createdAt)}</time><button data-note-del="${n.id}" title="Удалить">✕</button></div>`).join('') || '<div class="empty-note">Заметок пока нет.</div>'}
    </div>
    <form class="add-line" id="noteForm"><input class="input" id="noteText" placeholder="Заметка к помещению…" autocomplete="off"><button class="btn btn-dark" type="submit">Добавить</button></form>
  </div>`;

function bindDrawerEvents(apt) {
  // Статус
  $$('#segStatus button').forEach((b) => b.addEventListener('click', async () => {
    try { await apiJson(`/api/apartments/${apt.number}`, 'PATCH', { status: b.dataset.status }); await refreshDrawer(); state.stats = null; toast('Статус обновлён'); }
    catch (err) { toast('Ошибка: ' + err.message); }
  }));
  // Отмена выдачи
  const cancel = $('#btnCancelKeys');
  if (cancel) cancel.addEventListener('click', async () => {
    if (!confirm(`Отменить выдачу ключей по кв. № ${apt.number}?`)) return;
    try { await api(`/api/apartments/${apt.number}/keys`, { method: 'DELETE' }); await refreshDrawer(); state.stats = null; toast('Выдача отменена'); }
    catch (err) { toast('Ошибка: ' + err.message); }
  });
  // Оформление выдачи
  const keysForm = $('#keysForm');
  if (keysForm) keysForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await apiJson(`/api/apartments/${apt.number}/keys`, 'POST', { fio: $('#kFio').value, phone: $('#kPhone').value, date: $('#kDate').value, act: $('#kAct').value });
      await refreshDrawer(); state.stats = null; toast('Ключи оформлены по акту');
    } catch (err) { toast('Ошибка: ' + err.message); }
  });
  // Дефекты: добавить / отметить / удалить
  $('#defectForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = $('#defectText');
    const text = input.value.trim();
    if (!text) return;
    try { await apiJson(`/api/apartments/${apt.number}/defects`, 'POST', { text }); await refreshDrawer(); state.stats = null; toast('Дефект добавлен'); }
    catch (err) { toast('Ошибка: ' + err.message); }
  });
  $$('[data-defect-toggle]').forEach((cb) => cb.addEventListener('change', async () => {
    try { await apiJson(`/api/defects/${cb.dataset.defectToggle}`, 'PATCH', { done: cb.checked }); await refreshDrawer(); state.stats = null; }
    catch (err) { toast('Ошибка: ' + err.message); }
  }));
  $$('[data-defect-del]').forEach((b) => b.addEventListener('click', async (e) => {
    e.preventDefault();
    try { await api(`/api/defects/${b.dataset.defectDel}`, { method: 'DELETE' }); await refreshDrawer(); state.stats = null; }
    catch (err) { toast('Ошибка: ' + err.message); }
  }));
  // Фото: загрузка
  $('#photoInput').addEventListener('change', async (e) => {
    const files = e.target.files;
    if (!files || !files.length) return;
    const fd = new FormData();
    for (const f of files) fd.append('photos', f);
    try { await api(`/api/apartments/${apt.number}/photos`, { method: 'POST', body: fd }); await refreshDrawer(); toast(`Загружено фото: ${files.length}`); }
    catch (err) { toast('Ошибка загрузки: ' + err.message); }
  });
  // Подписи к фото (сохранение по blur)
  $$('[data-photo-cap]').forEach((ta) => ta.addEventListener('change', async () => {
    try { await apiJson(`/api/photos/${ta.dataset.photoCap}`, 'PATCH', { caption: ta.value }); toast('Подпись сохранена'); }
    catch (err) { toast('Ошибка: ' + err.message); }
  }));
  $$('[data-photo-del]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('Удалить фото?')) return;
    try { await api(`/api/photos/${b.dataset.photoDel}`, { method: 'DELETE' }); await refreshDrawer(); toast('Фото удалено'); }
    catch (err) { toast('Ошибка: ' + err.message); }
  }));
  // Светобокс
  $$('[data-lightbox]').forEach((img) => img.addEventListener('click', () => {
    $('#lightboxImg').src = img.dataset.lightbox;
    $('#lightboxCap').textContent = img.dataset.cap || '';
    $('#lightbox').hidden = false;
  }));
  // Заметки
  $('#noteForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = $('#noteText');
    const text = input.value.trim();
    if (!text) return;
    try { await apiJson(`/api/apartments/${apt.number}/notes`, 'POST', { text }); await refreshDrawer(); toast('Заметка добавлена'); }
    catch (err) { toast('Ошибка: ' + err.message); }
  });
  $$('[data-note-del]').forEach((b) => b.addEventListener('click', async () => {
    try { await api(`/api/notes/${b.dataset.noteDel}`, { method: 'DELETE' }); await refreshDrawer(); }
    catch (err) { toast('Ошибка: ' + err.message); }
  }));
}
$('#drawerClose').addEventListener('click', closeDrawer);
overlay.addEventListener('click', closeDrawer);
$('#lightbox').addEventListener('click', () => { $('#lightbox').hidden = true; });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeDrawer(); $('#lightbox').hidden = true; } });

/* ═══════════════ СКАНЕР ═══════════════ */
let camStream = null;
let scanTimer = null;
let lastScan = 0;
const hasBarcodeDetector = 'BarcodeDetector' in window;
function showScannerSupport() {
  $('#scanSupport').textContent = hasBarcodeDetector
    ? 'Ваша версия Chrome/Edge поддерживает распознавание QR на устройстве — сканирование работает полностью локально.'
    : 'Встроенное распознавание QR недоступно в этом браузере — используйте печать этикеток + ручной ввод кода, либо откройте сайт в Chrome на Android / десктопе.';
}
async function startCamera() {
  const video = $('#camVideo');
  try {
    camStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
    video.srcObject = camStream;
    await video.play();
    $('#scanHint').textContent = 'Наведите на QR-этикетку «Остров 8»';
    $('#btnStartCam').hidden = true;
    $('#btnStopCam').hidden = false;
    if (hasBarcodeDetector) {
      const detector = new BarcodeDetector({ formats: ['qr_code'] });
      clearInterval(scanTimer);
      scanTimer = setInterval(async () => {
        if (!camStream) return;
        if (Date.now() - lastScan < 1500) return;
        try {
          const codes = await detector.detect(video);
          if (codes.length) { lastScan = Date.now(); await handleScannedCode(codes[0].rawValue); }
        } catch (_) { /* кадр не готов */ }
      }, 350);
    } else {
      $('#scanHint').textContent = 'Распознавание недоступно — откройте карточку вручную по номеру ниже';
    }
  } catch (err) {
    $('#scanHint').textContent = 'Нет доступа к камере: ' + (err && err.message ? err.message : err);
  }
}
function stopCamera() {
  clearInterval(scanTimer);
  scanTimer = null;
  if (camStream) { for (const t of camStream.getTracks()) t.stop(); camStream = null; }
  const video = $('#camVideo');
  if (video) video.srcObject = null;
  const start = $('#btnStartCam'), stop = $('#btnStopCam');
  if (start) { start.hidden = false; stop.hidden = true; }
  const hint = $('#scanHint');
  if (hint) hint.textContent = 'Камера выключена. Нажмите «Включить камеру».';
}
async function handleScannedCode(raw) {
  // QR с этикетки: «OSTROV8:225»; ручной код: «225» или «кв 225»
  const m = String(raw).match(/OSTROV8\D{0,3}(\d{1,4})/i) || String(raw).match(/(\d{1,4})/);
  if (!m) { toast('Код не распознан: ' + raw); return; }
  const n = Number(m[1]);
  if (n < 1 || n > 614) { toast(`Номер ${n} вне диапазона 1–614`); return; }
  stopCamera();
  toast(`Сканировано: помещение № ${n}`);
  openDrawer(n);
}
$('#btnStartCam').addEventListener('click', startCamera);
$('#btnStopCam').addEventListener('click', stopCamera);
$('#btnManualOpen').addEventListener('click', () => {
  const raw = $('#manualCode').value.trim();
  if (!raw) return;
  const m = raw.match(/(\d{1,3})/);
  if (!m) return toast('Введите номер помещения (1–614)');
  openDrawer(Number(m[1]));
});
$('#manualCode').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#btnManualOpen').click(); });

/* ═══════════════ ИМПОРТ / ПЕРЕНОС ═══════════════ */
const dropZone = $('#dropZone');
const importFile = $('#importFile');
$('#btnPickFile').addEventListener('click', () => importFile.click());
dropZone.addEventListener('click', (e) => { if (!e.target.closest('button')) importFile.click(); });
['dragenter', 'dragover'].forEach((ev) => dropZone.addEventListener(ev, (e) => { e.preventDefault(); dropZone.classList.add('dragover'); }));
['dragleave', 'drop'].forEach((ev) => dropZone.addEventListener(ev, (e) => { e.preventDefault(); dropZone.classList.remove('dragover'); }));
dropZone.addEventListener('drop', (e) => { const f = e.dataTransfer.files && e.dataTransfer.files[0]; if (f) uploadImportFile(f); });
importFile.addEventListener('change', () => { const f = importFile.files[0]; if (f) uploadImportFile(f); });

async function uploadImportFile(file) {
  const fd = new FormData();
  fd.append('file', file);
  $('#importDone').hidden = true;
  $('#importPreview').hidden = true;
  try {
    const res = await api('/api/import/preview', { method: 'POST', body: fd });
    state.importRows = res.rows;
    $('#previewSummary').innerHTML = `
      <span class="sum-chip neutral">Всего строк: ${res.summary.total}</span>
      <span class="sum-chip ok">Готовы: ${res.summary.ok}</span>
      <span class="sum-chip warn">Внимание: ${res.summary.warn}</span>
      <span class="sum-chip err">Ошибки: ${res.summary.error}</span>
      ${res.positional ? '<span class="sum-chip neutral">Колонки без заголовка: № · дата · ФИО · акт · телефон</span>' : ''}`;
    $('#previewRows').innerHTML = res.rows.slice(0, 200).map((r) => `
      <tr><td>${r.row}</td><td><b>${r.number ?? '—'}</b></td><td>${esc(ruDate(r.date) !== '—' ? ruDate(r.date) : (r.date || '—'))}</td><td>${esc(r.fio || '—')}</td><td>${esc(r.act || 'авто')}</td><td class="${r.status === 'ok' ? 'row-ok' : r.status === 'warn' ? 'row-warn' : 'row-err'}">${r.status === 'ok' ? 'OK' : esc(r.message || r.status)}</td></tr>`).join('');
    $('#importPreview').hidden = false;
    toast(`Файл разобран: ${res.summary.total} строк`);
  } catch (err) {
    toast('Не удалось разобрать файл: ' + err.message);
  }
}
$('#btnCancelImport').addEventListener('click', () => { $('#importPreview').hidden = true; importFile.value = ''; });
$('#btnApplyImport').addEventListener('click', async () => {
  const overwrite = $('#overwriteKeys').checked;
  try {
    const res = await apiJson('/api/import/apply', 'POST', { rows: state.importRows, overwrite });
    $('#importPreview').hidden = true;
    importFile.value = '';
    $('#importDone').innerHTML = `<b>Отчёт перенесён в реестр ✓</b>Применено записей: <b>${res.applied}</b> · пропущено: ${res.skipped}.<br>Проверьте результат в разделе <a class="link-btn" href="#/keys">«Выдача ключей»</a> или распечатайте <a class="link-btn" href="/report/keys" target="_blank">сводный отчёт</a>.`;
    $('#importDone').hidden = false;
    state.stats = null;
    toast(`Перенесено: ${res.applied} актов`);
  } catch (err) {
    toast('Ошибка импорта: ' + err.message);
  }
});

/* ═══════════════ СТАРТ ═══════════════ */
if (!location.hash) location.hash = '#/dashboard';
applyRoute();
