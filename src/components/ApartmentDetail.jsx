import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  UploadCloud,
  Camera,
  Download,
  Printer,
  Trash2,
  FolderOpen,
  Check,
  X,
  Maximize2,
  Tag,
  CheckSquare,
  Square,
  Sparkles,
  Star,
  QrCode,
  RotateCw,
  Pencil,
  Stamp,
  Share2,
  FileSpreadsheet,
  FileText,
  ArrowRight,
  GitCompareArrows,
  CheckCircle2,
} from 'lucide-react';
import {
  updateApartment,
  uploadApartmentPhotos,
  updatePhoto,
  replacePhotoImage,
  reorderPhotos,
  batchUpdateCaptions,
  deletePhoto,
  downloadSinglePhoto,
  downloadApartmentZip,
  getApartmentZipBlob,
  getSinglePhotoBlob,
} from '../api.js';
import {
  compressImageFile,
  applyWatermarkToFile,
  rotateImageFile,
  shareBlobOrFallback,
} from '../imageTools.js';
import {
  ROOM_OPTIONS,
  SPECIAL_FLAGS,
  STATUS_CONFIG,
  addActivityLog,
  formatBytes,
  pluralizePhotos,
} from '../utils.js';
import VoiceMicButton from './VoiceMicButton.jsx';

function PhotoCard({
  photo,
  index,
  totalCount,
  allPhotos,
  buildingName,
  buildingId,
  aptNumber,
  tags,
  quickCaptions,
  readOnly,
  selected,
  onToggleSelect,
  onOpenLightbox,
  onOpenAnnotator,
  onMoveOrder,
  onAttachAfterPhoto,
  onRefresh,
}) {
  const [caption, setCaption] = useState(photo.caption || '');
  const [tag, setTag] = useState(photo.tag || 'Общий вид');
  const [room, setRoom] = useState(photo.room || 'Общее');
  const [saving, setSaving] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);
  const [busyImg, setBusyImg] = useState(false);

  const afterInputRef = useRef(null);

  useEffect(() => {
    setCaption(photo.caption || '');
    setTag(photo.tag || 'Общий вид');
    setRoom(photo.room || 'Общее');
  }, [photo.id, photo.caption, photo.tag, photo.room]);

  const saveChanges = async (nextCaption = caption, nextTag = tag, nextRoom = room) => {
    if (readOnly) return;
    if (
      nextCaption === (photo.caption || '') &&
      nextTag === (photo.tag || 'Общий вид') &&
      nextRoom === (photo.room || 'Общее')
    ) {
      return;
    }
    setSaving(true);
    try {
      await updatePhoto(buildingId, aptNumber, photo.id, {
        caption: nextCaption,
        tag: nextTag,
        room: nextRoom,
      });
      setSavedFlash(true);
      setTimeout(() => setSavedFlash(false), 1500);
      onRefresh();
    } catch (err) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleRotate = async () => {
    if (readOnly || busyImg) return;
    setBusyImg(true);
    try {
      const file = await rotateImageFile(photo.url, 90);
      await replacePhotoImage(buildingId, aptNumber, photo.id, file);
      addActivityLog('Поворот фото', `${buildingName}, Кв. №${aptNumber}`);
      await onRefresh();
    } catch (err) {
      alert(err.message);
    } finally {
      setBusyImg(false);
    }
  };

  const handleStamp = async () => {
    if (readOnly || busyImg) return;
    setBusyImg(true);
    try {
      const file = await applyWatermarkToFile(photo.url, {
        buildingName,
        aptNumber,
        caption,
        dateStr: new Date(photo.createdAt).toLocaleString('ru-RU'),
      });
      await replacePhotoImage(buildingId, aptNumber, photo.id, file);
      addActivityLog('Штамп на фото', `${buildingName}, Кв. №${aptNumber}`);
      await onRefresh();
    } catch (err) {
      alert(err.message);
    } finally {
      setBusyImg(false);
    }
  };

  const handleSharePhoto = async () => {
    try {
      const { blob, filename } = await getSinglePhotoBlob(buildingId, aptNumber, photo.id);
      await shareBlobOrFallback({
        blob,
        filename,
        title: `${buildingName}, Кв. №${aptNumber}`,
        text: caption || photo.tag,
      });
    } catch (err) {
      alert(err.message);
    }
  };

  const handleDelete = async () => {
    if (readOnly) return;
    if (!window.confirm('Удалить это фото из папки квартиры?')) return;
    try {
      await deletePhoto(buildingId, aptNumber, photo.id);
      addActivityLog('Удалено фото', `${buildingName}, Кв. №${aptNumber}`);
      await onRefresh();
    } catch (err) {
      alert(err.message);
    }
  };

  const afterPhoto = allPhotos.find((p) => p.pairId === photo.id);
  const parentBefore = photo.pairId ? allPhotos.find((p) => p.id === photo.pairId) : null;

  return (
    <div
      className={`group flex flex-col overflow-hidden rounded-xl border bg-white shadow-xs transition ${
        selected ? 'border-blue-600 ring-2 ring-blue-600/20' : 'border-slate-200'
      }`}
    >
      <div className="relative aspect-[4/3] bg-slate-100">
        <img
          src={photo.url}
          alt={caption || photo.originalName}
          onClick={() => onOpenLightbox(photo)}
          className="h-full w-full cursor-zoom-in object-cover transition duration-300 group-hover:scale-[1.02]"
        />

        {!readOnly && (
          <button
            type="button"
            onClick={() => onToggleSelect(photo.id)}
            className={`absolute top-2 left-2 flex h-7 w-7 items-center justify-center rounded-lg shadow-xs transition ${
              selected ? 'bg-blue-600 text-white' : 'bg-white/90 text-slate-600 hover:bg-white'
            }`}
            title="Выбрать фото"
          >
            {selected ? <CheckSquare className="h-4 w-4" /> : <Square className="h-4 w-4" />}
          </button>
        )}

        {(photo.role === 'after' || afterPhoto) && (
          <span className="absolute bottom-2 left-2 rounded-md bg-emerald-600/90 px-2 py-0.5 text-[10px] font-bold text-white">
            {photo.role === 'after'
              ? `СТАЛО${parentBefore ? ' (к дефекту)' : ''}`
              : 'БЫЛО → ЕСТЬ «СТАЛО»'}
          </span>
        )}

        <div className="absolute top-2 right-2 flex flex-wrap items-center justify-end gap-1">
          <button
            type="button"
            onClick={() => onOpenLightbox(photo)}
            className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-900/70 text-white hover:bg-slate-900"
            title="Увеличить"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
          {!readOnly && (
            <>
              <button
                type="button"
                disabled={busyImg}
                onClick={handleRotate}
                className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-900/70 text-white hover:bg-slate-900 disabled:opacity-40"
                title="Повернуть на 90°"
              >
                <RotateCw className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onOpenAnnotator(photo)}
                className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-900/70 text-white hover:bg-slate-900"
                title="Нарисовать стрелку / выделить дефект"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={busyImg}
                onClick={handleStamp}
                className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-900/70 text-white hover:bg-slate-900 disabled:opacity-40"
                title="Нанести штамп (Корпус/Кв/Дата)"
              >
                <Stamp className="h-3.5 w-3.5" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => downloadSinglePhoto(buildingId, aptNumber, photo.id)}
            className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-900/70 text-white hover:bg-slate-900"
            title="Скачать фото"
          >
            <Download className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleSharePhoto}
            className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-900/70 text-white hover:bg-slate-900"
            title="Поделиться фото"
          >
            <Share2 className="h-3.5 w-3.5" />
          </button>
          {!readOnly && (
            <button
              type="button"
              onClick={handleDelete}
              className="flex h-7 w-7 items-center justify-center rounded-lg bg-red-600/85 text-white hover:bg-red-700"
              title="Удалить фото"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-2 p-3">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <select
            disabled={readOnly}
            value={room}
            onChange={(e) => {
              const val = e.target.value;
              setRoom(val);
              saveChanges(caption, tag, val);
            }}
            className="rounded-md border border-slate-200 bg-slate-50 px-1.5 py-1 text-[11px] font-medium text-slate-700 disabled:opacity-70"
          >
            {ROOM_OPTIONS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1">
            <Tag className="h-3 w-3 text-slate-400" />
            <select
              disabled={readOnly}
              value={tag}
              onChange={(e) => {
                const val = e.target.value;
                setTag(val);
                saveChanges(caption, val, room);
              }}
              className="rounded-md border border-slate-200 bg-slate-50 px-1.5 py-1 text-[11px] font-medium text-slate-700 disabled:opacity-70"
            >
              {tags.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="relative">
          <textarea
            rows={2}
            disabled={readOnly}
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            onBlur={() => saveChanges(caption, tag, room)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                e.currentTarget.blur();
              }
            }}
            placeholder="Добавьте подпись к фото..."
            className="w-full resize-none rounded-lg border border-slate-200 bg-slate-50/70 py-1.5 pr-8 pl-2.5 text-sm text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none disabled:bg-slate-50"
          />
          {!readOnly && (
            <div className="absolute top-1.5 right-1.5">
              <VoiceMicButton
                onTranscript={(text) => {
                  const next = caption ? `${caption} ${text}` : text;
                  setCaption(next);
                  saveChanges(next, tag, room);
                }}
              />
            </div>
          )}
          {(saving || savedFlash) && (
            <span className="absolute right-2 bottom-2 inline-flex items-center gap-1 rounded bg-white/95 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 shadow-xs">
              {saving ? (
                'Сохранение...'
              ) : (
                <>
                  <Check className="h-3 w-3" /> Сохранено
                </>
              )}
            </span>
          )}
        </div>

        {!readOnly && (
          <div className="flex flex-wrap items-center gap-1">
            {quickCaptions.slice(0, 4).map((qc) => (
              <button
                key={qc}
                type="button"
                onClick={() => {
                  setCaption(qc);
                  saveChanges(qc, tag, room);
                }}
                className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] text-slate-600 hover:bg-blue-50 hover:text-blue-700"
              >
                {qc}
              </button>
            ))}
          </div>
        )}

        <div className="mt-auto flex items-center justify-between gap-1 pt-1 text-[11px] text-slate-400">
          <div className="flex items-center gap-1">
            {!readOnly && totalCount > 1 && (
              <>
                <button
                  type="button"
                  disabled={index === 0}
                  onClick={() => onMoveOrder(index, index - 1)}
                  className="rounded border border-slate-200 px-1 py-0.5 text-slate-600 hover:bg-slate-100 disabled:opacity-30"
                  title="Сдвинуть левее"
                >
                  <ArrowLeft className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  disabled={index === totalCount - 1}
                  onClick={() => onMoveOrder(index, index + 1)}
                  className="rounded border border-slate-200 px-1 py-0.5 text-slate-600 hover:bg-slate-100 disabled:opacity-30"
                  title="Сдвинуть правее"
                >
                  <ArrowRight className="h-3 w-3" />
                </button>
              </>
            )}

            {!readOnly && photo.role !== 'after' && (
              <>
                <button
                  type="button"
                  onClick={() => afterInputRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 hover:bg-emerald-100"
                  title="Прикрепить фото «Стало» (исправлено)"
                >
                  <GitCompareArrows className="h-3 w-3" />
                  Стало
                </button>
                <input
                  ref={afterInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) onAttachAfterPhoto(photo, f);
                    e.target.value = '';
                  }}
                />
              </>
            )}
          </div>

          <span className="shrink-0">
            {formatBytes(photo.size)} · {new Date(photo.createdAt).toLocaleDateString('ru-RU')}
          </span>
        </div>
      </div>
    </div>
  );
}

export default function ApartmentDetail({
  apartment,
  building,
  statuses,
  tags,
  settings,
  onBack,
  onNavigateApartment,
  onRefresh,
  onOpenLightbox,
  onOpenAnnotator,
  onOpenApartmentPrintReport,
  onOpenQrForApt,
}) {
  const readOnly = Boolean(settings?.readOnlyMode);
  const quickCaptions = settings?.quickCaptions || [];
  const checklistItems = settings?.checklistItems || [];

  const [status, setStatus] = useState(apartment.status || 'not_started');
  const [flags, setFlags] = useState(apartment.flags || []);
  const [note, setNote] = useState(apartment.note || '');
  const [inspector, setInspector] = useState(apartment.inspector || settings?.inspectorName || '');
  const [inspectedAt, setInspectedAt] = useState(apartment.inspectedAt || '');
  const [checklist, setChecklist] = useState(apartment.checklist || {});
  const [favorite, setFavorite] = useState(Boolean(apartment.favorite));
  const [noteSaved, setNoteSaved] = useState(false);

  const [stagedFiles, setStagedFiles] = useState([]);
  const [uploadTag, setUploadTag] = useState(tags[0] || 'Общий вид');
  const [uploadRoom, setUploadRoom] = useState('Общее');
  const [compressOnUpload, setCompressOnUpload] = useState(settings?.autoCompress ?? true);
  const [watermarkOnUpload, setWatermarkOnUpload] = useState(settings?.autoWatermark ?? false);
  const [bulkUploadCaption, setBulkUploadCaption] = useState('');
  const [uploading, setUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);

  const [selectedIds, setSelectedIds] = useState(new Set());
  const [batchCaptionText, setBatchCaptionText] = useState('');
  const [photoFilter, setPhotoFilter] = useState('all');
  const [roomFilter, setRoomFilter] = useState('all');
  const [compareMode, setCompareMode] = useState(false);
  const [busyExport, setBusyExport] = useState(false);

  const fileInputRef = useRef(null);
  const cameraInputRef = useRef(null);

  useEffect(() => {
    setStatus(apartment.status || 'not_started');
    setFlags(apartment.flags || []);
    setNote(apartment.note || '');
    setInspector(apartment.inspector || settings?.inspectorName || '');
    setInspectedAt(apartment.inspectedAt || '');
    setChecklist(apartment.checklist || {});
    setFavorite(Boolean(apartment.favorite));
    setSelectedIds(new Set());
    setStagedFiles((prev) => {
      prev.forEach((p) => URL.revokeObjectURL(p.previewUrl));
      return [];
    });
  }, [apartment.buildingId, apartment.apartmentNumber]);

  const patchApt = async (patch, logAction = null) => {
    if (readOnly) return;
    try {
      await updateApartment(building.id, apartment.apartmentNumber, patch);
      if (logAction) addActivityLog(logAction, `${building.name}, Кв. №${apartment.apartmentNumber}`);
      onRefresh();
    } catch (err) {
      alert(err.message);
    }
  };

  const toggleFlag = (flagId) => {
    if (readOnly) return;
    const exists = flags.includes(flagId);
    const next = exists ? flags.filter((f) => f !== flagId) : [...flags, flagId];
    setFlags(next);
    const label = SPECIAL_FLAGS.find((sf) => sf.id === flagId)?.label || flagId;
    patchApt({ flags: next }, exists ? `Снята отметка: ${label}` : `Отметка: ${label}`);
  };

  const toggleChecklistItem = (itemId) => {
    if (readOnly) return;
    const next = { ...checklist, [itemId]: !checklist[itemId] };
    setChecklist(next);
    patchApt({ checklist: next });
  };

  const handleToggleFavorite = () => {
    if (readOnly) return;
    const next = !favorite;
    setFavorite(next);
    patchApt({ favorite: next });
  };

  const handleSaveMeta = () => {
    patchApt({ note, inspector, inspectedAt });
    setNoteSaved(true);
    setTimeout(() => setNoteSaved(false), 1500);
  };

  const addFilesToStage = (fileList) => {
    if (readOnly) return;
    const incoming = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
    if (incoming.length === 0) return;
    const mapped = incoming.map((file, idx) => ({
      id: `${Date.now()}_${idx}_${Math.random().toString(36).slice(2)}`,
      file,
      previewUrl: URL.createObjectURL(file),
      caption: bulkUploadCaption || '',
    }));
    setStagedFiles((prev) => [...prev, ...mapped]);
  };

  const removeStagedFile = (id) => {
    setStagedFiles((prev) => {
      const target = prev.find((x) => x.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((x) => x.id !== id);
    });
  };

  const handleUploadSubmit = async () => {
    if (readOnly || stagedFiles.length === 0 || uploading) return;
    setUploading(true);
    try {
      const processed = [];
      for (const item of stagedFiles) {
        let f = item.file;
        if (compressOnUpload) {
          f = await compressImageFile(f);
        }
        if (watermarkOnUpload) {
          f = await applyWatermarkToFile(f, {
            buildingName: building.name,
            aptNumber: apartment.apartmentNumber,
            caption: item.caption,
          });
        }
        processed.push({ file: f, caption: item.caption });
      }
      await uploadApartmentPhotos(building.id, apartment.apartmentNumber, processed, uploadTag, {
        room: uploadRoom,
      });
      addActivityLog(
        `Загружено фото (${processed.length})`,
        `${building.name}, Кв. №${apartment.apartmentNumber}`
      );
      stagedFiles.forEach((s) => URL.revokeObjectURL(s.previewUrl));
      setStagedFiles([]);
      setBulkUploadCaption('');
      await onRefresh();
    } catch (err) {
      alert(err.message);
    } finally {
      setUploading(false);
    }
  };

  const handleAttachAfterPhoto = async (beforePhoto, file) => {
    if (readOnly) return;
    try {
      let processed = compressOnUpload ? await compressImageFile(file) : file;
      await uploadApartmentPhotos(
        building.id,
        apartment.apartmentNumber,
        [{ file: processed, caption: `Исправлено: ${beforePhoto.caption || ''}`.trim() }],
        'Устранено',
        { room: beforePhoto.room || 'Общее', role: 'after', pairId: beforePhoto.id }
      );
      addActivityLog('Добавлено фото «Стало»', `${building.name}, Кв. №${apartment.apartmentNumber}`);
      await onRefresh();
    } catch (err) {
      alert(err.message);
    }
  };

  const handleMoveOrder = async (fromIdx, toIdx) => {
    const list = [...(apartment.photos || [])];
    if (toIdx < 0 || toIdx >= list.length) return;
    const [item] = list.splice(fromIdx, 1);
    list.splice(toIdx, 0, item);
    try {
      await reorderPhotos(
        building.id,
        apartment.apartmentNumber,
        list.map((p) => p.id)
      );
      await onRefresh();
    } catch (err) {
      alert(err.message);
    }
  };

  const toggleSelect = (id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleBatchApplyCaption = async () => {
    if (selectedIds.size === 0) return;
    const updates = Array.from(selectedIds).map((id) => ({
      id,
      caption: batchCaptionText,
    }));
    try {
      await batchUpdateCaptions(building.id, apartment.apartmentNumber, updates);
      setBatchCaptionText('');
      setSelectedIds(new Set());
      await onRefresh();
    } catch (err) {
      alert(err.message);
    }
  };

  const handleBatchDelete = async () => {
    if (selectedIds.size === 0) return;
    if (!window.confirm(`Удалить выбранные фото (${selectedIds.size} шт.)?`)) return;
    try {
      for (const id of selectedIds) {
        await deletePhoto(building.id, apartment.apartmentNumber, id);
      }
      setSelectedIds(new Set());
      await onRefresh();
    } catch (err) {
      alert(err.message);
    }
  };

  const handleExportExcel = async () => {
    setBusyExport(true);
    try {
      const { exportToExcelXlsx } = await import('../exporters.js');
      await exportToExcelXlsx({
        filename: `Корпус_${building.id}_Кв_${apartment.apartmentNumber}.xlsx`,
        sheetName: `Кв ${apartment.apartmentNumber}`,
        apartments: [{ ...apartment, buildingName: building.name }],
      });
    } catch (err) {
      alert(err.message);
    } finally {
      setBusyExport(false);
    }
  };

  const handleExportWord = async () => {
    setBusyExport(true);
    try {
      const { exportToWordDocx } = await import('../exporters.js');
      await exportToWordDocx({
        filename: `Корпус_${building.id}_Кв_${apartment.apartmentNumber}_акт.docx`,
        title: `${building.name} — Квартира №${apartment.apartmentNumber}`,
        projectTitle: settings?.projectTitle,
        apartments: [{ ...apartment, buildingName: building.name }],
      });
    } catch (err) {
      alert(err.message);
    } finally {
      setBusyExport(false);
    }
  };

  const handleShareZip = async () => {
    setBusyExport(true);
    try {
      const { blob, filename } = await getApartmentZipBlob(building.id, apartment.apartmentNumber);
      await shareBlobOrFallback({
        blob,
        filename,
        title: `${building.name} — Кв. №${apartment.apartmentNumber}`,
        text: `Фотоотчёт по квартире №${apartment.apartmentNumber}`,
      });
    } catch (err) {
      alert(err.message);
    } finally {
      setBusyExport(false);
    }
  };

  const photos = apartment.photos || [];
  const filteredPhotos = photos.filter((p) => {
    if (roomFilter !== 'all' && (p.room || 'Общее') !== roomFilter) return false;
    if (photoFilter === 'all') return true;
    if (photoFilter === 'uncaptioned') return !p.caption || !p.caption.trim();
    return p.tag === photoFilter;
  });

  const beforeAfterPairs = photos
    .filter((p) => photos.some((a) => a.pairId === p.id))
    .map((before) => ({
      before,
      afterList: photos.filter((a) => a.pairId === before.id),
    }));

  const checklistDoneCount = checklistItems.filter((c) => checklist[c.id]).length;
  const hasPrev = apartment.apartmentNumber > building.from;
  const hasNext = apartment.apartmentNumber < building.to;
  const st = STATUS_CONFIG[status] || STATUS_CONFIG.not_started;

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft className="h-4 w-4" />
              Все квартиры
            </button>

            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-600">
                <FolderOpen className="h-5 w-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-xl font-bold text-slate-900">
                    {building.name} · Кв. №{apartment.apartmentNumber}
                  </h2>
                  <button
                    type="button"
                    onClick={handleToggleFavorite}
                    disabled={readOnly}
                    title="В избранное"
                    className="rounded p-1 hover:bg-slate-100"
                  >
                    <Star
                      className={`h-4 w-4 ${
                        favorite ? 'fill-amber-400 text-amber-400' : 'text-slate-300'
                      }`}
                    />
                  </button>
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${st.bg}`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${st.dot}`} />
                    {st.label}
                  </span>
                </div>
                <p className="text-xs text-slate-500">
                  Папка: <code className="rounded bg-slate-100 px-1.5 py-0.5">{apartment.folderName}</code>{' '}
                  · {pluralizePhotos(photos.length)}
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <div className="flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5">
              <button
                type="button"
                disabled={!hasPrev}
                onClick={() => onNavigateApartment(apartment.apartmentNumber - 1)}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium text-slate-700 hover:bg-white disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
                {hasPrev ? apartment.apartmentNumber - 1 : '—'}
              </button>
              <span className="px-1 text-slate-300">|</span>
              <button
                type="button"
                disabled={!hasNext}
                onClick={() => onNavigateApartment(apartment.apartmentNumber + 1)}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium text-slate-700 hover:bg-white disabled:opacity-40"
              >
                {hasNext ? apartment.apartmentNumber + 1 : '—'}
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={onOpenQrForApt}
              className="rounded-lg border border-slate-300 bg-white p-2 text-slate-600 hover:bg-slate-50"
              title="QR-код этой квартиры"
            >
              <QrCode className="h-4 w-4" />
            </button>

            <button
              type="button"
              disabled={busyExport}
              onClick={() => downloadApartmentZip(building.id, apartment.apartmentNumber)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 sm:text-sm"
            >
              <Download className="h-4 w-4" />
              ZIP
            </button>

            <button
              type="button"
              disabled={busyExport}
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 sm:text-sm"
            >
              <FileSpreadsheet className="h-4 w-4" />
              Excel
            </button>

            <button
              type="button"
              disabled={busyExport}
              onClick={handleExportWord}
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50 sm:text-sm"
            >
              <FileText className="h-4 w-4" />
              Word
            </button>

            <button
              type="button"
              onClick={onOpenApartmentPrintReport}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 sm:text-sm"
            >
              <Printer className="h-4 w-4 text-slate-500" />
              PDF
            </button>

            <button
              type="button"
              disabled={busyExport}
              onClick={handleShareZip}
              className="rounded-lg border border-slate-300 bg-white p-2 text-slate-600 hover:bg-slate-50"
              title="Поделиться ZIP-папкой (Telegram / WhatsApp)"
            >
              <Share2 className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Special Apartment Flags (Дефект двери, Отсутствие окна, Чужой склад, Нет ключа) */}
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
          <span className="text-xs font-semibold text-slate-500">Особые отметки по квартире:</span>
          {SPECIAL_FLAGS.map((sf) => {
            const active = flags.includes(sf.id);
            return (
              <button
                key={sf.id}
                type="button"
                disabled={readOnly}
                onClick={() => toggleFlag(sf.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition disabled:opacity-60 ${
                  active
                    ? sf.activeBtn
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {active && <Check className="h-3.5 w-3.5" />}
                {sf.label}
              </button>
            );
          })}
        </div>

        {/* Status, Inspector, Date & Note */}
        <div className="mt-4 grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 md:grid-cols-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-500">Статус</label>
            <select
              disabled={readOnly}
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                patchApt({ status: e.target.value }, `Статус: ${STATUS_CONFIG[e.target.value]?.label}`);
              }}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 disabled:bg-slate-50"
            >
              {statuses.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-500">Проверяющий</label>
            <input
              type="text"
              disabled={readOnly}
              value={inspector}
              onChange={(e) => setInspector(e.target.value)}
              onBlur={handleSaveMeta}
              placeholder="ФИО проверяющего"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 disabled:bg-slate-50"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-500">Дата осмотра</label>
            <input
              type="date"
              disabled={readOnly}
              value={inspectedAt}
              onChange={(e) => {
                setInspectedAt(e.target.value);
                patchApt({ inspectedAt: e.target.value });
              }}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 disabled:bg-slate-50"
            />
          </div>

          <div>
            <label className="mb-1 flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Примечание</span>
              {noteSaved && (
                <span className="inline-flex items-center gap-1 text-emerald-600">
                  <Check className="h-3 w-3" /> Сохранено
                </span>
              )}
            </label>
            <input
              type="text"
              disabled={readOnly}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              onBlur={handleSaveMeta}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur();
              }}
              placeholder="Комментарий по квартире..."
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 disabled:bg-slate-50"
            />
          </div>
        </div>

        {/* Checklist */}
        {checklistItems.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
              Чек-лист ({checklistDoneCount}/{checklistItems.length}):
            </span>
            {checklistItems.map((item) => {
              const checked = Boolean(checklist[item.id]);
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={readOnly}
                  onClick={() => toggleChecklistItem(item.id)}
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                    checked
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {checked ? <Check className="h-3 w-3" /> : <span className="h-2.5 w-2.5 rounded-full border border-slate-300" />}
                  {item.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Upload Dropzone & Camera */}
      {!readOnly && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              if (e.dataTransfer.files?.length) addFilesToStage(e.dataTransfer.files);
            }}
            className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-6 text-center transition ${
              dragActive
                ? 'border-blue-600 bg-blue-50'
                : 'border-slate-300 bg-slate-50/70'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) {
                  addFilesToStage(e.target.files);
                  e.target.value = '';
                }
              }}
            />
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) {
                  addFilesToStage(e.target.files);
                  e.target.value = '';
                }
              }}
            />

            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-blue-700"
              >
                <Camera className="h-4 w-4" />
                Снять на камеру
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                <UploadCloud className="h-4 w-4 text-blue-600" />
                Выбрать из галереи / файлов
              </button>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-center gap-4 text-xs text-slate-500">
              <label className="inline-flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={compressOnUpload}
                  onChange={(e) => setCompressOnUpload(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600"
                />
                Автосжатие фото
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={watermarkOnUpload}
                  onChange={(e) => setWatermarkOnUpload(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600"
                />
                Штамп (Корпус / Кв. / Дата)
              </label>
            </div>
          </div>

          {stagedFiles.length > 0 && (
            <div className="mt-4 space-y-4 rounded-xl border border-blue-200 bg-blue-50/40 p-4">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div className="text-sm font-semibold text-slate-900">
                  Подготовлено к загрузке: {stagedFiles.length} фото
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={uploadRoom}
                    onChange={(e) => setUploadRoom(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700"
                  >
                    {ROOM_OPTIONS.map((r) => (
                      <option key={r} value={r}>
                        Зона: {r}
                      </option>
                    ))}
                  </select>

                  <select
                    value={uploadTag}
                    onChange={(e) => setUploadTag(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700"
                  >
                    {tags.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>

                  <div className="flex items-center gap-1">
                    <input
                      type="text"
                      value={bulkUploadCaption}
                      onChange={(e) => setBulkUploadCaption(e.target.value)}
                      placeholder="Общая подпись..."
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
                    />
                    <VoiceMicButton
                      onTranscript={(txt) =>
                        setBulkUploadCaption((prev) => (prev ? `${prev} ${txt}` : txt))
                      }
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setStagedFiles((prev) =>
                          prev.map((item) => ({ ...item, caption: bulkUploadCaption }))
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-blue-600" />
                      Ко всем
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      stagedFiles.forEach((s) => URL.revokeObjectURL(s.previewUrl));
                      setStagedFiles([]);
                    }}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-600"
                  >
                    Очистить
                  </button>

                  <button
                    type="button"
                    disabled={uploading}
                    onClick={handleUploadSubmit}
                    className="rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                  >
                    {uploading ? 'Сохранение...' : `Загрузить в папку (${stagedFiles.length})`}
                  </button>
                </div>
              </div>

              {quickCaptions.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-medium text-slate-500">Быстрые подписи:</span>
                  {quickCaptions.map((qc) => (
                    <button
                      key={qc}
                      type="button"
                      onClick={() => {
                        setBulkUploadCaption(qc);
                        setStagedFiles((prev) => prev.map((item) => ({ ...item, caption: qc })));
                      }}
                      className="rounded-full border border-blue-200 bg-white px-2.5 py-0.5 text-[11px] font-medium text-blue-700 hover:bg-blue-50"
                    >
                      {qc}
                    </button>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
                {stagedFiles.map((item) => (
                  <div
                    key={item.id}
                    className="relative flex flex-col overflow-hidden rounded-lg border border-slate-200 bg-white"
                  >
                    <div className="relative aspect-[4/3] bg-slate-100">
                      <img
                        src={item.previewUrl}
                        alt={item.file.name}
                        className="h-full w-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => removeStagedFile(item.id)}
                        className="absolute top-1.5 right-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-slate-900/75 text-white hover:bg-red-600"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="flex items-center gap-1 p-2">
                      <input
                        type="text"
                        value={item.caption}
                        onChange={(e) => {
                          const val = e.target.value;
                          setStagedFiles((prev) =>
                            prev.map((x) => (x.id === item.id ? { ...x, caption: val } : x))
                          );
                        }}
                        placeholder="Подпись к фото..."
                        className="w-full rounded border border-slate-200 px-2 py-1 text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
                      />
                      <VoiceMicButton
                        onTranscript={(txt) =>
                          setStagedFiles((prev) =>
                            prev.map((x) =>
                              x.id === item.id
                                ? { ...x, caption: x.caption ? `${x.caption} ${txt}` : txt }
                                : x
                            )
                          )
                        }
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Filters & Before/After Switch */}
      <div className="space-y-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPhotoFilter('all')}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-medium ${
                photoFilter === 'all'
                  ? 'bg-slate-900 text-white'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              Все ({photos.length})
            </button>
            <button
              type="button"
              onClick={() => setPhotoFilter('uncaptioned')}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-medium ${
                photoFilter === 'uncaptioned'
                  ? 'bg-slate-900 text-white'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              Без подписи ({photos.filter((p) => !p.caption?.trim()).length})
            </button>
            {tags
              .filter((t) => photos.some((p) => p.tag === t))
              .map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setPhotoFilter(t)}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-medium ${
                    photoFilter === t
                      ? 'bg-blue-600 text-white'
                      : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {t} ({photos.filter((p) => p.tag === t).length})
                </button>
              ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={roomFilter}
              onChange={(e) => setRoomFilter(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700"
            >
              <option value="all">Все зоны / комнаты</option>
              {ROOM_OPTIONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>

            {beforeAfterPairs.length > 0 && (
              <button
                type="button"
                onClick={() => setCompareMode((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                  compareMode
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-700'
                    : 'border-slate-200 bg-white text-slate-700'
                }`}
              >
                <GitCompareArrows className="h-3.5 w-3.5" />
                Было → Стало ({beforeAfterPairs.length})
              </button>
            )}

            {!readOnly && photos.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  if (selectedIds.size === filteredPhotos.length) {
                    setSelectedIds(new Set());
                  } else {
                    setSelectedIds(new Set(filteredPhotos.map((p) => p.id)));
                  }
                }}
                className="text-xs font-medium text-blue-600 hover:underline"
              >
                {selectedIds.size === filteredPhotos.length && filteredPhotos.length > 0
                  ? 'Снять выделение'
                  : 'Выделить все'}
              </button>
            )}
          </div>
        </div>

        {!readOnly && selectedIds.size > 0 && (
          <div className="flex flex-col gap-2 rounded-xl border border-blue-200 bg-blue-50 p-3 sm:flex-row sm:items-center sm:justify-between">
            <span className="text-xs font-semibold text-blue-900">
              Выбрано фото: {selectedIds.size}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={batchCaptionText}
                onChange={(e) => setBatchCaptionText(e.target.value)}
                placeholder="Подпись для выбранных..."
                className="rounded-lg border border-blue-200 bg-white px-2.5 py-1.5 text-xs text-slate-800"
              />
              <button
                type="button"
                onClick={handleBatchApplyCaption}
                className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
              >
                Применить подпись
              </button>
              <button
                type="button"
                onClick={handleBatchDelete}
                className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700"
              >
                Удалить выбранные
              </button>
            </div>
          </div>
        )}

        {compareMode && beforeAfterPairs.length > 0 ? (
          <div className="space-y-4">
            {beforeAfterPairs.map(({ before, afterList }) => (
              <div
                key={before.id}
                className="grid grid-cols-1 gap-4 rounded-2xl border border-emerald-200 bg-white p-4 md:grid-cols-2"
              >
                <div>
                  <div className="mb-1.5 text-xs font-bold uppercase text-amber-700">
                    Было ({before.tag})
                  </div>
                  <img
                    src={before.url}
                    alt={before.caption}
                    onClick={() => onOpenLightbox(before)}
                    className="aspect-[4/3] w-full cursor-zoom-in rounded-xl object-cover"
                  />
                  <p className="mt-1.5 text-sm font-medium text-slate-800">
                    {before.caption || 'Без подписи'}
                  </p>
                </div>
                <div className="space-y-3">
                  {afterList.map((after) => (
                    <div key={after.id}>
                      <div className="mb-1.5 text-xs font-bold uppercase text-emerald-700">
                        Стало (Устранено)
                      </div>
                      <img
                        src={after.url}
                        alt={after.caption}
                        onClick={() => onOpenLightbox(after)}
                        className="aspect-[4/3] w-full cursor-zoom-in rounded-xl object-cover"
                      />
                      <p className="mt-1.5 text-sm font-medium text-slate-800">
                        {after.caption || 'Без подписи'}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : filteredPhotos.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
            {photos.length === 0
              ? 'В папке этой квартиры пока нет фотографий. Сделайте снимок камерой или выберите файлы выше.'
              : 'Нет фотографий по выбранному фильтру.'}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {filteredPhotos.map((photo) => {
              const globalIdx = photos.findIndex((p) => p.id === photo.id);
              return (
                <PhotoCard
                  key={photo.id}
                  photo={photo}
                  index={globalIdx}
                  totalCount={photos.length}
                  allPhotos={photos}
                  buildingName={building.name}
                  buildingId={building.id}
                  aptNumber={apartment.apartmentNumber}
                  tags={tags}
                  quickCaptions={quickCaptions}
                  readOnly={readOnly}
                  selected={selectedIds.has(photo.id)}
                  onToggleSelect={toggleSelect}
                  onOpenLightbox={onOpenLightbox}
                  onOpenAnnotator={onOpenAnnotator}
                  onMoveOrder={handleMoveOrder}
                  onAttachAfterPhoto={handleAttachAfterPhoto}
                  onRefresh={onRefresh}
                />
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
