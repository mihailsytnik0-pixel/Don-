'use strict';
/**
 * Остров 8 — сервер отчётов о помещениях.
 * 3 корпуса · 614 помещений · отсканированные акты и фотоотчёты · перенос реестра выдачи ключей.
 */
const path = require('path');
const fs = require('fs');
const express = require('express');
const multer = require('multer');
const XLSX = require('xlsx');
const QRCode = require('qrcode');
const { load, save, DB_PATH } = require('./db');
const { buildDb } = require('./seed');

const ROOT = path.join(__dirname, '..');
const UPLOADS = path.join(ROOT, 'uploads');
const PORT = process.env.PORT || 8080;

fs.mkdirSync(UPLOADS, { recursive: true });
if (!fs.existsSync(DB_PATH)) {
  console.log('[db] База не найдена — генерирую сид…');
  save(buildDb());
}
let db = load();

const app = express();
app.use(express.json({ limit: '2mb' }));
app.disable('x-powered-by');
app.use((req, res, next) => { res.setHeader('X-Content-Type-Options', 'nosniff'); next(); });
app.use('/uploads', express.static(UPLOADS, { maxAge: '7d' }));
app.use(express.static(path.join(ROOT, 'public')));

const nowIso = () => new Date().toISOString();
const pad4 = (n) => String(n).padStart(4, '0');
const findApt = (n) => db.apartments.find((a) => a.number === n);
const pushActivity = (type, apt, text) => {
  db.activity.unshift({ id: `a-${Date.now()}-${Math.floor(Math.random() * 1e6)}`, ts: nowIso(), type, apt, text });
  if (db.activity.length > 120) db.activity.length = 120;
};
const persist = () => save(db);
const isIssued = (a) => Boolean(a.keys);
const openDefects = (a) => a.defects.filter((d) => !d.done).length;

function nextAct() {
  db.actSeq = (db.actSeq || 0) + 1;
  return `АК-2026-${pad4(db.actSeq)}`;
}

// ---------- Агрегаты ----------
function computeStats() {
  const apts = db.apartments;
  const total = apts.length;
  const per = {};
  for (const a of apts) {
    const b = a.building;
    if (!per[b]) per[b] = { building: b, total: 0, issued: 0, ready: 0, defect: 0, work: 0, openDefects: 0 };
    const p = per[b];
    p.total += 1;
    if (isIssued(a)) p.issued += 1;
    else if (a.status === 'ready') p.ready += 1;
    else if (a.status === 'defect') p.defect += 1;
    else p.work += 1;
    p.openDefects += openDefects(a);
  }
  const labels = { 0: 'Резерв (№398)', 1: 'Корпус 1 · кв. 1–224', 2: 'Корпус 2 · кв. 225–397', 3: 'Корпус 3 · кв. 399–614' };
  const ranges = { 0: '№398', 1: '1–224', 2: '225–397', 3: '399–614' };
  for (const k of Object.keys(per)) { per[k].label = labels[k] || ''; per[k].range = ranges[k] || ''; per[k].issuedPct = per[k].total ? Math.round((per[k].issued / per[k].total) * 1000) / 10 : 0; }
  const issued = apts.filter(isIssued).length;
  const ready = apts.filter((a) => !a.keys && a.status === 'ready').length;
  const defect = apts.filter((a) => !a.keys && a.status === 'defect').length;
  const work = apts.filter((a) => !a.keys && a.status === 'work').length;
  const openD = apts.reduce((n, a) => n + openDefects(a), 0);
  const doneD = apts.reduce((n, a) => n + a.defects.filter((d) => d.done).length, 0);
  // Динамика выдачи за последние 8 месяцев
  const months = [];
  const now = new Date();
  for (let i = 7; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    months.push({ key: `${d.getFullYear()}-${pad4(d.getMonth() + 1).slice(0, 2)}`.slice(0, 7), label: d.toLocaleString('ru-RU', { month: 'short' }), n: 0 });
  }
  for (const a of apts) {
    if (!a.keys) continue;
    const key = a.keys.date.slice(0, 7);
    const m = months.find((mm) => mm.key === key);
    if (m) m.n += 1;
  }
  const issuedTotal = issued || 1;
  return {
    total, issued, issuedPct: Math.round((issued / total) * 1000) / 10,
    ready, defect, work, openDefects: openD, closedDefects: doneD,
    buildings: [per[1], per[2], per[3], per[0]].filter(Boolean),
    donut: [
      { label: 'Ключи выданы', value: issued, color: '#1f7a4d' },
      { label: 'Готова к выдаче', value: ready, color: '#d9a441' },
      { label: 'С замечаниями', value: defect, color: '#c0492b' },
      { label: 'В работе', value: work, color: '#8a8f8a' },
    ],
    monthly: months,
    issuedShare: Math.round((issued / issuedTotal) * 100),
  };
}

const publicApt = (a) => ({
  ...a,
  issued: isIssued(a),
  openDefects: openDefects(a),
  photoCount: a.photos.length,
  defectCount: a.defects.length,
});

// ---------- API ----------
app.get('/api/stats', (req, res) => res.json(computeStats()));

app.get('/api/apartments', (req, res) => {
  let list = db.apartments.map(publicApt);
  const { building, status, keys, q, sort } = req.query;
  if (building !== undefined && building !== '' && building !== 'all') list = list.filter((a) => a.building === Number(building));
  if (status) list = list.filter((a) => a.status === status);
  if (keys === 'issued') list = list.filter((a) => a.issued);
  if (keys === 'not') list = list.filter((a) => !a.issued);
  if (q) {
    const s = String(q).trim().toLowerCase();
    list = list.filter((a) => String(a.number).includes(s) || (a.keys && (a.keys.fio || '').toLowerCase().includes(s)) || (a.keys && (a.keys.act || '').toLowerCase().includes(s)));
  }
  switch (sort) {
    case 'number-desc': list.sort((a, b) => b.number - a.number); break;
    case 'area-desc': list.sort((a, b) => b.area - a.area); break;
    case 'floor-desc': list.sort((a, b) => b.floor - a.floor); break;
    case 'issued-date': list.sort((a, b) => String(b.keys ? b.keys.date : '').localeCompare(String(a.keys ? a.keys.date : ''))); break;
    default: list.sort((a, b) => a.number - b.number);
  }
  res.json({ total: list.length, apartments: list });
});

app.get('/api/apartments/:n', (req, res) => {
  const apt = findApt(parseInt(req.params.n, 10));
  if (!apt) return res.status(404).json({ error: 'Помещение не найдено' });
  res.json(publicApt(apt));
});

app.patch('/api/apartments/:n', (req, res) => {
  const apt = findApt(parseInt(req.params.n, 10));
  if (!apt) return res.status(404).json({ error: 'Помещение не найдено' });
  const { status } = req.body || {};
  if (status && ['work', 'ready', 'defect'].includes(status)) {
    apt.status = status;
    pushActivity('status', apt.number, `Статус помещения №${apt.number} изменён`);
    persist();
  }
  res.json(publicApt(apt));
});

// Оформление / отмена выдачи ключей
app.post('/api/apartments/:n/keys', (req, res) => {
  const apt = findApt(parseInt(req.params.n, 10));
  if (!apt) return res.status(404).json({ error: 'Помещение не найдено' });
  const { fio, phone, act, date, by } = req.body || {};
  if (!fio || !String(fio).trim()) return res.status(400).json({ error: 'Укажите ФИО получателя' });
  apt.keys = {
    fio: String(fio).trim(),
    phone: String(phone || '').trim(),
    act: String(act || '').trim() || nextAct(),
    date: /^\d{4}-\d{2}-\d{2}$/.test(date || '') ? date : nowIso().slice(0, 10),
    by: String(by || 'Отдел выдачи ключей').trim(),
  };
  pushActivity('keys', apt.number, `Выданы ключи по акту ${apt.keys.act} — ${apt.keys.fio}`);
  persist();
  res.json(publicApt(apt));
});
app.delete('/api/apartments/:n/keys', (req, res) => {
  const apt = findApt(parseInt(req.params.n, 10));
  if (!apt) return res.status(404).json({ error: 'Помещение не найдено' });
  const was = apt.keys ? apt.keys.act : '';
  apt.keys = null;
  pushActivity('keys', apt.number, `Выдача ключей отменена${was ? ` (акт ${was})` : ''}`);
  persist();
  res.json(publicApt(apt));
});

// Дефекты
app.post('/api/apartments/:n/defects', (req, res) => {
  const apt = findApt(parseInt(req.params.n, 10));
  if (!apt) return res.status(404).json({ error: 'Помещение не найдено' });
  const text = String((req.body && req.body.text) || '').trim();
  if (!text) return res.status(400).json({ error: 'Опишите дефект' });
  const d = { id: `d-${Date.now()}-${Math.floor(Math.random() * 1e4)}`, text, done: false, createdAt: nowIso() };
  apt.defects.push(d);
  if (apt.status === 'ready') apt.status = 'defect';
  pushActivity('defect', apt.number, `Дефект: ${text}`);
  persist();
  res.json(publicApt(apt));
});
app.patch('/api/defects/:id', (req, res) => {
  for (const apt of db.apartments) {
    const d = apt.defects.find((x) => x.id === req.params.id);
    if (d) {
      d.done = Boolean(req.body && req.body.done);
      pushActivity('defect', apt.number, `${d.done ? 'Устранён' : 'Переоткрыт'} дефект: ${d.text}`);
      persist();
      return res.json(publicApt(apt));
    }
  }
  res.status(404).json({ error: 'Дефект не найден' });
});
app.delete('/api/defects/:id', (req, res) => {
  for (const apt of db.apartments) {
    const i = apt.defects.findIndex((x) => x.id === req.params.id);
    if (i >= 0) { apt.defects.splice(i, 1); persist(); return res.json(publicApt(apt)); }
  }
  res.status(404).json({ error: 'Дефект не найден' });
});

// Заметки
app.post('/api/apartments/:n/notes', (req, res) => {
  const apt = findApt(parseInt(req.params.n, 10));
  if (!apt) return res.status(404).json({ error: 'Помещение не найдено' });
  const text = String((req.body && req.body.text) || '').trim();
  if (!text) return res.status(400).json({ error: 'Пустая заметка' });
  apt.notes.push({ id: `n-${Date.now()}-${Math.floor(Math.random() * 1e4)}`, text, createdAt: nowIso() });
  pushActivity('note', apt.number, `Заметка: ${text.slice(0, 120)}`);
  persist();
  res.json(publicApt(apt));
});
app.delete('/api/notes/:id', (req, res) => {
  for (const apt of db.apartments) {
    const i = apt.notes.findIndex((x) => x.id === req.params.id);
    if (i >= 0) { apt.notes.splice(i, 1); persist(); return res.json(publicApt(apt)); }
  }
  res.status(404).json({ error: 'Заметка не найдена' });
});

// Фото (multer → uploads/apt-N/)
const photoStorage = multer.diskStorage({
  destination(req, file, cb) {
    const n = parseInt(req.params.n, 10);
    const dir = path.join(UPLOADS, `apt-${n}`);
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename(req, file, cb) {
    const ext = (path.extname(file.originalname || '').toLowerCase().match(/\.(jpe?g|png|webp|heic)$/) || ['.jpg'])[0];
    cb(null, `${Date.now()}-${Math.floor(Math.random() * 1e6)}${ext}`);
  },
});
const photoUpload = multer({
  storage: photoStorage,
  limits: { fileSize: 15 * 1024 * 1024, files: 12 },
  fileFilter(req, file, cb) { cb(null, (file.mimetype || '').startsWith('image/')); },
});
app.post('/api/apartments/:n/photos', photoUpload.array('photos', 12), (req, res) => {
  const apt = findApt(parseInt(req.params.n, 10));
  if (!apt) return res.status(404).json({ error: 'Помещение не найдено' });
  for (const f of req.files || []) {
    apt.photos.push({ id: `p-${Date.now()}-${Math.floor(Math.random() * 1e6)}`, file: `apt-${apt.number}/${f.filename}`, caption: '', createdAt: nowIso() });
  }
  if ((req.files || []).length) pushActivity('photo', apt.number, `Добавлено фото: ${req.files.length} шт.`);
  persist();
  res.json(publicApt(apt));
});
app.patch('/api/photos/:id', (req, res) => {
  for (const apt of db.apartments) {
    const p = apt.photos.find((x) => x.id === req.params.id);
    if (p) { p.caption = String((req.body && req.body.caption) || '').slice(0, 500); persist(); return res.json(publicApt(apt)); }
  }
  res.status(404).json({ error: 'Фото не найдено' });
});
app.delete('/api/photos/:id', (req, res) => {
  for (const apt of db.apartments) {
    const i = apt.photos.findIndex((x) => x.id === req.params.id);
    if (i >= 0) {
      const [p] = apt.photos.splice(i, 1);
      const abs = path.join(UPLOADS, p.file);
      if (abs.startsWith(UPLOADS)) fs.promises.unlink(abs).catch(() => {});
      persist();
      return res.json(publicApt(apt));
    }
  }
  res.status(404).json({ error: 'Фото не найдено' });
});

// Массовые действия
app.post('/api/bulk', (req, res) => {
  const { action, numbers } = req.body || {};
  if (!Array.isArray(numbers) || !numbers.length) return res.status(400).json({ error: 'Не выбраны помещения' });
  if (!['ready', 'work', 'issue'].includes(action)) return res.status(400).json({ error: 'Неизвестное действие' });
  let n = 0;
  for (const num of numbers) {
    const apt = findApt(Number(num));
    if (!apt) continue;
    if (action === 'ready') apt.status = 'ready';
    else if (action === 'work') apt.status = 'work';
    else if (action === 'issue' && !apt.keys) { apt.keys = { fio: 'Не указан', phone: '', act: nextAct(), date: nowIso().slice(0, 10), by: 'Массовая операция' }; }
    n += 1;
  }
  pushActivity('bulk', null, `Массовая операция «${action}» по ${n} помещениям`);
  persist();
  res.json({ updated: n });
});

// Активность
app.get('/api/activity', (req, res) => res.json({ activity: db.activity.slice(0, 25) }));

// ---------- Экспорт / импорт / печатные формы ----------
const { registerExtra } = require('./extra');
registerExtra(app, { getDb: () => db, persist, pushActivity, publicApt, UPLOADS });

// SPA fallback
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/') || req.path.startsWith('/uploads/')) return next();
  res.sendFile(path.join(ROOT, 'public', 'index.html'));
});
app.use((err, req, res, next) => {
  console.error('[error]', err);
  res.status(500).json({ error: 'Внутренняя ошибка сервера' });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`[ostrov8] Сайт доступен на http://0.0.0.0:${PORT}`);
});
