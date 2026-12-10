import JSZip from 'jszip';
import { blobToDataUrl, dataUrlToBlob } from './imageTools.js';
import { computeFileSha256 } from './exifTools.js';
import {
  APARTMENT_DEFECTS,
  buildStructuredFileName,
  getDeviceId,
  loadSettings,
  resolveAccessState,
} from './utils.js';

export const BUILDINGS = [
  {
    id: 3,
    name: 'Корпус 2.2',
    shortName: 'Корпус 2.2',
    from: 398,
    to: 614,
    startFloor: 3,
    perFloor: 13,
  },
];

export const APARTMENT_STATUSES = [
  { id: 'not_started', label: 'Не начато' },
  { id: 'in_progress', label: 'В работе' },
  { id: 'issues', label: 'Есть замечания' },
  { id: 'done', label: 'Готово' },
];

export const SPECIAL_FLAGS = [
  { id: 'door_defect', label: 'Дефект двери' },
  { id: 'no_window', label: 'Отсутствие окна' },
  { id: 'foreign_storage', label: 'Чужой склад' },
  { id: 'no_key', label: 'Нет ключа' },
];

export const PHOTO_TAGS = [
  'Общий вид',
  'Черновые работы',
  'Электрика',
  'Сантехника',
  'Отделка',
  'Окна / Двери',
  'Счётчики / Узлы',
  'Дефект двери',
  'Отсутствие окна',
  'Чужой склад',
  'Нет ключа',
  'Замечание',
  'Устранено',
];

export const ROOM_OPTIONS = [
  'Общее',
  'Прихожая',
  'Кухня',
  'Комната 1',
  'Комната 2',
  'Санузел',
  'Балкон',
];

const DB_NAME = 'don_photo_reporting_v1';
const DB_VERSION = 3;
const STORE_APTS = 'apartments';
const STORE_PHOTOS = 'photos';
const STORE_TRASH = 'trash';
const STORE_QUEUE = 'offlineQueue';
const STORE_CHANGELOG = 'changelog';

function getCurrentActorContext() {
  const settings = loadSettings();
  const acc = resolveAccessState(settings);
  const role = acc.accessMode === 'contractor' ? 'contractor' : settings.userRole || 'admin';
  const actor = settings.inspectorName || (role === 'contractor' ? 'Подрядчик' : 'Владелец');
  return {
    actor,
    role,
    deviceId: getDeviceId(),
  };
}

function summarizeVal(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'boolean') return v ? 'Да' : 'Нет';
  if (Array.isArray(v)) return v.join(', ');
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

async function appendLocalChanges(entries) {
  if (!entries || entries.length === 0) return;
  try {
    const ctx = getCurrentActorContext();
    const db = await openDB();
    const tx = db.transaction([STORE_CHANGELOG], 'readwrite');
    const store = tx.objectStore(STORE_CHANGELOG);
    const now = new Date().toISOString();
    for (const e of entries) {
      store.put({
        id: `chg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        timestamp: now,
        actor: e.actor || ctx.actor,
        role: e.role || ctx.role,
        deviceId: e.deviceId || ctx.deviceId,
        ...e,
      });
    }
    await txDone(tx);
  } catch {
    // ignore changelog failure
  }
}

const objectUrlCache = new Map();

function getPhotoObjectUrl(photo) {
  if (!photo || !photo.blob) return null;
  if (objectUrlCache.has(photo.id)) {
    return objectUrlCache.get(photo.id);
  }
  const url = URL.createObjectURL(photo.blob);
  objectUrlCache.set(photo.id, url);
  return url;
}

function invalidatePhotoUrl(photoId) {
  if (objectUrlCache.has(photoId)) {
    URL.revokeObjectURL(objectUrlCache.get(photoId));
    objectUrlCache.delete(photoId);
  }
}

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_APTS)) {
        db.createObjectStore(STORE_APTS, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(STORE_PHOTOS)) {
        const ps = db.createObjectStore(STORE_PHOTOS, { keyPath: 'id' });
        ps.createIndex('aptKey', 'aptKey', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_TRASH)) {
        const ts = db.createObjectStore(STORE_TRASH, { keyPath: 'id' });
        ts.createIndex('aptKey', 'aptKey', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_QUEUE)) {
        db.createObjectStore(STORE_QUEUE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_CHANGELOG)) {
        const cs = db.createObjectStore(STORE_CHANGELOG, { keyPath: 'id' });
        cs.createIndex('timestamp', 'timestamp', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function reqToPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

function getBuilding(buildingId) {
  return BUILDINGS.find((b) => b.id === Number(buildingId)) || null;
}

function aptKey(buildingId, aptNum) {
  return `${Number(buildingId)}:${Number(aptNum)}`;
}

function defaultAptRecord(bId, aptNum) {
  return {
    key: aptKey(bId, aptNum),
    buildingId: Number(bId),
    apartmentNumber: Number(aptNum),
    status: 'not_started',
    colorTag: '',
    flags: [],
    defects: [],
    doorDefectDetails: [],
    windowDetails: [],
    windowSashes: '',
    storageInfo: { material: '', owner: '', deadline: '' },
    keyInfo: { holder: '', issuedAt: '', note: '' },
    sealed: false,
    sealedAt: '',
    meters: { coldWater: '', hotWater: '', electricity: '', heat: '' },
    note: '',
    inspector: '',
    inspectedAt: '',
    checklist: {},
    favorite: false,
    comments: [],
    signatures: { inspectorSig: '', receiverSig: '', signedAt: '' },
    updatedAt: null,
  };
}

function normalizeAptRecord(rec, bId, aptNum) {
  const def = defaultAptRecord(bId, aptNum);
  if (!rec) return def;
  return {
    ...def,
    ...rec,
    flags: Array.isArray(rec.flags) ? rec.flags : [],
    defects: Array.isArray(rec.defects) ? rec.defects : [],
    doorDefectDetails: Array.isArray(rec.doorDefectDetails) ? rec.doorDefectDetails : [],
    windowDetails: Array.isArray(rec.windowDetails) ? rec.windowDetails : [],
    storageInfo: { ...def.storageInfo, ...(rec.storageInfo || {}) },
    keyInfo: { ...def.keyInfo, ...(rec.keyInfo || {}) },
    meters: { ...def.meters, ...(rec.meters || {}) },
    signatures: { ...def.signatures, ...(rec.signatures || {}) },
    comments: Array.isArray(rec.comments) ? rec.comments : [],
    checklist: rec.checklist && typeof rec.checklist === 'object' ? rec.checklist : {},
  };
}

function folderLabel(buildingId, aptNum) {
  return `korpus-${Number(buildingId)}/kv-${String(Number(aptNum)).padStart(3, '0')}`;
}

function sortPhotos(list) {
  return list.sort((a, b) => {
    const oa = typeof a.order === 'number' ? a.order : Number.MAX_SAFE_INTEGER;
    const ob = typeof b.order === 'number' ? b.order : Number.MAX_SAFE_INTEGER;
    if (oa !== ob) return oa - ob;
    return a.createdAt < b.createdAt ? -1 : 1;
  });
}

function sanitizeFilenamePart(str) {
  if (!str) return '';
  return String(str)
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
    .replace(/\s+/g, '_')
    .slice(0, 60);
}

function getExt(photo) {
  const name = photo.originalName || '';
  const m = name.match(/\.[a-zA-Z0-9]+$/);
  if (m) return m[0].toLowerCase();
  if (photo.mimeType === 'image/png') return '.png';
  if (photo.mimeType === 'image/webp') return '.webp';
  if (photo.mimeType?.startsWith('video/')) return '.mp4';
  if (photo.mimeType?.startsWith('audio/')) return '.webm';
  return '.jpg';
}

function buildDownloadPhotoName(aptNumber, photo, index = null, buildingId = null) {
  const ext = getExt(photo);
  const useStructured = loadSettings().structuredFilenames;
  if (useStructured && buildingId) {
    return buildStructuredFileName({
      buildingId,
      aptNumber,
      index: index ?? 0,
      tag: photo.tag,
      caption: photo.caption,
      createdAt: photo.createdAt,
      ext,
    });
  }
  const prefix = index !== null ? `${String(index + 1).padStart(2, '0')}_` : '';
  const captionPart = sanitizeFilenamePart(photo.caption);
  if (captionPart) {
    return `${prefix}kv${aptNumber}_${captionPart}${ext}`;
  }
  const origBase = sanitizeFilenamePart((photo.originalName || '').replace(/\.[^.]+$/, ''));
  return `${prefix}kv${aptNumber}_${origBase || photo.id}${ext}`;
}

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function csvEscape(val) {
  const s = String(val ?? '');
  if (/[;"\n\r,]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function flagLabelsText(flags = []) {
  return flags
    .map((fid) => SPECIAL_FLAGS.find((sf) => sf.id === fid)?.label || fid)
    .join(', ');
}

function buildCaptionsTxt(building, meta) {
  const flagsStr = flagLabelsText(meta.flags || []);
  const lines = [
    `ФОТООТЧЁТ: ${building.name}, Квартира №${meta.apartmentNumber}`,
    `Статус: ${meta.status}`,
    flagsStr ? `Особые отметки: ${flagsStr}` : null,
    meta.sealed ? `Опечатана: Да (${meta.sealedAt || 'дата не указана'})` : null,
    meta.keyInfo?.holder ? `Ключ у: ${meta.keyInfo.holder} (${meta.keyInfo.issuedAt || ''})` : null,
    meta.storageInfo?.material
      ? `Чужой склад: ${meta.storageInfo.material} / ${meta.storageInfo.owner || ''}`
      : null,
    meta.inspector ? `Проверяющий: ${meta.inspector}` : null,
    meta.inspectedAt ? `Дата осмотра: ${meta.inspectedAt}` : null,
    meta.note ? `Примечание к квартире: ${meta.note}` : null,
    `Всего файлов: ${meta.photos.length}`,
    `Дата формирования: ${new Date().toLocaleString('ru-RU')}`,
    '='.repeat(60),
    '',
  ].filter((x) => x !== null);

  meta.photos.forEach((p, idx) => {
    const fileName = buildDownloadPhotoName(meta.apartmentNumber, p, idx, building.id);
    lines.push(`${idx + 1}. Файл: ${fileName}`);
    lines.push(`   Оригинал: ${p.originalName}`);
    lines.push(`   Зона: ${p.room || 'Общее'} · Категория: ${p.tag || 'Общий вид'}`);
    lines.push(`   Подпись: ${p.caption ? p.caption : '— без подписи —'}`);
    if (p.sha256) lines.push(`   SHA-256: ${p.sha256}`);
    if (p.exif?.dateTime) lines.push(`   EXIF дата: ${p.exif.dateTime}`);
    lines.push(`   Загружено: ${new Date(p.createdAt).toLocaleString('ru-RU')}`);
    lines.push('');
  });

  return lines.join('\n');
}

function buildOfflineHtml(building, meta) {
  const flags = (meta.flags || []).map(
    (fid) => SPECIAL_FLAGS.find((sf) => sf.id === fid)?.label || fid
  );
  const cards = meta.photos
    .filter((p) => (p.mediaType || 'image') === 'image')
    .map((p, idx) => {
      const fileName = buildDownloadPhotoName(meta.apartmentNumber, p, idx, building.id);
      return `
        <div class="card">
          <div class="img-wrap">
            <img src="./${escapeHtml(fileName)}" alt="${escapeHtml(p.caption || p.originalName)}" />
          </div>
          <div class="meta">
            <div class="tag">${escapeHtml(p.room || 'Общее')} · ${escapeHtml(p.tag || 'Общий вид')} · #${idx + 1}</div>
            <div class="caption">${p.caption ? escapeHtml(p.caption) : '<em>Без подписи</em>'}</div>
            <div class="date">${escapeHtml(new Date(p.createdAt).toLocaleString('ru-RU'))}${p.sha256 ? ` · SHA256: ${escapeHtml(p.sha256.slice(0, 12))}…` : ''}</div>
          </div>
        </div>
      `;
    })
    .join('\n');

  return `<!doctype html>
<html lang="ru">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(building.name)} — Квартира №${meta.apartmentNumber}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; margin: 24px; color: #0f172a; background: #fff; }
    h1 { margin: 0 0 6px; font-size: 22px; }
    .sub { color: #475569; margin-bottom: 12px; font-size: 14px; }
    .flags { margin-bottom: 14px; display: flex; flex-wrap: wrap; gap: 6px; }
    .flag { background: #fef2f2; color: #b91c1c; border: 1px solid #fecaca; border-radius: 999px; padding: 3px 10px; font-size: 12px; font-weight: 600; }
    .note { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px; margin-bottom: 20px; font-size: 14px; }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 16px; }
    .card { border: 1px solid #e2e8f0; border-radius: 10px; overflow: hidden; break-inside: avoid; }
    .img-wrap { background: #f1f5f9; aspect-ratio: 4/3; display: flex; align-items: center; justify-content: center; overflow: hidden; }
    .img-wrap img { width: 100%; height: 100%; object-fit: cover; }
    .meta { padding: 12px; }
    .tag { font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; color: #2563eb; font-weight: 600; margin-bottom: 4px; }
    .caption { font-size: 14px; font-weight: 500; margin-bottom: 6px; line-height: 1.4; }
    .date { font-size: 12px; color: #64748b; }
  </style>
</head>
<body>
  <h1>${escapeHtml(building.name)} — Квартира №${meta.apartmentNumber}</h1>
  <div class="sub">Фотографий: ${meta.photos.length}${meta.inspector ? ` · Проверяющий: ${escapeHtml(meta.inspector)}` : ''} · Сформировано: ${escapeHtml(new Date().toLocaleString('ru-RU'))}</div>
  ${flags.length ? `<div class="flags">${flags.map((l) => `<span class="flag">${escapeHtml(l)}</span>`).join('')}</div>` : ''}
  ${meta.note ? `<div class="note"><strong>Примечание:</strong> ${escapeHtml(meta.note)}</div>` : ''}
  <div class="grid">${cards}</div>
</body>
</html>`;
}

function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

async function loadAllRecords() {
  const db = await openDB();
  const tx = db.transaction([STORE_APTS, STORE_PHOTOS], 'readonly');
  const apts = await reqToPromise(tx.objectStore(STORE_APTS).getAll());
  const photos = await reqToPromise(tx.objectStore(STORE_PHOTOS).getAll());
  await txDone(tx);

  const aptMap = new Map();
  for (const a of apts) aptMap.set(a.key, a);

  const photosByApt = new Map();
  for (const p of photos) {
    if (!photosByApt.has(p.aptKey)) photosByApt.set(p.aptKey, []);
    photosByApt.get(p.aptKey).push(p);
  }
  for (const list of photosByApt.values()) {
    sortPhotos(list);
  }
  return { aptMap, photosByApt };
}

export async function localFetchOverview() {
  const { aptMap, photosByApt } = await loadAllRecords();
  const buildings = BUILDINGS.map((b) => {
    const statusCounts = { not_started: 0, in_progress: 0, issues: 0, done: 0 };
    const flagCounts = { door_defect: 0, no_window: 0, foreign_storage: 0, no_key: 0 };
    const colorCounts = { red: 0, orange: 0, green: 0 };
    let apartmentsWithPhotos = 0;
    let totalPhotos = 0;

    for (let apt = b.from; apt <= b.to; apt++) {
      const k = aptKey(b.id, apt);
      const rec = aptMap.get(k);
      const list = photosByApt.get(k) || [];
      if (list.length > 0) apartmentsWithPhotos++;
      totalPhotos += list.length;
      const st = rec?.status && statusCounts[rec.status] !== undefined ? rec.status : 'not_started';
      statusCounts[st]++;
      if (rec?.colorTag && colorCounts[rec.colorTag] !== undefined) colorCounts[rec.colorTag]++;
      for (const f of rec?.flags || []) {
        if (flagCounts[f] !== undefined) flagCounts[f]++;
      }
    }

    return {
      ...b,
      stats: {
        totalApartments: b.to - b.from + 1,
        apartmentsWithPhotos,
        totalPhotos,
        statusCounts,
        flagCounts,
        colorCounts,
      },
    };
  });

  return {
    buildings,
    statuses: APARTMENT_STATUSES,
    specialFlags: SPECIAL_FLAGS,
    tags: PHOTO_TAGS,
    rooms: ROOM_OPTIONS,
  };
}

export async function localFetchBuildingApartments(buildingId) {
  const b = getBuilding(buildingId);
  if (!b) throw new Error('Корпус не найден');

  const { aptMap, photosByApt } = await loadAllRecords();
  const apartments = [];
  const statusCounts = { not_started: 0, in_progress: 0, issues: 0, done: 0 };
  const flagCounts = { door_defect: 0, no_window: 0, foreign_storage: 0, no_key: 0 };
  const defectCounts = {};
  for (const d of APARTMENT_DEFECTS) defectCounts[d.id] = 0;
  const colorCounts = { red: 0, orange: 0, green: 0 };
  let apartmentsWithPhotos = 0;
  let totalPhotos = 0;

  for (let apt = b.from; apt <= b.to; apt++) {
    const k = aptKey(b.id, apt);
    const rec = normalizeAptRecord(aptMap.get(k), b.id, apt);
    const list = photosByApt.get(k) || [];
    const st = statusCounts[rec.status] !== undefined ? rec.status : 'not_started';
    statusCounts[st]++;
    const ct = colorCounts[rec.colorTag] !== undefined ? rec.colorTag : '';
    if (ct) colorCounts[ct]++;
    for (const f of rec.flags) {
      if (flagCounts[f] !== undefined) flagCounts[f]++;
    }
    for (const d of rec.defects || []) {
      if (defectCounts[d] !== undefined) defectCounts[d]++;
    }
    if (list.length > 0) apartmentsWithPhotos++;
    totalPhotos += list.length;
    const lastImg = [...list].reverse().find((p) => (p.mediaType || 'image') === 'image') || null;

    apartments.push({
      buildingId: b.id,
      apartmentNumber: apt,
      folderName: folderLabel(b.id, apt),
      status: st,
      colorTag: ct,
      flags: rec.flags,
      defects: rec.defects || [],
      doorDefectDetails: rec.doorDefectDetails,
      windowDetails: rec.windowDetails,
      storageInfo: rec.storageInfo,
      keyInfo: rec.keyInfo,
      sealed: Boolean(rec.sealed),
      note: rec.note,
      inspector: rec.inspector,
      inspectedAt: rec.inspectedAt,
      checklist: rec.checklist,
      favorite: Boolean(rec.favorite),
      photoCount: list.length,
      updatedAt: rec.updatedAt,
      coverPhotoUrl: lastImg ? getPhotoObjectUrl(lastImg) : null,
      captionedCount: list.filter((p) => p.caption && p.caption.trim().length > 0).length,
    });
  }

  return {
    building: b,
    stats: {
      totalApartments: b.to - b.from + 1,
      apartmentsWithPhotos,
      totalPhotos,
      statusCounts,
      flagCounts,
      defectCounts,
      colorCounts,
    },
    apartments,
  };
}

export async function localFetchApartmentDetail(buildingId, aptNum) {
  const b = getBuilding(buildingId);
  const num = Number(aptNum);
  if (!b || !Number.isInteger(num) || num < b.from || num > b.to) {
    throw new Error('Квартира не найдена в этом корпусе');
  }

  const db = await openDB();
  const tx = db.transaction([STORE_APTS, STORE_PHOTOS], 'readonly');
  const k = aptKey(b.id, num);
  const rec = await reqToPromise(tx.objectStore(STORE_APTS).get(k));
  const photos = await reqToPromise(tx.objectStore(STORE_PHOTOS).index('aptKey').getAll(k));
  await txDone(tx);

  sortPhotos(photos);
  const norm = normalizeAptRecord(rec, b.id, num);

  return {
    building: b,
    folderName: folderLabel(b.id, num),
    ...norm,
    photos: photos.map((p) => ({
      ...p,
      url: getPhotoObjectUrl(p),
    })),
  };
}

export async function localUpdateApartment(buildingId, aptNum, patch) {
  const b = getBuilding(buildingId);
  const num = Number(aptNum);
  const k = aptKey(b.id, num);
  const db = await openDB();
  const tx = db.transaction([STORE_APTS], 'readwrite');
  const store = tx.objectStore(STORE_APTS);
  const existing = normalizeAptRecord(await reqToPromise(store.get(k)), b.id, num);
  const prevSnapshot = JSON.parse(JSON.stringify(existing));

  if (typeof patch.status === 'string') existing.status = patch.status;
  if (typeof patch.colorTag === 'string') {
    existing.colorTag = ['red', 'orange', 'green'].includes(patch.colorTag) ? patch.colorTag : '';
  }
  if (typeof patch.note === 'string') existing.note = patch.note;
  if (typeof patch.inspector === 'string') existing.inspector = patch.inspector;
  if (typeof patch.inspectedAt === 'string') existing.inspectedAt = patch.inspectedAt;
  if (typeof patch.favorite === 'boolean') existing.favorite = patch.favorite;
  if (typeof patch.sealed === 'boolean') existing.sealed = patch.sealed;
  if (typeof patch.sealedAt === 'string') existing.sealedAt = patch.sealedAt;
  if (typeof patch.windowSashes === 'string') existing.windowSashes = patch.windowSashes;
  if (Array.isArray(patch.flags)) existing.flags = patch.flags;
  if (Array.isArray(patch.flags)) existing.flags = patch.flags;
  if (Array.isArray(patch.defects)) existing.defects = patch.defects;
  if (Array.isArray(patch.doorDefectDetails)) existing.doorDefectDetails = patch.doorDefectDetails;
  if (Array.isArray(patch.windowDetails)) existing.windowDetails = patch.windowDetails;
  if (patch.storageInfo && typeof patch.storageInfo === 'object') {
    existing.storageInfo = { ...existing.storageInfo, ...patch.storageInfo };
  }
  if (patch.keyInfo && typeof patch.keyInfo === 'object') {
    existing.keyInfo = { ...existing.keyInfo, ...patch.keyInfo };
  }
  if (patch.meters && typeof patch.meters === 'object') {
    existing.meters = { ...existing.meters, ...patch.meters };
  }
  if (patch.signatures && typeof patch.signatures === 'object') {
    existing.signatures = { ...existing.signatures, ...patch.signatures };
  }
  if (patch.checklist && typeof patch.checklist === 'object') {
    existing.checklist = { ...existing.checklist, ...patch.checklist };
  }
  existing.updatedAt = new Date().toISOString();
  store.put(existing);
  await txDone(tx);

  const trackedFields = [
    ['status', 'Статус'],
    ['colorTag', 'Выделение цветом'],
    ['flags', 'Флаги'],
    ['defects', 'Дефекты'],
    ['note', 'Заметка'],
    ['inspector', 'Инспектор'],
    ['sealed', 'Опечатано'],
    ['windowSashes', 'Створки'],
    ['doorDefectDetails', 'Дефекты двери'],
    ['windowDetails', 'Дефекты окон'],
    ['storageInfo', 'Склад'],
    ['keyInfo', 'Ключи'],
    ['meters', 'Счётчики'],
    ['checklist', 'Чек-лист'],
  ];
  const diffs = [];
  for (const [field, label] of trackedFields) {
    if (patch[field] === undefined) continue;
    const before = summarizeVal(prevSnapshot[field]);
    const after = summarizeVal(existing[field]);
    if (before !== after) {
      diffs.push({
        buildingId: b.id,
        apartmentNumber: num,
        action: 'update_meta',
        field: label,
        before,
        after,
      });
    }
  }
  await appendLocalChanges(diffs);

  return existing;
}

export async function localAddComment(buildingId, aptNum, { author, role, text }) {
  const b = getBuilding(buildingId);
  const num = Number(aptNum);
  const k = aptKey(b.id, num);
  const db = await openDB();
  const tx = db.transaction([STORE_APTS], 'readwrite');
  const store = tx.objectStore(STORE_APTS);
  const existing = normalizeAptRecord(await reqToPromise(store.get(k)), b.id, num);
  const comment = {
    id: `c_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    author: author || 'Пользователь',
    role: role || 'inspector',
    text: String(text || '').trim(),
    createdAt: new Date().toISOString(),
  };
  if (!comment.text) throw new Error('Пустой комментарий');
  existing.comments.push(comment);
  existing.updatedAt = comment.createdAt;
  store.put(existing);
  await txDone(tx);
  await appendLocalChanges([
    {
      buildingId: b.id,
      apartmentNumber: num,
      action: 'comment',
      field: 'Комментарий',
      before: '',
      after: comment.text,
      actor: comment.author,
      role: comment.role,
    },
  ]);
  return existing;
}

export async function localBatchUpdateApartments(buildingId, aptNumbers, patch) {
  const b = getBuilding(buildingId);
  const db = await openDB();
  const tx = db.transaction([STORE_APTS], 'readwrite');
  const store = tx.objectStore(STORE_APTS);
  const now = new Date().toISOString();
  const changes = [];

  for (const aptNum of aptNumbers) {
    const num = Number(aptNum);
    if (num < b.from || num > b.to) continue;
    const k = aptKey(b.id, num);
    const existing = normalizeAptRecord(await reqToPromise(store.get(k)), b.id, num);
    const prevStatus = existing.status;
    const prevColor = existing.colorTag || '';
    const prevFlags = [...existing.flags];
    if (typeof patch.status === 'string' && patch.status) existing.status = patch.status;
    if (typeof patch.colorTag === 'string' && patch.colorTag) {
      existing.colorTag =
        patch.colorTag === 'clear'
          ? ''
          : ['red', 'orange', 'green'].includes(patch.colorTag)
            ? patch.colorTag
            : existing.colorTag;
    }
    if (typeof patch.addFlag === 'string' && patch.addFlag) {
      if (!existing.flags.includes(patch.addFlag)) existing.flags.push(patch.addFlag);
    }
    if (typeof patch.removeFlag === 'string' && patch.removeFlag) {
      existing.flags = existing.flags.filter((f) => f !== patch.removeFlag);
    }
    if (typeof patch.addDefect === 'string' && patch.addDefect) {
      if (!Array.isArray(existing.defects)) existing.defects = [];
      if (!existing.defects.includes(patch.addDefect)) existing.defects.push(patch.addDefect);
    }
    if (typeof patch.removeDefect === 'string' && patch.removeDefect) {
      existing.defects = (existing.defects || []).filter((d) => d !== patch.removeDefect);
    }
    if (typeof patch.inspector === 'string' && patch.inspector) {
      existing.inspector = patch.inspector;
    }
    existing.updatedAt = now;
    store.put(existing);
    if (prevStatus !== existing.status) {
      changes.push({ buildingId: b.id, apartmentNumber: num, action: 'batch_update', field: 'Статус', before: prevStatus, after: existing.status });
    }
    if (prevColor !== (existing.colorTag || '')) {
      changes.push({ buildingId: b.id, apartmentNumber: num, action: 'batch_update', field: 'Выделение цветом', before: prevColor || 'нет', after: existing.colorTag || 'нет' });
    }
    if (prevFlags.join(',') !== existing.flags.join(',')) {
      changes.push({ buildingId: b.id, apartmentNumber: num, action: 'batch_update', field: 'Флаги', before: prevFlags.join(', '), after: existing.flags.join(', ') });
    }
  }
  await txDone(tx);
  await appendLocalChanges(changes);
  return { updatedCount: aptNumbers.length };
}

export async function localUploadPhotos(
  buildingId,
  aptNum,
  items,
  defaultTag,
  { room = 'Общее', role = 'normal', pairId = null } = {}
) {
  const b = getBuilding(buildingId);
  const num = Number(aptNum);
  const k = aptKey(b.id, num);
  const now = new Date().toISOString();

  const prepared = [];
  for (let idx = 0; idx < items.length; idx++) {
    const item = items[idx];
    const sha256 = item.sha256 || (await computeFileSha256(item.file));
    const mime = item.file.type || 'image/jpeg';
    const mediaType = mime.startsWith('video/')
      ? 'video'
      : mime.startsWith('audio/')
        ? 'audio'
        : 'image';
    prepared.push({ item, sha256, mime, mediaType });
  }

  const db = await openDB();
  const tx = db.transaction([STORE_APTS, STORE_PHOTOS], 'readwrite');
  const aptStore = tx.objectStore(STORE_APTS);
  const photoStore = tx.objectStore(STORE_PHOTOS);

  const existingApt = normalizeAptRecord(await reqToPromise(aptStore.get(k)), b.id, num);
  const currentPhotos = await reqToPromise(photoStore.index('aptKey').getAll(k));
  const baseOrder = currentPhotos.length;

  const added = [];
  prepared.forEach(({ item, sha256, mime, mediaType }, idx) => {
    const id = `p_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 8)}`;
    const photo = {
      id,
      aptKey: k,
      buildingId: b.id,
      apartmentNumber: num,
      originalName: item.file.name || `file_${idx + 1}.jpg`,
      caption: (item.caption || '').trim(),
      tag: defaultTag || 'Общий вид',
      room: item.room || room || 'Общее',
      role: item.role || role || 'normal',
      pairId: item.pairId || pairId || null,
      mediaType,
      sha256,
      exif: item.exif || null,
      qualityFlags: item.qualityFlags || [],
      order: baseOrder + idx,
      size: item.file.size,
      mimeType: mime,
      createdAt: new Date(Date.now() + idx).toISOString(),
      updatedAt: now,
      blob: item.file,
    };
    photoStore.put(photo);
    added.push(photo);
  });

  if (existingApt.status === 'not_started' && added.length > 0) {
    existingApt.status = 'in_progress';
  }
  existingApt.updatedAt = now;
  aptStore.put(existingApt);
  await txDone(tx);

  await appendLocalChanges(
    added.map((p) => ({
      buildingId: b.id,
      apartmentNumber: num,
      action: 'upload_photo',
      field: p.role === 'after' ? 'Фото «Стало»' : 'Фото',
      before: '',
      after: `${p.originalName}${p.caption ? ` (${p.caption})` : ''}`,
    }))
  );

  return { addedCount: added.length };
}

export async function localUpdatePhoto(buildingId, aptNum, photoId, patch) {
  const db = await openDB();
  const tx = db.transaction([STORE_PHOTOS], 'readwrite');
  const store = tx.objectStore(STORE_PHOTOS);
  const photo = await reqToPromise(store.get(photoId));
  if (!photo) throw new Error('Фото не найдено');
  const prevCaption = photo.caption;
  const prevTag = photo.tag;
  const prevRoom = photo.room;
  const prevRole = photo.role;
  if (typeof patch.caption === 'string') photo.caption = patch.caption;
  if (typeof patch.tag === 'string') photo.tag = patch.tag;
  if (typeof patch.room === 'string') photo.room = patch.room;
  if (typeof patch.role === 'string') photo.role = patch.role;
  if (patch.pairId !== undefined) photo.pairId = patch.pairId;
  photo.updatedAt = new Date().toISOString();
  store.put(photo);
  await txDone(tx);
  const diffs = [];
  if (prevCaption !== photo.caption) diffs.push({ buildingId: Number(buildingId), apartmentNumber: Number(aptNum), action: 'update_photo', field: 'Подпись фото', before: prevCaption, after: photo.caption });
  if (prevTag !== photo.tag) diffs.push({ buildingId: Number(buildingId), apartmentNumber: Number(aptNum), action: 'update_photo', field: 'Тег фото', before: prevTag, after: photo.tag });
  if (prevRoom !== photo.room) diffs.push({ buildingId: Number(buildingId), apartmentNumber: Number(aptNum), action: 'update_photo', field: 'Комната фото', before: prevRoom, after: photo.room });
  if (prevRole !== photo.role) diffs.push({ buildingId: Number(buildingId), apartmentNumber: Number(aptNum), action: 'update_photo', field: 'Тип фото', before: prevRole, after: photo.role });
  await appendLocalChanges(diffs);
  return { ...photo, url: getPhotoObjectUrl(photo) };
}

export async function localReplacePhotoFile(buildingId, aptNum, photoId, file) {
  const sha256 = await computeFileSha256(file);
  const db = await openDB();
  const tx = db.transaction([STORE_PHOTOS], 'readwrite');
  const store = tx.objectStore(STORE_PHOTOS);
  const photo = await reqToPromise(store.get(photoId));
  if (!photo) throw new Error('Фото не найдено');
  photo.blob = file;
  photo.size = file.size;
  photo.mimeType = file.type || 'image/jpeg';
  photo.sha256 = sha256;
  photo.updatedAt = new Date().toISOString();
  store.put(photo);
  await txDone(tx);
  invalidatePhotoUrl(photoId);
  await appendLocalChanges([
    {
      buildingId: Number(buildingId),
      apartmentNumber: Number(aptNum),
      action: 'annotate_photo',
      field: 'Файл фото',
      before: photo.originalName,
      after: `${photo.originalName} (разметка/обновление)`,
    },
  ]);
  return { ...photo, url: getPhotoObjectUrl(photo) };
}

export async function localCopyPhotoToApartments(buildingId, aptNum, photoId, targets) {
  const db = await openDB();
  const txRead = db.transaction([STORE_PHOTOS], 'readonly');
  const srcPhoto = await reqToPromise(txRead.objectStore(STORE_PHOTOS).get(photoId));
  await txDone(txRead);
  if (!srcPhoto) throw new Error('Фото не найдено');

  const b = getBuilding(buildingId);
  const now = new Date().toISOString();
  let copiedCount = 0;

  const tx = db.transaction([STORE_APTS, STORE_PHOTOS], 'readwrite');
  const aptStore = tx.objectStore(STORE_APTS);
  const photoStore = tx.objectStore(STORE_PHOTOS);

  for (const t of targets) {
    const tApt = Number(t);
    if (!b || tApt < b.from || tApt > b.to || tApt === Number(aptNum)) continue;
    const tk = aptKey(b.id, tApt);
    const dstApt = normalizeAptRecord(await reqToPromise(aptStore.get(tk)), b.id, tApt);
    const existingList = await reqToPromise(photoStore.index('aptKey').getAll(tk));
    const newPhoto = {
      ...srcPhoto,
      id: `p_${Date.now()}_${tApt}_${Math.random().toString(36).slice(2, 6)}`,
      aptKey: tk,
      apartmentNumber: tApt,
      order: existingList.length,
      createdAt: now,
      updatedAt: now,
    };
    photoStore.put(newPhoto);
    if (dstApt.status === 'not_started') dstApt.status = 'in_progress';
    dstApt.updatedAt = now;
    aptStore.put(dstApt);
    copiedCount++;
  }
  await txDone(tx);
  return { copiedCount };
}

export async function localCopyApartmentTemplate(buildingId, fromApt, toApts) {
  const b = getBuilding(buildingId);
  const db = await openDB();
  const tx = db.transaction([STORE_APTS], 'readwrite');
  const store = tx.objectStore(STORE_APTS);
  const src = normalizeAptRecord(await reqToPromise(store.get(aptKey(b.id, fromApt))), b.id, fromApt);
  const now = new Date().toISOString();
  let copiedCount = 0;

  for (const t of toApts) {
    const tApt = Number(t);
    if (!b || tApt < b.from || tApt > b.to || tApt === Number(fromApt)) continue;
    const dst = normalizeAptRecord(await reqToPromise(store.get(aptKey(b.id, tApt))), b.id, tApt);
    dst.status = src.status;
    dst.flags = [...src.flags];
    dst.doorDefectDetails = [...src.doorDefectDetails];
    dst.windowDetails = [...src.windowDetails];
    dst.windowSashes = src.windowSashes;
    dst.note = src.note;
    dst.checklist = { ...src.checklist };
    dst.updatedAt = now;
    store.put(dst);
    copiedCount++;
  }
  await txDone(tx);
  return { copiedCount };
}

export async function localReorderPhotos(buildingId, aptNum, orderedIds) {
  const db = await openDB();
  const tx = db.transaction([STORE_PHOTOS], 'readwrite');
  const store = tx.objectStore(STORE_PHOTOS);
  for (let i = 0; i < orderedIds.length; i++) {
    const photo = await reqToPromise(store.get(orderedIds[i]));
    if (photo) {
      photo.order = i;
      store.put(photo);
    }
  }
  await txDone(tx);
}

export async function localBatchUpdateCaptions(buildingId, aptNum, updates) {
  const db = await openDB();
  const tx = db.transaction([STORE_PHOTOS], 'readwrite');
  const store = tx.objectStore(STORE_PHOTOS);
  const now = new Date().toISOString();
  for (const item of updates) {
    const photo = await reqToPromise(store.get(item.id));
    if (photo) {
      if (typeof item.caption === 'string') photo.caption = item.caption;
      if (typeof item.tag === 'string') photo.tag = item.tag;
      if (typeof item.room === 'string') photo.room = item.room;
      photo.updatedAt = now;
      store.put(photo);
    }
  }
  await txDone(tx);
}

export async function localDeletePhoto(buildingId, aptNum, photoId, softDelete = false) {
  const db = await openDB();
  const tx = db.transaction([STORE_PHOTOS, STORE_TRASH], 'readwrite');
  const photoStore = tx.objectStore(STORE_PHOTOS);
  const trashStore = tx.objectStore(STORE_TRASH);
  const existing = await reqToPromise(photoStore.get(photoId));
  if (existing && softDelete) {
    trashStore.put({
      ...existing,
      deletedAt: new Date().toISOString(),
    });
  }
  photoStore.delete(photoId);
  await txDone(tx);
  invalidatePhotoUrl(photoId);
  if (existing) {
    await appendLocalChanges([
      {
        buildingId: Number(buildingId),
        apartmentNumber: Number(aptNum),
        action: 'delete_photo',
        field: softDelete ? 'Корзина' : 'Удаление фото',
        before: existing.originalName,
        after: softDelete ? 'Перемещено в корзину' : 'Удалено',
      },
    ]);
  }
}

export async function localListTrash() {
  const db = await openDB();
  const tx = db.transaction([STORE_TRASH], 'readonly');
  const items = await reqToPromise(tx.objectStore(STORE_TRASH).getAll());
  await txDone(tx);
  return items.map((t) => ({
    ...t,
    buildingName: getBuilding(t.buildingId)?.name || `Корпус ${t.buildingId}`,
    url: getPhotoObjectUrl(t),
  }));
}

export async function localRestoreTrashedPhoto(photoId) {
  const db = await openDB();
  const tx = db.transaction([STORE_PHOTOS, STORE_TRASH], 'readwrite');
  const trashStore = tx.objectStore(STORE_TRASH);
  const photoStore = tx.objectStore(STORE_PHOTOS);
  const item = await reqToPromise(trashStore.get(photoId));
  if (!item) throw new Error('Файл не найден в корзине');
  const restored = { ...item };
  delete restored.deletedAt;
  photoStore.put(restored);
  trashStore.delete(photoId);
  await txDone(tx);
  await appendLocalChanges([
    {
      buildingId: restored.buildingId,
      apartmentNumber: restored.apartmentNumber,
      action: 'restore_photo',
      field: 'Восстановление фото',
      before: 'Корзина',
      after: restored.originalName,
    },
  ]);
}

export async function localPurgeTrashedPhoto(photoId) {
  const db = await openDB();
  const tx = db.transaction([STORE_TRASH], 'readwrite');
  tx.objectStore(STORE_TRASH).delete(photoId);
  await txDone(tx);
  invalidatePhotoUrl(photoId);
}

export async function localSearchAll(query, dateRange = 'all') {
  const q = String(query || '').trim().toLowerCase();
  const now = Date.now();
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const startOfYesterday = startOfToday.getTime() - 86400000;
  const sevenDaysAgo = now - 7 * 86400000;

  const matchesDate = (iso) => {
    if (!dateRange || dateRange === 'all') return true;
    if (!iso) return false;
    const t = new Date(iso).getTime();
    if (dateRange === 'today') return t >= startOfToday.getTime();
    if (dateRange === 'yesterday') return t >= startOfYesterday && t < startOfToday.getTime();
    if (dateRange === 'week') return t >= sevenDaysAgo;
    return true;
  };

  if (!q && (!dateRange || dateRange === 'all')) return { apartments: [], photos: [] };

  const { aptMap, photosByApt } = await loadAllRecords();
  const matchedApartments = [];
  const matchedPhotos = [];

  for (const b of BUILDINGS) {
    for (let apt = b.from; apt <= b.to; apt++) {
      const k = aptKey(b.id, apt);
      const rec = normalizeAptRecord(aptMap.get(k), b.id, apt);
      const list = photosByApt.get(k) || [];
      const flagLabels = rec.flags.map(
        (fid) => SPECIAL_FLAGS.find((sf) => sf.id === fid)?.label || fid
      );
      const aptText = [
        String(apt),
        rec.note,
        rec.inspector,
        rec.keyInfo?.holder,
        rec.storageInfo?.owner,
        rec.storageInfo?.material,
        ...rec.doorDefectDetails,
        ...rec.windowDetails,
        ...flagLabels,
      ]
        .join(' ')
        .toLowerCase();

      if ((!q || aptText.includes(q)) && matchesDate(rec.updatedAt)) {
        if (q || rec.updatedAt) {
          matchedApartments.push({
            buildingId: b.id,
            buildingName: b.name,
            apartmentNumber: apt,
            status: rec.status,
            flags: rec.flags,
            note: rec.note,
            photoCount: list.length,
          });
        }
      }

      for (const p of list) {
        const pText = [p.caption, p.tag, p.room, p.originalName].join(' ').toLowerCase();
        if ((!q || pText.includes(q)) && matchesDate(p.createdAt)) {
          matchedPhotos.push({
            ...p,
            buildingId: b.id,
            buildingName: b.name,
            apartmentNumber: apt,
            url: getPhotoObjectUrl(p),
          });
        }
      }
    }
  }

  return {
    apartments: matchedApartments.slice(0, 120),
    photos: matchedPhotos.slice(0, 200),
  };
}

export async function localGetIssuesFeed() {
  const defectTags = new Set([
    'Замечание',
    'Дефект двери',
    'Отсутствие окна',
    'Чужой склад',
    'Нет ключа',
  ]);
  const { aptMap, photosByApt } = await loadAllRecords();
  const flaggedApartments = [];
  const defectPhotos = [];

  for (const b of BUILDINGS) {
    for (let apt = b.from; apt <= b.to; apt++) {
      const k = aptKey(b.id, apt);
      const rec = normalizeAptRecord(aptMap.get(k), b.id, apt);
      const list = photosByApt.get(k) || [];
      if (rec.flags.length > 0 || rec.status === 'issues') {
        flaggedApartments.push({
          buildingId: b.id,
          buildingName: b.name,
          apartmentNumber: apt,
          status: rec.status,
          flags: rec.flags,
          doorDefectDetails: rec.doorDefectDetails,
          windowDetails: rec.windowDetails,
          storageInfo: rec.storageInfo,
          keyInfo: rec.keyInfo,
          sealed: Boolean(rec.sealed),
          note: rec.note,
          inspector: rec.inspector,
          inspectedAt: rec.inspectedAt,
          photoCount: list.length,
        });
      }
      for (const p of list) {
        if (defectTags.has(p.tag)) {
          defectPhotos.push({
            ...p,
            buildingId: b.id,
            buildingName: b.name,
            apartmentNumber: apt,
            url: getPhotoObjectUrl(p),
          });
        }
      }
    }
  }

  return { flaggedApartments, defectPhotos };
}

export async function localGetAnalyticsData(perFloor = 8) {
  const { aptMap, photosByApt } = await loadAllRecords();
  const buildingsStats = [];
  const topDefectsMap = new Map();
  const inspectorMap = new Map();
  const floorHeatmap = {};
  const dailyActivity = {};

  for (const b of BUILDINGS) {
    const statusCounts = { not_started: 0, in_progress: 0, issues: 0, done: 0 };
    const flagCounts = { door_defect: 0, no_window: 0, foreign_storage: 0, no_key: 0 };
    let totalPhotos = 0;
    let sealedCount = 0;

    for (let apt = b.from; apt <= b.to; apt++) {
      const k = aptKey(b.id, apt);
      const meta = normalizeAptRecord(aptMap.get(k), b.id, apt);
      const list = photosByApt.get(k) || [];

      statusCounts[meta.status] = (statusCounts[meta.status] || 0) + 1;
      if (meta.sealed) sealedCount++;
      for (const f of meta.flags) {
        if (flagCounts[f] !== undefined) flagCounts[f]++;
        const label = SPECIAL_FLAGS.find((sf) => sf.id === f)?.label || f;
        topDefectsMap.set(label, (topDefectsMap.get(label) || 0) + 1);
      }
      for (const dd of meta.doorDefectDetails) {
        topDefectsMap.set(`Дверь: ${dd}`, (topDefectsMap.get(`Дверь: ${dd}`) || 0) + 1);
      }
      for (const wd of meta.windowDetails) {
        topDefectsMap.set(`Окно: ${wd}`, (topDefectsMap.get(`Окно: ${wd}`) || 0) + 1);
      }

      const startFloor = Number(b.startFloor) || (b.from === 398 ? 3 : 1);
      const pf = Number(b.perFloor) || Math.max(1, perFloor);
      const relIdx = apt - b.from;
      const floor = startFloor + Math.floor(relIdx / pf);
      const fKey = `${b.id}:${floor}`;
      if (!floorHeatmap[fKey]) {
        floorHeatmap[fKey] = {
          buildingId: b.id,
          buildingName: b.name,
          floor,
          total: 0,
          issues: 0,
          flagged: 0,
          done: 0,
        };
      }
      floorHeatmap[fKey].total++;
      if (meta.status === 'issues') floorHeatmap[fKey].issues++;
      if (meta.flags.length > 0) floorHeatmap[fKey].flagged++;
      if (meta.status === 'done') floorHeatmap[fKey].done++;

      if (meta.inspector) {
        const cur = inspectorMap.get(meta.inspector) || {
          name: meta.inspector,
          apartments: 0,
          photos: 0,
          issues: 0,
          done: 0,
        };
        cur.apartments++;
        cur.photos += list.length;
        if (meta.status === 'issues' || meta.flags.length > 0) cur.issues++;
        if (meta.status === 'done') cur.done++;
        inspectorMap.set(meta.inspector, cur);
      }

      totalPhotos += list.length;
      for (const p of list) {
        const day = (p.createdAt || '').slice(0, 10);
        if (day) dailyActivity[day] = (dailyActivity[day] || 0) + 1;
        if (p.tag && !['Общий вид', 'Устранено'].includes(p.tag)) {
          topDefectsMap.set(p.tag, (topDefectsMap.get(p.tag) || 0) + 1);
        }
      }
    }

    buildingsStats.push({
      buildingId: b.id,
      buildingName: b.name,
      totalApartments: b.to - b.from + 1,
      totalPhotos,
      sealedCount,
      statusCounts,
      flagCounts,
    });
  }

  return {
    buildingsStats,
    topDefects: Array.from(topDefectsMap.entries())
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10),
    inspectors: Array.from(inspectorMap.values()).sort((a, b) => b.apartments - a.apartments),
    heatmap: Object.values(floorHeatmap),
    dailySeries: Object.entries(dailyActivity)
      .map(([date, count]) => ({ date, count }))
      .sort((a, b) => (a.date < b.date ? -1 : 1))
      .slice(-14),
  };
}

export async function localGetFlatExportFeed() {
  const { aptMap, photosByApt } = await loadAllRecords();
  const rows = [];
  for (const b of BUILDINGS) {
    for (let apt = b.from; apt <= b.to; apt++) {
      const k = aptKey(b.id, apt);
      const meta = normalizeAptRecord(aptMap.get(k), b.id, apt);
      const list = photosByApt.get(k) || [];
      rows.push({
        buildingId: b.id,
        buildingName: b.name,
        apartmentNumber: apt,
        status: meta.status,
        flags: meta.flags.map((f) => SPECIAL_FLAGS.find((sf) => sf.id === f)?.label || f),
        defects: (meta.defects || []).map((d) => APARTMENT_DEFECTS.find((ad) => ad.id === d)?.label || d),
        doorDefectDetails: meta.doorDefectDetails,
        windowDetails: meta.windowDetails,
        storageMaterial: meta.storageInfo?.material || '',
        storageOwner: meta.storageInfo?.owner || '',
        storageDeadline: meta.storageInfo?.deadline || '',
        keyHolder: meta.keyInfo?.holder || '',
        sealed: Boolean(meta.sealed),
        inspector: meta.inspector || '',
        inspectedAt: meta.inspectedAt || '',
        photoCount: list.length,
        note: meta.note || '',
        updatedAt: meta.updatedAt || '',
      });
    }
  }
  return rows;
}

export async function localFetchBuildingReportData(buildingId, opts = {}) {
  const { onlyWithPhotos = true, apartments: aptFilterArr = null, status = null, flag = null } =
    typeof opts === 'boolean' ? { onlyWithPhotos: opts } : opts;
  const aptFilter = Array.isArray(aptFilterArr) ? new Set(aptFilterArr.map(Number)) : null;

  const b = getBuilding(buildingId);
  const { aptMap, photosByApt } = await loadAllRecords();
  const apartments = [];

  for (let apt = b.from; apt <= b.to; apt++) {
    if (aptFilter && !aptFilter.has(apt)) continue;
    const k = aptKey(b.id, apt);
    const rec = normalizeAptRecord(aptMap.get(k), b.id, apt);
    const list = photosByApt.get(k) || [];
    if (status && rec.status !== status) continue;
    if (flag && !rec.flags.includes(flag)) continue;
    if (onlyWithPhotos && list.length === 0 && !rec.note && rec.flags.length === 0) continue;
    apartments.push({
      ...rec,
      buildingName: b.name,
      photos: list.map((p) => ({ ...p, url: getPhotoObjectUrl(p) })),
    });
  }
  return { building: b, apartments };
}

export async function localDownloadSinglePhoto(buildingId, aptNum, photoId, returnBlob = false) {
  const db = await openDB();
  const tx = db.transaction([STORE_PHOTOS], 'readonly');
  const k = aptKey(buildingId, aptNum);
  const list = await reqToPromise(tx.objectStore(STORE_PHOTOS).index('aptKey').getAll(k));
  await txDone(tx);
  sortPhotos(list);
  const idx = list.findIndex((p) => p.id === photoId);
  if (idx === -1) throw new Error('Фото не найдено');
  const photo = list[idx];
  const filename = buildDownloadPhotoName(aptNum, photo, idx, buildingId);
  if (returnBlob) return { blob: photo.blob, filename };
  triggerBlobDownload(photo.blob, filename);
}

export async function localBuildApartmentZipBlob(buildingId, aptNum) {
  const detail = await localFetchApartmentDetail(buildingId, aptNum);
  const zip = new JSZip();
  const folder = `Корпус ${detail.building.id} - Квартира ${detail.apartmentNumber}`;
  const used = new Set();

  detail.photos.forEach((p, idx) => {
    let outName = buildDownloadPhotoName(aptNum, p, idx, detail.building.id);
    while (used.has(outName)) {
      const ext = getExt(p);
      outName = `${outName.slice(0, -ext.length)}_${idx}${ext}`;
    }
    used.add(outName);
    zip.file(`${folder}/${outName}`, p.blob);
  });

  zip.file(`${folder}/подписи.txt`, buildCaptionsTxt(detail.building, detail));
  zip.file(`${folder}/отчёт.html`, buildOfflineHtml(detail.building, detail));

  const blob = await zip.generateAsync({ type: 'blob' });
  const filename = `Корпус_${detail.building.id}_Кв_${detail.apartmentNumber}.zip`;
  return { blob, filename };
}

export async function localDownloadApartmentZip(buildingId, aptNum) {
  const { blob, filename } = await localBuildApartmentZipBlob(buildingId, aptNum);
  triggerBlobDownload(blob, filename);
}

export async function localBuildBuildingZipBlob(buildingId, opts = {}) {
  const { onlyWithPhotos = true, apartments: aptFilterArr = null, status = null, flag = null } =
    typeof opts === 'boolean' ? { onlyWithPhotos: opts } : opts;
  const aptFilter = Array.isArray(aptFilterArr) ? new Set(aptFilterArr.map(Number)) : null;

  const b = getBuilding(buildingId);
  const { aptMap, photosByApt } = await loadAllRecords();
  const zip = new JSZip();
  const csvRows = [
    [
      'Корпус',
      'Квартира',
      'Статус',
      'Особые отметки',
      'Опечатана',
      'Проверяющий',
      'Файл',
      'Зона',
      'Категория',
      'Подпись',
      'SHA-256',
      'Дата загрузки',
    ].join(';'),
  ];

  for (let apt = b.from; apt <= b.to; apt++) {
    if (aptFilter && !aptFilter.has(apt)) continue;
    const k = aptKey(b.id, apt);
    const rec = normalizeAptRecord(aptMap.get(k), b.id, apt);
    const list = photosByApt.get(k) || [];
    if (status && rec.status !== status) continue;
    if (flag && !rec.flags.includes(flag)) continue;
    if (onlyWithPhotos && list.length === 0 && !aptFilter && !flag && !status) continue;

    const meta = { ...rec, photos: list };
    const aptFolder = `Корпус ${b.id}/Квартира ${String(apt).padStart(3, '0')}`;
    const used = new Set();

    list.forEach((p, idx) => {
      let outName = buildDownloadPhotoName(apt, p, idx, b.id);
      while (used.has(outName)) {
        const ext = getExt(p);
        outName = `${outName.slice(0, -ext.length)}_${idx}${ext}`;
      }
      used.add(outName);
      zip.file(`${aptFolder}/${outName}`, p.blob);

      csvRows.push(
        [
          b.name,
          apt,
          meta.status,
          flagLabelsText(rec.flags),
          rec.sealed ? 'Да' : 'Нет',
          meta.inspector,
          outName,
          p.room || 'Общее',
          p.tag || '',
          p.caption || '',
          p.sha256 || '',
          new Date(p.createdAt).toLocaleString('ru-RU'),
        ]
          .map(csvEscape)
          .join(';')
      );
    });

    zip.file(`${aptFolder}/подписи.txt`, buildCaptionsTxt(b, meta));
    if (list.length > 0) {
      zip.file(`${aptFolder}/отчёт.html`, buildOfflineHtml(b, meta));
    }
  }

  zip.file(`Корпус ${b.id}/опись_подписей.csv`, '\uFEFF' + csvRows.join('\r\n'));
  const blob = await zip.generateAsync({ type: 'blob' });
  return { blob, filename: `Корпус_${b.id}_отчёт.zip` };
}

export async function localDownloadBuildingZip(buildingId, opts = {}) {
  const { blob, filename } = await localBuildBuildingZipBlob(buildingId, opts);
  triggerBlobDownload(blob, filename);
}

export async function localBuildAllZipBlob(onlyWithPhotos = true) {
  const { aptMap, photosByApt } = await loadAllRecords();
  const zip = new JSZip();
  const csvRows = [
    [
      'Корпус',
      'Квартира',
      'Статус',
      'Особые отметки',
      'Опечатана',
      'Проверяющий',
      'Файл',
      'Зона',
      'Категория',
      'Подпись',
      'SHA-256',
      'Дата загрузки',
    ].join(';'),
  ];

  for (const b of BUILDINGS) {
    for (let apt = b.from; apt <= b.to; apt++) {
      const k = aptKey(b.id, apt);
      const rec = normalizeAptRecord(aptMap.get(k), b.id, apt);
      const list = photosByApt.get(k) || [];
      if (onlyWithPhotos && list.length === 0 && rec.flags.length === 0) continue;

      const meta = { ...rec, photos: list };
      const aptFolder = `Корпус ${b.id}/Квартира ${String(apt).padStart(3, '0')}`;
      const used = new Set();

      list.forEach((p, idx) => {
        let outName = buildDownloadPhotoName(apt, p, idx, b.id);
        while (used.has(outName)) {
          const ext = getExt(p);
          outName = `${outName.slice(0, -ext.length)}_${idx}${ext}`;
        }
        used.add(outName);
        zip.file(`${aptFolder}/${outName}`, p.blob);

        csvRows.push(
          [
            b.name,
            apt,
            meta.status,
            flagLabelsText(rec.flags),
            rec.sealed ? 'Да' : 'Нет',
            meta.inspector,
            outName,
            p.room || 'Общее',
            p.tag || '',
            p.caption || '',
            p.sha256 || '',
            new Date(p.createdAt).toLocaleString('ru-RU'),
          ]
            .map(csvEscape)
            .join(';')
        );
      });

      zip.file(`${aptFolder}/подписи.txt`, buildCaptionsTxt(b, meta));
      if (list.length > 0) {
        zip.file(`${aptFolder}/отчёт.html`, buildOfflineHtml(b, meta));
      }
    }
  }

  zip.file('опись_подписей.csv', '\uFEFF' + csvRows.join('\r\n'));
  const blob = await zip.generateAsync({ type: 'blob' });
  return { blob, filename: 'Все_корпуса_фотоотчёт.zip' };
}

export async function localDownloadAllZip(onlyWithPhotos = true) {
  const { blob, filename } = await localBuildAllZipBlob(onlyWithPhotos);
  triggerBlobDownload(blob, filename);
}

export async function localExportBackupPayload() {
  const db = await openDB();
  const tx = db.transaction([STORE_APTS, STORE_PHOTOS], 'readonly');
  const apartments = await reqToPromise(tx.objectStore(STORE_APTS).getAll());
  const photos = await reqToPromise(tx.objectStore(STORE_PHOTOS).getAll());
  await txDone(tx);

  const serializedPhotos = [];
  for (const p of photos) {
    const dataUrl = p.blob ? await blobToDataUrl(p.blob) : null;
    const { blob, ...rest } = p;
    serializedPhotos.push({ ...rest, dataUrl });
  }

  return {
    version: 3,
    exportedAt: new Date().toISOString(),
    apartments,
    photos: serializedPhotos,
  };
}

export async function localExportBackupJson() {
  const payload = await localExportBackupPayload();
  const jsonBlob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
  triggerBlobDownload(jsonBlob, `don_backup_${new Date().toISOString().slice(0, 10)}.json`);
}

export async function localImportBackupJson(file) {
  const text = await file.text();
  const payload = JSON.parse(text);
  if (!payload || !Array.isArray(payload.apartments) || !Array.isArray(payload.photos)) {
    throw new Error('Неверный формат файла резервной копии');
  }

  const preparedPhotos = [];
  for (const p of payload.photos) {
    const { dataUrl, ...rest } = p;
    const blob = dataUrl ? await dataUrlToBlob(dataUrl) : null;
    if (blob) preparedPhotos.push({ ...rest, blob });
  }

  const db = await openDB();
  const tx = db.transaction([STORE_APTS, STORE_PHOTOS], 'readwrite');
  const aptStore = tx.objectStore(STORE_APTS);
  const photoStore = tx.objectStore(STORE_PHOTOS);
  for (const a of payload.apartments) aptStore.put(a);
  for (const p of preparedPhotos) photoStore.put(p);
  await txDone(tx);
  return { apartmentsCount: payload.apartments.length, photosCount: preparedPhotos.length };
}

export async function localMergeBackupJson(file) {
  const text = await file.text();
  const payload = JSON.parse(text);
  if (!payload || !Array.isArray(payload.apartments) || !Array.isArray(payload.photos)) {
    throw new Error('Неверный формат файла резервной копии');
  }

  const preparedPhotos = [];
  for (const p of payload.photos) {
    const { dataUrl, ...rest } = p;
    const blob = dataUrl ? await dataUrlToBlob(dataUrl) : null;
    if (blob) preparedPhotos.push({ ...rest, blob });
  }

  const db = await openDB();
  const tx = db.transaction([STORE_APTS, STORE_PHOTOS], 'readwrite');
  const aptStore = tx.objectStore(STORE_APTS);
  const photoStore = tx.objectStore(STORE_PHOTOS);
  const existingApts = new Map((await reqToPromise(aptStore.getAll())).map((a) => [a.key, a]));
  const existingPhotos = await reqToPromise(photoStore.getAll());
  const existingPhotoIds = new Set(existingPhotos.map((p) => p.id));
  const existingPhotoHashes = new Set(
    existingPhotos.filter((p) => p.sha256).map((p) => `${p.aptKey}:${p.sha256}`)
  );

  let mergedApts = 0;
  for (const incoming of payload.apartments) {
    const cur = existingApts.get(incoming.key);
    if (!cur) {
      aptStore.put(incoming);
      mergedApts++;
      continue;
    }
    const mergedFlags = Array.from(new Set([...(cur.flags || []), ...(incoming.flags || [])]));
    const mergedDoor = Array.from(
      new Set([...(cur.doorDefectDetails || []), ...(incoming.doorDefectDetails || [])])
    );
    const mergedWin = Array.from(
      new Set([...(cur.windowDetails || []), ...(incoming.windowDetails || [])])
    );
    const mergedChecklist = { ...(cur.checklist || {}), ...(incoming.checklist || {}) };
    const mergedNote =
      cur.note && incoming.note && cur.note !== incoming.note
        ? `${cur.note} | ${incoming.note}`
        : cur.note || incoming.note || '';
    const commentsMap = new Map();
    for (const c of [...(cur.comments || []), ...(incoming.comments || [])]) {
      commentsMap.set(c.id, c);
    }
    const incomingNewer =
      incoming.updatedAt && (!cur.updatedAt || incoming.updatedAt > cur.updatedAt);

    aptStore.put({
      ...(incomingNewer ? cur : incoming),
      ...(incomingNewer ? incoming : cur),
      flags: mergedFlags,
      doorDefectDetails: mergedDoor,
      windowDetails: mergedWin,
      checklist: mergedChecklist,
      note: mergedNote,
      comments: Array.from(commentsMap.values()),
      sealed: Boolean(cur.sealed || incoming.sealed),
      favorite: Boolean(cur.favorite || incoming.favorite),
    });
    mergedApts++;
  }

  let addedPhotos = 0;
  for (const p of preparedPhotos) {
    const hashKey = p.sha256 ? `${p.aptKey}:${p.sha256}` : null;
    if (existingPhotoIds.has(p.id) || (hashKey && existingPhotoHashes.has(hashKey))) {
      continue;
    }
    photoStore.put(p);
    addedPhotos++;
  }

  await txDone(tx);
  return { apartmentsCount: mergedApts, photosCount: addedPhotos };
}

export async function localClearAllPhotos() {
  const db = await openDB();
  const tx = db.transaction([STORE_PHOTOS, STORE_TRASH], 'readwrite');
  tx.objectStore(STORE_PHOTOS).clear();
  tx.objectStore(STORE_TRASH).clear();
  await txDone(tx);
  for (const url of objectUrlCache.values()) {
    URL.revokeObjectURL(url);
  }
  objectUrlCache.clear();
}

export async function localResetAllData() {
  const db = await openDB();
  const tx = db.transaction(
    [STORE_APTS, STORE_PHOTOS, STORE_TRASH, STORE_QUEUE, STORE_CHANGELOG],
    'readwrite'
  );
  tx.objectStore(STORE_APTS).clear();
  tx.objectStore(STORE_PHOTOS).clear();
  tx.objectStore(STORE_TRASH).clear();
  tx.objectStore(STORE_QUEUE).clear();
  tx.objectStore(STORE_CHANGELOG).clear();
  await txDone(tx);
  for (const url of objectUrlCache.values()) {
    URL.revokeObjectURL(url);
  }
  objectUrlCache.clear();
  try {
    localStorage.removeItem('don_recent_apts_v1');
    localStorage.removeItem('don_activity_log_v1');
    localStorage.removeItem('don_flag_history_v1');
  } catch {
    // ignore
  }
}

export async function localEnqueueOfflineOp(op) {
  const db = await openDB();
  const tx = db.transaction([STORE_QUEUE], 'readwrite');
  tx.objectStore(STORE_QUEUE).put({
    id: `q_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    createdAt: new Date().toISOString(),
    ...op,
  });
  await txDone(tx);
}

export async function localGetOfflineQueue() {
  const db = await openDB();
  const tx = db.transaction([STORE_QUEUE], 'readonly');
  const list = await reqToPromise(tx.objectStore(STORE_QUEUE).getAll());
  await txDone(tx);
  return list.sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
}

export async function localRemoveOfflineOp(id) {
  const db = await openDB();
  const tx = db.transaction([STORE_QUEUE], 'readwrite');
  tx.objectStore(STORE_QUEUE).delete(id);
  await txDone(tx);
}

export async function localGetChangelog({ limit = 300, role = '', action = '', buildingId = '' } = {}) {
  const db = await openDB();
  const tx = db.transaction([STORE_CHANGELOG], 'readonly');
  const all = await reqToPromise(tx.objectStore(STORE_CHANGELOG).getAll());
  await txDone(tx);

  let items = all.sort((a, b) => (a.timestamp > b.timestamp ? -1 : 1));
  if (role) items = items.filter((i) => i.role === role);
  if (action) items = items.filter((i) => i.action === action);
  if (buildingId) items = items.filter((i) => String(i.buildingId) === String(buildingId));

  const total = items.length;
  const contractorCount = all.filter((i) => i.role === 'contractor').length;
  return {
    total,
    contractorCount,
    items: items.slice(0, limit),
  };
}

export async function localClearChangelog() {
  const db = await openDB();
  const tx = db.transaction([STORE_CHANGELOG], 'readwrite');
  tx.objectStore(STORE_CHANGELOG).clear();
  await txDone(tx);
  return { ok: true };
}

export async function localExportContractorPackage() {
  const ctx = getCurrentActorContext();
  const db = await openDB();
  const tx = db.transaction([STORE_APTS, STORE_PHOTOS], 'readonly');
  const allApts = await reqToPromise(tx.objectStore(STORE_APTS).getAll());
  const allPhotos = await reqToPromise(tx.objectStore(STORE_PHOTOS).getAll());
  await txDone(tx);

  const afterPhotos = allPhotos.filter((p) => p.role === 'after');
  const encodedPhotos = [];
  for (const p of afterPhotos) {
    const dataUrl = await blobToDataUrl(p.blob);
    const { blob: _b, ...rest } = p;
    encodedPhotos.push({ ...rest, dataUrl });
  }

  const contractorComments = [];
  for (const a of allApts) {
    for (const c of a.comments || []) {
      if (c.role === 'contractor') {
        contractorComments.push({
          buildingId: a.buildingId,
          apartmentNumber: a.apartmentNumber,
          comment: c,
        });
      }
    }
  }

  return new Blob(
    [
      JSON.stringify(
        {
          type: 'don_contractor_package_v1',
          exportedAt: new Date().toISOString(),
          actor: ctx.actor,
          deviceId: ctx.deviceId,
          photos: encodedPhotos,
          comments: contractorComments,
        },
        null,
        2
      ),
    ],
    { type: 'application/json' }
  );
}

export async function localImportContractorPackage(file) {
  const text = await file.text();
  const parsed = JSON.parse(text);
  if (parsed.type !== 'don_contractor_package_v1') {
    throw new Error('Ожидался файл пакета подрядчика (.json)');
  }

  const actor = parsed.actor || 'Подрядчик';
  const deviceId = parsed.deviceId || 'ext-device';
  const preparedPhotos = [];
  for (const p of parsed.photos || []) {
    const { dataUrl, ...rest } = p;
    const blob = await dataUrlToBlob(dataUrl);
    preparedPhotos.push({ ...rest, blob });
  }

  const db = await openDB();
  const tx = db.transaction([STORE_APTS, STORE_PHOTOS], 'readwrite');
  const aptStore = tx.objectStore(STORE_APTS);
  const photoStore = tx.objectStore(STORE_PHOTOS);

  const existingPhotos = await reqToPromise(photoStore.getAll());
  const existingIds = new Set(existingPhotos.map((p) => p.id));
  const existingHashes = new Set(
    existingPhotos.filter((p) => p.sha256).map((p) => `${p.aptKey}:${p.sha256}`)
  );

  const changes = [];
  let addedPhotos = 0;
  for (const p of preparedPhotos) {
    const hashKey = p.sha256 ? `${p.aptKey}:${p.sha256}` : null;
    if (existingIds.has(p.id) || (hashKey && existingHashes.has(hashKey))) continue;
    photoStore.put(p);
    addedPhotos++;
    changes.push({
      buildingId: p.buildingId,
      apartmentNumber: p.apartmentNumber,
      action: 'upload_photo',
      field: 'Фото «Стало» (от подрядчика)',
      before: '',
      after: `${p.originalName}${p.caption ? ` (${p.caption})` : ''}`,
      actor,
      role: 'contractor',
      deviceId,
    });
  }

  let addedComments = 0;
  for (const entry of parsed.comments || []) {
    const k = aptKey(entry.buildingId, entry.apartmentNumber);
    const apt = normalizeAptRecord(
      await reqToPromise(aptStore.get(k)),
      entry.buildingId,
      entry.apartmentNumber
    );
    const exists = (apt.comments || []).some((c) => c.id === entry.comment.id);
    if (!exists) {
      apt.comments = [...(apt.comments || []), entry.comment];
      apt.updatedAt = new Date().toISOString();
      aptStore.put(apt);
      addedComments++;
      changes.push({
        buildingId: entry.buildingId,
        apartmentNumber: entry.apartmentNumber,
        action: 'comment',
        field: 'Комментарий подрядчика',
        before: '',
        after: entry.comment.text,
        actor: entry.comment.author || actor,
        role: 'contractor',
        deviceId,
      });
    }
  }

  await txDone(tx);
  await appendLocalChanges(changes);
  return { addedPhotos, addedComments, actor };
}

