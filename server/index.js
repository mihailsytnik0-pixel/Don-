import express from 'express';
import multer from 'multer';
import { ZipArchive } from 'archiver';
import path from 'node:path';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import crypto from 'node:crypto';
import {
  BUILDINGS,
  APARTMENT_STATUSES,
  APARTMENT_DEFECTS,
  SPECIAL_FLAGS,
  PHOTO_TAGS,
  ROOM_OPTIONS,
  ROOT_DIR,
  STORAGE_DIR,
  getBuilding,
  isValidApartment,
} from './config.js';
import {
  initializeStorageFolders,
  getAllBuildingsOverview,
  getBuildingSummary,
  readApartmentMeta,
  updateApartmentInfo,
  addApartmentComment,
  batchUpdateApartments,
  addPhotosToApartment,
  updatePhotoMeta,
  replacePhotoFile,
  copyPhotoToApartments,
  copyApartmentTemplate,
  reorderPhotos,
  batchUpdateCaptions,
  deletePhoto,
  restoreTrashedPhoto,
  purgeTrashedPhoto,
  listAllTrash,
  acquireLock,
  releaseLock,
  searchAll,
  getIssuesFeed,
  getAnalyticsData,
  getFlatExportFeed,
  getApartmentDir,
  buildDownloadPhotoName,
  buildApartmentCaptionsTxt,
  buildApartmentOfflineHtml,
} from './storage.js';
import {
  appendChangeEvents,
  clearChangeLog,
  getOrCreateOwnerConfig,
  readChangeLog,
  setOwnerKey,
  verifyOwnerKey,
} from './changelog.js';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

function decodeOriginalName(name) {
  if (!name) return 'photo.jpg';
  try {
    if (/[\u0080-\u00ff]/.test(name) && !/[\u0400-\u04ff]/.test(name)) {
      return Buffer.from(name, 'latin1').toString('utf8');
    }
  } catch {
    // fallback
  }
  return name;
}

const ALLOWED_EXT = new Set([
  '.jpg', '.jpeg', '.png', '.webp', '.gif', '.heic', '.heif', '.bmp',
  '.mp4', '.mov', '.webm', '.m4a', '.mp3', '.ogg', '.wav',
]);

const uploadStorage = multer.diskStorage({
  destination: async (req, file, cb) => {
    try {
      const { buildingId, aptNum } = req.params;
      if (!isValidApartment(buildingId, aptNum)) {
        return cb(new Error('Некорректный корпус или номер квартиры'));
      }
      const dir = getApartmentDir(buildingId, aptNum);
      await fsp.mkdir(dir, { recursive: true });
      cb(null, dir);
    } catch (err) {
      cb(err);
    }
  },
  filename: (req, file, cb) => {
    const decoded = decodeOriginalName(file.originalname);
    const ext = path.extname(decoded).toLowerCase() || '.jpg';
    const safeExt = ALLOWED_EXT.has(ext) ? ext : '.jpg';
    const stamp = Date.now();
    const rand = crypto.randomBytes(4).toString('hex');
    const prefix = file.mimetype?.startsWith('video/')
      ? 'vid'
      : file.mimetype?.startsWith('audio/')
        ? 'aud'
        : 'img';
    cb(null, `${prefix}_${stamp}_${rand}${safeExt}`);
  },
});

const upload = multer({
  storage: uploadStorage,
  limits: {
    fileSize: 50 * 1024 * 1024,
    files: 50,
  },
  fileFilter: (req, file, cb) => {
    if (
      file.mimetype &&
      (file.mimetype.startsWith('image/') ||
        file.mimetype.startsWith('video/') ||
        file.mimetype.startsWith('audio/'))
    ) {
      cb(null, true);
    } else {
      cb(new Error('Допускаются изображения, короткие видео (MP4/WebM) и аудиозаметки'));
    }
  },
});

function setZipHeaders(res, asciiName, utf8Name) {
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(utf8Name)}`
  );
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

async function createApp() {
  await initializeStorageFolders();
  await getOrCreateOwnerConfig();

  const app = express();
  app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,PUT,DELETE,OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, x-actor, x-role, x-device-id, x-owner-key'
    );
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });
  app.use(express.json({ limit: '25mb' }));
  app.use((req, res, next) => {
    const decodeHeader = (val) => {
      if (!val) return '';
      try {
        return decodeURIComponent(String(val));
      } catch {
        return String(val);
      }
    };
    req.actorInfo = {
      actor: decodeHeader(req.headers['x-actor']) || 'Пользователь',
      role: decodeHeader(req.headers['x-role']) || 'admin',
      deviceId: decodeHeader(req.headers['x-device-id']) || 'web',
      ownerKey: decodeHeader(req.headers['x-owner-key']) || '',
    };
    next();
  });

  const requireOwner = async (req, res) => {
    const ok = await verifyOwnerKey(req.actorInfo.ownerKey);
    if (!ok) {
      res.status(403).json({ error: 'Доступ разрешён только владельцу' });
      return false;
    }
    return true;
  };

  const denyContractorOrViewer = (req, res) => {
    if (req.actorInfo.role === 'contractor' || req.actorInfo.role === 'viewer') {
      res.status(403).json({ error: 'Недостаточно прав для этого действия' });
      return true;
    }
    return false;
  };

  app.use('/media', express.static(STORAGE_DIR, { maxAge: '1h' }));

  app.get('/api/overview', async (req, res) => {
    try {
      const buildings = await getAllBuildingsOverview();
      res.json({
        buildings,
        statuses: APARTMENT_STATUSES,
        specialFlags: SPECIAL_FLAGS,
        tags: PHOTO_TAGS,
        rooms: ROOM_OPTIONS,
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/api/owner-verify', async (req, res) => {
    const ok = await verifyOwnerKey(req.actorInfo.ownerKey || req.query.key);
    res.json({ valid: ok });
  });

  app.post('/api/owner-key', async (req, res) => {
    try {
      const { currentKey, newKey, ownerKey } = req.body || {};
      const cfg = await getOrCreateOwnerConfig();
      if (cfg.claimed && currentKey !== cfg.ownerKey && req.actorInfo.ownerKey !== cfg.ownerKey) {
        return res.status(403).json({ error: 'Текущий ключ владельца неверный' });
      }
      const next = await setOwnerKey(newKey || ownerKey || cfg.ownerKey);
      res.json({ ok: true, ownerKey: next.ownerKey });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.get('/api/changelog', async (req, res) => {
    if (!(await requireOwner(req, res))) return;
    const rawEvents = await readChangeLog();
    const limit = Number(req.query.limit) || 500;
    const roleFilter = String(req.query.role || '').trim();
    const actionFilter = String(req.query.action || '').trim();
    const buildingFilter = String(req.query.buildingId || '').trim();

    let normalized = rawEvents.map((e) => ({
      ...e,
      timestamp: e.timestamp || e.ts,
      before: e.before ?? e.oldValue ?? '',
      after: e.after ?? e.newValue ?? '',
    }));

    const contractorCount = normalized.filter((i) => i.role === 'contractor').length;
    if (roleFilter) normalized = normalized.filter((i) => i.role === roleFilter);
    if (actionFilter) normalized = normalized.filter((i) => i.action === actionFilter);
    if (buildingFilter) {
      normalized = normalized.filter((i) => String(i.buildingId) === buildingFilter);
    }

    res.json({
      total: normalized.length,
      contractorCount,
      items: normalized.slice(0, limit),
    });
  });

  app.post('/api/changelog/clear', async (req, res) => {
    if (!(await requireOwner(req, res))) return;
    await clearChangeLog();
    res.json({ ok: true });
  });

  app.post('/api/reset-all', async (req, res) => {
    if (!(await requireOwner(req, res))) return;
    try {
      const entries = await fsp.readdir(STORAGE_DIR, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.name === 'owner_config.json') continue;
        await fsp.rm(path.join(STORAGE_DIR, entry.name), { recursive: true, force: true });
      }
      await clearChangeLog();
      await initializeStorageFolders();
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/api/search', async (req, res) => {
    try {
      const data = await searchAll(req.query.q, req.query.dateRange);
      res.json(data);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/api/issues', async (req, res) => {
    try {
      const data = await getIssuesFeed();
      res.json(data);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/api/analytics', async (req, res) => {
    try {
      const perFloor = Number(req.query.perFloor) || 8;
      const data = await getAnalyticsData(perFloor);
      res.json(data);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/api/export-feed', async (req, res) => {
    try {
      const format = (req.query.format || 'json').toLowerCase();
      const rows = await getFlatExportFeed();
      if (format === 'csv') {
        const headers = [
          'Корпус',
          'Квартира',
          'Статус',
          'Особые отметки',
          'Дефект',
          'Чужой склад (материал)',
          'Чужой склад (чей)',
          'Срок освобождения',
          'Ключ у кого',
          'Опечатана',
          'Дата осмотра',
          'Фото шт',
          'Примечание',
          'Обновлено',
        ];
        const lines = [
          headers.join(';'),
          ...rows.map((r) =>
            [
              r.buildingName,
              r.apartmentNumber,
              r.status,
              r.flags.join(', '),
              (r.defects || []).join(', '),
              r.storageMaterial,
              r.storageOwner,
              r.storageDeadline,
              r.keyHolder,
              r.sealed ? 'Да' : 'Нет',
              r.inspectedAt,
              r.photoCount,
              r.note,
              r.updatedAt,
            ]
              .map(csvEscape)
              .join(';')
          ),
        ];
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', 'attachment; filename="don_feed.csv"');
        return res.send('\uFEFF' + lines.join('\r\n'));
      }
      res.json({ generatedAt: new Date().toISOString(), count: rows.length, rows });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/api/trash', async (req, res) => {
    if (denyContractorOrViewer(req, res)) return;
    try {
      const items = await listAllTrash();
      res.json({ items });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/trash/restore', async (req, res) => {
    if (denyContractorOrViewer(req, res)) return;
    try {
      const { buildingId, apartmentNumber, photoId } = req.body || {};
      const meta = await restoreTrashedPhoto(buildingId, apartmentNumber, photoId);
      await appendChangeEvents([
        {
          ...req.actorInfo,
          buildingId,
          apartmentNumber,
          category: 'photo',
          action: 'Восстановлено фото из корзины',
          field: 'trash',
          oldValue: photoId,
          newValue: 'активно',
        },
      ]);
      res.json(meta);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.delete('/api/trash', async (req, res) => {
    if (denyContractorOrViewer(req, res)) return;
    try {
      const { buildingId, apartmentNumber, photoId } = req.body || {};
      const meta = await purgeTrashedPhoto(buildingId, apartmentNumber, photoId);
      await appendChangeEvents([
        {
          ...req.actorInfo,
          buildingId,
          apartmentNumber,
          category: 'delete',
          action: 'Удалено навсегда из корзины',
          field: 'trash',
          oldValue: photoId,
          newValue: 'удалено',
        },
      ]);
      res.json(meta);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/cloud-push', async (req, res) => {
    try {
      const { endpoint, token, payload } = req.body || {};
      if (!endpoint) return res.status(400).json({ error: 'Не указан URL облачного хранилища' });
      const headers = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;
      const r = await fetch(endpoint, {
        method: 'PUT',
        headers,
        body: JSON.stringify(payload || { ping: true, ts: new Date().toISOString() }),
      });
      if (!r.ok) {
        return res.status(502).json({ error: `Облако вернуло статус ${r.status}` });
      }
      res.json({ ok: true, status: r.status });
    } catch (err) {
      res.status(502).json({ error: err.message });
    }
  });

  app.get('/api/buildings/:buildingId/apartments', async (req, res) => {
    try {
      const data = await getBuildingSummary(req.params.buildingId);
      res.json(data);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/buildings/:buildingId/batch-update', async (req, res) => {
    if (denyContractorOrViewer(req, res)) return;
    try {
      const { apartments = [], patch = {} } = req.body || {};
      const updated = await batchUpdateApartments(req.params.buildingId, apartments, patch);
      await appendChangeEvents([
        {
          ...req.actorInfo,
          buildingId: req.params.buildingId,
          category: 'status',
          action: `Массовое обновление (${updated.length} кв.)`,
          field: 'batch',
          oldValue: apartments.slice(0, 10).join(', '),
          newValue: JSON.stringify(patch),
        },
      ]);
      res.json({ updatedCount: updated.length });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/buildings/:buildingId/copy-template', async (req, res) => {
    if (denyContractorOrViewer(req, res)) return;
    try {
      const { fromApt, toApts = [] } = req.body || {};
      const result = await copyApartmentTemplate(req.params.buildingId, fromApt, toApts);
      await appendChangeEvents([
        {
          ...req.actorInfo,
          buildingId: req.params.buildingId,
          apartmentNumber: fromApt,
          category: 'meta',
          action: `Копирование шаблона в ${result.copiedCount} кв.`,
          field: 'template',
          oldValue: `Кв. ${fromApt}`,
          newValue: toApts.join(', '),
        },
      ]);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.get('/api/buildings/:buildingId/report-data', async (req, res) => {
    try {
      const b = getBuilding(req.params.buildingId);
      if (!b) return res.status(404).json({ error: 'Корпус не найден' });
      const onlyWithPhotos = req.query.onlyWithPhotos !== 'false';
      const aptFilter = req.query.apartments
        ? new Set(String(req.query.apartments).split(',').map((x) => Number(x.trim())))
        : null;
      const statusFilter = req.query.status || null;
      const flagFilter = req.query.flag || null;

      const items = [];
      for (let apt = b.from; apt <= b.to; apt++) {
        if (aptFilter && !aptFilter.has(apt)) continue;
        const meta = await readApartmentMeta(b.id, apt);
        if (statusFilter && meta.status !== statusFilter) continue;
        if (flagFilter && !meta.flags.includes(flagFilter)) continue;
        if (onlyWithPhotos && meta.photos.length === 0 && !meta.note && meta.flags.length === 0) {
          continue;
        }
        const folderPrefix = `/media/korpus-${b.id}/kv-${String(apt).padStart(3, '0')}`;
        items.push({
          ...meta,
          buildingName: b.name,
          photos: meta.photos.map((p) => ({
            ...p,
            url: `${folderPrefix}/${encodeURIComponent(p.filename)}`,
          })),
        });
      }
      res.json({ building: b, apartments: items });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/api/buildings/:buildingId/apartments/:aptNum', async (req, res) => {
    try {
      const { buildingId, aptNum } = req.params;
      if (!isValidApartment(buildingId, aptNum)) {
        return res.status(404).json({ error: 'Квартира не найдена в этом корпусе' });
      }
      const building = getBuilding(buildingId);
      const meta = await readApartmentMeta(buildingId, aptNum);
      const folderName = `korpus-${building.id}/kv-${String(meta.apartmentNumber).padStart(3, '0')}`;
      const photos = meta.photos.map((p) => ({
        ...p,
        url: `/media/${folderName}/${encodeURIComponent(p.filename)}`,
      }));
      res.json({
        building,
        folderName,
        ...meta,
        photos,
      });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/buildings/:buildingId/apartments/:aptNum/lock', (req, res) => {
    const { buildingId, aptNum } = req.params;
    const { deviceId, actor } = req.body || {};
    const status = acquireLock(buildingId, aptNum, { deviceId, actor });
    res.json(status);
  });

  app.delete('/api/buildings/:buildingId/apartments/:aptNum/lock', (req, res) => {
    const { buildingId, aptNum } = req.params;
    releaseLock(buildingId, aptNum, req.query.deviceId);
    res.json({ ok: true });
  });

  app.patch('/api/buildings/:buildingId/apartments/:aptNum', async (req, res) => {
    if (denyContractorOrViewer(req, res)) return;
    try {
      const { buildingId, aptNum } = req.params;
      const before = await readApartmentMeta(buildingId, aptNum);
      const patch = req.body || {};
      const updated = await updateApartmentInfo(buildingId, aptNum, patch);

      const events = [];
      const colorLabels = { red: 'Красный', orange: 'Оранжевый', green: 'Зелёный', '': 'Без цвета' };
      if (typeof patch.colorTag === 'string' && updated.colorTag !== (before.colorTag || '')) {
        events.push({
          ...req.actorInfo,
          buildingId,
          apartmentNumber: aptNum,
          category: 'meta',
          action: 'Изменено выделение цветом',
          field: 'colorTag',
          oldValue: colorLabels[before.colorTag || ''] || 'Без цвета',
          newValue: colorLabels[updated.colorTag || ''] || 'Без цвета',
        });
      }
      if (typeof patch.status === 'string' && patch.status !== before.status) {
        events.push({
          ...req.actorInfo,
          buildingId,
          apartmentNumber: aptNum,
          category: 'status',
          action: 'Изменён статус',
          field: 'status',
          oldValue: before.status,
          newValue: updated.status,
        });
      }
      if (Array.isArray(patch.flags)) {
        const prevStr = flagLabelsText(before.flags);
        const nextStr = flagLabelsText(updated.flags);
        if (prevStr !== nextStr) {
          events.push({
            ...req.actorInfo,
            buildingId,
            apartmentNumber: aptNum,
            category: 'flag',
            action: 'Изменены особые отметки',
            field: 'flags',
            oldValue: prevStr || 'нет',
            newValue: nextStr || 'нет',
          });
        }
      }
      if (Array.isArray(patch.defects)) {
        const defectText = (arr = []) =>
          arr.map((id) => APARTMENT_DEFECTS.find((d) => d.id === id)?.label || id).join(', ');
        const prevDef = defectText(before.defects);
        const nextDef = defectText(updated.defects);
        if (prevDef !== nextDef) {
          events.push({
            ...req.actorInfo,
            buildingId,
            apartmentNumber: aptNum,
            category: 'flag',
            action: 'Изменены дефекты',
            field: 'defects',
            oldValue: prevDef || 'нет',
            newValue: nextDef || 'нет',
          });
        }
      }
      if (typeof patch.note === 'string' && patch.note !== before.note) {
        events.push({
          ...req.actorInfo,
          buildingId,
          apartmentNumber: aptNum,
          category: 'meta',
          action: 'Изменено примечание',
          field: 'note',
          oldValue: before.note || '—',
          newValue: updated.note || '—',
        });
      }
      if (typeof patch.sealed === 'boolean' && patch.sealed !== Boolean(before.sealed)) {
        events.push({
          ...req.actorInfo,
          buildingId,
          apartmentNumber: aptNum,
          category: 'meta',
          action: patch.sealed ? 'Дверь опечатана' : 'Пломба снята',
          field: 'sealed',
          oldValue: before.sealed ? 'Да' : 'Нет',
          newValue: updated.sealed ? 'Да' : 'Нет',
        });
      }
      if (patch.keyInfo && JSON.stringify(patch.keyInfo) !== JSON.stringify(before.keyInfo)) {
        events.push({
          ...req.actorInfo,
          buildingId,
          apartmentNumber: aptNum,
          category: 'meta',
          action: 'Обновлён журнал ключа',
          field: 'keyInfo',
          oldValue: before.keyInfo?.holder || '—',
          newValue: updated.keyInfo?.holder || '—',
        });
      }
      if (patch.storageInfo && JSON.stringify(patch.storageInfo) !== JSON.stringify(before.storageInfo)) {
        events.push({
          ...req.actorInfo,
          buildingId,
          apartmentNumber: aptNum,
          category: 'meta',
          action: 'Обновлён реестр склада',
          field: 'storageInfo',
          oldValue: before.storageInfo?.material || '—',
          newValue: `${updated.storageInfo?.material || ''} (${updated.storageInfo?.owner || ''})`,
        });
      }
      if (patch.signatures) {
        events.push({
          ...req.actorInfo,
          buildingId,
          apartmentNumber: aptNum,
          category: 'meta',
          action: 'Подписан акт осмотра',
          field: 'signatures',
          oldValue: '',
          newValue: 'Электронная подпись',
        });
      }
      if (events.length > 0) await appendChangeEvents(events);
      res.json(updated);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/buildings/:buildingId/apartments/:aptNum/comments', async (req, res) => {
    if (req.actorInfo.role === 'viewer') {
      return res.status(403).json({ error: 'Режим только просмотра' });
    }
    try {
      const { buildingId, aptNum } = req.params;
      const meta = await addApartmentComment(buildingId, aptNum, req.body || {});
      await appendChangeEvents([
        {
          ...req.actorInfo,
          buildingId,
          apartmentNumber: aptNum,
          category: 'comment',
          action: 'Новое сообщение в чате',
          field: 'comment',
          oldValue: '',
          newValue: req.body?.text || '',
        },
      ]);
      res.json(meta);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/buildings/:buildingId/apartments/:aptNum/photos', (req, res) => {
    if (req.actorInfo.role === 'viewer') {
      return res.status(403).json({ error: 'Режим только просмотра' });
    }
    upload.array('photos', 50)(req, res, async (uploadErr) => {
      if (uploadErr) {
        return res.status(400).json({ error: uploadErr.message });
      }
      try {
        const { buildingId, aptNum } = req.params;
        const role = typeof req.body?.role === 'string' ? req.body.role : 'normal';
        if (req.actorInfo.role === 'contractor' && role !== 'after') {
          return res.status(403).json({ error: 'Подрядчик может загружать только фото «Стало» (исправлено)' });
        }
        const files = req.files || [];
        if (files.length === 0) {
          return res.status(400).json({ error: 'Файлы не выбраны' });
        }
        const normalizedFiles = files.map((f) => ({
          ...f,
          originalname: decodeOriginalName(f.originalname),
        }));

        const caption = typeof req.body?.caption === 'string' ? req.body.caption : '';
        const tag = typeof req.body?.tag === 'string' ? req.body.tag : 'Общий вид';
        const room = typeof req.body?.room === 'string' ? req.body.room : 'Общее';
        const pairId = typeof req.body?.pairId === 'string' && req.body.pairId ? req.body.pairId : null;

        let perFileCaptions = null;
        let exifList = [];
        let qualityList = [];
        try {
          if (typeof req.body?.captions === 'string') perFileCaptions = JSON.parse(req.body.captions);
        } catch { /* ignore */ }
        try {
          if (typeof req.body?.exifList === 'string') exifList = JSON.parse(req.body.exifList);
        } catch { /* ignore */ }
        try {
          if (typeof req.body?.qualityList === 'string') qualityList = JSON.parse(req.body.qualityList);
        } catch { /* ignore */ }

        const { added } = await addPhotosToApartment(buildingId, aptNum, normalizedFiles, {
          caption,
          tag,
          room,
          role,
          pairId,
          exifList,
          qualityList,
        });

        if (Array.isArray(perFileCaptions) && perFileCaptions.length > 0) {
          const updates = added
            .map((photo, idx) => ({
              id: photo.id,
              caption: typeof perFileCaptions[idx] === 'string' ? perFileCaptions[idx] : photo.caption,
            }))
            .filter((u) => u.caption !== undefined);
          if (updates.length > 0) {
            await batchUpdateCaptions(buildingId, aptNum, updates);
          }
        }

        await appendChangeEvents([
          {
            ...req.actorInfo,
            buildingId,
            apartmentNumber: aptNum,
            category: 'photo',
            action: role === 'after' ? `Добавлено фото «Стало» (${added.length})` : `Загружено файлов (${added.length})`,
            field: 'photos',
            oldValue: '',
            newValue: `${tag}${perFileCaptions?.[0] ? `: ${perFileCaptions[0]}` : ''}`,
          },
        ]);

        const fresh = await readApartmentMeta(buildingId, aptNum);
        const folderName = `korpus-${Number(buildingId)}/kv-${String(Number(aptNum)).padStart(3, '0')}`;
        res.json({
          addedCount: added.length,
          apartment: {
            ...fresh,
            folderName,
            photos: fresh.photos.map((p) => ({
              ...p,
              url: `/media/${folderName}/${encodeURIComponent(p.filename)}`,
            })),
          },
        });
      } catch (err) {
        res.status(400).json({ error: err.message });
      }
    });
  });

  app.put('/api/buildings/:buildingId/apartments/:aptNum/photos/:photoId/image', (req, res) => {
    if (denyContractorOrViewer(req, res)) return;
    upload.single('photo')(req, res, async (uploadErr) => {
      if (uploadErr) return res.status(400).json({ error: uploadErr.message });
      try {
        if (!req.file) return res.status(400).json({ error: 'Файл не передан' });
        const { buildingId, aptNum, photoId } = req.params;
        const updated = await replacePhotoFile(buildingId, aptNum, photoId, req.file);
        await appendChangeEvents([
          {
            ...req.actorInfo,
            buildingId,
            apartmentNumber: aptNum,
            category: 'photo',
            action: 'Изображение изменено (поворот/штамп/разметка)',
            field: photoId,
            oldValue: '',
            newValue: updated.filename,
          },
        ]);
        res.json(updated);
      } catch (err) {
        res.status(400).json({ error: err.message });
      }
    });
  });

  app.post('/api/buildings/:buildingId/apartments/:aptNum/photos/:photoId/copy', async (req, res) => {
    if (denyContractorOrViewer(req, res)) return;
    try {
      const { buildingId, aptNum, photoId } = req.params;
      const targets = Array.isArray(req.body?.targets) ? req.body.targets : [];
      const result = await copyPhotoToApartments(buildingId, aptNum, photoId, targets);
      await appendChangeEvents([
        {
          ...req.actorInfo,
          buildingId,
          apartmentNumber: aptNum,
          category: 'photo',
          action: `Фото скопировано в ${result.copiedCount} кв.`,
          field: photoId,
          oldValue: `Кв. ${aptNum}`,
          newValue: targets.join(', '),
        },
      ]);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/buildings/:buildingId/apartments/:aptNum/photos/reorder', async (req, res) => {
    if (denyContractorOrViewer(req, res)) return;
    try {
      const { buildingId, aptNum } = req.params;
      const orderedIds = Array.isArray(req.body?.orderedIds) ? req.body.orderedIds : [];
      const meta = await reorderPhotos(buildingId, aptNum, orderedIds);
      res.json(meta);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.patch('/api/buildings/:buildingId/apartments/:aptNum/photos/:photoId', async (req, res) => {
    if (denyContractorOrViewer(req, res)) return;
    try {
      const { buildingId, aptNum, photoId } = req.params;
      const beforeMeta = await readApartmentMeta(buildingId, aptNum);
      const beforePhoto = beforeMeta.photos.find((p) => p.id === photoId);
      const updated = await updatePhotoMeta(buildingId, aptNum, photoId, req.body || {});
      await appendChangeEvents([
        {
          ...req.actorInfo,
          buildingId,
          apartmentNumber: aptNum,
          category: 'meta',
          action: 'Изменена подпись/тег фото',
          field: 'caption',
          oldValue: beforePhoto?.caption || '—',
          newValue: `${updated.tag}: ${updated.caption || '—'}`,
        },
      ]);
      res.json(updated);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/buildings/:buildingId/apartments/:aptNum/photos/batch-captions', async (req, res) => {
    if (denyContractorOrViewer(req, res)) return;
    try {
      const { buildingId, aptNum } = req.params;
      const updates = Array.isArray(req.body?.updates) ? req.body.updates : [];
      const meta = await batchUpdateCaptions(buildingId, aptNum, updates);
      await appendChangeEvents([
        {
          ...req.actorInfo,
          buildingId,
          apartmentNumber: aptNum,
          category: 'meta',
          action: `Массовое обновление подписей (${updates.length})`,
          field: 'captions',
          oldValue: '',
          newValue: updates[0]?.caption || '',
        },
      ]);
      res.json(meta);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.delete('/api/buildings/:buildingId/apartments/:aptNum/photos/:photoId', async (req, res) => {
    if (denyContractorOrViewer(req, res)) return;
    try {
      const { buildingId, aptNum, photoId } = req.params;
      const softDelete = req.query.soft === 'true';
      const result = await deletePhoto(buildingId, aptNum, photoId, softDelete);
      await appendChangeEvents([
        {
          ...req.actorInfo,
          buildingId,
          apartmentNumber: aptNum,
          category: 'delete',
          action: softDelete ? 'Файл перемещён в корзину' : 'Файл удалён',
          field: 'photos',
          oldValue: result.removed?.caption || result.removed?.originalName || photoId,
          newValue: softDelete ? 'корзина' : 'удалён',
        },
      ]);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.get('/api/buildings/:buildingId/apartments/:aptNum/photos/:photoId/download', async (req, res) => {
    try {
      const { buildingId, aptNum, photoId } = req.params;
      const structured = req.query.structured === 'true';
      const meta = await readApartmentMeta(buildingId, aptNum);
      const idx = meta.photos.findIndex((p) => p.id === photoId);
      if (idx === -1) return res.status(404).json({ error: 'Фото не найдено' });
      const photo = meta.photos[idx];
      const filePath = path.join(getApartmentDir(buildingId, aptNum), photo.filename);
      if (!fs.existsSync(filePath)) {
        return res.status(404).json({ error: 'Файл не найден на диске' });
      }
      const downloadName = buildDownloadPhotoName(aptNum, photo, idx, structured ? buildingId : null);
      res.download(filePath, downloadName);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.get('/api/buildings/:buildingId/apartments/:aptNum/export-zip', async (req, res) => {
    try {
      const { buildingId, aptNum } = req.params;
      if (!isValidApartment(buildingId, aptNum)) {
        return res.status(404).json({ error: 'Квартира не найдена' });
      }
      const building = getBuilding(buildingId);
      const meta = await readApartmentMeta(buildingId, aptNum);
      const aptDir = getApartmentDir(buildingId, aptNum);

      const asciiName = `Korpus_${building.id}_Kv_${aptNum}.zip`;
      const utf8Name = `Корпус_${building.id}_Кв_${aptNum}.zip`;
      setZipHeaders(res, asciiName, utf8Name);

      const archive = new ZipArchive({ zlib: { level: 6 } });
      archive.on('error', (err) => {
        if (!res.headersSent) res.status(500).end(err.message);
      });
      archive.pipe(res);

      const folderLabel = `Корпус ${building.id} - Квартира ${aptNum}`;
      const usedNames = new Set();

      meta.photos.forEach((p, idx) => {
        const filePath = path.join(aptDir, p.filename);
        if (!fs.existsSync(filePath)) return;
        let outName = buildDownloadPhotoName(aptNum, p, idx, building.id);
        while (usedNames.has(outName)) {
          const ext = path.extname(outName);
          outName = `${path.basename(outName, ext)}_${idx}${ext}`;
        }
        usedNames.add(outName);
        archive.file(filePath, { name: `${folderLabel}/${outName}` });
      });

      archive.append(buildApartmentCaptionsTxt(building, meta), {
        name: `${folderLabel}/подписи.txt`,
      });
      archive.append(buildApartmentOfflineHtml(building, meta), {
        name: `${folderLabel}/отчёт.html`,
      });

      await archive.finalize();
    } catch (err) {
      if (!res.headersSent) res.status(500).json({ error: err.message });
    }
  });

  app.get('/api/buildings/:buildingId/export-zip', async (req, res) => {
    try {
      const building = getBuilding(req.params.buildingId);
      if (!building) return res.status(404).json({ error: 'Корпус не найден' });
      const onlyWithPhotos = req.query.onlyWithPhotos !== 'false';
      const aptFilter = req.query.apartments
        ? new Set(String(req.query.apartments).split(',').map((x) => Number(x.trim())))
        : null;
      const statusFilter = req.query.status || null;
      const flagFilter = req.query.flag || null;

      const asciiName = `Korpus_${building.id}_otchet.zip`;
      const utf8Name = `Корпус_${building.id}_отчёт.zip`;
      setZipHeaders(res, asciiName, utf8Name);

      const archive = new ZipArchive({ zlib: { level: 6 } });
      archive.on('error', (err) => {
        if (!res.headersSent) res.status(500).end(err.message);
      });
      archive.pipe(res);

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

      for (let apt = building.from; apt <= building.to; apt++) {
        if (aptFilter && !aptFilter.has(apt)) continue;
        const meta = await readApartmentMeta(building.id, apt);
        if (statusFilter && meta.status !== statusFilter) continue;
        if (flagFilter && !meta.flags.includes(flagFilter)) continue;
        if (onlyWithPhotos && meta.photos.length === 0 && !aptFilter && !flagFilter && !statusFilter) {
          continue;
        }

        const aptFolder = `Корпус ${building.id}/Квартира ${String(apt).padStart(3, '0')}`;
        const aptDir = getApartmentDir(building.id, apt);
        const usedNames = new Set();

        meta.photos.forEach((p, idx) => {
          const filePath = path.join(aptDir, p.filename);
          if (!fs.existsSync(filePath)) return;
          let outName = buildDownloadPhotoName(apt, p, idx, building.id);
          while (usedNames.has(outName)) {
            const ext = path.extname(outName);
            outName = `${path.basename(outName, ext)}_${idx}${ext}`;
          }
          usedNames.add(outName);
          archive.file(filePath, { name: `${aptFolder}/${outName}` });

          csvRows.push(
            [
              building.name,
              apt,
              meta.status,
              flagLabelsText(meta.flags),
              meta.sealed ? 'Да' : 'Нет',
              meta.inspector || '',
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

        archive.append(buildApartmentCaptionsTxt(building, meta), {
          name: `${aptFolder}/подписи.txt`,
        });
        if (meta.photos.length > 0) {
          archive.append(buildApartmentOfflineHtml(building, meta), {
            name: `${aptFolder}/отчёт.html`,
          });
        }
      }

      archive.append('\uFEFF' + csvRows.join('\r\n'), {
        name: `Корпус ${building.id}/опись_подписей.csv`,
      });

      await archive.finalize();
    } catch (err) {
      if (!res.headersSent) res.status(500).json({ error: err.message });
    }
  });

  app.get('/api/export-zip', async (req, res) => {
    try {
      const onlyWithPhotos = req.query.onlyWithPhotos !== 'false';
      setZipHeaders(res, 'Vse_korpusa_otchet.zip', 'Все_корпуса_фотоотчёт.zip');

      const archive = new ZipArchive({ zlib: { level: 6 } });
      archive.on('error', (err) => {
        if (!res.headersSent) res.status(500).end(err.message);
      });
      archive.pipe(res);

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

      for (const building of BUILDINGS) {
        for (let apt = building.from; apt <= building.to; apt++) {
          const meta = await readApartmentMeta(building.id, apt);
          if (onlyWithPhotos && meta.photos.length === 0 && meta.flags.length === 0) continue;

          const aptFolder = `Корпус ${building.id}/Квартира ${String(apt).padStart(3, '0')}`;
          const aptDir = getApartmentDir(building.id, apt);
          const usedNames = new Set();

          meta.photos.forEach((p, idx) => {
            const filePath = path.join(aptDir, p.filename);
            if (!fs.existsSync(filePath)) return;
            let outName = buildDownloadPhotoName(apt, p, idx, building.id);
            while (usedNames.has(outName)) {
              const ext = path.extname(outName);
              outName = `${path.basename(outName, ext)}_${idx}${ext}`;
            }
            usedNames.add(outName);
            archive.file(filePath, { name: `${aptFolder}/${outName}` });

            csvRows.push(
              [
                building.name,
                apt,
                meta.status,
                flagLabelsText(meta.flags),
                meta.sealed ? 'Да' : 'Нет',
                meta.inspector || '',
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

          archive.append(buildApartmentCaptionsTxt(building, meta), {
            name: `${aptFolder}/подписи.txt`,
          });
          if (meta.photos.length > 0) {
            archive.append(buildApartmentOfflineHtml(building, meta), {
              name: `${aptFolder}/отчёт.html`,
            });
          }
        }
      }

      archive.append('\uFEFF' + csvRows.join('\r\n'), {
        name: 'опись_подписей.csv',
      });

      await archive.finalize();
    } catch (err) {
      if (!res.headersSent) res.status(500).json({ error: err.message });
    }
  });

  if (IS_PROD) {
    const distDir = path.join(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      root: ROOT_DIR,
      server: {
        middlewareMode: true,
        allowedHosts: true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Фотоотчётность запущена на http://0.0.0.0:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Ошибка запуска сервера:', err);
  process.exit(1);
});
