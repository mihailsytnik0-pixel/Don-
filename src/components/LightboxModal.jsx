import React, { useEffect, useState } from 'react';
import { X, ChevronLeft, ChevronRight, Download, Trash2, Check, RotateCw, Pencil } from 'lucide-react';
import { deletePhoto, downloadSinglePhoto, replacePhotoImage, updatePhoto } from '../api.js';
import { rotateImageFile } from '../imageTools.js';
import { ROOM_OPTIONS, formatBytes } from '../utils.js';
import VoiceMicButton from './VoiceMicButton.jsx';

export default function LightboxModal({
  photos,
  currentPhoto,
  buildingId,
  aptNumber,
  tags,
  readOnly,
  onClose,
  onSelectPhoto,
  onOpenAnnotator,
  onRefresh,
}) {
  const index = photos.findIndex((p) => p.id === currentPhoto.id);
  const [caption, setCaption] = useState(currentPhoto.caption || '');
  const [tag, setTag] = useState(currentPhoto.tag || 'Общий вид');
  const [room, setRoom] = useState(currentPhoto.room || 'Общее');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setCaption(currentPhoto.caption || '');
    setTag(currentPhoto.tag || 'Общий вид');
    setRoom(currentPhoto.room || 'Общее');
    setSaved(false);
  }, [currentPhoto.id, currentPhoto.caption, currentPhoto.tag, currentPhoto.room]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft' && index > 0 && e.target.tagName !== 'TEXTAREA') {
        onSelectPhoto(photos[index - 1]);
      }
      if (e.key === 'ArrowRight' && index < photos.length - 1 && e.target.tagName !== 'TEXTAREA') {
        onSelectPhoto(photos[index + 1]);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [index, photos, onClose, onSelectPhoto]);

  const handleSave = async () => {
    if (readOnly) return;
    setSaving(true);
    try {
      await updatePhoto(buildingId, aptNumber, currentPhoto.id, { caption, tag, room });
      setSaved(true);
      setTimeout(() => setSaved(false), 1500);
      await onRefresh();
    } catch (err) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleRotate = async () => {
    if (readOnly) return;
    setSaving(true);
    try {
      const file = await rotateImageFile(currentPhoto.url, 90);
      await replacePhotoImage(buildingId, aptNumber, currentPhoto.id, file);
      await onRefresh();
    } catch (err) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (readOnly) return;
    if (!window.confirm('Удалить это фото?')) return;
    try {
      await deletePhoto(buildingId, aptNumber, currentPhoto.id);
      await onRefresh();
      if (photos.length <= 1) {
        onClose();
      } else {
        const nextIdx = index < photos.length - 1 ? index + 1 : index - 1;
        onSelectPhoto(photos[nextIdx]);
      }
    } catch (err) {
      alert(err.message);
    }
  };

  return (
    <div className="no-print fixed inset-0 z-50 flex flex-col bg-slate-950/95 text-white lg:flex-row">
      <div className="relative flex flex-1 items-center justify-center p-4 sm:p-8">
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
        >
          <X className="h-5 w-5" />
        </button>

        {index > 0 && (
          <button
            type="button"
            onClick={() => onSelectPhoto(photos[index - 1])}
            className="absolute left-3 flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
          >
            <ChevronLeft className="h-6 w-6" />
          </button>
        )}

        <img
          src={currentPhoto.url}
          alt={caption || currentPhoto.originalName}
          className="max-h-[70vh] max-w-full rounded-lg object-contain lg:max-h-[90vh]"
        />

        {index < photos.length - 1 && (
          <button
            type="button"
            onClick={() => onSelectPhoto(photos[index + 1])}
            className="absolute right-3 flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
          >
            <ChevronRight className="h-6 w-6" />
          </button>
        )}

        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-black/60 px-3 py-1 text-xs text-slate-300">
          {index + 1} / {photos.length}
        </div>
      </div>

      <div className="flex w-full flex-col justify-between border-t border-white/10 bg-slate-900 p-5 lg:w-96 lg:border-t-0 lg:border-l">
        <div className="space-y-4">
          <div>
            <h3 className="text-base font-semibold text-white">
              Квартира №{aptNumber} · Фото {index + 1}
            </h3>
            <p className="mt-0.5 truncate text-xs text-slate-400">
              {currentPhoto.originalName} · {formatBytes(currentPhoto.size)}
            </p>
            <p className="text-xs text-slate-500">
              {new Date(currentPhoto.createdAt).toLocaleString('ru-RU')}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Зона</label>
              <select
                disabled={readOnly}
                value={room}
                onChange={(e) => setRoom(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-2 text-xs text-white"
              >
                {ROOM_OPTIONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Категория</label>
              <select
                disabled={readOnly}
                value={tag}
                onChange={(e) => setTag(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-2 text-xs text-white"
              >
                {tags.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-xs font-medium text-slate-300">Подпись к фотографии</label>
              {!readOnly && (
                <VoiceMicButton
                  className="bg-slate-800 text-slate-200 hover:bg-slate-700"
                  onTranscript={(txt) => setCaption((prev) => (prev ? `${prev} ${txt}` : txt))}
                />
              )}
            </div>
            <textarea
              rows={4}
              disabled={readOnly}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Опишите выполненные работы, замечание или узел..."
              className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
            />
          </div>

          {!readOnly && (
            <div className="space-y-2">
              <button
                type="button"
                disabled={saving}
                onClick={handleSave}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {saved ? (
                  <>
                    <Check className="h-4 w-4" /> Сохранено
                  </>
                ) : saving ? (
                  'Сохранение...'
                ) : (
                  'Сохранить подпись'
                )}
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleRotate}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-white hover:bg-slate-700"
                >
                  <RotateCw className="h-3.5 w-3.5" />
                  Повернуть 90°
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenAnnotator(currentPhoto);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-white hover:bg-slate-700"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Рисовать
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="mt-6 flex items-center gap-2 border-t border-white/10 pt-4">
          <button
            type="button"
            onClick={() => downloadSinglePhoto(buildingId, aptNumber, currentPhoto.id)}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm font-medium text-white hover:bg-slate-700"
          >
            <Download className="h-4 w-4" />
            Скачать
          </button>
          {!readOnly && (
            <button
              type="button"
              onClick={handleDelete}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-red-900/60 bg-red-950/60 px-3 py-2 text-sm font-medium text-red-300 hover:bg-red-900/60"
            >
              <Trash2 className="h-4 w-4" />
              Удалить
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
