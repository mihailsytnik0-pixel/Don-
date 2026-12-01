import JSZip from 'jszip';
import { blobToDataUrl, dataUrlToBlob } from './imageTools.js';

export const BUILDINGS = [
  { id: 1, name: 'Корпус 1', shortName: '1 корпус', from: 1, to: 224 },
  { id: 2, name: 'Корпус 2', shortName: '2 корпус', from: 225, to: 397 },
  { id: 3, name: 'Корпус 3', shortName: '3 корпус', from: 398, to: 614 },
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
const DB_VERSION = 1;
const STORE_APTS = 'apartments';
const STORE_PHOTOS = 'photos';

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
  return '.jpg';
}

function buildDownloadPhotoName(aptNumber, photo, index = null) {
  const ext = getExt(photo);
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
    meta.inspector ? `Проверяющий: ${meta.inspector}` : null,
    meta.inspectedAt ? `Дата осмотра: ${meta.inspectedAt}` : null,
    meta.note ? `Примечание к квартире: ${meta.note}` : null,
    `Всего фотографий: ${meta.photos.length}`,
    `Дата формирования: ${new Date().toLocaleString('ru-RU')}`,
    '='.repeat(60),
    '',
  ].filter((x) => x !== null);

  meta.photos.forEach((p, idx) => {
    const fileName = buildDownloadPhotoName(meta.apartmentNumber, p, idx);
    lines.push(`${idx + 1}. Файл: ${fileName}`);
    lines.push(`   Оригинал: ${p.originalName}`);
    lines.push(`   Зона: ${p.room || 'Общее'} · Категория: ${p.tag || 'Общий вид'}`);
    lines.push(`   Подпись: ${p.caption ? p.caption : '— без подписи —'}`);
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
    .map((p, idx) => {
      const fileName = buildDownloadPhotoName(meta.apartmentNumber, p, idx);
      return `
        <div class="card">
          <div class="img-wrap">
            <img src="./${escapeHtml(fileName)}" alt="${escapeHtml(p.caption || p.originalName)}" />
          </div>
          <div class="meta">
            <div class="tag">${escapeHtml(p.room || 'Общее')} · ${escapeHtml(p.tag || 'Общий вид')} · #${idx + 1}</div>
            <div class="caption">${p.caption ? escapeHtml(p.caption) : '<em>Без подписи</em>'}</div>
            <div class="date">${escapeHtml(new Date(p.createdAt).toLocaleString('ru-RU'))}</div>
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
  let apartmentsWithPhotos = 0;
  let totalPhotos = 0;

  for (let apt = b.from; apt <= b.to; apt++) {
    const k = aptKey(b.id, apt);
    const rec = aptMap.get(k);
    const list = photosByApt.get(k) || [];
    const st = rec?.status && statusCounts[rec.status] !== undefined ? rec.status : 'not_started';
    statusCounts[st]++;
    const flags = Array.isArray(rec?.flags) ? rec.flags : [];
    for (const f of flags) {
      if (flagCounts[f] !== undefined) flagCounts[f]++;
    }
    if (list.length > 0) apartmentsWithPhotos++;
    totalPhotos += list.length;
    const lastPhoto = list.length > 0 ? list[list.length - 1] : null;

    apartments.push({
      buildingId: b.id,
      apartmentNumber: apt,
      folderName: folderLabel(b.id, apt),
      status: st,
      flags,
      note: rec?.note || '',
      inspector: rec?.inspector || '',
      inspectedAt: rec?.inspectedAt || '',
      checklist: rec?.checklist || {},
      favorite: Boolean(rec?.favorite),
      photoCount: list.length,
      updatedAt: rec?.updatedAt || null,
      coverPhotoUrl: lastPhoto ? getPhotoObjectUrl(lastPhoto) : null,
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

  return {
    building: b,
    folderName: folderLabel(b.id, num),
    buildingId: b.id,
    apartmentNumber: num,
    status: rec?.status || 'not_started',
    flags: Array.isArray(rec?.flags) ? rec.flags : [],
    note: rec?.note || '',
    inspector: rec?.inspector || '',
    inspectedAt: rec?.inspectedAt || '',
    checklist: rec?.checklist || {},
    favorite: Boolean(rec?.favorite),
    updatedAt: rec?.updatedAt || null,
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
  const existing = (await reqToPromise(store.get(k))) || {
    key: k,
    buildingId: b.id,
    apartmentNumber: num,
    status: 'not_started',
    flags: [],
    note: '',
    inspector: '',
    inspectedAt: '',
    checklist: {},
    favorite: false,
  };
  if (typeof patch.status === 'string') existing.status = patch.status;
  if (typeof patch.note === 'string') existing.note = patch.note;
  if (typeof patch.inspector === 'string') existing.inspector = patch.inspector;
  if (typeof patch.inspectedAt === 'string') existing.inspectedAt = patch.inspectedAt;
  if (typeof patch.favorite === 'boolean') existing.favorite = patch.favorite;
  if (Array.isArray(patch.flags)) existing.flags = patch.flags;
  if (patch.checklist && typeof patch.checklist === 'object') {
    existing.checklist = { ...(existing.checklist || {}), ...patch.checklist };
  }
  existing.updatedAt = new Date().toISOString();
  store.put(existing);
  await txDone(tx);
  return existing;
}

export async function localBatchUpdateApartments(buildingId, aptNumbers, patch) {
  const b = getBuilding(buildingId);
  const db = await openDB();
  const tx = db.transaction([STORE_APTS], 'readwrite');
  const store = tx.objectStore(STORE_APTS);
  const now = new Date().toISOString();

  for (const aptNum of aptNumbers) {
    const num = Number(aptNum);
    if (num < b.from || num > b.to) continue;
    const k = aptKey(b.id, num);
    const existing = (await reqToPromise(store.get(k))) || {
      key: k,
      buildingId: b.id,
      apartmentNumber: num,
      status: 'not_started',
      flags: [],
      note: '',
      inspector: '',
      inspectedAt: '',
      checklist: {},
      favorite: false,
    };
    if (!Array.isArray(existing.flags)) existing.flags = [];
    if (typeof patch.status === 'string' && patch.status) existing.status = patch.status;
    if (typeof patch.addFlag === 'string' && patch.addFlag) {
      if (!existing.flags.includes(patch.addFlag)) existing.flags.push(patch.addFlag);
    }
    if (typeof patch.removeFlag === 'string' && patch.removeFlag) {
      existing.flags = existing.flags.filter((f) => f !== patch.removeFlag);
    }
    if (typeof patch.inspector === 'string' && patch.inspector) {
      existing.inspector = patch.inspector;
    }
    existing.updatedAt = now;
    store.put(existing);
  }
  await txDone(tx);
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

  const db = await openDB();
  const tx = db.transaction([STORE_APTS, STORE_PHOTOS], 'readwrite');
  const aptStore = tx.objectStore(STORE_APTS);
  const photoStore = tx.objectStore(STORE_PHOTOS);

  const existingApt = (await reqToPromise(aptStore.get(k))) || {
    key: k,
    buildingId: b.id,
    apartmentNumber: num,
    status: 'not_started',
    flags: [],
    note: '',
    inspector: '',
    inspectedAt: '',
    checklist: {},
    favorite: false,
  };
  const currentPhotos = await reqToPromise(photoStore.index('aptKey').getAll(k));
  const baseOrder = currentPhotos.length;

  const added = [];
  items.forEach((item, idx) => {
    const id = `p_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 8)}`;
    const photo = {
      id,
      aptKey: k,
      buildingId: b.id,
      apartmentNumber: num,
      originalName: item.file.name || `photo_${idx + 1}.jpg`,
      caption: (item.caption || '').trim(),
      tag: defaultTag || 'Общий вид',
      room: item.room || room || 'Общее',
      role: item.role || role || 'normal',
      pairId: item.pairId || pairId || null,
      order: baseOrder + idx,
      size: item.file.size,
      mimeType: item.file.type || 'image/jpeg',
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

  return { addedCount: added.length };
}

export async function localUpdatePhoto(buildingId, aptNum, photoId, patch) {
  const db = await openDB();
  const tx = db.transaction([STORE_PHOTOS], 'readwrite');
  const store = tx.objectStore(STORE_PHOTOS);
  const photo = await reqToPromise(store.get(photoId));
  if (!photo) throw new Error('Фото не найдено');
  if (typeof patch.caption === 'string') photo.caption = patch.caption;
  if (typeof patch.tag === 'string') photo.tag = patch.tag;
  if (typeof patch.room === 'string') photo.room = patch.room;
  if (typeof patch.role === 'string') photo.role = patch.role;
  if (patch.pairId !== undefined) photo.pairId = patch.pairId;
  photo.updatedAt = new Date().toISOString();
  store.put(photo);
  await txDone(tx);
  return { ...photo, url: getPhotoObjectUrl(photo) };
}

export async function localReplacePhotoFile(buildingId, aptNum, photoId, file) {
  const db = await openDB();
  const tx = db.transaction([STORE_PHOTOS], 'readwrite');
  const store = tx.objectStore(STORE_PHOTOS);
  const photo = await reqToPromise(store.get(photoId));
  if (!photo) throw new Error('Фото не найдено');
  photo.blob = file;
  photo.size = file.size;
  photo.mimeType = file.type || 'image/jpeg';
  photo.updatedAt = new Date().toISOString();
  store.put(photo);
  await txDone(tx);
  invalidatePhotoUrl(photoId);
  return { ...photo, url: getPhotoObjectUrl(photo) };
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

export async function localDeletePhoto(buildingId, aptNum, photoId) {
  const db = await openDB();
  const tx = db.transaction([STORE_PHOTOS], 'readwrite');
  tx.objectStore(STORE_PHOTOS).delete(photoId);
  await txDone(tx);
  invalidatePhotoUrl(photoId);
}

export async function localSearchAll(query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return { apartments: [], photos: [] };

  const { aptMap, photosByApt } = await loadAllRecords();
  const matchedApartments = [];
  const matchedPhotos = [];

  for (const b of BUILDINGS) {
    for (let apt = b.from; apt <= b.to; apt++) {
      const k = aptKey(b.id, apt);
      const rec = aptMap.get(k);
      const list = photosByApt.get(k) || [];
      const flags = Array.isArray(rec?.flags) ? rec.flags : [];
      const flagLabels = flags.map(
        (fid) => SPECIAL_FLAGS.find((sf) => sf.id === fid)?.label || fid
      );
      const aptText = [String(apt), rec?.note || '', rec?.inspector || '', ...flagLabels]
        .join(' ')
        .toLowerCase();

      if (aptText.includes(q)) {
        matchedApartments.push({
          buildingId: b.id,
          buildingName: b.name,
          apartmentNumber: apt,
          status: rec?.status || 'not_started',
          flags,
          note: rec?.note || '',
          photoCount: list.length,
        });
      }

      for (const p of list) {
        const pText = [p.caption, p.tag, p.room, p.originalName].join(' ').toLowerCase();
        if (pText.includes(q)) {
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
    apartments: matchedApartments.slice(0, 100),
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
      const rec = aptMap.get(k);
      const list = photosByApt.get(k) || [];
      const flags = Array.isArray(rec?.flags) ? rec.flags : [];
      if (flags.length > 0 || rec?.status === 'issues') {
        flaggedApartments.push({
          buildingId: b.id,
          buildingName: b.name,
          apartmentNumber: apt,
          status: rec?.status || 'not_started',
          flags,
          note: rec?.note || '',
          inspector: rec?.inspector || '',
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
    const rec = aptMap.get(k);
    const list = photosByApt.get(k) || [];
    const st = rec?.status || 'not_started';
    const flags = Array.isArray(rec?.flags) ? rec.flags : [];
    if (status && st !== status) continue;
    if (flag && !flags.includes(flag)) continue;
    if (onlyWithPhotos && list.length === 0 && !rec?.note && flags.length === 0) continue;
    apartments.push({
      buildingId: b.id,
      buildingName: b.name,
      apartmentNumber: apt,
      status: st,
      flags,
      note: rec?.note || '',
      inspector: rec?.inspector || '',
      inspectedAt: rec?.inspectedAt || '',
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
  const filename = buildDownloadPhotoName(aptNum, photo, idx);
  if (returnBlob) return { blob: photo.blob, filename };
  triggerBlobDownload(photo.blob, filename);
}

export async function localBuildApartmentZipBlob(buildingId, aptNum) {
  const detail = await localFetchApartmentDetail(buildingId, aptNum);
  const zip = new JSZip();
  const folder = `Корпус ${detail.building.id} - Квартира ${detail.apartmentNumber}`;
  const used = new Set();

  detail.photos.forEach((p, idx) => {
    let outName = buildDownloadPhotoName(aptNum, p, idx);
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
      'Проверяющий',
      'Файл',
      'Зона',
      'Категория',
      'Подпись',
      'Дата загрузки',
    ].join(';'),
  ];

  for (let apt = b.from; apt <= b.to; apt++) {
    if (aptFilter && !aptFilter.has(apt)) continue;
    const k = aptKey(b.id, apt);
    const rec = aptMap.get(k);
    const list = photosByApt.get(k) || [];
    const st = rec?.status || 'not_started';
    const flags = Array.isArray(rec?.flags) ? rec.flags : [];
    if (status && st !== status) continue;
    if (flag && !flags.includes(flag)) continue;
    if (onlyWithPhotos && list.length === 0 && !aptFilter && !flag && !status) continue;

    const meta = {
      apartmentNumber: apt,
      status: st,
      flags,
      inspector: rec?.inspector || '',
      inspectedAt: rec?.inspectedAt || '',
      note: rec?.note || '',
      photos: list,
    };
    const aptFolder = `Корпус ${b.id}/Квартира ${String(apt).padStart(3, '0')}`;
    const used = new Set();

    list.forEach((p, idx) => {
      let outName = buildDownloadPhotoName(apt, p, idx);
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
          flagLabelsText(flags),
          meta.inspector,
          outName,
          p.room || 'Общее',
          p.tag || '',
          p.caption || '',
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
      'Проверяющий',
      'Файл',
      'Зона',
      'Категория',
      'Подпись',
      'Дата загрузки',
    ].join(';'),
  ];

  for (const b of BUILDINGS) {
    for (let apt = b.from; apt <= b.to; apt++) {
      const k = aptKey(b.id, apt);
      const rec = aptMap.get(k);
      const list = photosByApt.get(k) || [];
      const flags = Array.isArray(rec?.flags) ? rec.flags : [];
      if (onlyWithPhotos && list.length === 0 && flags.length === 0) continue;

      const meta = {
        apartmentNumber: apt,
        status: rec?.status || 'not_started',
        flags,
        inspector: rec?.inspector || '',
        inspectedAt: rec?.inspectedAt || '',
        note: rec?.note || '',
        photos: list,
      };
      const aptFolder = `Корпус ${b.id}/Квартира ${String(apt).padStart(3, '0')}`;
      const used = new Set();

      list.forEach((p, idx) => {
        let outName = buildDownloadPhotoName(apt, p, idx);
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
            flagLabelsText(flags),
            meta.inspector,
            outName,
            p.room || 'Общее',
            p.tag || '',
            p.caption || '',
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

export async function localExportBackupJson() {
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

  const payload = {
    version: 2,
    exportedAt: new Date().toISOString(),
    apartments,
    photos: serializedPhotos,
  };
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

export async function localClearAllPhotos() {
  const db = await openDB();
  const tx = db.transaction([STORE_PHOTOS], 'readwrite');
  tx.objectStore(STORE_PHOTOS).clear();
  await txDone(tx);
  for (const url of objectUrlCache.values()) {
    URL.revokeObjectURL(url);
  }
  objectUrlCache.clear();
}
