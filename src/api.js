import {
  localFetchOverview,
  localFetchBuildingApartments,
  localFetchApartmentDetail,
  localUpdateApartment,
  localBatchUpdateApartments,
  localUploadPhotos,
  localUpdatePhoto,
  localReplacePhotoFile,
  localReorderPhotos,
  localBatchUpdateCaptions,
  localDeletePhoto,
  localSearchAll,
  localGetIssuesFeed,
  localFetchBuildingReportData,
  localDownloadSinglePhoto,
  localBuildApartmentZipBlob,
  localDownloadApartmentZip,
  localBuildBuildingZipBlob,
  localDownloadBuildingZip,
  localBuildAllZipBlob,
  localDownloadAllZip,
  localExportBackupJson,
  localImportBackupJson,
  localClearAllPhotos,
} from './localStore.js';
import { loadSettings } from './utils.js';

let modePromise = null;
let detectedMode = null;

function getBaseUrl() {
  const s = loadSettings();
  return (s.apiBaseUrl || '').trim().replace(/\/+$/, '');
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

export async function updateApartment(buildingId, aptNum, patch) {
  const mode = await detectMode();
  if (mode === 'local') return localUpdateApartment(buildingId, aptNum, patch);
  const res = await fetch(apiUrl(`/api/buildings/${buildingId}/apartments/${aptNum}`), {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  if (!res.ok) throw new Error('Не удалось обновить данные квартиры');
  return res.json();
}

export async function batchUpdateApartments(buildingId, apartments, patch) {
  const mode = await detectMode();
  if (mode === 'local') return localBatchUpdateApartments(buildingId, apartments, patch);
  const res = await fetch(apiUrl(`/api/buildings/${buildingId}/batch-update`), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ apartments, patch }),
  });
  if (!res.ok) throw new Error('Не удалось массово обновить квартиры');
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
  const captions = items.map((item) => item.caption || '');
  form.append('captions', JSON.stringify(captions));
  for (const item of items) {
    form.append('photos', item.file);
  }
  const res = await fetch(apiUrl(`/api/buildings/${buildingId}/apartments/${aptNum}/photos`), {
    method: 'POST',
    body: form,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Ошибка загрузки фотографий');
  return data;
}

export async function updatePhoto(buildingId, aptNum, photoId, patch) {
  const mode = await detectMode();
  if (mode === 'local') return localUpdatePhoto(buildingId, aptNum, photoId, patch);
  const res = await fetch(apiUrl(`/api/buildings/${buildingId}/apartments/${aptNum}/photos/${photoId}`), {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  if (!res.ok) throw new Error('Не удалось сохранить подпись');
  return res.json();
}

export async function replacePhotoImage(buildingId, aptNum, photoId, file) {
  const mode = await detectMode();
  if (mode === 'local') return localReplacePhotoFile(buildingId, aptNum, photoId, file);
  const form = new FormData();
  form.append('photo', file);
  const res = await fetch(
    apiUrl(`/api/buildings/${buildingId}/apartments/${aptNum}/photos/${photoId}/image`),
    { method: 'PUT', body: form }
  );
  if (!res.ok) throw new Error('Не удалось обновить изображение');
  return res.json();
}

export async function reorderPhotos(buildingId, aptNum, orderedIds) {
  const mode = await detectMode();
  if (mode === 'local') return localReorderPhotos(buildingId, aptNum, orderedIds);
  const res = await fetch(
    apiUrl(`/api/buildings/${buildingId}/apartments/${aptNum}/photos/reorder`),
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
  const res = await fetch(
    apiUrl(`/api/buildings/${buildingId}/apartments/${aptNum}/photos/batch-captions`),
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
  const mode = await detectMode();
  if (mode === 'local') return localDeletePhoto(buildingId, aptNum, photoId);
  const res = await fetch(apiUrl(`/api/buildings/${buildingId}/apartments/${aptNum}/photos/${photoId}`), {
    method: 'DELETE',
  });
  if (!res.ok) throw new Error('Не удалось удалить фото');
  return res.json();
}

export async function searchAll(query) {
  const mode = await detectMode();
  if (mode === 'local') return localSearchAll(query);
  const res = await fetch(apiUrl(`/api/search?q=${encodeURIComponent(query)}`));
  if (!res.ok) throw new Error('Ошибка поиска');
  return res.json();
}

export async function fetchIssuesFeed() {
  const mode = await detectMode();
  if (mode === 'local') return localGetIssuesFeed();
  const res = await fetch(apiUrl('/api/issues'));
  if (!res.ok) throw new Error('Ошибка загрузки ленты замечаний');
  return res.json();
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
  triggerUrlDownload(apiUrl(`/api/buildings/${buildingId}/apartments/${aptNum}/photos/${photoId}/download`));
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

export async function clearLocalPhotos() {
  return localClearAllPhotos();
}
