import {
  localFetchOverview,
  localFetchBuildingApartments,
  localFetchApartmentDetail,
  localUpdateApartment,
  localAddComment,
  localBatchUpdateApartments,
  localUploadPhotos,
  localUpdatePhoto,
  localReplacePhotoFile,
  localCopyPhotoToApartments,
  localCopyApartmentTemplate,
  localReorderPhotos,
  localBatchUpdateCaptions,
  localDeletePhoto,
  localListTrash,
  localRestoreTrashedPhoto,
  localPurgeTrashedPhoto,
  localSearchAll,
  localGetIssuesFeed,
  localGetAnalyticsData,
  localGetFlatExportFeed,
  localFetchBuildingReportData,
  localDownloadSinglePhoto,
  localBuildApartmentZipBlob,
  localDownloadApartmentZip,
  localBuildBuildingZipBlob,
  localDownloadBuildingZip,
  localBuildAllZipBlob,
  localDownloadAllZip,
  localExportBackupJson,
  localExportBackupPayload,
  localImportBackupJson,
  localMergeBackupJson,
  localClearAllPhotos,
  localResetAllData,
  localEnqueueOfflineOp,
  localGetOfflineQueue,
  localRemoveOfflineOp,
  localGetChangelog,
  localClearChangelog,
  localExportContractorPackage,
  localImportContractorPackage,
} from './localStore.js';
import { blobToDataUrl, dataUrlToBlob, triggerBlobDownload } from './imageTools.js';
import { getDeviceId, loadSettings, resolveAccessState } from './utils.js';

let modePromise = null;
let detectedMode = null;

function getBaseUrl() {
  const s = loadSettings();
  return (s.apiBaseUrl || '').trim().replace(/\/+$/, '');
}

function authHeaders(extra = {}) {
  const s = loadSettings();
  const acc = resolveAccessState(s);
  const role =
    acc.accessMode === 'viewer'
      ? 'viewer'
      : acc.accessMode === 'contractor'
        ? 'contractor'
        : s.userRole || 'admin';
  const actor =
    s.inspectorName ||
    (role === 'viewer' ? 'Заказчик' : role === 'contractor' ? 'Подрядчик' : 'Владелец');
  const headers = {
    'x-actor': encodeURIComponent(actor),
    'x-role': role,
    'x-device-id': getDeviceId(),
    ...extra,
  };
  if (acc.accessMode === 'owner' && s.ownerKey) {
    headers['x-owner-key'] = s.ownerKey;
  }
  return headers;
}

function apiFetch(path, options = {}) {
  return fetch(apiUrl(path), {
    ...options,
    headers: authHeaders(options.headers || {}),
  });
}

export function resetApiModeDetection() {
  modePromise = null;
  detectedMode = null;
}

async function detectMode() {
  if (detectedMode) return detectedMode;
  if (!modePromise) {
    modePromise = (async () => {
      const base = getBaseUrl();
      try {
        const res = await fetch(`${base}/api/overview`, {
          headers: { Accept: 'application/json' },
        });
        const ct = res.headers.get('content-type') || '';
        if (res.ok && ct.includes('application/json')) {
          detectedMode = 'server';
          return 'server';
        }
      } catch {
        // ignore
      }
      detectedMode = 'local';
      return 'local';
    })();
  }
  return modePromise;
}

export function getStorageMode() {
  return detectedMode || 'server';
}

function apiUrl(path) {
  return `${getBaseUrl()}${path}`;
}

export async function fetchOverview() {
  const mode = await detectMode();
  if (mode === 'local') {
    const data = await localFetchOverview();
    return { ...data, storageMode: 'local' };
  }
  const res = await fetch(apiUrl('/api/overview'));
  if (!res.ok) throw new Error('Не удалось загрузить сводку по корпусам');
  const data = await res.json();
  return { ...data, storageMode: 'server' };
}

export async function fetchBuildingApartments(buildingId) {
  const mode = await detectMode();
  if (mode === 'local') return localFetchBuildingApartments(buildingId);
  const res = await fetch(apiUrl(`/api/buildings/${buildingId}/apartments`));
  if (!res.ok) throw new Error('Не удалось загрузить список квартир');
  return res.json();
}

export async function fetchApartmentDetail(buildingId, aptNum) {
  const mode = await detectMode();
  if (mode === 'local') return localFetchApartmentDetail(buildingId, aptNum);
  const res = await fetch(apiUrl(`/api/buildings/${buildingId}/apartments/${aptNum}`));
  if (!res.ok) throw new Error('Не удалось загрузить папку квартиры');
  const data = await res.json();
  const base = getBaseUrl();
  if (base && Array.isArray(data.photos)) {
    data.photos = data.photos.map((p) => ({
      ...p,
      url: p.url?.startsWith('http') ? p.url : `${base}${p.url}`,
    }));
  }
  return data;
}

export async function acquireApartmentLock(buildingId, aptNum, actor) {
  const mode = await detectMode();
  if (mode === 'local') return { lockedByOther: false };
  try {
    const res = await apiFetch(`/api/buildings/${buildingId}/apartments/${aptNum}/lock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId: getDeviceId(), actor }),
    });
    if (res.ok) return res.json();
  } catch {
    // ignore lock errors offline
  }
  return { lockedByOther: false };
}

export async function releaseApartmentLock(buildingId, aptNum) {
  const mode = await detectMode();
  if (mode === 'local') return;
  try {
    await apiFetch(
      `/api/buildings/${buildingId}/apartments/${aptNum}/lock?deviceId=${encodeURIComponent(getDeviceId())}`,
      { method: 'DELETE', keepalive: true }
    );
  } catch {
    // ignore
  }
}

export async function updateApartment(buildingId, aptNum, patch) {
  const mode = await detectMode();
  if (mode === 'local') return localUpdateApartment(buildingId, aptNum, patch);
  try {
    const res = await apiFetch(`/api/buildings/${buildingId}/apartments/${aptNum}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Не удалось обновить данные квартиры');
    }
    return res.json();
  } catch (err) {
    if (!navigator.onLine || err instanceof TypeError) {
      await localEnqueueOfflineOp({ type: 'patchApt', buildingId, aptNum, patch });
      return { queuedOffline: true };
    }
    throw err;
  }
}

export async function addApartmentComment(buildingId, aptNum, commentData) {
  const mode = await detectMode();
  if (mode === 'local') return localAddComment(buildingId, aptNum, commentData);
  const res = await apiFetch(`/api/buildings/${buildingId}/apartments/${aptNum}/comments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(commentData),
  });
  if (!res.ok) throw new Error('Не удалось добавить комментарий');
  return res.json();
}

export async function batchUpdateApartments(buildingId, apartments, patch) {
  const mode = await detectMode();
  if (mode === 'local') return localBatchUpdateApartments(buildingId, apartments, patch);
  const res = await apiFetch(`/api/buildings/${buildingId}/batch-update`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ apartments, patch }),
  });
  if (!res.ok) throw new Error('Не удалось массово обновить квартиры');
  return res.json();
}

export async function copyApartmentTemplate(buildingId, fromApt, toApts) {
  const mode = await detectMode();
  if (mode === 'local') return localCopyApartmentTemplate(buildingId, fromApt, toApts);
  const res = await apiFetch(`/api/buildings/${buildingId}/copy-template`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fromApt, toApts }),
  });
  if (!res.ok) throw new Error('Не удалось скопировать шаблон квартиры');
  return res.json();
}

export async function uploadApartmentPhotos(buildingId, aptNum, items, defaultTag, meta = {}) {
  const mode = await detectMode();
  if (mode === 'local') return localUploadPhotos(buildingId, aptNum, items, defaultTag, meta);
  const form = new FormData();
  form.append('tag', defaultTag || 'Общий вид');
  form.append('room', meta.room || 'Общее');
  form.append('role', meta.role || 'normal');
  if (meta.pairId) form.append('pairId', meta.pairId);
  form.append('captions', JSON.stringify(items.map((item) => item.caption || '')));
  form.append('exifList', JSON.stringify(items.map((item) => item.exif || null)));
  form.append('qualityList', JSON.stringify(items.map((item) => item.qualityFlags || [])));
  for (const item of items) {
    form.append('photos', item.file);
  }
  try {
    const res = await apiFetch(`/api/buildings/${buildingId}/apartments/${aptNum}/photos`, {
      method: 'POST',
      body: form,
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Ошибка загрузки фотографий');
    return data;
  } catch (err) {
    if (!navigator.onLine || err instanceof TypeError) {
      const serialized = [];
      for (const item of items) {
        serialized.push({
          name: item.file.name,
          type: item.file.type,
          caption: item.caption || '',
          exif: item.exif || null,
          qualityFlags: item.qualityFlags || [],
          dataUrl: await blobToDataUrl(item.file),
        });
      }
      await localEnqueueOfflineOp({
        type: 'uploadPhotos',
        buildingId,
        aptNum,
        items: serialized,
        defaultTag,
        meta,
      });
      return { queuedOffline: true, addedCount: 0 };
    }
    throw err;
  }
}

export async function updatePhoto(buildingId, aptNum, photoId, patch) {
  const mode = await detectMode();
  if (mode === 'local') return localUpdatePhoto(buildingId, aptNum, photoId, patch);
  const res = await apiFetch(
    `/api/buildings/${buildingId}/apartments/${aptNum}/photos/${photoId}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }
  );
  if (!res.ok) throw new Error('Не удалось сохранить подпись');
  return res.json();
}

export async function replacePhotoImage(buildingId, aptNum, photoId, file) {
  const mode = await detectMode();
  if (mode === 'local') return localReplacePhotoFile(buildingId, aptNum, photoId, file);
  const form = new FormData();
  form.append('photo', file);
  const res = await apiFetch(
    `/api/buildings/${buildingId}/apartments/${aptNum}/photos/${photoId}/image`,
    { method: 'PUT', body: form }
  );
  if (!res.ok) throw new Error('Не удалось обновить изображение');
  return res.json();
}

export async function copyPhotoToApartments(buildingId, aptNum, photoId, targets) {
  const mode = await detectMode();
  if (mode === 'local') return localCopyPhotoToApartments(buildingId, aptNum, photoId, targets);
  const res = await apiFetch(
    `/api/buildings/${buildingId}/apartments/${aptNum}/photos/${photoId}/copy`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targets }),
    }
  );
  if (!res.ok) throw new Error('Не удалось скопировать фото в другие квартиры');
  return res.json();
}

export async function reorderPhotos(buildingId, aptNum, orderedIds) {
  const mode = await detectMode();
  if (mode === 'local') return localReorderPhotos(buildingId, aptNum, orderedIds);
  const res = await apiFetch(
    `/api/buildings/${buildingId}/apartments/${aptNum}/photos/reorder`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderedIds }),
    }
  );
  if (!res.ok) throw new Error('Не удалось изменить порядок фото');
  return res.json();
}

export async function batchUpdateCaptions(buildingId, aptNum, updates) {
  const mode = await detectMode();
  if (mode === 'local') return localBatchUpdateCaptions(buildingId, aptNum, updates);
  const res = await apiFetch(
    `/api/buildings/${buildingId}/apartments/${aptNum}/photos/batch-captions`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ updates }),
    }
  );
  if (!res.ok) throw new Error('Не удалось обновить подписи');
  return res.json();
}

export async function deletePhoto(buildingId, aptNum, photoId) {
  const soft = Boolean(loadSettings().softDeleteMode);
  const mode = await detectMode();
  if (mode === 'local') return localDeletePhoto(buildingId, aptNum, photoId, soft);
  const res = await apiFetch(
    `/api/buildings/${buildingId}/apartments/${aptNum}/photos/${photoId}?soft=${soft}`,
    { method: 'DELETE' }
  );
  if (!res.ok) throw new Error('Не удалось удалить фото');
  return res.json();
}

export async function fetchTrashItems() {
  const mode = await detectMode();
  if (mode === 'local') return localListTrash();
  const res = await apiFetch('/api/trash');
  if (!res.ok) throw new Error('Не удалось загрузить корзину');
  const data = await res.json();
  const base = getBaseUrl();
  return (data.items || []).map((t) => ({
    ...t,
    url: base && !t.url?.startsWith('http') ? `${base}${t.url}` : t.url,
  }));
}

export async function restoreTrashedPhoto(item) {
  const mode = await detectMode();
  if (mode === 'local') return localRestoreTrashedPhoto(item.id);
  const res = await apiFetch('/api/trash/restore', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      buildingId: item.buildingId,
      apartmentNumber: item.apartmentNumber,
      photoId: item.id,
    }),
  });
  if (!res.ok) throw new Error('Не удалось восстановить фото');
  return res.json();
}

export async function purgeTrashedPhoto(item) {
  const mode = await detectMode();
  if (mode === 'local') return localPurgeTrashedPhoto(item.id);
  const res = await apiFetch('/api/trash', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      buildingId: item.buildingId,
      apartmentNumber: item.apartmentNumber,
      photoId: item.id,
    }),
  });
  if (!res.ok) throw new Error('Не удалось удалить навсегда');
  return res.json();
}

export async function searchAll(query, dateRange = 'all') {
  const mode = await detectMode();
  if (mode === 'local') return localSearchAll(query, dateRange);
  const res = await fetch(
    apiUrl(`/api/search?q=${encodeURIComponent(query)}&dateRange=${encodeURIComponent(dateRange)}`)
  );
  if (!res.ok) throw new Error('Ошибка поиска');
  const data = await res.json();
  const base = getBaseUrl();
  if (base && Array.isArray(data.photos)) {
    data.photos = data.photos.map((p) => ({
      ...p,
      url: p.url?.startsWith('http') ? p.url : `${base}${p.url}`,
    }));
  }
  return data;
}

export async function fetchIssuesFeed() {
  const mode = await detectMode();
  if (mode === 'local') return localGetIssuesFeed();
  const res = await fetch(apiUrl('/api/issues'));
  if (!res.ok) throw new Error('Ошибка загрузки ленты замечаний');
  const data = await res.json();
  const base = getBaseUrl();
  if (base && Array.isArray(data.defectPhotos)) {
    data.defectPhotos = data.defectPhotos.map((p) => ({
      ...p,
      url: p.url?.startsWith('http') ? p.url : `${base}${p.url}`,
    }));
  }
  return data;
}

export async function fetchAnalyticsData(perFloor = 8) {
  const mode = await detectMode();
  if (mode === 'local') return localGetAnalyticsData(perFloor);
  const res = await fetch(apiUrl(`/api/analytics?perFloor=${perFloor}`));
  if (!res.ok) throw new Error('Не удалось загрузить аналитику');
  return res.json();
}

export async function downloadFeedFile(format = 'csv') {
  const mode = await detectMode();
  if (mode === 'server') {
    triggerUrlDownload(apiUrl(`/api/export-feed?format=${format}`));
    return;
  }
  const rows = await localGetFlatExportFeed();
  if (format === 'json') {
    const blob = new Blob([JSON.stringify({ generatedAt: new Date().toISOString(), rows }, null, 2)], {
      type: 'application/json',
    });
    triggerBlobDownload(blob, 'don_feed.json');
    return;
  }
  const esc = (v) => {
    const s = String(v ?? '');
    return /[;"\n\r,]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const headers = [
    'Корпус',
    'Квартира',
    'Статус',
    'Особые отметки',
    'Детали двери',
    'Детали окна',
    'Чужой склад (материал)',
    'Чужой склад (чей)',
    'Срок освобождения',
    'Ключ у кого',
    'Опечатана',
    'Проверяющий',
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
        r.doorDefectDetails.join(', '),
        r.windowDetails.join(', '),
        r.storageMaterial,
        r.storageOwner,
        r.storageDeadline,
        r.keyHolder,
        r.sealed ? 'Да' : 'Нет',
        r.inspector,
        r.inspectedAt,
        r.photoCount,
        r.note,
        r.updatedAt,
      ]
        .map(esc)
        .join(';')
    ),
  ];
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  triggerBlobDownload(blob, 'don_feed.csv');
}

export async function fetchBuildingReportData(buildingId, opts = {}) {
  const mode = await detectMode();
  if (mode === 'local') return localFetchBuildingReportData(buildingId, opts);
  const params = new URLSearchParams();
  if (typeof opts === 'boolean') {
    params.set('onlyWithPhotos', String(opts));
  } else {
    params.set('onlyWithPhotos', String(opts.onlyWithPhotos ?? true));
    if (opts.apartments?.length) params.set('apartments', opts.apartments.join(','));
    if (opts.status) params.set('status', opts.status);
    if (opts.flag) params.set('flag', opts.flag);
  }
  const res = await fetch(apiUrl(`/api/buildings/${buildingId}/report-data?${params.toString()}`));
  if (!res.ok) throw new Error('Не удалось загрузить данные отчёта');
  const data = await res.json();
  const base = getBaseUrl();
  if (base && Array.isArray(data.apartments)) {
    data.apartments = data.apartments.map((a) => ({
      ...a,
      photos: (a.photos || []).map((p) => ({
        ...p,
        url: p.url?.startsWith('http') ? p.url : `${base}${p.url}`,
      })),
    }));
  }
  return data;
}

function triggerUrlDownload(url) {
  const a = document.createElement('a');
  a.href = url;
  a.download = '';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export async function downloadSinglePhoto(buildingId, aptNum, photoId) {
  const mode = await detectMode();
  if (mode === 'local') return localDownloadSinglePhoto(buildingId, aptNum, photoId, false);
  const structured = Boolean(loadSettings().structuredFilenames);
  triggerUrlDownload(
    apiUrl(`/api/buildings/${buildingId}/apartments/${aptNum}/photos/${photoId}/download?structured=${structured}`)
  );
}

export async function getSinglePhotoBlob(buildingId, aptNum, photoId) {
  const mode = await detectMode();
  if (mode === 'local') return localDownloadSinglePhoto(buildingId, aptNum, photoId, true);
  const res = await fetch(
    apiUrl(`/api/buildings/${buildingId}/apartments/${aptNum}/photos/${photoId}/download`)
  );
  const blob = await res.blob();
  return { blob, filename: `kv_${aptNum}_${photoId}.jpg` };
}

export async function downloadApartmentZip(buildingId, aptNum) {
  const mode = await detectMode();
  if (mode === 'local') return localDownloadApartmentZip(buildingId, aptNum);
  triggerUrlDownload(apiUrl(`/api/buildings/${buildingId}/apartments/${aptNum}/export-zip`));
}

export async function getApartmentZipBlob(buildingId, aptNum) {
  const mode = await detectMode();
  if (mode === 'local') return localBuildApartmentZipBlob(buildingId, aptNum);
  const res = await fetch(apiUrl(`/api/buildings/${buildingId}/apartments/${aptNum}/export-zip`));
  const blob = await res.blob();
  return { blob, filename: `Корпус_${buildingId}_Кв_${aptNum}.zip` };
}

export async function downloadBuildingZip(buildingId, opts = {}) {
  const mode = await detectMode();
  if (mode === 'local') return localDownloadBuildingZip(buildingId, opts);
  const params = new URLSearchParams();
  if (typeof opts === 'boolean') {
    params.set('onlyWithPhotos', String(opts));
  } else {
    params.set('onlyWithPhotos', String(opts.onlyWithPhotos ?? true));
    if (opts.apartments?.length) params.set('apartments', opts.apartments.join(','));
    if (opts.status) params.set('status', opts.status);
    if (opts.flag) params.set('flag', opts.flag);
  }
  triggerUrlDownload(apiUrl(`/api/buildings/${buildingId}/export-zip?${params.toString()}`));
}

export async function downloadAllZip(onlyWithPhotos = true) {
  const mode = await detectMode();
  if (mode === 'local') return localDownloadAllZip(onlyWithPhotos);
  triggerUrlDownload(apiUrl(`/api/export-zip?onlyWithPhotos=${onlyWithPhotos}`));
}

export async function getAllZipBlob(onlyWithPhotos = true) {
  const mode = await detectMode();
  if (mode === 'local') return localBuildAllZipBlob(onlyWithPhotos);
  const res = await fetch(apiUrl(`/api/export-zip?onlyWithPhotos=${onlyWithPhotos}`));
  const blob = await res.blob();
  return { blob, filename: 'Все_корпуса_фотоотчёт.zip' };
}

export async function exportBackup() {
  return localExportBackupJson();
}

export async function importBackup(file) {
  return localImportBackupJson(file);
}

export async function mergeBackup(file) {
  return localMergeBackupJson(file);
}

export async function clearLocalPhotos() {
  return localClearAllPhotos();
}

export async function resetAllData() {
  await localResetAllData();
  const mode = await detectMode();
  if (mode === 'server') {
    const res = await apiFetch('/api/reset-all', { method: 'POST' });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Не удалось очистить данные на сервере');
    }
  }
  return { ok: true };
}

export async function pushCloudBackup(cloudConfig) {
  if (!cloudConfig?.endpoint) throw new Error('Укажите URL облачного хранилища');
  const payload = await localExportBackupPayload();
  const mode = await detectMode();
  if (mode === 'server') {
    const res = await fetch(apiUrl('/api/cloud-push'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        endpoint: cloudConfig.endpoint,
        token: cloudConfig.token,
        payload,
      }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Ошибка отправки в облако');
    }
    return res.json();
  }
  const headers = { 'Content-Type': 'application/json' };
  if (cloudConfig.token) headers['Authorization'] = `Bearer ${cloudConfig.token}`;
  const r = await fetch(cloudConfig.endpoint, {
    method: 'PUT',
    headers,
    body: JSON.stringify(payload),
  });
  if (!r.ok) throw new Error(`Облако вернуло статус ${r.status}`);
  return { ok: true };
}

export async function getOfflineQueueCount() {
  const q = await localGetOfflineQueue();
  return q.length;
}

export async function syncOfflineQueue() {
  const mode = await detectMode();
  if (mode !== 'server') return { synced: 0, remaining: 0 };
  const queue = await localGetOfflineQueue();
  let synced = 0;
  for (const op of queue) {
    try {
      if (op.type === 'patchApt') {
        const res = await apiFetch(`/api/buildings/${op.buildingId}/apartments/${op.aptNum}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(op.patch),
        });
        if (!res.ok) continue;
      } else if (op.type === 'uploadPhotos') {
        const form = new FormData();
        form.append('tag', op.defaultTag || 'Общий вид');
        form.append('room', op.meta?.room || 'Общее');
        form.append('role', op.meta?.role || 'normal');
        if (op.meta?.pairId) form.append('pairId', op.meta.pairId);
        form.append('captions', JSON.stringify(op.items.map((x) => x.caption || '')));
        form.append('exifList', JSON.stringify(op.items.map((x) => x.exif || null)));
        form.append('qualityList', JSON.stringify(op.items.map((x) => x.qualityFlags || [])));
        for (const x of op.items) {
          const blob = await dataUrlToBlob(x.dataUrl);
          form.append('photos', new File([blob], x.name || 'photo.jpg', { type: x.type || 'image/jpeg' }));
        }
        const res = await apiFetch(
          `/api/buildings/${op.buildingId}/apartments/${op.aptNum}/photos`,
          { method: 'POST', body: form }
        );
        if (!res.ok) continue;
      }
      await localRemoveOfflineOp(op.id);
      synced++;
    } catch {
      break;
    }
  }
  const rest = await localGetOfflineQueue();
  return { synced, remaining: rest.length };
}

export async function fetchChangelog(filters = {}) {
  const mode = await detectMode();
  if (mode === 'local') return localGetChangelog(filters);
  const params = new URLSearchParams();
  if (filters.limit) params.set('limit', String(filters.limit));
  if (filters.role) params.set('role', filters.role);
  if (filters.action) params.set('action', filters.action);
  if (filters.buildingId) params.set('buildingId', String(filters.buildingId));
  const res = await apiFetch(`/api/changelog?${params.toString()}`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Нет доступа к журналу изменений');
  }
  return res.json();
}

export async function clearChangelog() {
  const mode = await detectMode();
  if (mode === 'local') return localClearChangelog();
  const res = await apiFetch('/api/changelog/clear', { method: 'POST' });
  if (!res.ok) throw new Error('Не удалось очистить журнал');
  return res.json();
}

export async function syncOwnerKeyToServer(ownerKey) {
  const mode = await detectMode();
  if (mode === 'local') return { ok: true, localOnly: true };
  const res = await apiFetch('/api/owner-key', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ownerKey }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Не удалось обновить ключ владельца на сервере');
  }
  return res.json();
}

export async function verifyServerOwnerKey(key) {
  const mode = await detectMode();
  if (mode === 'local') return { valid: true };
  const res = await fetch(apiUrl(`/api/owner-verify?key=${encodeURIComponent(key)}`));
  if (!res.ok) return { valid: false };
  return res.json();
}

export async function exportContractorPackage() {
  const blob = await localExportContractorPackage();
  const stamp = new Date().toISOString().slice(0, 10);
  triggerBlobDownload(blob, `don_contractor_report_${stamp}.json`);
}

export async function importContractorPackage(file) {
  return localImportContractorPackage(file);
}

