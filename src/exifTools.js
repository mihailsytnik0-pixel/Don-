export async function computeFileSha256(blob) {
  try {
    const buf = await blob.arrayBuffer();
    if (globalThis.crypto?.subtle?.digest) {
      const hashBuf = await globalThis.crypto.subtle.digest('SHA-256', buf);
      return Array.from(new Uint8Array(hashBuf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // fallback if insecure context
  }
  return '';
}

function readU16(view, offset, little) {
  return view.getUint16(offset, little);
}
function readU32(view, offset, little) {
  return view.getUint32(offset, little);
}
function readAscii(view, offset, length) {
  let out = '';
  for (let i = 0; i < length; i++) {
    const c = view.getUint8(offset + i);
    if (c === 0) break;
    out += String.fromCharCode(c);
  }
  return out.trim();
}
function readRational(view, offset, little) {
  const num = readU32(view, offset, little);
  const den = readU32(view, offset + 4, little);
  return den ? num / den : 0;
}

export async function parseImageExif(file) {
  try {
    if (!file || !file.type?.includes('jpeg') && !/\.jpe?g$/i.test(file.name || '')) {
      return null;
    }
    const slice = file.slice(0, 131072);
    const buf = await slice.arrayBuffer();
    const view = new DataView(buf);
    if (view.byteLength < 12 || view.getUint16(0, false) !== 0xffd8) return null;

    let offset = 2;
    while (offset + 4 < view.byteLength) {
      const marker = view.getUint16(offset, false);
      offset += 2;
      if (marker === 0xffe1) {
        const len = view.getUint16(offset, false);
        const exifHeader = readAscii(view, offset + 2, 4);
        if (exifHeader !== 'Exif') {
          offset += len;
          continue;
        }
        const tiffStart = offset + 8;
        const endianMark = view.getUint16(tiffStart, false);
        const little = endianMark === 0x4949;
        const firstIfdOffset = readU32(view, tiffStart + 4, little);
        const result = {};

        const readStringValue = (type, count, valOffsetField) => {
          if (type !== 2) return '';
          if (count <= 4) return readAscii(view, valOffsetField, count);
          const ptr = tiffStart + readU32(view, valOffsetField, little);
          if (ptr + count <= view.byteLength) return readAscii(view, ptr, count);
          return '';
        };

        let exifIfdPtr = null;
        let gpsIfdPtr = null;

        const ifd0 = tiffStart + firstIfdOffset;
        if (ifd0 + 2 <= view.byteLength) {
          const entries = readU16(view, ifd0, little);
          for (let i = 0; i < entries; i++) {
            const entry = ifd0 + 2 + i * 12;
            if (entry + 12 > view.byteLength) break;
            const tag = readU16(view, entry, little);
            const type = readU16(view, entry + 2, little);
            const count = readU32(view, entry + 4, little);
            if (tag === 0x010f) result.make = readStringValue(type, count, entry + 8);
            if (tag === 0x0110) result.model = readStringValue(type, count, entry + 8);
            if (tag === 0x0132 && !result.dateTime) {
              result.dateTime = readStringValue(type, count, entry + 8);
            }
            if (tag === 0x8769) exifIfdPtr = tiffStart + readU32(view, entry + 8, little);
            if (tag === 0x8825) gpsIfdPtr = tiffStart + readU32(view, entry + 8, little);
          }
        }

        if (exifIfdPtr && exifIfdPtr + 2 <= view.byteLength) {
          const entries = readU16(view, exifIfdPtr, little);
          for (let i = 0; i < entries; i++) {
            const entry = exifIfdPtr + 2 + i * 12;
            if (entry + 12 > view.byteLength) break;
            const tag = readU16(view, entry, little);
            const type = readU16(view, entry + 2, little);
            const count = readU32(view, entry + 4, little);
            if (tag === 0x9003) {
              const dt = readStringValue(type, count, entry + 8);
              if (dt) result.dateTime = dt;
            }
          }
        }

        if (gpsIfdPtr && gpsIfdPtr + 2 <= view.byteLength) {
          let latRef = 'N';
          let lonRef = 'E';
          let latArr = null;
          let lonArr = null;
          const entries = readU16(view, gpsIfdPtr, little);
          for (let i = 0; i < entries; i++) {
            const entry = gpsIfdPtr + 2 + i * 12;
            if (entry + 12 > view.byteLength) break;
            const tag = readU16(view, entry, little);
            const type = readU16(view, entry + 2, little);
            const count = readU32(view, entry + 4, little);
            if (tag === 1) latRef = readStringValue(type, count, entry + 8) || 'N';
            if (tag === 3) lonRef = readStringValue(type, count, entry + 8) || 'E';
            if ((tag === 2 || tag === 4) && type === 5 && count === 3) {
              const ptr = tiffStart + readU32(view, entry + 8, little);
              if (ptr + 24 <= view.byteLength) {
                const deg = readRational(view, ptr, little);
                const min = readRational(view, ptr + 8, little);
                const sec = readRational(view, ptr + 16, little);
                const dec = deg + min / 60 + sec / 3600;
                if (tag === 2) latArr = dec;
                if (tag === 4) lonArr = dec;
              }
            }
          }
          if (latArr !== null && lonArr !== null) {
            result.lat = Number((latRef === 'S' ? -latArr : latArr).toFixed(5));
            result.lon = Number((lonRef === 'W' ? -lonArr : lonArr).toFixed(5));
          }
        }

        if (result.dateTime) {
          result.dateTime = result.dateTime.replace(/^(\d{4}):(\d{2}):(\d{2})/, '$1-$2-$3');
        }
        return Object.keys(result).length > 0 ? result : null;
      } else if ((marker & 0xff00) !== 0xff00) {
        break;
      } else {
        const len = view.getUint16(offset, false);
        offset += len;
      }
    }
  } catch {
    // ignore invalid EXIF
  }
  return null;
}

export async function analyzeImageQuality(file) {
  try {
    if (!file || !file.type?.startsWith('image/')) return [];
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((resolve, reject) => {
        const i = new Image();
        i.onload = () => resolve(i);
        i.onerror = reject;
        i.src = url;
      });
      const size = 96;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, size, size);
      const { data } = ctx.getImageData(0, 0, size, size);

      let lumSum = 0;
      const gray = new Float32Array(size * size);
      for (let i = 0; i < size * size; i++) {
        const r = data[i * 4];
        const g = data[i * 4 + 1];
        const b = data[i * 4 + 2];
        const y = 0.299 * r + 0.587 * g + 0.114 * b;
        gray[i] = y;
        lumSum += y;
      }
      const avgLum = lumSum / (size * size);

      let edgeSum = 0;
      let count = 0;
      for (let y = 1; y < size - 1; y++) {
        for (let x = 1; x < size - 1; x++) {
          const idx = y * size + x;
          const lap = Math.abs(
            4 * gray[idx] - gray[idx - 1] - gray[idx + 1] - gray[idx - size] - gray[idx + size]
          );
          edgeSum += lap;
          count++;
        }
      }
      const sharpness = count ? edgeSum / count : 50;

      const flags = [];
      if (avgLum < 38) flags.push('dark');
      if (sharpness < 7.5 && avgLum >= 38) flags.push('blurry');
      return flags;
    } finally {
      URL.revokeObjectURL(url);
    }
  } catch {
    return [];
  }
}
