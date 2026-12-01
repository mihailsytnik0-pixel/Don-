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
  PHOTO_TAGS,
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
  addPhotosToApartment,
  updatePhotoMeta,
  batchUpdateCaptions,
  deletePhoto,
  getApartmentDir,
  buildDownloadPhotoName,
  buildApartmentCaptionsTxt,
  buildApartmentOfflineHtml,
} from './storage.js';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

function decodeOriginalName(name) {
  if (!name) return 'photo.jpg';
  try {
    // Handle latin1-encoded UTF-8 filenames sent by some browsers/multipart parsers
    if (/[\u0080-\u00ff]/.test(name) && !/[\u0400-\u04ff]/.test(name)) {
      return Buffer.from(name, 'latin1').toString('utf8');
    }
  } catch {
    // fallback
  }
  return name;
}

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
    const allowedExt = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.heic', '.heif', '.bmp'].includes(ext)
      ? ext
      : '.jpg';
    const stamp = Date.now();
    const rand = crypto.randomBytes(4).toString('hex');
    cb(null, `img_${stamp}_${rand}${allowedExt}`);
  },
});

const upload = multer({
  storage: uploadStorage,
  limits: {
    fileSize: 25 * 1024 * 1024, // 25 MB per photo
    files: 50,
  },
  fileFilter: (req, file, cb) => {
    if (file.mimetype && file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Допускаются только файлы изображений (JPG, PNG, WEBP и др.)'));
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

async function createApp() {
  await initializeStorageFolders();

  const app = express();
  app.use(express.json({ limit: '5mb' }));

  // Serve stored photos directly
  app.use('/media', express.static(STORAGE_DIR, { maxAge: '1h' }));

  // Overview of all buildings and config
  app.get('/api/overview', async (req, res) => {
    try {
      const buildings = await getAllBuildingsOverview();
      res.json({
        buildings,
        statuses: APARTMENT_STATUSES,
        tags: PHOTO_TAGS,
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // List apartments for a building
  app.get('/api/buildings/:buildingId/apartments', async (req, res) => {
    try {
      const data = await getBuildingSummary(req.params.buildingId);
      res.json(data);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  // Printable report data for entire building (apartments that have photos or notes)
  app.get('/api/buildings/:buildingId/report-data', async (req, res) => {
    try {
      const b = getBuilding(req.params.buildingId);
      if (!b) return res.status(404).json({ error: 'Корпус не найден' });
      const onlyWithPhotos = req.query.onlyWithPhotos !== 'false';
      const items = [];
      for (let apt = b.from; apt <= b.to; apt++) {
        const meta = await readApartmentMeta(b.id, apt);
        if (onlyWithPhotos && meta.photos.length === 0 && !meta.note) continue;
        const folderPrefix = `/media/korpus-${b.id}/kv-${String(apt).padStart(3, '0')}`;
        items.push({
          ...meta,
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

  // Single apartment folder details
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

  // Update apartment status / note
  app.patch('/api/buildings/:buildingId/apartments/:aptNum', async (req, res) => {
    try {
      const { buildingId, aptNum } = req.params;
      const updated = await updateApartmentInfo(buildingId, aptNum, req.body || {});
      res.json(updated);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  // Upload photos into apartment folder
  app.post('/api/buildings/:buildingId/apartments/:aptNum/photos', (req, res) => {
    upload.array('photos', 50)(req, res, async (uploadErr) => {
      if (uploadErr) {
        return res.status(400).json({ error: uploadErr.message });
      }
      try {
        const { buildingId, aptNum } = req.params;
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

        let perFileCaptions = null;
        if (typeof req.body?.captions === 'string') {
          try {
            perFileCaptions = JSON.parse(req.body.captions);
          } catch {
            perFileCaptions = null;
          }
        }

        const { meta, added } = await addPhotosToApartment(buildingId, aptNum, normalizedFiles, {
          caption,
          tag,
        });

        // Apply per-file captions if provided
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

  // Update single photo caption / tag
  app.patch('/api/buildings/:buildingId/apartments/:aptNum/photos/:photoId', async (req, res) => {
    try {
      const { buildingId, aptNum, photoId } = req.params;
      const updated = await updatePhotoMeta(buildingId, aptNum, photoId, req.body || {});
      res.json(updated);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  // Batch update captions / tags
  app.post('/api/buildings/:buildingId/apartments/:aptNum/photos/batch-captions', async (req, res) => {
    try {
      const { buildingId, aptNum } = req.params;
      const updates = Array.isArray(req.body?.updates) ? req.body.updates : [];
      const meta = await batchUpdateCaptions(buildingId, aptNum, updates);
      res.json(meta);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  // Delete photo
  app.delete('/api/buildings/:buildingId/apartments/:aptNum/photos/:photoId', async (req, res) => {
    try {
      const { buildingId, aptNum, photoId } = req.params;
      const result = await deletePhoto(buildingId, aptNum, photoId);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  // Download single photo with clean descriptive filename
  app.get('/api/buildings/:buildingId/apartments/:aptNum/photos/:photoId/download', async (req, res) => {
    try {
      const { buildingId, aptNum, photoId } = req.params;
      const meta = await readApartmentMeta(buildingId, aptNum);
      const idx = meta.photos.findIndex((p) => p.id === photoId);
      if (idx === -1) return res.status(404).json({ error: 'Фото не найдено' });
      const photo = meta.photos[idx];
      const filePath = path.join(getApartmentDir(buildingId, aptNum), photo.filename);
      if (!fs.existsSync(filePath)) {
        return res.status(404).json({ error: 'Файл не найден на диске' });
      }
      const downloadName = buildDownloadPhotoName(aptNum, photo, idx);
      res.download(filePath, downloadName);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  // Export single apartment folder as ZIP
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
        let outName = buildDownloadPhotoName(aptNum, p, idx);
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

  // Export entire building as ZIP (with apartment folders + CSV summary)
  app.get('/api/buildings/:buildingId/export-zip', async (req, res) => {
    try {
      const building = getBuilding(req.params.buildingId);
      if (!building) return res.status(404).json({ error: 'Корпус не найден' });
      const onlyWithPhotos = req.query.onlyWithPhotos !== 'false';

      const asciiName = `Korpus_${building.id}_otchet.zip`;
      const utf8Name = `Корпус_${building.id}_отчёт.zip`;
      setZipHeaders(res, asciiName, utf8Name);

      const archive = new ZipArchive({ zlib: { level: 6 } });
      archive.on('error', (err) => {
        if (!res.headersSent) res.status(500).end(err.message);
      });
      archive.pipe(res);

      const csvRows = [
        ['Корпус', 'Квартира', 'Статус', 'Файл', 'Категория', 'Подпись', 'Дата загрузки'].join(';'),
      ];

      for (let apt = building.from; apt <= building.to; apt++) {
        const meta = await readApartmentMeta(building.id, apt);
        if (onlyWithPhotos && meta.photos.length === 0) continue;

        const aptFolder = `Корпус ${building.id}/Квартира ${String(apt).padStart(3, '0')}`;
        const aptDir = getApartmentDir(building.id, apt);
        const usedNames = new Set();

        meta.photos.forEach((p, idx) => {
          const filePath = path.join(aptDir, p.filename);
          if (!fs.existsSync(filePath)) return;
          let outName = buildDownloadPhotoName(apt, p, idx);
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
              outName,
              p.tag || '',
              p.caption || '',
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

  // Export ALL buildings as ZIP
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
        ['Корпус', 'Квартира', 'Статус', 'Файл', 'Категория', 'Подпись', 'Дата загрузки'].join(';'),
      ];

      for (const building of BUILDINGS) {
        for (let apt = building.from; apt <= building.to; apt++) {
          const meta = await readApartmentMeta(building.id, apt);
          if (onlyWithPhotos && meta.photos.length === 0) continue;

          const aptFolder = `Корпус ${building.id}/Квартира ${String(apt).padStart(3, '0')}`;
          const aptDir = getApartmentDir(building.id, apt);
          const usedNames = new Set();

          meta.photos.forEach((p, idx) => {
            const filePath = path.join(aptDir, p.filename);
            if (!fs.existsSync(filePath)) return;
            let outName = buildDownloadPhotoName(apt, p, idx);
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
                outName,
                p.tag || '',
                p.caption || '',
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
