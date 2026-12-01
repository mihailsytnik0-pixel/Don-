import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  UploadCloud,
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
} from 'lucide-react';
import {
  updateApartment,
  uploadApartmentPhotos,
  updatePhoto,
  batchUpdateCaptions,
  deletePhoto,
  downloadSinglePhoto,
  downloadApartmentZip,
} from '../api.js';
import { STATUS_CONFIG, formatBytes, pluralizePhotos } from '../utils.js';

function PhotoCard({
  photo,
  buildingId,
  aptNumber,
  tags,
  selected,
  onToggleSelect,
  onOpenLightbox,
  onPhotoUpdated,
  onPhotoDeleted,
}) {
  const [caption, setCaption] = useState(photo.caption || '');
  const [tag, setTag] = useState(photo.tag || 'Общий вид');
  const [saving, setSaving] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);

  useEffect(() => {
    setCaption(photo.caption || '');
    setTag(photo.tag || 'Общий вид');
  }, [photo.id, photo.caption, photo.tag]);

  const saveChanges = async (nextCaption = caption, nextTag = tag) => {
    if (nextCaption === (photo.caption || '') && nextTag === (photo.tag || 'Общий вид')) {
      return;
    }
    setSaving(true);
    try {
      const updated = await updatePhoto(buildingId, aptNumber, photo.id, {
        caption: nextCaption,
        tag: nextTag,
      });
      onPhotoUpdated(updated);
      setSavedFlash(true);
      setTimeout(() => setSavedFlash(false), 1500);
    } catch (err) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleTagChange = (e) => {
    const nextTag = e.target.value;
    setTag(nextTag);
    saveChanges(caption, nextTag);
  };

  const handleDelete = async () => {
    if (!window.confirm('Удалить это фото из папки квартиры?')) return;
    try {
      await deletePhoto(buildingId, aptNumber, photo.id);
      onPhotoDeleted(photo.id);
    } catch (err) {
      alert(err.message);
    }
  };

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

        <button
          type="button"
          onClick={() => onToggleSelect(photo.id)}
          className={`absolute top-2.5 left-2.5 flex h-7 w-7 items-center justify-center rounded-lg shadow-xs transition ${
            selected
              ? 'bg-blue-600 text-white'
              : 'bg-white/90 text-slate-600 hover:bg-white'
          }`}
          title="Выбрать фото"
        >
          {selected ? <CheckSquare className="h-4 w-4" /> : <Square className="h-4 w-4" />}
        </button>

        <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onOpenLightbox(photo)}
            className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-900/70 text-white backdrop-blur-xs transition hover:bg-slate-900"
            title="Увеличить"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => downloadSinglePhoto(buildingId, aptNumber, photo.id)}
            className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-900/70 text-white backdrop-blur-xs transition hover:bg-slate-900"
            title="Скачать фото с подписью в имени файла"
          >
            <Download className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleDelete}
            className="flex h-7 w-7 items-center justify-center rounded-lg bg-red-600/85 text-white backdrop-blur-xs transition hover:bg-red-700"
            title="Удалить фото"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-2.5 p-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Tag className="h-3.5 w-3.5 text-slate-400" />
            <select
              value={tag}
              onChange={handleTagChange}
              className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none"
            >
              {tags.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          <span className="text-[11px] text-slate-400">{formatBytes(photo.size)}</span>
        </div>

        <div className="relative">
          <textarea
            rows={2}
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            onBlur={() => saveChanges(caption, tag)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                e.currentTarget.blur();
              }
            }}
            placeholder="Добавьте подпись к фото..."
            className="w-full resize-none rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-sm text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/15 focus:outline-none"
          />
          {(saving || savedFlash) && (
            <span className="absolute right-2 bottom-2 inline-flex items-center gap-1 rounded bg-white/95 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 shadow-xs">
              {saving ? 'Сохранение...' : (
                <>
                  <Check className="h-3 w-3" /> Сохранено
                </>
              )}
            </span>
          )}
        </div>

        <div className="mt-auto flex items-center justify-between text-[11px] text-slate-400">
          <span className="truncate" title={photo.originalName}>
            {photo.originalName}
          </span>
          <span className="shrink-0">
            {new Date(photo.createdAt).toLocaleDateString('ru-RU')}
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
  onBack,
  onNavigateApartment,
  onRefresh,
  onOpenLightbox,
  onOpenApartmentPrintReport,
}) {
  const [status, setStatus] = useState(apartment.status || 'not_started');
  const [note, setNote] = useState(apartment.note || '');
  const [noteSaved, setNoteSaved] = useState(false);

  const [stagedFiles, setStagedFiles] = useState([]); // { id, file, previewUrl, caption }
  const [uploadTag, setUploadTag] = useState(tags[0] || 'Общий вид');
  const [bulkUploadCaption, setBulkUploadCaption] = useState('');
  const [uploading, setUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);

  const [selectedIds, setSelectedIds] = useState(new Set());
  const [batchCaptionText, setBatchCaptionText] = useState('');
  const [photoFilter, setPhotoFilter] = useState('all');

  const fileInputRef = useRef(null);

  useEffect(() => {
    setStatus(apartment.status || 'not_started');
    setNote(apartment.note || '');
    setSelectedIds(new Set());
    setStagedFiles((prev) => {
      prev.forEach((p) => URL.revokeObjectURL(p.previewUrl));
      return [];
    });
  }, [apartment.buildingId, apartment.apartmentNumber]);

  const handleStatusChange = async (newStatus) => {
    setStatus(newStatus);
    try {
      await updateApartment(building.id, apartment.apartmentNumber, { status: newStatus });
      onRefresh();
    } catch (err) {
      alert(err.message);
    }
  };

  const handleSaveNote = async () => {
    if (note === (apartment.note || '')) return;
    try {
      await updateApartment(building.id, apartment.apartmentNumber, { note });
      setNoteSaved(true);
      setTimeout(() => setNoteSaved(false), 1500);
      onRefresh();
    } catch (err) {
      alert(err.message);
    }
  };

  const addFilesToStage = (fileList) => {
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

  const handleApplyBulkUploadCaption = () => {
    setStagedFiles((prev) => prev.map((item) => ({ ...item, caption: bulkUploadCaption })));
  };

  const handleUploadSubmit = async () => {
    if (stagedFiles.length === 0 || uploading) return;
    setUploading(true);
    try {
      await uploadApartmentPhotos(
        building.id,
        apartment.apartmentNumber,
        stagedFiles.map((s) => ({ file: s.file, caption: s.caption })),
        uploadTag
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

  const photos = apartment.photos || [];
  const filteredPhotos = photos.filter((p) => {
    if (photoFilter === 'all') return true;
    if (photoFilter === 'uncaptioned') return !p.caption || !p.caption.trim();
    return p.tag === photoFilter;
  });

  const hasPrev = apartment.apartmentNumber > building.from;
  const hasNext = apartment.apartmentNumber < building.to;
  const st = STATUS_CONFIG[status] || STATUS_CONFIG.not_started;

  return (
    <div className="space-y-5">
      {/* Top Folder Navigation & Actions */}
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
                    {building.name} · Квартира №{apartment.apartmentNumber}
                  </h2>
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

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5">
              <button
                type="button"
                disabled={!hasPrev}
                onClick={() => onNavigateApartment(apartment.apartmentNumber - 1)}
                className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-white disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
                Кв. {hasPrev ? apartment.apartmentNumber - 1 : '—'}
              </button>
              <span className="px-1 text-slate-300">|</span>
              <button
                type="button"
                disabled={!hasNext}
                onClick={() => onNavigateApartment(apartment.apartmentNumber + 1)}
                className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-white disabled:opacity-40"
              >
                Кв. {hasNext ? apartment.apartmentNumber + 1 : '—'}
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => downloadApartmentZip(building.id, apartment.apartmentNumber)}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3.5 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-blue-700"
            >
              <Download className="h-4 w-4" />
              Выгрузить папку (ZIP)
            </button>

            <button
              type="button"
              onClick={onOpenApartmentPrintReport}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <Printer className="h-4 w-4 text-slate-500" />
              Отчёт / PDF
            </button>
          </div>
        </div>

        {/* Status & Apartment Note */}
        <div className="mt-4 grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 md:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-500">
              Статус квартиры
            </label>
            <select
              value={status}
              onChange={(e) => handleStatusChange(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
            >
              {statuses.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <label className="mb-1 flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Общее примечание по квартире</span>
              {noteSaved && (
                <span className="inline-flex items-center gap-1 text-emerald-600">
                  <Check className="h-3 w-3" /> Сохранено
                </span>
              )}
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              onBlur={handleSaveNote}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur();
              }}
              placeholder="Например: Проверено 01.12, замечания по откосам..."
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Upload Dropzone & Staging Area */}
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
            if (e.dataTransfer.files?.length) {
              addFilesToStage(e.dataTransfer.files);
            }
          }}
          onClick={() => fileInputRef.current?.click()}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-7 text-center transition ${
            dragActive
              ? 'border-blue-600 bg-blue-50'
              : 'border-slate-300 bg-slate-50/70 hover:border-blue-400 hover:bg-blue-50/40'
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
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-blue-100 text-blue-600">
            <UploadCloud className="h-6 w-6" />
          </div>
          <p className="mt-2.5 text-sm font-semibold text-slate-800">
            Перетащите фото сюда или нажмите для выбора
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Можно выбрать сразу несколько фото (JPG, PNG, WEBP, HEIC) и подписать их перед загрузкой или после
          </p>
        </div>

        {/* Staged Photos Queue */}
        {stagedFiles.length > 0 && (
          <div className="mt-4 space-y-4 rounded-xl border border-blue-200 bg-blue-50/40 p-4">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="text-sm font-semibold text-slate-900">
                Подготовлено к загрузке: {stagedFiles.length} фото
              </div>

              <div className="flex flex-wrap items-center gap-2">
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

                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={bulkUploadCaption}
                    onChange={(e) => setBulkUploadCaption(e.target.value)}
                    placeholder="Общая подпись для всех..."
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 placeholder:text-slate-400"
                  />
                  <button
                    type="button"
                    onClick={handleApplyBulkUploadCaption}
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
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                >
                  Очистить
                </button>

                <button
                  type="button"
                  disabled={uploading}
                  onClick={handleUploadSubmit}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-blue-700 disabled:opacity-50"
                >
                  {uploading ? 'Загрузка...' : `Загрузить в папку (${stagedFiles.length})`}
                </button>
              </div>
            </div>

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
                  <div className="p-2">
                    <input
                      type="text"
                      value={item.caption}
                      onChange={(e) => {
                        const val = e.target.value;
                        setStagedFiles((prev) =>
                          prev.map((x) => (x.id === item.id ? { ...x, caption: val } : x))
                        );
                      }}
                      placeholder="Подпись к этому фото..."
                      className="w-full rounded border border-slate-200 px-2 py-1 text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Gallery Header & Batch Actions */}
      <div className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPhotoFilter('all')}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-medium ${
                photoFilter === 'all'
                  ? 'bg-slate-900 text-white'
                  : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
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
                  : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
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
                      : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {t} ({photos.filter((p) => p.tag === t).length})
                </button>
              ))}
          </div>

          {photos.length > 0 && (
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

        {selectedIds.size > 0 && (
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

        {filteredPhotos.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
            {photos.length === 0
              ? 'В папке этой квартиры пока нет фотографий. Загрузите первые снимки выше.'
              : 'Нет фотографий по выбранному фильтру.'}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {filteredPhotos.map((photo) => (
              <PhotoCard
                key={photo.id}
                photo={photo}
                buildingId={building.id}
                aptNumber={apartment.apartmentNumber}
                tags={tags}
                selected={selectedIds.has(photo.id)}
                onToggleSelect={toggleSelect}
                onOpenLightbox={onOpenLightbox}
                onPhotoUpdated={() => onRefresh()}
                onPhotoDeleted={() => onRefresh()}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
