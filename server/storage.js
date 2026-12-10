import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  APARTMENT_DEFECTS,
  BUILDINGS,
  SPECIAL_FLAGS,
  STORAGE_DIR,
  getApartmentFloor,
  getBuilding,
  isValidApartment,
} from './config.js';

const writeQueues = new Map();
const activeLocks = new Map();

function enqueue(key, fn) {
  const prev = writeQueues.get(key) || Promise.resolve();
  const next = prev.then(fn, fn);
  writeQueues.set(key, next);
  next.finally(() => {
    if (writeQueues.get(key) === next) {
      writeQueues.delete(key);
    }
  });
  return next;
}

export function getApartmentDir(buildingId, aptNumber) {
  const bId = Number(buildingId);
  const apt = Number(aptNumber);
  return path.join(STORAGE_DIR, `korpus-${bId}`, `kv-${String(apt).padStart(3, '0')}`);
}

export function getMetaPath(buildingId, aptNumber) {
  return path.join(getApartmentDir(buildingId, aptNumber), 'meta.json');
}

function defaultMeta(buildingId, aptNumber) {
  return {
    buildingId: Number(buildingId),
    apartmentNumber: Number(aptNumber),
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
    trash: [],
    updatedAt: null,
    photos: [],
  };
}

export async function initializeStorageFolders() {
  await fsp.mkdir(STORAGE_DIR, { recursive: true });
  for (const b of BUILDINGS) {
    const buildingDir = path.join(STORAGE_DIR, `korpus-${b.id}`);
    await fsp.mkdir(buildingDir, { recursive: true });
    const promises = [];
    for (let apt = b.from; apt <= b.to; apt++) {
      const aptDir = getApartmentDir(b.id, apt);
      promises.push(fsp.mkdir(aptDir, { recursive: true }));
    }
    await Promise.all(promises);
  }
}

export async function readApartmentMeta(buildingId, aptNumber) {
  if (!isValidApartment(buildingId, aptNumber)) {
    throw new Error('Некорректный корпус или номер квартиры');
  }
  const metaPath = getMetaPath(buildingId, aptNumber);
  try {
    const raw = await fsp.readFile(metaPath, 'utf8');
    const parsed = JSON.parse(raw);
    const def = defaultMeta(buildingId, aptNumber);
    return {
      ...def,
      ...parsed,
      flags: Array.isArray(parsed.flags) ? parsed.flags : [],
      defects: Array.isArray(parsed.defects) ? parsed.defects : [],
      doorDefectDetails: Array.isArray(parsed.doorDefectDetails) ? parsed.doorDefectDetails : [],
      windowDetails: Array.isArray(parsed.windowDetails) ? parsed.windowDetails : [],
      storageInfo: { ...def.storageInfo, ...(parsed.storageInfo || {}) },
      keyInfo: { ...def.keyInfo, ...(parsed.keyInfo || {}) },
      meters: { ...def.meters, ...(parsed.meters || {}) },
      signatures: { ...def.signatures, ...(parsed.signatures || {}) },
      comments: Array.isArray(parsed.comments) ? parsed.comments : [],
      trash: Array.isArray(parsed.trash) ? parsed.trash : [],
      checklist: parsed.checklist && typeof parsed.checklist === 'object' ? parsed.checklist : {},
      photos: Array.isArray(parsed.photos) ? parsed.photos : [],
    };
  } catch (err) {
    if (err.code === 'ENOENT') {
      return defaultMeta(buildingId, aptNumber);
    }
    throw err;
  }
}

async function writeApartmentMeta(buildingId, aptNumber, meta) {
  const dir = getApartmentDir(buildingId, aptNumber);
  await fsp.mkdir(dir, { recursive: true });
  const metaPath = getMetaPath(buildingId, aptNumber);
  const tmpPath = `${metaPath}.${crypto.randomUUID()}.tmp`;
  await fsp.writeFile(tmpPath, JSON.stringify(meta, null, 2), 'utf8');
  await fsp.rename(tmpPath, metaPath);
  return meta;
}

export function acquireLock(buildingId, aptNumber, { deviceId, actor }) {
  const key = `${buildingId}:${aptNumber}`;
  const now = Date.now();
  const existing = activeLocks.get(key);
  if (existing && existing.expiresAt > now && existing.deviceId !== deviceId) {
    return { lockedByOther: true, lock: existing };
  }
  const next = {
    deviceId: deviceId || 'unknown',
    actor: actor || 'Другой пользователь',
    expiresAt: now + 45000,
    updatedAt: new Date(now).toISOString(),
  };
  activeLocks.set(key, next);
  return { lockedByOther: false, lock: next };
}

export function releaseLock(buildingId, aptNumber, deviceId) {
  const key = `${buildingId}:${aptNumber}`;
  const existing = activeLocks.get(key);
  if (existing && (!deviceId || existing.deviceId === deviceId)) {
    activeLocks.delete(key);
  }
}

export async function getBuildingSummary(buildingId) {
  const b = getBuilding(buildingId);
  if (!b) throw new Error('Корпус не найден');

  const apartments = [];
  let totalPhotos = 0;
  let apartmentsWithPhotos = 0;
  const statusCounts = { not_started: 0, in_progress: 0, issues: 0, done: 0 };
  const flagCounts = { door_defect: 0, no_window: 0, foreign_storage: 0, no_key: 0 };
  const defectCounts = {};
  for (const d of APARTMENT_DEFECTS) defectCounts[d.id] = 0;
  const colorCounts = { red: 0, orange: 0, green: 0 };

  for (let apt = b.from; apt <= b.to; apt++) {
    const meta = await readApartmentMeta(b.id, apt);
    const photoCount = meta.photos.length;
    totalPhotos += photoCount;
    if (photoCount > 0) apartmentsWithPhotos++;
    const st = statusCounts[meta.status] !== undefined ? meta.status : 'not_started';
    statusCounts[st]++;
    const ct = colorCounts[meta.colorTag] !== undefined ? meta.colorTag : '';
    if (ct) colorCounts[ct]++;
    for (const f of meta.flags) {
      if (flagCounts[f] !== undefined) flagCounts[f]++;
    }
    for (const d of meta.defects || []) {
      if (defectCounts[d] !== undefined) defectCounts[d]++;
    }
    const lastImg = [...meta.photos].reverse().find((p) => (p.mediaType || 'image') === 'image') || null;

    apartments.push({
      buildingId: b.id,
      apartmentNumber: apt,
      folderName: `korpus-${b.id}/kv-${String(apt).padStart(3, '0')}`,
      status: st,
      colorTag: ct,
      flags: meta.flags,
      defects: meta.defects || [],
      doorDefectDetails: meta.doorDefectDetails,
      windowDetails: meta.windowDetails,
      storageInfo: meta.storageInfo,
      keyInfo: meta.keyInfo,
      sealed: Boolean(meta.sealed),
      note: meta.note || '',
      inspector: meta.inspector || '',
      inspectedAt: meta.inspectedAt || '',
      checklist: meta.checklist || {},
      favorite: Boolean(meta.favorite),
      photoCount,
      updatedAt: meta.updatedAt,
      coverPhotoUrl: lastImg
        ? `/media/korpus-${b.id}/kv-${String(apt).padStart(3, '0')}/${encodeURIComponent(lastImg.filename)}`
        : null,
      captionedCount: meta.photos.filter((p) => p.caption && p.caption.trim().length > 0).length,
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

export async function getAllBuildingsOverview() {
  const results = [];
  for (const b of BUILDINGS) {
    const summary = await getBuildingSummary(b.id);
    results.push({
      ...b,
      stats: summary.stats,
    });
  }
  return results;
}

export async function updateApartmentInfo(buildingId, aptNumber, patch) {
  if (!isValidApartment(buildingId, aptNumber)) {
    throw new Error('Некорректный корпус или номер квартиры');
  }
  const key = `${buildingId}:${aptNumber}`;
  return enqueue(key, async () => {
    const meta = await readApartmentMeta(buildingId, aptNumber);
    if (typeof patch.status === 'string') meta.status = patch.status;
    if (typeof patch.colorTag === 'string') {
      meta.colorTag = ['red', 'orange', 'green'].includes(patch.colorTag) ? patch.colorTag : '';
    }
    if (typeof patch.note === 'string') meta.note = patch.note;
    if (typeof patch.inspector === 'string') meta.inspector = patch.inspector;
    if (typeof patch.inspectedAt === 'string') meta.inspectedAt = patch.inspectedAt;
    if (typeof patch.favorite === 'boolean') meta.favorite = patch.favorite;
    if (typeof patch.sealed === 'boolean') meta.sealed = patch.sealed;
    if (typeof patch.sealedAt === 'string') meta.sealedAt = patch.sealedAt;
    if (typeof patch.windowSashes === 'string') meta.windowSashes = patch.windowSashes;
    if (Array.isArray(patch.flags)) meta.flags = patch.flags;
    if (Array.isArray(patch.defects)) meta.defects = patch.defects;
    if (Array.isArray(patch.doorDefectDetails)) meta.doorDefectDetails = patch.doorDefectDetails;
    if (Array.isArray(patch.windowDetails)) meta.windowDetails = patch.windowDetails;
    if (patch.storageInfo && typeof patch.storageInfo === 'object') {
      meta.storageInfo = { ...meta.storageInfo, ...patch.storageInfo };
    }
    if (patch.keyInfo && typeof patch.keyInfo === 'object') {
      meta.keyInfo = { ...meta.keyInfo, ...patch.keyInfo };
    }
    if (patch.meters && typeof patch.meters === 'object') {
      meta.meters = { ...meta.meters, ...patch.meters };
    }
    if (patch.signatures && typeof patch.signatures === 'object') {
      meta.signatures = { ...meta.signatures, ...patch.signatures };
    }
    if (patch.checklist && typeof patch.checklist === 'object') {
      meta.checklist = { ...meta.checklist, ...patch.checklist };
    }
    meta.updatedAt = new Date().toISOString();
    return writeApartmentMeta(buildingId, aptNumber, meta);
  });
}

export async function addApartmentComment(buildingId, aptNumber, { author, role, text }) {
  if (!isValidApartment(buildingId, aptNumber)) {
    throw new Error('Некорректный корпус или номер квартиры');
  }
  const key = `${buildingId}:${aptNumber}`;
  return enqueue(key, async () => {
    const meta = await readApartmentMeta(buildingId, aptNumber);
    const comment = {
      id: `c_${crypto.randomBytes(5).toString('hex')}`,
      author: author || 'Пользователь',
      role: role || 'inspector',
      text: String(text || '').trim(),
      createdAt: new Date().toISOString(),
    };
    if (!comment.text) throw new Error('Пустой комментарий');
    meta.comments.push(comment);
    meta.updatedAt = comment.createdAt;
    await writeApartmentMeta(buildingId, aptNumber, meta);
    return meta;
  });
}

export async function batchUpdateApartments(buildingId, aptNumbers, patch) {
  const updated = [];
  for (const aptNum of aptNumbers) {
    if (!isValidApartment(buildingId, aptNum)) continue;
    const res = await enqueue(`${buildingId}:${aptNum}`, async () => {
      const meta = await readApartmentMeta(buildingId, aptNum);
      if (typeof patch.status === 'string' && patch.status) meta.status = patch.status;
      if (typeof patch.colorTag === 'string' && patch.colorTag) {
        meta.colorTag = patch.colorTag === 'clear'
          ? ''
          : ['red', 'orange', 'green'].includes(patch.colorTag)
            ? patch.colorTag
            : meta.colorTag;
      }
      if (typeof patch.addFlag === 'string' && patch.addFlag) {
        if (!meta.flags.includes(patch.addFlag)) meta.flags.push(patch.addFlag);
      }
      if (typeof patch.removeFlag === 'string' && patch.removeFlag) {
        meta.flags = meta.flags.filter((f) => f !== patch.removeFlag);
      }
      if (typeof patch.addDefect === 'string' && patch.addDefect) {
        if (!Array.isArray(meta.defects)) meta.defects = [];
        if (!meta.defects.includes(patch.addDefect)) meta.defects.push(patch.addDefect);
      }
      if (typeof patch.removeDefect === 'string' && patch.removeDefect) {
        meta.defects = (meta.defects || []).filter((d) => d !== patch.removeDefect);
      }
      if (typeof patch.inspector === 'string' && patch.inspector) {
        meta.inspector = patch.inspector;
      }
      meta.updatedAt = new Date().toISOString();
      return writeApartmentMeta(buildingId, aptNum, meta);
    });
    updated.push(res);
  }
  return updated;
}

async function computeFileSha256Disk(filePath) {
  try {
    const buf = await fsp.readFile(filePath);
    return crypto.createHash('sha256').update(buf).digest('hex');
  } catch {
    return '';
  }
}

export async function addPhotosToApartment(
  buildingId,
  aptNumber,
  files,
  {
    caption = '',
    tag = 'Общий вид',
    room = 'Общее',
    role = 'normal',
    pairId = null,
    exifList = [],
    qualityList = [],
  } = {}
) {
  if (!isValidApartment(buildingId, aptNumber)) {
    throw new Error('Некорректный корпус или номер квартиры');
  }
  const key = `${buildingId}:${aptNumber}`;
  return enqueue(key, async () => {
    const meta = await readApartmentMeta(buildingId, aptNumber);
    const now = new Date().toISOString();
    const added = [];
    const dir = getApartmentDir(buildingId, aptNumber);

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const id = `p_${crypto.randomBytes(6).toString('hex')}`;
      const mime = file.mimetype || 'image/jpeg';
      const mediaType = mime.startsWith('video/')
        ? 'video'
        : mime.startsWith('audio/')
          ? 'audio'
          : 'image';
      const sha256 = await computeFileSha256Disk(path.join(dir, file.filename));
      const photo = {
        id,
        filename: file.filename,
        originalName: file.originalname || file.filename,
        caption: typeof caption === 'string' ? caption.trim() : '',
        tag: typeof tag === 'string' && tag.trim() ? tag.trim() : 'Общий вид',
        room: typeof room === 'string' && room.trim() ? room.trim() : 'Общее',
        role: role || 'normal',
        pairId: pairId || null,
        mediaType,
        sha256,
        exif: Array.isArray(exifList) ? exifList[i] || null : null,
        qualityFlags: Array.isArray(qualityList) ? qualityList[i] || [] : [],
        order: meta.photos.length,
        size: file.size,
        mimeType: mime,
        createdAt: now,
        updatedAt: now,
      };
      meta.photos.push(photo);
      added.push(photo);
    }

    if (meta.status === 'not_started' && meta.photos.length > 0) {
      meta.status = 'in_progress';
    }
    meta.updatedAt = now;
    await writeApartmentMeta(buildingId, aptNumber, meta);
    return { meta, added };
  });
}

export async function updatePhotoMeta(buildingId, aptNumber, photoId, patch) {
  if (!isValidApartment(buildingId, aptNumber)) {
    throw new Error('Некорректный корпус или номер квартиры');
  }
  const key = `${buildingId}:${aptNumber}`;
  return enqueue(key, async () => {
    const meta = await readApartmentMeta(buildingId, aptNumber);
    const photo = meta.photos.find((p) => p.id === photoId);
    if (!photo) throw new Error('Фото не найдено');
    if (typeof patch.caption === 'string') photo.caption = patch.caption;
    if (typeof patch.tag === 'string') photo.tag = patch.tag;
    if (typeof patch.room === 'string') photo.room = patch.room;
    if (typeof patch.role === 'string') photo.role = patch.role;
    if (patch.pairId !== undefined) photo.pairId = patch.pairId;
    const now = new Date().toISOString();
    photo.updatedAt = now;
    meta.updatedAt = now;
    await writeApartmentMeta(buildingId, aptNumber, meta);
    return photo;
  });
}

export async function replacePhotoFile(buildingId, aptNumber, photoId, newFile) {
  if (!isValidApartment(buildingId, aptNumber)) {
    throw new Error('Некорректный корпус или номер квартиры');
  }
  const key = `${buildingId}:${aptNumber}`;
  return enqueue(key, async () => {
    const meta = await readApartmentMeta(buildingId, aptNumber);
    const photo = meta.photos.find((p) => p.id === photoId);
    if (!photo) throw new Error('Фото не найдено');
    const dir = getApartmentDir(buildingId, aptNumber);
    const oldPath = path.join(dir, photo.filename);
    photo.filename = newFile.filename;
    photo.size = newFile.size;
    photo.mimeType = newFile.mimetype || photo.mimeType;
    photo.sha256 = await computeFileSha256Disk(path.join(dir, newFile.filename));
    const now = new Date().toISOString();
    photo.updatedAt = now;
    meta.updatedAt = now;
    await writeApartmentMeta(buildingId, aptNumber, meta);
    if (oldPath !== path.join(dir, newFile.filename)) {
      try {
        if (fs.existsSync(oldPath)) await fsp.unlink(oldPath);
      } catch {
        // ignore
      }
    }
    const folderName = `korpus-${Number(buildingId)}/kv-${String(Number(aptNumber)).padStart(3, '0')}`;
    return {
      ...photo,
      url: `/media/${folderName}/${encodeURIComponent(photo.filename)}`,
    };
  });
}

export async function copyPhotoToApartments(buildingId, aptNumber, photoId, targets) {
  const srcMeta = await readApartmentMeta(buildingId, aptNumber);
  const srcPhoto = srcMeta.photos.find((p) => p.id === photoId);
  if (!srcPhoto) throw new Error('Исходное фото не найдено');
  const srcPath = path.join(getApartmentDir(buildingId, aptNumber), srcPhoto.filename);
  if (!fs.existsSync(srcPath)) throw new Error('Файл не найден на диске');

  let copiedCount = 0;
  for (const targetApt of targets) {
    const tApt = Number(targetApt);
    if (!isValidApartment(buildingId, tApt) || tApt === Number(aptNumber)) continue;
    await enqueue(`${buildingId}:${tApt}`, async () => {
      const dstDir = getApartmentDir(buildingId, tApt);
      await fsp.mkdir(dstDir, { recursive: true });
      const ext = path.extname(srcPhoto.filename) || '.jpg';
      const newFilename = `img_${Date.now()}_${crypto.randomBytes(4).toString('hex')}${ext}`;
      await fsp.copyFile(srcPath, path.join(dstDir, newFilename));
      const dstMeta = await readApartmentMeta(buildingId, tApt);
      const now = new Date().toISOString();
      dstMeta.photos.push({
        ...srcPhoto,
        id: `p_${crypto.randomBytes(6).toString('hex')}`,
        filename: newFilename,
        order: dstMeta.photos.length,
        createdAt: now,
        updatedAt: now,
      });
      if (dstMeta.status === 'not_started') dstMeta.status = 'in_progress';
      dstMeta.updatedAt = now;
      await writeApartmentMeta(buildingId, tApt, dstMeta);
      copiedCount++;
    });
  }
  return { copiedCount };
}

export async function copyApartmentTemplate(buildingId, fromApt, toApts) {
  const src = await readApartmentMeta(buildingId, fromApt);
  let count = 0;
  for (const t of toApts) {
    const tApt = Number(t);
    if (!isValidApartment(buildingId, tApt) || tApt === Number(fromApt)) continue;
    await enqueue(`${buildingId}:${tApt}`, async () => {
      const dst = await readApartmentMeta(buildingId, tApt);
      dst.status = src.status;
      dst.flags = [...src.flags];
      dst.doorDefectDetails = [...src.doorDefectDetails];
      dst.windowDetails = [...src.windowDetails];
      dst.windowSashes = src.windowSashes;
      dst.note = src.note;
      dst.checklist = { ...src.checklist };
      dst.updatedAt = new Date().toISOString();
      await writeApartmentMeta(buildingId, tApt, dst);
      count++;
    });
  }
  return { copiedCount: count };
}

export async function reorderPhotos(buildingId, aptNumber, orderedIds) {
  if (!isValidApartment(buildingId, aptNumber)) {
    throw new Error('Некорректный корпус или номер квартиры');
  }
  const key = `${buildingId}:${aptNumber}`;
  return enqueue(key, async () => {
    const meta = await readApartmentMeta(buildingId, aptNumber);
    const byId = new Map(meta.photos.map((p) => [p.id, p]));
    const next = [];
    for (const id of orderedIds) {
      if (byId.has(id)) {
        next.push(byId.get(id));
        byId.delete(id);
      }
    }
    for (const leftover of byId.values()) next.push(leftover);
    next.forEach((p, idx) => {
      p.order = idx;
    });
    meta.photos = next;
    meta.updatedAt = new Date().toISOString();
    await writeApartmentMeta(buildingId, aptNumber, meta);
    return meta;
  });
}

export async function batchUpdateCaptions(buildingId, aptNumber, updates) {
  if (!isValidApartment(buildingId, aptNumber)) {
    throw new Error('Некорректный корпус или номер квартиры');
  }
  const key = `${buildingId}:${aptNumber}`;
  return enqueue(key, async () => {
    const meta = await readApartmentMeta(buildingId, aptNumber);
    const now = new Date().toISOString();
    for (const item of updates) {
      const photo = meta.photos.find((p) => p.id === item.id);
      if (photo) {
        if (typeof item.caption === 'string') photo.caption = item.caption;
        if (typeof item.tag === 'string') photo.tag = item.tag;
        if (typeof item.room === 'string') photo.room = item.room;
        photo.updatedAt = now;
      }
    }
    meta.updatedAt = now;
    await writeApartmentMeta(buildingId, aptNumber, meta);
    return meta;
  });
}

export async function deletePhoto(buildingId, aptNumber, photoId, softDelete = false) {
  if (!isValidApartment(buildingId, aptNumber)) {
    throw new Error('Некорректный корпус или номер квартиры');
  }
  const key = `${buildingId}:${aptNumber}`;
  return enqueue(key, async () => {
    const meta = await readApartmentMeta(buildingId, aptNumber);
    const idx = meta.photos.findIndex((p) => p.id === photoId);
    if (idx === -1) throw new Error('Фото не найдено');
    const [removed] = meta.photos.splice(idx, 1);

    if (softDelete) {
      meta.trash.push({
        ...removed,
        deletedAt: new Date().toISOString(),
      });
    } else {
      const filePath = path.join(getApartmentDir(buildingId, aptNumber), removed.filename);
      try {
        if (fs.existsSync(filePath)) await fsp.unlink(filePath);
      } catch {
        // ignore
      }
    }
    meta.updatedAt = new Date().toISOString();
    await writeApartmentMeta(buildingId, aptNumber, meta);
    return { removed, meta };
  });
}

export async function restoreTrashedPhoto(buildingId, aptNumber, photoId) {
  const key = `${buildingId}:${aptNumber}`;
  return enqueue(key, async () => {
    const meta = await readApartmentMeta(buildingId, aptNumber);
    const idx = meta.trash.findIndex((p) => p.id === photoId);
    if (idx === -1) throw new Error('Файл не найден в корзине');
    const [restored] = meta.trash.splice(idx, 1);
    delete restored.deletedAt;
    meta.photos.push(restored);
    meta.updatedAt = new Date().toISOString();
    await writeApartmentMeta(buildingId, aptNumber, meta);
    return meta;
  });
}

export async function purgeTrashedPhoto(buildingId, aptNumber, photoId) {
  const key = `${buildingId}:${aptNumber}`;
  return enqueue(key, async () => {
    const meta = await readApartmentMeta(buildingId, aptNumber);
    const idx = meta.trash.findIndex((p) => p.id === photoId);
    if (idx === -1) throw new Error('Файл не найден в корзине');
    const [removed] = meta.trash.splice(idx, 1);
    const filePath = path.join(getApartmentDir(buildingId, aptNumber), removed.filename);
    try {
      if (fs.existsSync(filePath)) await fsp.unlink(filePath);
    } catch {
      // ignore
    }
    meta.updatedAt = new Date().toISOString();
    await writeApartmentMeta(buildingId, aptNumber, meta);
    return meta;
  });
}

export async function listAllTrash() {
  const items = [];
  for (const b of BUILDINGS) {
    for (let apt = b.from; apt <= b.to; apt++) {
      const meta = await readApartmentMeta(b.id, apt);
      if (meta.trash.length > 0) {
        const folderName = `korpus-${b.id}/kv-${String(apt).padStart(3, '0')}`;
        for (const t of meta.trash) {
          items.push({
            ...t,
            buildingId: b.id,
            buildingName: b.name,
            apartmentNumber: apt,
            url: `/media/${folderName}/${encodeURIComponent(t.filename)}`,
          });
        }
      }
    }
  }
  return items;
}

export async function searchAll(query, dateRange = 'all') {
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

  const matchedApartments = [];
  const matchedPhotos = [];

  for (const b of BUILDINGS) {
    for (let apt = b.from; apt <= b.to; apt++) {
      const meta = await readApartmentMeta(b.id, apt);
      const folderName = `korpus-${b.id}/kv-${String(apt).padStart(3, '0')}`;
      const flagLabels = meta.flags.map(
        (fid) => SPECIAL_FLAGS.find((sf) => sf.id === fid)?.label || fid
      );
      const aptText = [
        String(apt),
        meta.note,
        meta.inspector,
        meta.keyInfo?.holder,
        meta.storageInfo?.owner,
        meta.storageInfo?.material,
        ...meta.doorDefectDetails,
        ...meta.windowDetails,
        ...flagLabels,
      ]
        .join(' ')
        .toLowerCase();

      if ((!q || aptText.includes(q)) && matchesDate(meta.updatedAt)) {
        if (q || meta.updatedAt) {
          matchedApartments.push({
            buildingId: b.id,
            buildingName: b.name,
            apartmentNumber: apt,
            status: meta.status,
            flags: meta.flags,
            note: meta.note,
            photoCount: meta.photos.length,
          });
        }
      }

      for (const p of meta.photos) {
        const pText = [p.caption, p.tag, p.room, p.originalName].join(' ').toLowerCase();
        if ((!q || pText.includes(q)) && matchesDate(p.createdAt)) {
          matchedPhotos.push({
            ...p,
            buildingId: b.id,
            buildingName: b.name,
            apartmentNumber: apt,
            url: `/media/${folderName}/${encodeURIComponent(p.filename)}`,
          });
        }
      }
    }
  }

  return { apartments: matchedApartments.slice(0, 120), photos: matchedPhotos.slice(0, 200) };
}

export async function getIssuesFeed() {
  const defectTags = new Set([
    'Замечание',
    'Дефект двери',
    'Отсутствие окна',
    'Чужой склад',
    'Нет ключа',
  ]);
  const flaggedApartments = [];
  const defectPhotos = [];

  for (const b of BUILDINGS) {
    for (let apt = b.from; apt <= b.to; apt++) {
      const meta = await readApartmentMeta(b.id, apt);
      const folderName = `korpus-${b.id}/kv-${String(apt).padStart(3, '0')}`;
      if (meta.flags.length > 0 || meta.status === 'issues') {
        flaggedApartments.push({
          buildingId: b.id,
          buildingName: b.name,
          apartmentNumber: apt,
          status: meta.status,
          flags: meta.flags,
          doorDefectDetails: meta.doorDefectDetails,
          windowDetails: meta.windowDetails,
          storageInfo: meta.storageInfo,
          keyInfo: meta.keyInfo,
          sealed: Boolean(meta.sealed),
          note: meta.note,
          inspector: meta.inspector,
          inspectedAt: meta.inspectedAt,
          photoCount: meta.photos.length,
        });
      }
      for (const p of meta.photos) {
        if (defectTags.has(p.tag)) {
          defectPhotos.push({
            ...p,
            buildingId: b.id,
            buildingName: b.name,
            apartmentNumber: apt,
            url: `/media/${folderName}/${encodeURIComponent(p.filename)}`,
          });
        }
      }
    }
  }

  return { flaggedApartments, defectPhotos };
}

export async function getAnalyticsData(perFloor = 8) {
  const buildingsStats = [];
  const topDefectsMap = new Map();
  const inspectorMap = new Map();
  const floorHeatmap = {}; // key: "bId:floor" -> { total, issues, flags, done }
  const dailyActivity = {}; // YYYY-MM-DD -> photos

  for (const b of BUILDINGS) {
    const statusCounts = { not_started: 0, in_progress: 0, issues: 0, done: 0 };
    const flagCounts = { door_defect: 0, no_window: 0, foreign_storage: 0, no_key: 0 };
    let totalPhotos = 0;
    let sealedCount = 0;

    for (let apt = b.from; apt <= b.to; apt++) {
      const meta = await readApartmentMeta(b.id, apt);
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

      const floor = getApartmentFloor(b, apt);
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
        cur.photos += meta.photos.length;
        if (meta.status === 'issues' || meta.flags.length > 0) cur.issues++;
        if (meta.status === 'done') cur.done++;
        inspectorMap.set(meta.inspector, cur);
      }

      totalPhotos += meta.photos.length;
      for (const p of meta.photos) {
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

  const topDefects = Array.from(topDefectsMap.entries())
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  const inspectors = Array.from(inspectorMap.values()).sort((a, b) => b.apartments - a.apartments);

  const dailySeries = Object.entries(dailyActivity)
    .map(([date, count]) => ({ date, count }))
    .sort((a, b) => (a.date < b.date ? -1 : 1))
    .slice(-14);

  return {
    buildingsStats,
    topDefects,
    inspectors,
    heatmap: Object.values(floorHeatmap),
    dailySeries,
  };
}

export async function getFlatExportFeed() {
  const rows = [];
  for (const b of BUILDINGS) {
    for (let apt = b.from; apt <= b.to; apt++) {
      const meta = await readApartmentMeta(b.id, apt);
      rows.push({
        buildingId: b.id,
        buildingName: b.name,
        apartmentNumber: apt,
        status: meta.status,
        colorTag: meta.colorTag || '',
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
        photoCount: meta.photos.length,
        note: meta.note || '',
        updatedAt: meta.updatedAt || '',
      });
    }
  }
  return rows;
}

export function sanitizeFilenamePart(str) {
  if (!str) return '';
  return str
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
    .replace(/\s+/g, '_')
    .slice(0, 60);
}

export function buildDownloadPhotoName(aptNumber, photo, index = null, buildingId = null) {
  const ext = path.extname(photo.filename) || '.jpg';
  const prefix = index !== null ? `${String(index + 1).padStart(2, '0')}_` : '';
  const tagPart = sanitizeFilenamePart(photo.tag || '');
  const captionPart = sanitizeFilenamePart(photo.caption);
  if (buildingId) {
    const datePart = (photo.createdAt ? new Date(photo.createdAt) : new Date())
      .toISOString()
      .slice(0, 10)
      .replace(/-/g, '');
    const desc = captionPart ? `${tagPart}_${captionPart}` : tagPart || 'Фото';
    return `К${buildingId}_Кв${String(aptNumber).padStart(3, '0')}_${prefix}${desc}_${datePart}${ext}`;
  }
  if (captionPart) {
    return `${prefix}kv${aptNumber}_${captionPart}${ext}`;
  }
  const origBase = sanitizeFilenamePart(path.basename(photo.originalName || photo.filename, ext));
  return `${prefix}kv${aptNumber}_${origBase || photo.id}${ext}`;
}

export function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildApartmentCaptionsTxt(building, meta) {
  const flagLabels = (meta.flags || []).map(
    (fid) => SPECIAL_FLAGS.find((sf) => sf.id === fid)?.label || fid
  );
  const lines = [
    `ФОТООТЧЁТ: ${building.name}, Квартира №${meta.apartmentNumber}`,
    `Статус: ${meta.status}`,
    flagLabels.length ? `Особые отметки: ${flagLabels.join(', ')}` : null,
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

export function buildApartmentOfflineHtml(building, meta) {
  const flagLabels = (meta.flags || []).map(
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
    @media print { body { margin: 12px; } }
  </style>
</head>
<body>
  <h1>${escapeHtml(building.name)} — Квартира №${meta.apartmentNumber}</h1>
  <div class="sub">Фотографий: ${meta.photos.length}${meta.inspector ? ` · Проверяющий: ${escapeHtml(meta.inspector)}` : ''} · Сформировано: ${escapeHtml(new Date().toLocaleString('ru-RU'))}</div>
  ${flagLabels.length ? `<div class="flags">${flagLabels.map((l) => `<span class="flag">${escapeHtml(l)}</span>`).join('')}</div>` : ''}
  ${meta.note ? `<div class="note"><strong>Примечание:</strong> ${escapeHtml(meta.note)}</div>` : ''}
  <div class="grid">${cards}</div>
</body>
</html>`;
}
