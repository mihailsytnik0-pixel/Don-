import ExcelJS from 'exceljs/dist/exceljs.min.js';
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
import { SPECIAL_FLAGS, STATUS_CONFIG } from './utils.js';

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

export async function exportToExcelXlsx({ filename, sheetName = 'Фотоотчёт', apartments }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Фотоотчётность';
  wb.created = new Date();
  const ws = wb.addWorksheet(sheetName.slice(0, 31));

  ws.columns = [
    { header: 'Корпус', key: 'building', width: 14 },
    { header: 'Квартира', key: 'apt', width: 11 },
    { header: 'Статус', key: 'status', width: 16 },
    { header: 'Особые отметки', key: 'flags', width: 26 },
    { header: 'Проверяющий', key: 'inspector', width: 18 },
    { header: 'Зона', key: 'room', width: 14 },
    { header: 'Категория', key: 'tag', width: 18 },
    { header: 'Подпись', key: 'caption', width: 34 },
    { header: 'Дата', key: 'date', width: 18 },
    { header: 'Фото', key: 'photo', width: 28 },
  ];

  ws.getRow(1).font = { bold: true };
  ws.getRow(1).height = 24;

  let rowIdx = 2;
  for (const apt of apartments) {
    const statusLabel = STATUS_CONFIG[apt.status]?.label || apt.status || 'Не начато';
    const flagsStr = getFlagLabels(apt.flags || []);
    const bName = apt.buildingName || apt.building?.name || `Корпус ${apt.buildingId}`;

    if (!apt.photos || apt.photos.length === 0) {
      const row = ws.getRow(rowIdx);
      row.values = {
        building: bName,
        apt: apt.apartmentNumber,
        status: statusLabel,
        flags: flagsStr || '—',
        inspector: apt.inspector || '—',
        room: '—',
        tag: '—',
        caption: apt.note || 'Без фото',
        date: apt.inspectedAt || '—',
      };
      row.height = 22;
      rowIdx++;
      continue;
    }

    for (const photo of apt.photos) {
      const row = ws.getRow(rowIdx);
      row.values = {
        building: bName,
        apt: apt.apartmentNumber,
        status: statusLabel,
        flags: flagsStr || '—',
        inspector: apt.inspector || '—',
        room: photo.room || 'Общее',
        tag: photo.tag || 'Общий вид',
        caption: photo.caption || '—',
        date: new Date(photo.createdAt).toLocaleString('ru-RU'),
      };
      row.alignment = { vertical: 'middle', wrapText: true };

      const src = photo.blob || photo.url;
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
            tl: { col: 9, row: rowIdx - 1 },
            ext: { width: targetW, height: targetH },
          });
        } catch {
          row.height = 24;
        }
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

export async function exportToWordDocx({ filename, title, projectTitle, apartments }) {
  const children = [
    new Paragraph({
      text: projectTitle || 'Фотоотчётность по квартирам',
      heading: HeadingLevel.HEADING_1,
    }),
    new Paragraph({
      children: [
        new TextRun({ text: title, bold: true, size: 26 }),
      ],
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
    }),
  ];

  for (const apt of apartments) {
    const bName = apt.buildingName || apt.building?.name || `Корпус ${apt.buildingId}`;
    const statusLabel = STATUS_CONFIG[apt.status]?.label || apt.status || 'Не начато';
    const flagsStr = getFlagLabels(apt.flags || []);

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
        spacing: { after: 80 },
      })
    );

    if (apt.note) {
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

    if (apt.photos && apt.photos.length > 0) {
      const rows = [];
      for (let i = 0; i < apt.photos.length; i++) {
        const photo = apt.photos[i];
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
            // fallback text
          }
        }

        const metaCell = new TableCell({
          width: { size: 50, type: WidthType.PERCENTAGE },
          children: [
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
              children: [
                new TextRun({
                  text: photo.caption || 'Без подписи',
                  size: 20,
                }),
              ],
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
          ],
        });

        const imgCell = new TableCell({
          width: { size: 50, type: WidthType.PERCENTAGE },
          children: [imgParagraph],
        });

        rows.push(
          new TableRow({
            children: [imgCell, metaCell],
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
  }

  children.push(
    new Paragraph({
      text: '',
      spacing: { before: 360 },
    }),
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

  const doc = new Document({
    sections: [{ children }],
  });

  const blob = await Packer.toBlob(doc);
  triggerBlobDownload(blob, filename);
  return blob;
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
