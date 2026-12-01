export async function blobFromSource(source) {
  if (source instanceof Blob) return source;
  const res = await fetch(source);
  if (!res.ok) throw new Error('Не удалось загрузить изображение');
  return res.blob();
}

export function loadImageElement(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (e) => reject(e);
    img.src = src;
  });
}

function canvasToBlob(canvas, type = 'image/jpeg', quality = 0.85) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Не удалось сформировать изображение'));
      },
      type,
      quality
    );
  });
}

export async function compressImageFile(file, { maxDim = 1600, quality = 0.82 } = {}) {
  try {
    const url = URL.createObjectURL(file);
    try {
      const img = await loadImageElement(url);
      let { naturalWidth: w, naturalHeight: h } = img;
      if (!w || !h) return file;

      const needsResize = w > maxDim || h > maxDim;
      if (!needsResize && file.size <= 600 * 1024) {
        return file;
      }

      if (w > h && w > maxDim) {
        h = Math.round((h * maxDim) / w);
        w = maxDim;
      } else if (h >= w && h > maxDim) {
        w = Math.round((w * maxDim) / h);
        h = maxDim;
      }

      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, w, h);

      const blob = await canvasToBlob(canvas, 'image/jpeg', quality);
      if (blob.size >= file.size && !needsResize) {
        return file;
      }
      const baseName = (file.name || 'photo').replace(/\.[^.]+$/, '');
      return new File([blob], `${baseName}.jpg`, { type: 'image/jpeg' });
    } finally {
      URL.revokeObjectURL(url);
    }
  } catch {
    return file;
  }
}

export async function applyWatermarkToFile(
  source,
  { buildingName, aptNumber, caption, dateStr, frameId, gpsLat, gpsLon }
) {
  const blob = await blobFromSource(source);
  const url = URL.createObjectURL(blob);
  try {
    const img = await loadImageElement(url);
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, w, h);

    const fontSize = Math.max(15, Math.round(Math.min(w, h) * 0.026));
    const lineHeight = Math.round(fontSize * 1.35);
    const pad = Math.round(fontSize * 0.8);

    const idPart = frameId ? ` · #${String(frameId).slice(-6)}` : '';
    const gpsPart =
      typeof gpsLat === 'number' && typeof gpsLon === 'number'
        ? ` · GPS: ${gpsLat}, ${gpsLon}`
        : '';

    const lines = [
      `${buildingName || ''} · Кв. №${aptNumber} · ${dateStr || new Date().toLocaleString('ru-RU')}${idPart}${gpsPart}`,
    ];
    if (caption && caption.trim()) {
      lines.push(caption.trim().slice(0, 75));
    }

    ctx.font = `600 ${fontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
    const maxTextW = Math.max(...lines.map((l) => ctx.measureText(l).width));
    const boxW = Math.min(w - pad * 2, maxTextW + pad * 2);
    const boxH = lines.length * lineHeight + pad * 1.4;
    const x = pad;
    const y = h - boxH - pad;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.75)';
    ctx.beginPath();
    if (ctx.roundRect) {
      ctx.roundRect(x, y, boxW, boxH, 10);
    } else {
      ctx.rect(x, y, boxW, boxH);
    }
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    lines.forEach((line, i) => {
      ctx.fillText(line, x + pad, y + pad * 0.9 + (i + 0.75) * lineHeight, boxW - pad * 2);
    });

    const outBlob = await canvasToBlob(canvas, 'image/jpeg', 0.88);
    const origName = source instanceof File ? source.name : 'photo.jpg';
    const baseName = origName.replace(/\.[^.]+$/, '');
    return new File([outBlob], `${baseName}.jpg`, { type: 'image/jpeg' });
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function cropImageFile(source, { x, y, width, height }) {
  const blob = await blobFromSource(source);
  const url = URL.createObjectURL(blob);
  try {
    const img = await loadImageElement(url);
    const sx = Math.max(0, Math.round(x));
    const sy = Math.max(0, Math.round(y));
    const sw = Math.max(10, Math.min(img.naturalWidth - sx, Math.round(width)));
    const sh = Math.max(10, Math.min(img.naturalHeight - sy, Math.round(height)));

    const canvas = document.createElement('canvas');
    canvas.width = sw;
    canvas.height = sh;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);

    const outBlob = await canvasToBlob(canvas, 'image/jpeg', 0.9);
    return new File([outBlob], 'cropped.jpg', { type: 'image/jpeg' });
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function rotateImageFile(source, degrees = 90) {
  const blob = await blobFromSource(source);
  const url = URL.createObjectURL(blob);
  try {
    const img = await loadImageElement(url);
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    const rad = (degrees * Math.PI) / 180;
    const swap = Math.abs(degrees % 180) === 90;

    const canvas = document.createElement('canvas');
    canvas.width = swap ? h : w;
    canvas.height = swap ? w : h;
    const ctx = canvas.getContext('2d');
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(rad);
    ctx.drawImage(img, -w / 2, -h / 2);

    const outBlob = await canvasToBlob(canvas, 'image/jpeg', 0.9);
    return new File([outBlob], 'rotated.jpg', { type: 'image/jpeg' });
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export async function dataUrlToBlob(dataUrl) {
  const res = await fetch(dataUrl);
  return res.blob();
}

export async function imageToJpegBytes(source, maxDim = 900) {
  const blob = await blobFromSource(source);
  const url = URL.createObjectURL(blob);
  try {
    const img = await loadImageElement(url);
    let w = img.naturalWidth;
    let h = img.naturalHeight;
    if (w > h && w > maxDim) {
      h = Math.round((h * maxDim) / w);
      w = maxDim;
    } else if (h >= w && h > maxDim) {
      w = Math.round((w * maxDim) / h);
      h = maxDim;
    }
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, w, h);
    const jpegBlob = await canvasToBlob(canvas, 'image/jpeg', 0.8);
    const buf = await jpegBlob.arrayBuffer();
    return { bytes: new Uint8Array(buf), width: w, height: h };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export async function shareBlobOrFallback({ blob, filename, title, text }) {
  const file = new File([blob], filename, { type: blob.type || 'application/octet-stream' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({
        files: [file],
        title: title || filename,
        text: text || '',
      });
      return true;
    } catch (err) {
      if (err?.name === 'AbortError') return false;
    }
  }
  triggerBlobDownload(blob, filename);
  return false;
}
