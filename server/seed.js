'use strict';
/**
 * Детерминированный сид базы «Остров 8».
 * Корпус 1: квартиры 1–224
 * Корпус 2: квартиры 225–397
 * Корпус 3: квартиры 399–614
 * Квартира 398 — резерв (нумерация пропущена в задании разбивки).
 * Генерирует 614 карточек, выдачу ключей за последние ~8 месяцев,
 * дефекты, заметки, активность и 2 примера фотоотчётов.
 */
const fs = require('fs');
const path = require('path');

// mulberry32 — детерминированный ГПСЧ
function mulberry32(seed) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rnd = mulberry32(20260812);
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
const randInt = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const pad = (n, w) => String(n).padStart(w, '0');
const DAY = 24 * 3600 * 1000;

const FIO_LAST = ['Иванов','Петров','Сидоров','Кузнецова','Смирнова','Волков','Морозова','Новиков','Фёдоров','Козлова','Лебедева','Егоров','Павлова','Семёнов','Голубева','Виноградов','Богданова','Воробьёв','Фролов','Тарасова','Белова','Комарова','Орлова','Киселёв','Макарова','Андреев','Ковалёв','Ильина','Гусева','Зайцева'];
const FIO_M = ['Александр','Дмитрий','Максим','Сергей','Андрей','Алексей','Артём','Илья','Кирилл','Никита','Владимир','Денис','Роман','Евгений','Тимур'];
const FIO_F = ['Анна','Мария','Екатерина','Ольга','Дарья','Елена','Татьяна','Ирина','Наталья','Светлана','Юлия','Алина','Полина','Виктория'];
const FIO_PATR_M = ['Александрович','Дмитриевич','Сергеевич','Андреевич','Алексеевич','Игоревич','Владимирович','Евгеньевич','Павлович','Николаевич'];
const FIO_PATR_F = ['Александровна','Дмитриевна','Сергеевна','Андреевна','Алексеевна','Игоревна','Владимировна','Евгеньевна','Павловна','Николаевна'];
const DEFECT_POOL = [
  'Царапина на ламинате, комната', 'Царапина на ламинате, спальня', 'Не работает розетка на кухне',
  'Не держится розетка в спальне', 'Трещина на штукатурке у окна', 'Пятно краски на откосе',
  'Перекос межкомнатной двери', 'Скрипит петля на входной двери', 'Не включается подсветка в санузле',
  'Скол на плитке в ванной', 'Не отрегулировано окно (продувает)', 'Разрыв обоев при стыке',
  'Не работает вентиляция в санузле', 'Зазор плинтуса у стены', 'Пятно на потолке (проверить на протечку)',
];
const PHONE = () => `+7 (9${randInt(10, 99)}) ${randInt(100, 999)}-${randInt(10, 99)}-${randInt(10, 99)}`;
function fio() {
  const female = rnd() < 0.5;
  const last = pick(FIO_LAST) + (female ? 'а' : '');
  return `${last} ${pick(female ? FIO_F : FIO_M)} ${pick(female ? FIO_PATR_F : FIO_PATR_M)}`;
}

// Разбивка корпусов и секций по заданию: К2 → 225–397, К3 → 399–614
const BUILDINGS = [
  { b: 1, from: 1, to: 224, sections: 4, label: 'Корпус 1' },
  { b: 2, from: 225, to: 397, sections: 3, label: 'Корпус 2' },
  { b: 3, from: 399, to: 614, sections: 4, label: 'Корпус 3' },
];

const apartments = [];
for (const bd of BUILDINGS) {
  const total = bd.to - bd.from + 1;
  const perSec = Math.ceil(total / bd.sections);
  const aptsPerFloor = 4;
  for (let n = bd.from; n <= bd.to; n++) {
    const i = n - bd.from;
    const secIdx = Math.min(bd.sections - 1, Math.floor(i / perSec));
    const iInSec = i - secIdx * perSec;
    const floor = 1 + Math.floor(iInSec / aptsPerFloor);
    const area = Math.round((32 + rnd() * 64) * 10) / 10;
    const rooms = area < 45 ? 1 : area < 65 ? 2 : area < 85 ? 3 : 4;
    // Корпус 1 сдавался раньше → выше доля выданных ключей
    const issueP = bd.b === 1 ? 0.62 : bd.b === 2 ? 0.48 : 0.32;
    const r = rnd();
    let keys = null;
    if (r < issueP) {
      const daysAgo = Math.floor(Math.pow(rnd(), 1.25) * 235);
      const d = new Date(Date.now() - daysAgo * DAY);
      keys = { fio: fio(), phone: PHONE(), act: '', date: d.toISOString().slice(0, 10), by: pick(['Отдел выдачи ключей', 'Управляющая компания', 'Служба эксплуатации']) };
    }
    const effective = r < issueP ? 'keys' : r < issueP + (1 - issueP) * 0.42 ? 'ready' : r < issueP + (1 - issueP) * 0.75 ? 'defect' : 'work';
    let status = effective === 'keys' ? 'ready' : effective;
    // Дефекты
    const defects = [];
    const defectCount = status === 'defect' ? randInt(2, 5) : rnd() < 0.18 ? randInt(1, 2) : 0;
    for (let j = 0; j < defectCount; j++) {
      const done = rnd() < 0.3;
      const created = new Date(Date.now() - randInt(5, 220) * DAY);
      defects.push({ id: `d-${n}-${j}-${randInt(100, 999)}`, text: pick(DEFECT_POOL), done, createdAt: created.toISOString() });
    }
    if (defects.some((d) => !d.done) && status === 'ready') status = 'defect';
    apartments.push({
      number: n,
      building: bd.b,
      buildingLabel: bd.label,
      section: `Секция ${'АБВГ'[secIdx]}`,
      floor,
      area,
      rooms,
      status,
      keys,
      defects,
      photos: [],
      notes: [],
    });
  }
}
// Квартира 398 — резерв (номер не распределён между корпусами в задании)
apartments.push({
  number: 398, building: 0, buildingLabel: 'Резерв', section: '—', floor: 0,
  area: 0, rooms: 0, status: 'work', keys: null,
  defects: [], photos: [], notes: [{ id: 'n-398-1', text: 'Номер 398 не распределён между корпусами в задании разбивки. Уточнить назначение (нежилое / резерв).', createdAt: new Date().toISOString() }],
});
apartments.sort((a, b) => a.number - b.number);

// Номера актов — хронологически по дате выдачи
const issued = apartments.filter((a) => a.keys).sort((a, b) => a.keys.date.localeCompare(b.keys.date) || a.number - b.number);
issued.forEach((a, i) => { a.keys.act = `АК-${a.keys.date.slice(0, 4)}-${pad(i + 1, 4)}`; });

// Активность из реальных seeded-событий
const activity = [];
for (const a of issued) {
  activity.push({ id: `a-key-${a.number}`, ts: a.keys.date + 'T12:00:00.000Z', type: 'keys', apt: a.number, text: `Выданы ключи по акту ${a.keys.act} — ${a.keys.fio}` });
}
for (const a of apartments) {
  for (const d of a.defects) {
    if (!d.done) activity.push({ id: `a-def-${d.id}`, ts: d.createdAt, type: 'defect', apt: a.number, text: `Дефект: ${d.text}` });
  }
}
activity.sort((x, y) => y.ts.localeCompare(x.ts));
const trimmedActivity = activity.slice(0, 60);

const db = { version: 1, createdAt: new Date().toISOString(), apartments, activity: trimmedActivity, actSeq: issued.length };

// Пример фотоотчёты (сгенерированные тестовые фото дефектов)
const sampleDir = path.join(__dirname, 'sample-assets');
const uploadsRoot = path.join(__dirname, '..', 'uploads');
function attachSample(aptNumber, sampleFile, caption, defectText) {
  const apt = apartments.find((a) => a.number === aptNumber);
  if (!apt) return;
  const src = path.join(sampleDir, sampleFile);
  if (!fs.existsSync(src)) return;
  const destDir = path.join(uploadsRoot, `apt-${aptNumber}`);
  fs.mkdirSync(destDir, { recursive: true });
  const destName = `sample-${sampleFile}`;
  fs.copyFileSync(src, path.join(destDir, destName));
  apt.photos.push({ id: `p-sample-${aptNumber}`, file: `apt-${aptNumber}/${destName}`, caption, createdAt: new Date(Date.now() - 3 * DAY).toISOString(), sample: true });
  if (defectText && !apt.defects.some((d) => d.text === defectText)) {
    apt.defects.push({ id: `d-sample-${aptNumber}`, text: defectText, done: false, createdAt: new Date(Date.now() - 3 * DAY).toISOString() });
    if (apt.status === 'ready') apt.status = 'defect';
  }
  db.activity.unshift({ id: `a-photo-${aptNumber}`, ts: new Date(Date.now() - 3 * DAY).toISOString(), type: 'photo', apt: aptNumber, text: `Фото к дефекту: ${caption}` });
}
attachSample(128, 'defect1.jpg', 'Царапина на ламинате в спальне (пример фотоотчёта)', 'Царапина на ламинате, спальня');
attachSample(261, 'defect2.jpg', 'Перекошена розетка на кухне (пример фотоотчёта)', 'Не держится розетка на кухне');

module.exports = { buildDb: () => db };

if (require.main === module) {
  const DB_PATH = path.join(__dirname, '..', 'data', 'db.json');
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 1));
  const s = { issued: issued.length, defects: apartments.reduce((n, a) => n + a.defects.length, 0) };
  console.log(`[seed] Готово: 614 помещений, выдано ключей: ${s.issued}, дефектов: ${s.defects}`);
}
