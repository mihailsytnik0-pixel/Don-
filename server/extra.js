'use strict';
/** Экспорт, импорт (перенос отчётов выдачи ключей), печатные формы и QR-этикетки. */
const path = require('path');
const fs = require('fs');
const express = require('express');
const multer = require('multer');
const XLSX = require('xlsx');
const QRCode = require('qrcode');

const htmlEscape = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad4 = (n) => String(n).padStart(4, '0');
const isoToday = () => new Date().toISOString().slice(0, 10);
const ruDate = (iso) => { if (!iso) return '—'; const [y, m, d] = String(iso).slice(0, 10).split('-'); return `${d}.${m}.${y}`; };

function nextActFor(db) { db.actSeq = (db.actSeq || 0) + 1; return `АК-2026-${pad4(db.actSeq)}`; }

function parseDateCell(v) {
  if (v instanceof Date && !isNaN(v)) return v.toISOString().slice(0, 10);
  if (typeof v === 'number' && v > 20000 && v < 90000) { // Excel serial
    const d = new Date(Math.round((v - 25569) * 86400 * 1000));
    return d.toISOString().slice(0, 10);
  }
  const s = String(v || '').trim();
  if (!s) return '';
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return m[0];
  m = s.match(/^(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{2,4})/);
  if (m) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return `${y}-${pad4(m[2]).slice(0, 2)}-${pad4(m[1]).slice(0, 2)}`; }
  const d = new Date(s); if (!isNaN(d)) return d.toISOString().slice(0, 10);
  return '';
}

const HEAD_KEYS = {
  number: ['номер', '№', 'кв', 'помещ', 'квартир'],
  date: ['дата'],
  fio: ['фио', 'получател', 'собственник', 'покупател', 'клиент', 'владел'],
  act: ['акт', 'документ'],
  phone: ['телефон', 'тел'],
  note: ['примеч', 'комментар', 'заметк'],
};
const normCell = (v) => String(v ?? '').toLowerCase().replace(/ё/g, 'е').trim();

function mapColumns(headerRow) {
  const map = {};
  headerRow.forEach((cell, i) => {
    const s = normCell(cell);
    if (!s) return;
    for (const [field, keys] of Object.entries(HEAD_KEYS)) {
      if (map[field] !== undefined) continue;
      if (keys.some((k) => s.includes(k))) map[field] = i;
    }
  });
  return map;
}

function parseImportFile(buf, originalName) {
  const ext = path.extname(originalName || '').toLowerCase();
  let wb;
  if (ext === '.csv' || ext === '.tsv' || ext === '.txt') {
    wb = XLSX.read(buf.toString('utf8'), { type: 'string', raw: false });
  } else {
    wb = XLSX.read(buf, { type: 'buffer', cellDates: true });
  }
  const ws = wb.Sheets[wb.SheetNames[0]];
  if (!ws) throw new Error('Не найден лист с данными');
  const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
  if (!rows.length) throw new Error('Файл пуст');

  // Ищем строку заголовка среди первых 12 строк
  let headerRowIdx = -1, map = null;
  for (let i = 0; i < Math.min(12, rows.length); i++) {
    const m = mapColumns(rows[i]);
    if (m.number !== undefined) { headerRowIdx = i; map = m; break; }
  }
  let positional = false;
  if (!map) { map = { number: 0, date: 1, fio: 2, act: 3, phone: 4, note: 5 }; positional = true; headerRowIdx = -1; }

  const out = [];
  const seen = new Set();
  for (let i = headerRowIdx + 1; i < rows.length && out.length < 1000; i++) {
    const r = rows[i];
    if (!r || !r.some((c) => String(c).trim() !== '')) continue;
    const num = parseInt(String(r[map.number] ?? '').replace(/[^\d]/g, ''), 10);
    const date = map.date !== undefined ? parseDateCell(r[map.date]) : '';
    const fio = map.fio !== undefined ? String(r[map.fio] ?? '').trim() : '';
    const act = map.act !== undefined ? String(r[map.act] ?? '').trim() : '';
    const phone = map.phone !== undefined ? String(r[map.phone] ?? '').trim() : '';
    const note = map.note !== undefined ? String(r[map.note] ?? '').trim() : '';
    let status = 'ok', message = '';
    if (!num || isNaN(num)) { status = 'error'; message = 'Не распознан номер помещения'; }
    else if (seen.has(num)) { status = 'error'; message = `Дубль №${num} в файле`; }
    else if (!fio) { status = 'error'; message = 'Не указан получатель (ФИО)'; }
    seen.add(num);
    out.push({ row: i + 1, number: isNaN(num) ? null : num, date, fio, act, phone, note, status, message });
  }
  return { positional, rows: out };
}

function registerExtra(app, ctx) {
  const { getDb, persist, pushActivity, publicApt, UPLOADS } = ctx;
  const db = getDb; // геттер, т.к. db может перезагружаться
  const findApt = (n) => getDb().apartments.find((a) => a.number === n);
  const isIssued = (a) => Boolean(a.keys);

  const csvEscape = (v) => { const s = String(v ?? ''); return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };

  const keysRows = () => {
    const apts = getDb().apartments.filter(isIssued).sort((a, b) => a.building - b.building || a.number - b.number);
    const header = ['Корпус', 'Квартира', 'Секция', 'Этаж', 'Площадь, м²', 'Комнат', 'Акт', 'Дата выдачи', 'Получатель', 'Телефон', 'Кто выдал'];
    const data = apts.map((a) => [a.buildingLabel, a.number, a.section, a.floor || '—', a.area || '—', a.rooms || '—', a.keys.act, ruDate(a.keys.date), a.keys.fio, a.keys.phone, a.keys.by]);
    return { header, data };
  };

  // ---- Экспорт ----
  app.get('/api/export/keys.csv', (req, res) => {
    const { header, data } = keysRows();
    const csv = '﻿' + [header, ...data].map((r) => r.map(csvEscape).join(';')).join('\r\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="ostrov8-reestr-vydachi-klyuchey.csv"');
    res.send(csv);
  });
  app.get('/api/export/keys.xlsx', (req, res) => {
    const { header, data } = keysRows();
    const ws = XLSX.utils.aoa_to_sheet([['Жилой комплекс «Остров 8» — реестр выдачи ключей'], [`Сформировано: ${ruDate(isoToday())}`], [], header, ...data]);
    ws['!cols'] = [{ wch: 12 }, { wch: 10 }, { wch: 10 }, { wch: 8 }, { wch: 12 }, { wch: 8 }, { wch: 16 }, { wch: 14 }, { wch: 42 }, { wch: 18 }, { wch: 28 }];
    ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: header.length - 1 } }];
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, ws, 'Выдача ключей');
    const buf = XLSX.write(book, { type: 'buffer', bookType: 'xlsx' });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="ostrov8-reestr-vydachi-klyuchey.xlsx"');
    res.send(buf);
  });
  app.get('/api/export/defects.csv', (req, res) => {
    const rows = [['Корпус', 'Квартира', 'Дефект', 'Статус', 'Дата фиксации']];
    for (const a of getDb().apartments) for (const d of a.defects) rows.push([a.buildingLabel, a.number, d.text, d.done ? 'Устранён' : 'Открыт', ruDate(d.createdAt)]);
    const csv = '﻿' + rows.map((r) => r.map(csvEscape).join(';')).join('\r\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="ostrov8-defekty.csv"');
    res.send(csv);
  });
  app.get('/api/backup.json', (req, res) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="ostrov8-backup-${isoToday()}.json"`);
    res.send(JSON.stringify(getDb(), null, 1));
  });
  app.get('/api/import/template.csv', (req, res) => {
    const csv = '﻿Номер;Дата выдачи;ФИО получателя;Акт;Телефон;Примечание\r\n225;01.12.2026;Иванова Мария Сергеевна;АК-2026-0001;+7 (900) 123-45-67;Проверка паспорта\r\n';
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="ostrov8-shablon-perenosa.csv"');
    res.send(csv);
  });

  // ---- Импорт / перенос отчёта ----
  const memUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024 } });
  app.post('/api/import/preview', memUpload.single('file'), (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'Файл не загружен' });
    try {
      const parsed = parseImportFile(req.file.buffer, req.file.originalname);
      const d = getDb();
      const seenInFile = new Set();
      const rows = parsed.rows.map((r) => {
        const out = { ...r };
        if (out.status !== 'error') {
          const apt = d.apartments.find((a) => a.number === out.number);
          if (!apt) { out.status = 'error'; out.message = `Нет помещения №${out.number}`; }
          else if (out.number === 398 && apt.building === 0) { out.level = 'warn'; out.message = '№398 — резервный номер'; out.status = 'warn'; }
          else if (apt.keys) { out.status = 'warn'; out.message = `Ключи уже выданы (акт ${apt.keys.act}) — заменит при «перезаписать»`; }
          else if (!out.date) { out.status = 'warn'; out.message = 'Дата не распознана — подставится сегодняшняя'; }
          else out.status = 'ok';
        }
        if (r.number && seenInFile.has(r.number)) { out.status = 'error'; out.message = `Дубль №${r.number} в файле`; }
        if (r.number) seenInFile.add(r.number);
        return out;
      });
      const summary = { total: rows.length, ok: rows.filter((r) => r.status === 'ok').length, warn: rows.filter((r) => r.status === 'warn').length, error: rows.filter((r) => r.status === 'error').length };
      res.json({ positional: parsed.positional, rows, summary });
    } catch (e) {
      res.status(400).json({ error: 'Не удалось разобрать файл: ' + e.message });
    }
  });
  app.post('/api/import/apply', express.json({ limit: '5mb' }), (req, res) => {
    const { rows, overwrite } = req.body || {};
    if (!Array.isArray(rows)) return res.status(400).json({ error: 'Нет данных для импорта' });
    const d = getDb();
    let applied = 0, skipped = 0;
    const appliedNumbers = [];
    for (const r of rows) {
      const num = parseInt(r.number, 10);
      const apt = d.apartments.find((a) => a.number === num);
      if (!apt || !r.fio || !String(r.fio).trim()) { skipped += 1; continue; }
      if (apt.keys && !overwrite) { skipped += 1; continue; }
      apt.keys = {
        fio: String(r.fio).trim(),
        phone: String(r.phone || '').trim(),
        act: String(r.act || '').trim() || nextActFor(d),
        date: /^\d{4}-\d{2}-\d{2}$/.test(r.date || '') ? r.date : isoToday(),
        by: 'Импорт отчёта',
      };
      applied += 1; appliedNumbers.push(num);
    }
    if (applied) pushActivity('import', null, `Перенесён отчёт выдачи ключей: применено ${applied}, пропущено ${skipped}`);
    persist();
    res.json({ applied, skipped, appliedNumbers });
  });

  // ---- Печатные формы ----
  const printCss = 'body{font-family:Georgia,\'Times New Roman\',serif;color:#141414;margin:0;padding:24px 32px;font-size:13px}h1{font-size:20px;margin:4px 0 2px}h2{font-size:14px;margin:18px 0 6px;text-transform:uppercase;letter-spacing:.06em;border-bottom:2px solid #123;padding-bottom:4px}.muted{color:#555}.tbl{width:100%;border-collapse:collapse;margin-top:10px}.tbl th,.tbl td{border:1px solid #999;padding:5px 8px;text-align:left;font-size:12px}.tbl th{background:#eee}.sign{display:flex;gap:48px;margin-top:36px}.sign div{flex:1;border-top:1px solid #000;padding-top:6px;font-size:11px;color:#333}.actions{position:fixed;top:12px;right:12px}.actions button{font:600 13px Manrope,Arial;padding:10px 18px;background:#123c33;color:#fff;border:0;border-radius:8px;cursor:pointer}@media print{.actions{display:none}body{padding:0}}@page{size:A4;margin:14mm}';

  app.get('/act/:n', async (req, res) => {
    const apt = findApt(parseInt(req.params.n, 10));
    if (!apt) return res.status(404).send('Помещение не найдено');
    const qr = await QRCode.toDataURL(`OSTROV8:${apt.number}`, { width: 96, margin: 0 });
    const k = apt.keys;
    res.send(`<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>Акт выдачи ключей — кв. ${apt.number}</title><style>${printCss}</style></head><body>
<div class="actions"><button onclick="window.print()">Печать акта</button></div>
<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:24px">
  <div><div class="muted" style="letter-spacing:.12em;text-transform:uppercase;font-size:11px">Жилой комплекс «Остров 8»</div>
  <h1>Акт приёма-передачи ключей</h1>
  <div class="muted">№ ${htmlEscape(k ? k.act : '____________')} от ${k ? ruDate(k.date) : '«___» __________ 20___ г.'}</div></div>
  <img src="${qr}" width="96" height="96" alt="QR кв. ${apt.number}">
</div>
<h2>Объект</h2>
<table class="tbl"><tbody>
<tr><th style="width:38%">Адрес объекта</th><td>Жилой комплекс «Остров 8», ${htmlEscape(apt.buildingLabel)}</td></tr>
<tr><th>Помещение</th><td>Квартира № ${apt.number}${apt.section !== '—' ? ', ' + htmlEscape(apt.section) : ''}${apt.floor ? ', этаж ' + apt.floor : ''}</td></tr>
<tr><th>Площадь / комнат</th><td>${apt.area ? apt.area.toFixed(1) + ' м²' : '—'}${apt.rooms ? ', ' + apt.rooms + '-комн.' : ''}</td></tr>
</tbody></table>
<h2>Получатель</h2>
<table class="tbl"><tbody>
<tr><th style="width:38%">ФИО</th><td>${k ? htmlEscape(k.fio) : '________________________________'}</td></tr>
<tr><th>Телефон</th><td>${k ? htmlEscape(k.phone || '—') : '________________________________'}</td></tr>
</tbody></table>
<h2>Предмет акта</h2>
<p>Передающей стороной переданы, а Получателем приняты ключи от помещения (входная дверь, домофон, почтовый ящик) и комплект технической документации на квартиру № ${apt.number} в ЖК «Остров 8», ${htmlEscape(apt.buildingLabel)}. Помещение осмотрено, претензий по комплектации на момент подписания не имеется.</p>
<div class="sign"><div>Передал: ________________ / ____________________ /<br><span class="muted">Представитель застройщика / УК</span></div><div>Принял: ________________ / ____________________ /<br><span class="muted">Собственник / дольщик (подпись, расшифровка)</span></div></div>
</body></html>`);
  });

  app.get('/report/keys', (req, res) => {
    const d = getDb();
    const apts = d.apartments;
    const per = { 1: { t: 0, i: 0 }, 2: { t: 0, i: 0 }, 3: { t: 0, i: 0 }, 0: { t: 0, i: 0 } };
    for (const a of apts) { per[a.building].t += 1; if (isIssued(a)) per[a.building].i += 1; }
    const issued = apts.filter(isIssued).sort((a, b) => a.building - b.building || a.number - b.number);
    const pct = (i, t) => (t ? Math.round((i / t) * 1000) / 10 : 0);
    const rows = issued.map((a, i) => `<tr><td>${i + 1}</td><td>${htmlEscape(a.buildingLabel.replace(' · кв.', ','))}</td><td>${a.number}</td><td>${ruDate(a.keys.date)}</td><td>${htmlEscape(a.keys.act)}</td><td>${htmlEscape(a.keys.fio)}</td><td>${htmlEscape(a.keys.phone || '—')}</td></tr>`).join('');
    res.send(`<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>Сводный отчёт выдачи ключей — Остров 8</title><style>${printCss}</style></head><body>
<div class="actions"><button onclick="window.print()">Печать отчёта</button></div>
<div class="muted" style="letter-spacing:.12em;text-transform:uppercase;font-size:11px">Жилой комплекс «Остров 8»</div>
<h1>Сводный отчёт выдачи ключей</h1>
<div class="muted">По состоянию на ${ruDate(isoToday())} · всего помещений: ${apts.length} · выдано: ${issued.length} (${pct(issued.length, apts.length)}%)</div>
<h2>Сводка по корпусам</h2>
<table class="tbl"><thead><tr><th>Корпус</th><th>Квартиры</th><th>Всего</th><th>Выдано</th><th>%</th><th>Осталось</th></tr></thead><tbody>
<tr><td>Корпус 1</td><td>1–224</td><td>${per[1].t}</td><td>${per[1].i}</td><td>${pct(per[1].i, per[1].t)}%</td><td>${per[1].t - per[1].i}</td></tr>
<tr><td>Корпус 2</td><td>225–397</td><td>${per[2].t}</td><td>${per[2].i}</td><td>${pct(per[2].i, per[2].t)}%</td><td>${per[2].t - per[2].i}</td></tr>
<tr><td>Корпус 3</td><td>399–614</td><td>${per[3].t}</td><td>${per[3].i}</td><td>${pct(per[3].i, per[3].t)}%</td><td>${per[3].t - per[3].i}</td></tr>
<tr><td>Резерв</td><td>398</td><td>${per[0].t}</td><td>${per[0].i}</td><td>${pct(per[0].i, per[0].t)}%</td><td>${per[0].t - per[0].i}</td></tr>
</tbody></table>
<h2>Реестр выданных ключей (${issued.length})</h2>
<table class="tbl"><thead><tr><th>№</th><th>Корпус</th><th>Кв.</th><th>Дата</th><th>Акт</th><th>Получатель</th><th>Телефон</th></tr></thead><tbody>${rows}</tbody></table>
<div class="sign"><div>Начальник отдела продаж / выдачи: ________________ / ________________ /</div><div>Директор по строительству: ________________ / ________________ /</div></div>
</body></html>`);
  });

  app.get('/labels/:b', async (req, res) => {
    const d = getDb();
    const b = req.params.b;
    let apts = d.apartments;
    if (b !== 'all') apts = apts.filter((a) => a.building === Number(b));
    const items = [];
    for (const a of apts) {
      const qr = await QRCode.toDataURL(`OSTROV8:${a.number}`, { width: 132, margin: 0 });
      items.push(`<div class="label"><div class="t">ЖК «Остров 8»</div><div class="b">${htmlEscape(a.buildingLabel)}${a.floor ? ' · этаж ' + a.floor : ''}</div><div class="n">КВ. ${a.number}</div><img src="${qr}" alt="${a.number}"></div>`);
    }
    res.send(`<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>QR-этикетки — Остров 8</title><style>body{font-family:Arial,sans-serif;margin:0;padding:12px}.grid{display:flex;flex-wrap:wrap;gap:10px}.label{width:200px;height:200px;border:1px dashed #666;border-radius:6px;text-align:center;padding:10px 6px;box-sizing:border-box;page-break-inside:avoid}.t{font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#333}.b{font-size:11px;color:#444;margin-top:2px}.n{font-size:26px;font-weight:800;margin:2px 0 4px}.actions{margin:0 0 12px}.actions button{font:600 13px Arial;padding:9px 16px;background:#123c33;color:#fff;border:0;border-radius:8px;cursor:pointer}.actions a{margin-left:12px;font-size:13px}@media print{.actions{display:none}}@page{size:A4;margin:10mm}</style></head><body><div class="actions"><button onclick="window.print()">Печать этикеток (${items.length})</button><a href="/">← На сайт</a></div><div class="grid">${items.join('')}</div></body></html>`);
  });
}

module.exports = { registerExtra };
