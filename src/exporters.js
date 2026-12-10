import ExcelJS from 'exceljs/dist/exceljs.min.js';
import JSZip from 'jszip';
import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  HeadingLevel,
  ImageRun,
  Table,
  TableRow,
  TableCell,
  WidthType,
  BorderStyle,
} from 'docx';
import { imageToJpegBytes } from './imageTools.js';
import {
  COLOR_HIGHLIGHTS,
  SPECIAL_FLAGS,
  STATUS_CONFIG,
  getApartmentFloor,
  loadSettings,
} from './utils.js';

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

function getFlagLabels(flags = []) {
  return flags
    .map((id) => SPECIAL_FLAGS.find((f) => f.id === id)?.label || id)
    .join(', ');
}

function buildAptExtraDetails(apt) {
  const parts = [];
  if (apt.doorDefectDetails?.length) parts.push(`Дверь: ${apt.doorDefectDetails.join(', ')}`);
  if (apt.windowDetails?.length) parts.push(`Окна: ${apt.windowDetails.join(', ')}`);
  if (apt.windowSashes) parts.push(`Створок: ${apt.windowSashes}`);
  if (apt.storageInfo?.material || apt.storageInfo?.owner) {
    parts.push(
      `Склад: ${[apt.storageInfo.material, apt.storageInfo.owner, apt.storageInfo.deadline]
        .filter(Boolean)
        .join(' / ')}`
    );
  }
  if (apt.keyInfo?.holder) {
    parts.push(`Ключ у: ${apt.keyInfo.holder}${apt.keyInfo.issuedAt ? ` (${apt.keyInfo.issuedAt})` : ''}`);
  }
  if (apt.sealed) parts.push(`Опечатана${apt.sealedAt ? ` (${apt.sealedAt})` : ''}`);
  return parts.join('; ');
}

export async function exportToExcelXlsx({ filename, sheetName = 'Фотоотчёт', apartments }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Фотоотчётность';
  wb.created = new Date();
  const ws = wb.addWorksheet(sheetName.slice(0, 31));

  ws.columns = [
    { header: 'Корпус', key: 'building', width: 14 },
    { header: 'Этаж', key: 'floor', width: 8 },
    { header: 'Квартира', key: 'apt', width: 10 },
    { header: 'Цвет', key: 'color', width: 13 },
    { header: 'Статус', key: 'status', width: 15 },
    { header: 'Особые отметки', key: 'flags', width: 24 },
    { header: 'Детали (Дверь/Окно/Склад/Ключ)', key: 'details', width: 30 },
    { header: 'Проверяющий', key: 'inspector', width: 16 },
    { header: 'Зона', key: 'room', width: 13 },
    { header: 'Категория', key: 'tag', width: 16 },
    { header: 'Подпись', key: 'caption', width: 30 },
    { header: 'Дата / EXIF / SHA-256', key: 'date', width: 26 },
    { header: 'Фото', key: 'photo', width: 28 },
  ];

  ws.getRow(1).font = { bold: true };
  ws.getRow(1).height = 24;

  let rowIdx = 2;
  for (const apt of apartments) {
    const statusLabel = STATUS_CONFIG[apt.status]?.label || apt.status || 'Не начато';
    const colorLabel = COLOR_HIGHLIGHTS[apt.colorTag]?.label || '—';
    const flagsStr = getFlagLabels(apt.flags || []);
    const detailsStr = buildAptExtraDetails(apt);
    const bName = apt.buildingName || apt.building?.name || `Корпус ${apt.buildingId}`;
    const floorNum = getApartmentFloor(
      apt.building || { id: apt.buildingId, from: 398, startFloor: 3, perFloor: 13 },
      apt.apartmentNumber
    );

    if (!apt.photos || apt.photos.length === 0) {
      const row = ws.getRow(rowIdx);
      row.values = {
        building: bName,
        floor: floorNum,
        apt: apt.apartmentNumber,
        color: colorLabel,
        status: statusLabel,
        flags: flagsStr || '—',
        details: detailsStr || '—',
        inspector: apt.inspector || '—',
        room: '—',
        tag: '—',
        caption: apt.note || 'Без фото',
        date: apt.inspectedAt || '—',
      };
      row.height = 24;
      rowIdx++;
      continue;
    }

    for (const photo of apt.photos) {
      const row = ws.getRow(rowIdx);
      const exifStr = photo.exif?.dateTime ? `\nEXIF: ${photo.exif.dateTime}` : '';
      const shaStr = photo.sha256 ? `\nSHA256: ${photo.sha256.slice(0, 12)}…` : '';
      row.values = {
        building: bName,
        floor: floorNum,
        apt: apt.apartmentNumber,
        color: colorLabel,
        status: statusLabel,
        flags: flagsStr || '—',
        details: detailsStr || '—',
        inspector: apt.inspector || '—',
        room: photo.room || 'Общее',
        tag: photo.tag || 'Общий вид',
        caption: photo.caption || '—',
        date: `${new Date(photo.createdAt).toLocaleString('ru-RU')}${exifStr}${shaStr}`,
      };
      row.alignment = { vertical: 'middle', wrapText: true };

      const src = (photo.mediaType || 'image') === 'image' ? photo.blob || photo.url : null;
      if (src) {
        try {
          const { bytes, width, height } = await imageToJpegBytes(src, 420);
          const imageId = wb.addImage({
            buffer: bytes,
            extension: 'jpeg',
          });
          const targetW = 170;
          const targetH = Math.min(130, Math.max(75, Math.round((height / width) * targetW)));
          row.height = Math.round(targetH * 0.78) + 8;
          ws.addImage(imageId, {
            tl: { col: 12, row: rowIdx - 1 },
            ext: { width: targetW, height: targetH },
          });
        } catch {
          row.height = 26;
        }
      } else {
        row.height = 26;
      }
      rowIdx++;
    }
  }

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerBlobDownload(blob, filename);
  return blob;
}

export async function exportSecurityRegisterXlsx(apartments, filename = 'Ведомость_СБ_и_ключницы.xlsx') {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('СБ и Ключница');
  ws.columns = [
    { header: 'Корпус', key: 'building', width: 12 },
    { header: 'Кв. №', key: 'apt', width: 10 },
    { header: 'Нет ключа', key: 'noKey', width: 12 },
    { header: 'Ключ у кого / выдан', key: 'keyHolder', width: 28 },
    { header: 'Чужой склад', key: 'foreignStorage', width: 13 },
    { header: 'Материал / подрядчик / срок', key: 'storageDetails', width: 34 },
    { header: 'Опечатана', key: 'sealed', width: 14 },
    { header: 'Примечание', key: 'note', width: 28 },
  ];
  ws.getRow(1).font = { bold: true };
  ws.getRow(1).height = 24;

  const filtered = apartments.filter(
    (a) =>
      a.flags?.includes('no_key') ||
      a.flags?.includes('foreign_storage') ||
      a.keyInfo?.holder ||
      a.sealed
  );

  filtered.forEach((a, idx) => {
    const row = ws.getRow(idx + 2);
    row.values = {
      building: a.buildingName || `Корпус ${a.buildingId}`,
      apt: a.apartmentNumber,
      noKey: a.flags?.includes('no_key') ? 'ДА' : '—',
      keyHolder: [a.keyInfo?.holder, a.keyInfo?.issuedAt, a.keyInfo?.note].filter(Boolean).join(' · ') || '—',
      foreignStorage: a.flags?.includes('foreign_storage') ? 'ДА' : '—',
      storageDetails:
        [a.storageInfo?.material, a.storageInfo?.owner, a.storageInfo?.deadline]
          .filter(Boolean)
          .join(' / ') || '—',
      sealed: a.sealed ? `Да (${a.sealedAt || ''})` : 'Нет',
      note: a.note || '',
    };
    row.alignment = { vertical: 'middle', wrapText: true };
    row.height = 24;
  });

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerBlobDownload(blob, filename);
  return blob;
}

async function buildWordDocBlob({ title, projectTitle, apartments, settingsOverride }) {
  const settings = settingsOverride || loadSettings();
  const children = [];

  if (settings.companyLogo) {
    try {
      const { bytes, width, height } = await imageToJpegBytes(settings.companyLogo, 300);
      const w = 120;
      const h = Math.round((height / width) * w);
      children.push(
        new Paragraph({
          children: [new ImageRun({ data: bytes, transformation: { width: w, height: h }, type: 'jpg' })],
          spacing: { after: 100 },
        })
      );
    } catch {
      // ignore invalid logo
    }
  }

  if (settings.companyName || settings.contractNumber) {
    children.push(
      new Paragraph({
        children: [
          new TextRun({
            text: [settings.companyName, settings.contractNumber ? `Договор: ${settings.contractNumber}` : '']
              .filter(Boolean)
              .join(' · '),
            bold: true,
            size: 20,
            color: '334155',
          }),
        ],
        spacing: { after: 80 },
      })
    );
  }

  children.push(
    new Paragraph({
      text: projectTitle || settings.projectTitle || 'Фотоотчётность по квартирам',
      heading: HeadingLevel.HEADING_1,
    }),
    new Paragraph({
      children: [new TextRun({ text: title, bold: true, size: 26 })],
      spacing: { after: 120 },
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: `Дата формирования: ${new Date().toLocaleString('ru-RU')} · Квартир в отчёте: ${apartments.length}`,
          color: '64748B',
          size: 20,
        }),
      ],
      spacing: { after: 280 },
    })
  );

  for (const apt of apartments) {
    const bName = apt.buildingName || apt.building?.name || `Корпус ${apt.buildingId}`;
    const statusLabel = STATUS_CONFIG[apt.status]?.label || apt.status || 'Не начато';
    const flagsStr = getFlagLabels(apt.flags || []);
    const extraDetails = buildAptExtraDetails(apt);

    children.push(
      new Paragraph({
        text: `${bName} — Квартира №${apt.apartmentNumber}`,
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 240, after: 80 },
      })
    );

    const infoParts = [`Статус: ${statusLabel}`];
    if (flagsStr) infoParts.push(`Особые отметки: ${flagsStr}`);
    if (apt.inspector) infoParts.push(`Проверяющий: ${apt.inspector}`);
    if (apt.inspectedAt) infoParts.push(`Дата осмотра: ${apt.inspectedAt}`);

    children.push(
      new Paragraph({
        children: [new TextRun({ text: infoParts.join(' · '), size: 20 })],
        spacing: { after: 60 },
      })
    );

    if (extraDetails) {
      children.push(
        new Paragraph({
          children: [
            new TextRun({ text: 'Детали осмотра: ', bold: true, size: 18 }),
            new TextRun({ text: extraDetails, size: 18 }),
          ],
          spacing: { after: 60 },
        })
      );
    }

    if (apt.meters && Object.values(apt.meters).some(Boolean)) {
      const mParts = [
        apt.meters.coldWater ? `ХВС: ${apt.meters.coldWater}` : '',
        apt.meters.hotWater ? `ГВС: ${apt.meters.hotWater}` : '',
        apt.meters.electricity ? `Электро: ${apt.meters.electricity}` : '',
        apt.meters.heat ? `Тепло: ${apt.meters.heat}` : '',
      ].filter(Boolean);
      children.push(
        new Paragraph({
          children: [
            new TextRun({ text: 'Счётчики: ', bold: true, size: 18 }),
            new TextRun({ text: mParts.join(' · '), size: 18 }),
          ],
          spacing: { after: 60 },
        })
      );
    }

    if (!settings.customerDemoMode && apt.note) {
      children.push(
        new Paragraph({
          children: [
            new TextRun({ text: 'Примечание: ', bold: true, size: 20 }),
            new TextRun({ text: apt.note, size: 20 }),
          ],
          spacing: { after: 140 },
        })
      );
    }

    const imagePhotos = (apt.photos || []).filter((p) => (p.mediaType || 'image') === 'image');
    if (imagePhotos.length > 0) {
      const rows = [];
      for (let i = 0; i < imagePhotos.length; i++) {
        const photo = imagePhotos[i];
        let imgParagraph = new Paragraph({ text: '(нет изображения)' });
        const src = photo.blob || photo.url;
        if (src) {
          try {
            const { bytes, width, height } = await imageToJpegBytes(src, 700);
            const targetW = 240;
            const targetH = Math.round((height / width) * targetW);
            imgParagraph = new Paragraph({
              children: [
                new ImageRun({
                  data: bytes,
                  transformation: { width: targetW, height: targetH },
                  type: 'jpg',
                }),
              ],
            });
          } catch {
            // fallback
          }
        }

        const metaChildren = [
          new Paragraph({
            children: [
              new TextRun({
                text: `#${i + 1} · ${photo.room || 'Общее'} · ${photo.tag || 'Общий вид'}`,
                bold: true,
                size: 18,
                color: '1D4ED8',
              }),
            ],
            spacing: { after: 60 },
          }),
          new Paragraph({
            children: [new TextRun({ text: photo.caption || 'Без подписи', size: 20 })],
            spacing: { after: 60 },
          }),
          new Paragraph({
            children: [
              new TextRun({
                text: new Date(photo.createdAt).toLocaleString('ru-RU'),
                size: 16,
                color: '64748B',
              }),
            ],
          }),
        ];

        if (photo.sha256) {
          metaChildren.push(
            new Paragraph({
              children: [
                new TextRun({
                  text: `SHA-256: ${photo.sha256.slice(0, 20)}…`,
                  size: 14,
                  color: '94A3B8',
                }),
              ],
            })
          );
        }

        rows.push(
          new TableRow({
            children: [
              new TableCell({ width: { size: 50, type: WidthType.PERCENTAGE }, children: [imgParagraph] }),
              new TableCell({ width: { size: 50, type: WidthType.PERCENTAGE }, children: metaChildren }),
            ],
          })
        );
      }

      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows,
          borders: {
            top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
            bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
            left: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
            right: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
            insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: 'E2E8F0' },
            insideVertical: { style: BorderStyle.SINGLE, size: 4, color: 'E2E8F0' },
          },
        })
      );
    }

    if (apt.signatures?.inspectorSig || apt.signatures?.receiverSig) {
      const sigRuns1 = [new TextRun({ text: 'Подпись проверяющего: ', size: 18 })];
      if (apt.signatures.inspectorSig) {
        try {
          const { bytes } = await imageToJpegBytes(apt.signatures.inspectorSig, 260);
          sigRuns1.push(new ImageRun({ data: bytes, transformation: { width: 110, height: 42 }, type: 'jpg' }));
        } catch { /* ignore */ }
      }
      const sigRuns2 = [new TextRun({ text: 'Принимающий / Подрядчик: ', size: 18 })];
      if (apt.signatures.receiverSig) {
        try {
          const { bytes } = await imageToJpegBytes(apt.signatures.receiverSig, 260);
          sigRuns2.push(new ImageRun({ data: bytes, transformation: { width: 110, height: 42 }, type: 'jpg' }));
        } catch { /* ignore */ }
      }
      children.push(
        new Paragraph({ children: sigRuns1, spacing: { before: 120, after: 60 } }),
        new Paragraph({ children: sigRuns2, spacing: { after: 120 } })
      );
    }
  }

  children.push(
    new Paragraph({ text: '', spacing: { before: 280 } }),
    new Paragraph({
      children: [
        new TextRun({ text: 'Подпись проверяющего: ________________________    Дата: ____________', size: 20 }),
      ],
      spacing: { after: 120 },
    }),
    new Paragraph({
      children: [
        new TextRun({ text: 'Представитель подрядчика: _____________________    Дата: ____________', size: 20 }),
      ],
    })
  );

  const doc = new Document({ sections: [{ children }] });
  return Packer.toBlob(doc);
}

export async function exportToWordDocx({ filename, title, projectTitle, apartments }) {
  const blob = await buildWordDocBlob({ title, projectTitle, apartments });
  triggerBlobDownload(blob, filename);
  return blob;
}

export async function exportBatchWordActsZip({ filename = 'Пакет_актов_DOCX.zip', projectTitle, apartments }) {
  const zip = new JSZip();
  for (const apt of apartments) {
    const bName = apt.buildingName || apt.building?.name || `Корпус ${apt.buildingId}`;
    const bId = apt.buildingId || apt.building?.id || 1;
    const blob = await buildWordDocBlob({
      title: `Акт осмотра — ${bName}, Квартира №${apt.apartmentNumber}`,
      projectTitle,
      apartments: [apt],
    });
    zip.file(`Акт_К${bId}_Кв${String(apt.apartmentNumber).padStart(3, '0')}.docx`, blob);
  }
  const zipBlob = await zip.generateAsync({ type: 'blob' });
  triggerBlobDownload(zipBlob, filename);
  return zipBlob;
}
