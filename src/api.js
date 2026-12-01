import {
  localFetchOverview,
  localFetchBuildingApartments,
  localFetchApartmentDetail,
  localUpdateApartment,
  localUploadPhotos,
  localUpdatePhoto,
  localBatchUpdateCaptions,
  localDeletePhoto,
  localFetchBuildingReportData,
  localDownloadSinglePhoto,
  localDownloadApartmentZip,
  localDownloadBuildingZip,
  localDownloadAllZip,
} from './localStore.js';

let modePromise = null;
let detectedMode = null; // 'server' | 'local'

async function detectMode() {
  if (detectedMode) return detectedMode;
  if (!modePromise) {
    modePromise = (async () => {
      try {
        const res = await fetch('/api/overview', {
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

export async function fetchOverview() {
  const mode = await detectMode();
  if (mode === 'local') {
    const data = await localFetchOverview();
    return { ...data, storageMode: 'local' };
  }
  const res = await fetch('/api/overview');
  if (!res.ok) throw new Error('Не удалось загрузить сводку по корпусам');
  const data = await res.json();
  return { ...data, storageMode: 'server' };
}

export async function fetchBuildingApartments(buildingId) {
  const mode = await detectMode();
  if (mode === 'local') return localFetchBuildingApartments(buildingId);
  const res = await fetch(`/api/buildings/${buildingId}/apartments`);
  if (!res.ok) throw new Error('Не удалось загрузить список квартир');
  return res.json();
}

export async function fetchApartmentDetail(buildingId, aptNum) {
  const mode = await detectMode();
  if (mode === 'local') return localFetchApartmentDetail(buildingId, aptNum);
  const res = await fetch(`/api/buildings/${buildingId}/apartments/${aptNum}`);
  if (!res.ok) throw new Error('Не удалось загрузить папку квартиры');
  return res.json();
}

export async function updateApartment(buildingId, aptNum, patch) {
  const mode = await detectMode();
  if (mode === 'local') return localUpdateApartment(buildingId, aptNum, patch);
  const res = await fetch(`/api/buildings/${buildingId}/apartments/${aptNum}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  if (!res.ok) throw new Error('Не удалось обновить данные квартиры');
  return res.json();
}

export async function uploadApartmentPhotos(buildingId, aptNum, items, defaultTag) {
  const mode = await detectMode();
  if (mode === 'local') return localUploadPhotos(buildingId, aptNum, items, defaultTag);
  const form = new FormData();
  form.append('tag', defaultTag || 'Общий вид');
  const captions = items.map((item) => item.caption || '');
  form.append('captions', JSON.stringify(captions));
  for (const item of items) {
    form.append('photos', item.file);
  }
  const res = await fetch(`/api/buildings/${buildingId}/apartments/${aptNum}/photos`, {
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
  const res = await fetch(`/api/buildings/${buildingId}/apartments/${aptNum}/photos/${photoId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  if (!res.ok) throw new Error('Не удалось сохранить подпись');
  return res.json();
}

export async function batchUpdateCaptions(buildingId, aptNum, updates) {
  const mode = await detectMode();
  if (mode === 'local') return localBatchUpdateCaptions(buildingId, aptNum, updates);
  const res = await fetch(`/api/buildings/${buildingId}/apartments/${aptNum}/photos/batch-captions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ updates }),
  });
  if (!res.ok) throw new Error('Не удалось обновить подписи');
  return res.json();
}

export async function deletePhoto(buildingId, aptNum, photoId) {
  const mode = await detectMode();
  if (mode === 'local') return localDeletePhoto(buildingId, aptNum, photoId);
  const res = await fetch(`/api/buildings/${buildingId}/apartments/${aptNum}/photos/${photoId}`, {
    method: 'DELETE',
  });
  if (!res.ok) throw new Error('Не удалось удалить фото');
  return res.json();
}

export async function fetchBuildingReportData(buildingId, onlyWithPhotos = true) {
  const mode = await detectMode();
  if (mode === 'local') return localFetchBuildingReportData(buildingId, onlyWithPhotos);
  const res = await fetch(`/api/buildings/${buildingId}/report-data?onlyWithPhotos=${onlyWithPhotos}`);
  if (!res.ok) throw new Error('Не удалось загрузить данные отчёта');
  return res.json();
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
  if (mode === 'local') return localDownloadSinglePhoto(buildingId, aptNum, photoId);
  triggerUrlDownload(`/api/buildings/${buildingId}/apartments/${aptNum}/photos/${photoId}/download`);
}

export async function downloadApartmentZip(buildingId, aptNum) {
  const mode = await detectMode();
  if (mode === 'local') return localDownloadApartmentZip(buildingId, aptNum);
  triggerUrlDownload(`/api/buildings/${buildingId}/apartments/${aptNum}/export-zip`);
}

export async function downloadBuildingZip(buildingId, onlyWithPhotos = true) {
  const mode = await detectMode();
  if (mode === 'local') return localDownloadBuildingZip(buildingId, onlyWithPhotos);
  triggerUrlDownload(`/api/buildings/${buildingId}/export-zip?onlyWithPhotos=${onlyWithPhotos}`);
}

export async function downloadAllZip(onlyWithPhotos = true) {
  const mode = await detectMode();
  if (mode === 'local') return localDownloadAllZip(onlyWithPhotos);
  triggerUrlDownload(`/api/export-zip?onlyWithPhotos=${onlyWithPhotos}`);
}
