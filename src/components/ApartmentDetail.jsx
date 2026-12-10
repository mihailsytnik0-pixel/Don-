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
  Flashlight,
  KeyRound,
  Package,
  DoorClosed,
  AppWindow,
  Lock,
  Gauge,
  MessageSquare,
  PenLine,
  Copy,
  Video,
  Mic,
  Wand2,
  Zap,
  ShieldCheck,
  AlertCircle,
} from 'lucide-react';
import {
  acquireApartmentLock,
  addApartmentComment,
  copyApartmentTemplate,
  copyPhotoToApartments,
  releaseApartmentLock,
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
import { analyzeImageQuality, computeFileSha256, parseImageExif } from '../exifTools.js';
import {
  COLOR_HIGHLIGHTS,
  COLOR_HIGHLIGHT_LIST,
  DOOR_DEFECT_DETAILS,
  ROOM_OPTIONS,
  SPECIAL_FLAGS,
  STATUS_CONFIG,
  STORAGE_MATERIALS,
  WINDOW_DETAILS,
  addActivityLog,
  formatBytes,
  getApartmentFloor,
  getPermissions,
  normalizeCaptionText,
  pluralizePhotos,
  suggestFromCaption,
} from '../utils.js';
import VoiceMicButton from './VoiceMicButton.jsx';
import ScreenFlashlightModal from './ScreenFlashlightModal.jsx';
import SignaturePadModal from './SignaturePadModal.jsx';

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
  perms,
  selected,
  onToggleSelect,
  onOpenLightbox,
  onOpenAnnotator,
  onMoveOrder,
  onAttachAfterPhoto,
  onSuggestFlagsFromCaption,
  onRefresh,
}) {
  const [caption, setCaption] = useState(photo.caption || '');
  const [tag, setTag] = useState(photo.tag || 'Общий вид');
  const [room, setRoom] = useState(photo.room || 'Общее');
  const [saving, setSaving] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);
  const [busyImg, setBusyImg] = useState(false);

  const afterInputRef = useRef(null);
  const mediaType = photo.mediaType || 'image';

  useEffect(() => {
    setCaption(photo.caption || '');
    setTag(photo.tag || 'Общий вид');
    setRoom(photo.room || 'Общее');
  }, [photo.id, photo.caption, photo.tag, photo.room]);

  const saveChanges = async (nextCaption = caption, nextTag = tag, nextRoom = room) => {
    if (!perms.canEditMeta) return;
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
    if (!perms.canEditMeta || busyImg || mediaType !== 'image') return;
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
    if (!perms.canEditMeta || busyImg || mediaType !== 'image') return;
    setBusyImg(true);
    try {
      const file = await applyWatermarkToFile(photo.url, {
        buildingName,
        aptNumber,
        caption,
        dateStr: photo.exif?.dateTime || new Date(photo.createdAt).toLocaleString('ru-RU'),
        frameId: photo.id,
        gpsLat: photo.exif?.lat,
        gpsLon: photo.exif?.lon,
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

  const handleCopyToApts = async () => {
    const raw = window.prompt(
      'Укажите номера квартир этого корпуса через запятую, куда скопировать этот файл (например: 226, 227):'
    );
    if (!raw) return;
    const targets = raw
      .split(/[,\s;]+/)
      .map((x) => Number(x.trim()))
      .filter((n) => Number.isInteger(n) && n > 0);
    if (!targets.length) return;
    try {
      const res = await copyPhotoToApartments(buildingId, aptNumber, photo.id, targets);
      addActivityLog('Копирование фото', `Из Кв. №${aptNumber} в ${targets.join(', ')}`);
      alert(`Скопировано в ${res.copiedCount} папок квартир.`);
    } catch (err) {
      alert(err.message);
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
    if (!perms.canDelete) return;
    if (!window.confirm('Удалить этот файл из папки квартиры?')) return;
    try {
      await deletePhoto(buildingId, aptNumber, photo.id);
      addActivityLog('Удалён файл', `${buildingName}, Кв. №${aptNumber}`);
      await onRefresh();
    } catch (err) {
      alert(err.message);
    }
  };

  const suggestion = perms.canEditMeta ? suggestFromCaption(caption) : { flags: [], tag: null };
  const afterPhoto = allPhotos.find((p) => p.pairId === photo.id);
  const parentBefore = photo.pairId ? allPhotos.find((p) => p.id === photo.pairId) : null;

  return (
    <div
      className={`group flex flex-col overflow-hidden rounded-xl border bg-white shadow-xs transition ${
        selected ? 'border-blue-600 ring-2 ring-blue-600/20' : 'border-slate-200'
      }`}
    >
      <div className="relative aspect-[4/3] bg-slate-100">
        {mediaType === 'video' ? (
          <video src={photo.url} controls className="h-full w-full object-cover" />
        ) : mediaType === 'audio' ? (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-slate-900 p-4 text-white">
            <Mic className="h-8 w-8 text-blue-400" />
            <span className="text-xs text-slate-300">Голосовой комментарий</span>
            <audio src={photo.url} controls className="w-full" />
          </div>
        ) : (
          <img
            src={photo.url}
            alt={caption || photo.originalName}
            onClick={() => onOpenLightbox(photo)}
            className="h-full w-full cursor-zoom-in object-cover transition duration-300 group-hover:scale-[1.02]"
          />
        )}

        {perms.canEditMeta && (
          <button
            type="button"
            onClick={() => onToggleSelect(photo.id)}
            className={`absolute top-2 left-2 flex h-7 w-7 items-center justify-center rounded-lg shadow-xs transition ${
              selected ? 'bg-blue-600 text-white' : 'bg-white/90 text-slate-600 hover:bg-white'
            }`}
            title="Выбрать"
          >
            {selected ? <CheckSquare className="h-4 w-4" /> : <Square className="h-4 w-4" />}
          </button>
        )}

        {(photo.role === 'after' || afterPhoto || photo.qualityFlags?.length > 0) && (
          <div className="absolute bottom-2 left-2 flex flex-wrap gap-1">
            {(photo.role === 'after' || afterPhoto) && (
              <span className="rounded-md bg-emerald-600/90 px-2 py-0.5 text-[10px] font-bold text-white">
                {photo.role === 'after'
                  ? `СТАЛО${parentBefore ? ' (исправлено)' : ''}`
                  : 'БЫЛО → ЕСТЬ «СТАЛО»'}
              </span>
            )}
            {photo.qualityFlags?.includes('dark') && (
              <span className="rounded-md bg-amber-600/90 px-1.5 py-0.5 text-[10px] font-bold text-white">
                Тёмное
              </span>
            )}
            {photo.qualityFlags?.includes('blurry') && (
              <span className="rounded-md bg-rose-600/90 px-1.5 py-0.5 text-[10px] font-bold text-white">
                Размыто?
              </span>
            )}
          </div>
        )}

        <div className="absolute top-2 right-2 flex flex-wrap items-center justify-end gap-1">
          {mediaType === 'image' && (
            <button
              type="button"
              onClick={() => onOpenLightbox(photo)}
              className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-900/70 text-white hover:bg-slate-900"
              title="Увеличить"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          )}
          {perms.canEditMeta && mediaType === 'image' && (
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
                title="Стрелки / номера 1,2,3 / размытие / обрезка"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={busyImg}
                onClick={handleStamp}
                className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-900/70 text-white hover:bg-slate-900 disabled:opacity-40"
                title="Штамп (Корпус/Кв/Дата/GPS/ID)"
              >
                <Stamp className="h-3.5 w-3.5" />
              </button>
            </>
          )}
          {perms.canEditMeta && (
            <button
              type="button"
              onClick={handleCopyToApts}
              className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-900/70 text-white hover:bg-slate-900"
              title="Скопировать фото в другие квартиры"
            >
              <Copy className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => downloadSinglePhoto(buildingId, aptNumber, photo.id)}
            className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-900/70 text-white hover:bg-slate-900"
            title="Скачать"
          >
            <Download className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleSharePhoto}
            className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-900/70 text-white hover:bg-slate-900"
            title="Поделиться"
          >
            <Share2 className="h-3.5 w-3.5" />
          </button>
          {perms.canDelete && (
            <button
              type="button"
              onClick={handleDelete}
              className="flex h-7 w-7 items-center justify-center rounded-lg bg-red-600/85 text-white hover:bg-red-700"
              title="Удалить"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-2 p-3">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <select
            disabled={!perms.canEditMeta}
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
              disabled={!perms.canEditMeta}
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
            disabled={!perms.canEditMeta}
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
          {perms.canEditMeta && (
            <div className="absolute top-1.5 right-1.5 flex flex-col gap-1">
              <VoiceMicButton
                onTranscript={(text) => {
                  const next = caption ? `${caption} ${text}` : text;
                  setCaption(next);
                  saveChanges(next, tag, room);
                }}
              />
              {caption.trim().length > 2 && (
                <button
                  type="button"
                  title="Привести сокращения к стандарту (дв.→дверь, зам.→замок)"
                  onClick={() => {
                    const norm = normalizeCaptionText(caption);
                    setCaption(norm);
                    saveChanges(norm, tag, room);
                  }}
                  className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-blue-600"
                >
                  <Wand2 className="h-3 w-3" />
                </button>
              )}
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

        {/* Auto-suggested Flag/Tag pill from caption text */}
        {perms.canEditMeta && (suggestion.flags.length > 0 || (suggestion.tag && suggestion.tag !== tag)) && (
          <div className="flex flex-wrap items-center gap-1">
            {suggestion.tag && suggestion.tag !== tag && (
              <button
                type="button"
                onClick={() => {
                  setTag(suggestion.tag);
                  saveChanges(caption, suggestion.tag, room);
                }}
                className="rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700 hover:bg-blue-100"
              >
                + Тег «{suggestion.tag}»
              </button>
            )}
            {suggestion.flags.map((fid) => {
              const sf = SPECIAL_FLAGS.find((x) => x.id === fid);
              return (
                <button
                  key={fid}
                  type="button"
                  onClick={() => onSuggestFlagsFromCaption([fid])}
                  className="rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700 hover:bg-rose-100"
                >
                  + Флаг «{sf?.label || fid}»
                </button>
              );
            })}
          </div>
        )}

        {perms.canEditMeta && (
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

        {(photo.exif?.dateTime || photo.exif?.model || photo.sha256) && (
          <div className="rounded bg-slate-50 px-2 py-1 text-[10px] text-slate-500 space-y-0.5">
            {photo.exif?.dateTime && (
              <div>
                EXIF: {photo.exif.dateTime}
                {photo.exif.model ? ` · ${photo.exif.model}` : ''}
                {photo.exif.lat ? ` · GPS: ${photo.exif.lat}, ${photo.exif.lon}` : ''}
              </div>
            )}
            {photo.sha256 && (
              <div className="inline-flex items-center gap-1 font-mono text-[9px] text-slate-400">
                <ShieldCheck className="h-3 w-3 text-emerald-600" />
                SHA256: {photo.sha256.slice(0, 14)}…
              </div>
            )}
          </div>
        )}

        <div className="mt-auto flex items-center justify-between gap-1 pt-1 text-[11px] text-slate-400">
          <div className="flex items-center gap-1">
            {perms.canEditMeta && totalCount > 1 && (
              <>
                <button
                  type="button"
                  disabled={index === 0}
                  onClick={() => onMoveOrder(index, index - 1)}
                  className="rounded border border-slate-200 px-1 py-0.5 text-slate-600 hover:bg-slate-100 disabled:opacity-30"
                >
                  <ArrowLeft className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  disabled={index === totalCount - 1}
                  onClick={() => onMoveOrder(index, index + 1)}
                  className="rounded border border-slate-200 px-1 py-0.5 text-slate-600 hover:bg-slate-100 disabled:opacity-30"
                >
                  <ArrowRight className="h-3 w-3" />
                </button>
              </>
            )}

            {perms.canUploadAfter && photo.role !== 'after' && mediaType === 'image' && (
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
  permissions,
  onBack,
  onNavigateApartment,
  onRefresh,
  onOpenLightbox,
  onOpenAnnotator,
  onOpenApartmentPrintReport,
  onOpenQrForApt,
}) {
  const perms = permissions || getPermissions(settings);
  const demoMode = Boolean(settings?.customerDemoMode);
  const quickCaptions = settings?.quickCaptions || [];
  const checklistItems = settings?.checklistItems || [];

  const [status, setStatus] = useState(apartment.status || 'not_started');
  const [colorTag, setColorTag] = useState(apartment.colorTag || '');
  const [flags, setFlags] = useState(apartment.flags || []);
  const [doorDefectDetails, setDoorDefectDetails] = useState(apartment.doorDefectDetails || []);
  const [windowDetails, setWindowDetails] = useState(apartment.windowDetails || []);
  const [windowSashes, setWindowSashes] = useState(apartment.windowSashes || '');
  const [storageInfo, setStorageInfo] = useState(
    apartment.storageInfo || { material: '', owner: '', deadline: '' }
  );
  const [keyInfo, setKeyInfo] = useState(apartment.keyInfo || { holder: '', issuedAt: '', note: '' });
  const [sealed, setSealed] = useState(Boolean(apartment.sealed));
  const [sealedAt, setSealedAt] = useState(apartment.sealedAt || '');
  const [meters, setMeters] = useState(
    apartment.meters || { coldWater: '', hotWater: '', electricity: '', heat: '' }
  );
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
  const [burstActive, setBurstActive] = useState(false);

  const [recordingAudio, setRecordingAudio] = useState(false);
  const mediaRecRef = useRef(null);

  const [commentText, setCommentText] = useState('');
  const [lockWarning, setLockWarning] = useState(null);
  const [showFlashlight, setShowFlashlight] = useState(false);
  const [showSignaturePad, setShowSignaturePad] = useState(false);
  const [showMeters, setShowMeters] = useState(
    Object.values(apartment.meters || {}).some(Boolean)
  );

  const [selectedIds, setSelectedIds] = useState(new Set());
  const [batchCaptionText, setBatchCaptionText] = useState('');
  const [photoFilter, setPhotoFilter] = useState('all');
  const [roomFilter, setRoomFilter] = useState('all');
  const [compareMode, setCompareMode] = useState(false);
  const [busyExport, setBusyExport] = useState(false);

  const fileInputRef = useRef(null);
  const cameraInputRef = useRef(null);
  const burstInputRef = useRef(null);
  const videoInputRef = useRef(null);
  const touchStartX = useRef(null);

  useEffect(() => {
    setStatus(apartment.status || 'not_started');
    setColorTag(apartment.colorTag || '');
    setFlags(apartment.flags || []);
    setDoorDefectDetails(apartment.doorDefectDetails || []);
    setWindowDetails(apartment.windowDetails || []);
    setWindowSashes(apartment.windowSashes || '');
    setStorageInfo(apartment.storageInfo || { material: '', owner: '', deadline: '' });
    setKeyInfo(apartment.keyInfo || { holder: '', issuedAt: '', note: '' });
    setSealed(Boolean(apartment.sealed));
    setSealedAt(apartment.sealedAt || '');
    setMeters(apartment.meters || { coldWater: '', hotWater: '', electricity: '', heat: '' });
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

  // Concurrent lock heartbeat (#48)
  useEffect(() => {
    let cancelled = false;
    const ping = async () => {
      const res = await acquireApartmentLock(
        building.id,
        apartment.apartmentNumber,
        settings?.inspectorName
      );
      if (!cancelled) {
        setLockWarning(res?.lockedByOther ? res.lock : null);
      }
    };
    ping();
    const timer = setInterval(ping, 25000);
    return () => {
      cancelled = true;
      clearInterval(timer);
      releaseApartmentLock(building.id, apartment.apartmentNumber);
    };
  }, [building.id, apartment.apartmentNumber, settings?.inspectorName]);

  const patchApt = async (patch, logAction = null) => {
    if (!perms.canEditMeta) return;
    try {
      await updateApartment(building.id, apartment.apartmentNumber, patch);
      if (logAction) addActivityLog(logAction, `${building.name}, Кв. №${apartment.apartmentNumber}`);
      onRefresh();
    } catch (err) {
      alert(err.message);
    }
  };

  const toggleFlag = (flagId) => {
    if (!perms.canEditMeta) return;
    const exists = flags.includes(flagId);
    const next = exists ? flags.filter((f) => f !== flagId) : [...flags, flagId];
    setFlags(next);
    const label = SPECIAL_FLAGS.find((sf) => sf.id === flagId)?.label || flagId;
    patchApt({ flags: next }, exists ? `Снята отметка: ${label}` : `Отметка: ${label}`);
  };

  // Keyboard shortcuts on PC (#7)
  useEffect(() => {
    const onKeyDown = (e) => {
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.altKey && e.key === 'ArrowLeft' && apartment.apartmentNumber > building.from) {
        e.preventDefault();
        onNavigateApartment(apartment.apartmentNumber - 1);
      } else if (e.altKey && e.key === 'ArrowRight' && apartment.apartmentNumber < building.to) {
        e.preventDefault();
        onNavigateApartment(apartment.apartmentNumber + 1);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'u') {
        e.preventDefault();
        fileInputRef.current?.click();
      } else if (e.key === '1') toggleFlag('door_defect');
      else if (e.key === '2') toggleFlag('no_window');
      else if (e.key === '3') toggleFlag('foreign_storage');
      else if (e.key === '4') toggleFlag('no_key');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const toggleSubDetail = (arr, setArr, field, val) => {
    if (!perms.canEditMeta) return;
    const next = arr.includes(val) ? arr.filter((x) => x !== val) : [...arr, val];
    setArr(next);
    patchApt({ [field]: next });
  };

  const handleToggleSealed = () => {
    if (!perms.canEditMeta) return;
    const next = !sealed;
    const dt = next ? new Date().toISOString().slice(0, 10) : '';
    setSealed(next);
    setSealedAt(dt);
    patchApt({ sealed: next, sealedAt: dt }, next ? 'Дверь опечатана' : 'Снята пломба');
  };

  const handleSaveMeta = () => {
    patchApt({ note, inspector, inspectedAt, storageInfo, keyInfo, meters, windowSashes });
    setNoteSaved(true);
    setTimeout(() => setNoteSaved(false), 1500);
  };

  const addFilesToStage = async (fileList, autoUploadImmediate = false) => {
    if (!perms.canUploadAny && !perms.canUploadAfter) return;
    const incoming = Array.from(fileList).filter(
      (f) => f.type.startsWith('image/') || f.type.startsWith('video/') || f.type.startsWith('audio/')
    );
    if (incoming.length === 0) return;

    const existingHashes = new Set((apartment.photos || []).map((p) => p.sha256).filter(Boolean));
    const prepared = [];

    for (let idx = 0; idx < incoming.length; idx++) {
      const file = incoming[idx];
      const sha = await computeFileSha256(file);
      const isDuplicate = sha && existingHashes.has(sha);
      if (isDuplicate && !autoUploadImmediate) {
        if (
          !window.confirm(
            `Файл «${file.name}» уже есть в этой квартире (совпадает SHA-256). Всё равно добавить?`
          )
        ) {
          continue;
        }
      }
      const exif = file.type.startsWith('image/') ? await parseImageExif(file) : null;
      const qualityFlags = file.type.startsWith('image/') ? await analyzeImageQuality(file) : [];
      prepared.push({
        id: `${Date.now()}_${idx}_${Math.random().toString(36).slice(2)}`,
        file,
        previewUrl: URL.createObjectURL(file),
        caption: bulkUploadCaption || '',
        exif,
        qualityFlags,
        sha256: sha,
        isDuplicate,
      });
    }

    if (autoUploadImmediate && prepared.length > 0) {
      await uploadPreparedItems(prepared);
      return;
    }

    setStagedFiles((prev) => [...prev, ...prepared]);
  };

  const uploadPreparedItems = async (itemsToUpload) => {
    setUploading(true);
    try {
      const processed = [];
      for (const item of itemsToUpload) {
        let f = item.file;
        if (f.type.startsWith('image/')) {
          if (compressOnUpload) f = await compressImageFile(f);
          if (watermarkOnUpload) {
            f = await applyWatermarkToFile(f, {
              buildingName: building.name,
              aptNumber: apartment.apartmentNumber,
              caption: item.caption,
              dateStr: item.exif?.dateTime,
              frameId: item.id,
              gpsLat: item.exif?.lat,
              gpsLon: item.exif?.lon,
            });
          }
        }
        processed.push({
          file: f,
          caption: item.caption,
          exif: item.exif,
          qualityFlags: item.qualityFlags,
          sha256: item.sha256,
        });
      }
      const res = await uploadApartmentPhotos(
        building.id,
        apartment.apartmentNumber,
        processed,
        perms.isContractor ? 'Устранено' : uploadTag,
        {
          room: uploadRoom,
          role: perms.isContractor ? 'after' : 'normal',
        }
      );
      addActivityLog(
        res?.queuedOffline
          ? `В офлайн-очередь (${processed.length} файл.)`
          : `Загружено файлов (${processed.length})`,
        `${building.name}, Кв. №${apartment.apartmentNumber}`
      );
      itemsToUpload.forEach((s) => URL.revokeObjectURL(s.previewUrl));
      await onRefresh();
    } catch (err) {
      alert(err.message);
    } finally {
      setUploading(false);
    }
  };

  const handleUploadSubmit = async () => {
    if ((!perms.canUploadAny && !perms.canUploadAfter) || stagedFiles.length === 0 || uploading) return;
    const items = [...stagedFiles];
    setStagedFiles([]);
    setBulkUploadCaption('');
    await uploadPreparedItems(items);
  };

  const handleToggleAudioMemo = async () => {
    if (!perms.canUploadAny && !perms.canUploadAfter) return;
    if (recordingAudio && mediaRecRef.current) {
      mediaRecRef.current.stop();
      setRecordingAudio(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      const chunks = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
        const file = new File([blob], `voice_${Date.now()}.webm`, {
          type: blob.type || 'audio/webm',
        });
        await uploadApartmentPhotos(
          building.id,
          apartment.apartmentNumber,
          [{ file, caption: 'Голосовая заметка' }],
          perms.isContractor ? 'Устранено' : uploadTag,
          { room: uploadRoom, role: perms.isContractor ? 'after' : 'normal' }
        );
        addActivityLog('Записана аудиозаметка', `${building.name}, Кв. №${apartment.apartmentNumber}`);
        await onRefresh();
      };
      mediaRecRef.current = rec;
      rec.start();
      setRecordingAudio(true);
    } catch (err) {
      alert('Не удалось включить микрофон для аудиозаписи: ' + err.message);
    }
  };

  const handleCopyFromTemplateApt = async () => {
    const raw = window.prompt(
      `Скопировать настройки (статус, флаги, чек-лист, примечание) ИЗ Кв. №${apartment.apartmentNumber} В квартиры этого корпуса (укажите номера через запятую):`
    );
    if (!raw) return;
    const toApts = raw
      .split(/[,\s;]+/)
      .map((x) => Number(x.trim()))
      .filter((n) => Number.isInteger(n) && n > 0);
    if (!toApts.length) return;
    try {
      const res = await copyApartmentTemplate(building.id, apartment.apartmentNumber, toApts);
      addActivityLog(
        'Копирование шаблона квартиры',
        `Из Кв. №${apartment.apartmentNumber} в ${toApts.join(', ')}`
      );
      alert(`Настройки скопированы в ${res.copiedCount} квартир.`);
      onRefresh();
    } catch (err) {
      alert(err.message);
    }
  };

  const handleAddComment = async (e) => {
    e.preventDefault();
    if (!perms.canComment || !commentText.trim()) return;
    try {
      await addApartmentComment(building.id, apartment.apartmentNumber, {
        author: settings?.inspectorName || (perms.isContractor ? 'Подрядчик' : 'Пользователь'),
        role: perms.role || settings?.userRole || 'inspector',
        text: commentText.trim(),
      });
      setCommentText('');
      addActivityLog('Комментарий в квартире', `${building.name}, Кв. №${apartment.apartmentNumber}`);
      onRefresh();
    } catch (err) {
      alert(err.message);
    }
  };

  const handleAttachAfterPhoto = async (beforePhoto, file) => {
    if (!perms.canUploadAfter) return;
    try {
      const processed = compressOnUpload ? await compressImageFile(file) : file;
      const sha256 = await computeFileSha256(processed);
      await uploadApartmentPhotos(
        building.id,
        apartment.apartmentNumber,
        [{ file: processed, caption: `Исправлено: ${beforePhoto.caption || ''}`.trim(), sha256 }],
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
      await reorderPhotos(building.id, apartment.apartmentNumber, list.map((p) => p.id));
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
    const updates = Array.from(selectedIds).map((id) => ({ id, caption: batchCaptionText }));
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
    if (!window.confirm(`Удалить выбранные файлы (${selectedIds.size} шт.)?`)) return;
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
    <div
      className="space-y-5 pb-20 sm:pb-6"
      onTouchStart={(e) => {
        touchStartX.current = e.touches?.[0]?.clientX ?? null;
      }}
      onTouchEnd={(e) => {
        if (touchStartX.current === null) return;
        const dx = (e.changedTouches?.[0]?.clientX ?? touchStartX.current) - touchStartX.current;
        touchStartX.current = null;
        if (Math.abs(dx) > 95) {
          if (dx > 0 && hasPrev) onNavigateApartment(apartment.apartmentNumber - 1);
          else if (dx < 0 && hasNext) onNavigateApartment(apartment.apartmentNumber + 1);
        }
      }}
    >
      {lockWarning && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-semibold text-amber-900">
          <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
          Внимание: эту квартиру сейчас редактирует {lockWarning.actor} (устройство{' '}
          {lockWarning.deviceId}).
        </div>
      )}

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
                    {building.name} · {getApartmentFloor(building, apartment.apartmentNumber)} эт. · Кв. №{apartment.apartmentNumber}
                  </h2>
                  <button
                    type="button"
                    onClick={() => {
                      if (!perms.canEditMeta) return;
                      const next = !favorite;
                      setFavorite(next);
                      patchApt({ favorite: next });
                    }}
                    disabled={!perms.canEditMeta}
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
                  {perms.canEditMeta ? (
                    <div className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-1.5 py-0.5">
                      {COLOR_HIGHLIGHT_LIST.map((ch) => {
                        const active = colorTag === ch.id;
                        return (
                          <button
                            key={ch.id}
                            type="button"
                            onClick={() => {
                              const next = active ? '' : ch.id;
                              setColorTag(next);
                              patchApt(
                                { colorTag: next },
                                next ? `Цвет: ${ch.label}` : 'Снято выделение цветом'
                              );
                            }}
                            title={active ? `Снять цвет: ${ch.label}` : `Выделить: ${ch.label}`}
                            className={`flex h-5 w-5 items-center justify-center rounded-full border transition ${ch.dot} ${
                              active
                                ? 'scale-110 border-slate-900 text-white ring-2 ring-slate-900/20'
                                : 'border-white text-transparent opacity-55 hover:scale-105 hover:opacity-100'
                            }`}
                          >
                            {active && <Check className="h-3 w-3 stroke-[3]" />}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    colorTag && COLOR_HIGHLIGHTS[colorTag] && (
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold ${COLOR_HIGHLIGHTS[colorTag].filterBtn}`}
                      >
                        <span className={`h-2 w-2 rounded-full ${COLOR_HIGHLIGHTS[colorTag].dot}`} />
                        {COLOR_HIGHLIGHTS[colorTag].label}
                      </span>
                    )
                  )}
                  {sealed && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-800">
                      <Lock className="h-3 w-3" />
                      Опечатана {sealedAt}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500">
                  Папка: <code className="rounded bg-slate-100 px-1.5 py-0.5">{apartment.folderName}</code>{' '}
                  · {pluralizePhotos(photos.length)} · Горячие клавиши: 1–4 флаги, Alt+←/→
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

            {perms.canEditMeta && (
              <button
                type="button"
                onClick={handleCopyFromTemplateApt}
                className="rounded-lg border border-slate-300 bg-white p-2 text-slate-600 hover:bg-slate-50"
                title="Скопировать настройки/флаги из этой квартиры в типовые"
              >
                <Copy className="h-4 w-4" />
              </button>
            )}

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
              title="Поделиться ZIP"
            >
              <Share2 className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Color Highlight + Special Flags + Seal button */}
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
          <span className="text-xs font-semibold text-slate-500">Выделение цветом:</span>
          {COLOR_HIGHLIGHT_LIST.map((ch) => {
            const active = colorTag === ch.id;
            return (
              <button
                key={ch.id}
                type="button"
                disabled={!perms.canEditMeta}
                onClick={() => {
                  const next = active ? '' : ch.id;
                  setColorTag(next);
                  patchApt(
                    { colorTag: next },
                    next ? `Цвет: ${ch.label}` : 'Снято выделение цветом'
                  );
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition disabled:opacity-60 ${
                  active ? ch.activeBtn : ch.filterBtn
                }`}
              >
                <span className={`h-2.5 w-2.5 rounded-full ${active ? 'bg-white' : ch.dot}`} />
                {ch.label}
              </button>
            );
          })}
          {colorTag && perms.canEditMeta && (
            <button
              type="button"
              onClick={() => {
                setColorTag('');
                patchApt({ colorTag: '' }, 'Снято выделение цветом');
              }}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              Снять цвет
            </button>
          )}
        </div>

        {/* Special Flags + Seal button */}
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
          <span className="text-xs font-semibold text-slate-500">Особые отметки:</span>
          {SPECIAL_FLAGS.map((sf, idx) => {
            const active = flags.includes(sf.id);
            return (
              <button
                key={sf.id}
                type="button"
                disabled={!perms.canEditMeta}
                onClick={() => toggleFlag(sf.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition disabled:opacity-60 ${
                  active
                    ? sf.activeBtn
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {active && <Check className="h-3.5 w-3.5" />}
                {sf.label}
                <span className="text-[10px] opacity-60">[{idx + 1}]</span>
              </button>
            );
          })}

          <button
            type="button"
            disabled={!perms.canEditMeta}
            onClick={handleToggleSealed}
            className={`ml-auto inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition disabled:opacity-60 ${
              sealed
                ? 'border-indigo-600 bg-indigo-600 text-white'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Lock className="h-3.5 w-3.5" />
            {sealed ? `Опечатана (${sealedAt || 'да'})` : 'Опечатать дверь'}
          </button>
        </div>

        {/* Specialized Sub-Cards for Door, Window, Foreign Storage & Keys (#8-11) */}
        {(flags.includes('door_defect') ||
          flags.includes('no_window') ||
          flags.includes('foreign_storage') ||
          flags.includes('no_key') ||
          keyInfo.holder) && (
          <div className="mt-3 grid grid-cols-1 gap-3 border-t border-slate-100 pt-3 md:grid-cols-2">
            {flags.includes('door_defect') && (
              <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-3">
                <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-rose-800">
                  <DoorClosed className="h-4 w-4" />
                  Детали дефекта двери
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {DOOR_DEFECT_DETAILS.map((dd) => {
                    const active = doorDefectDetails.includes(dd);
                    return (
                      <button
                        key={dd}
                        type="button"
                        disabled={!perms.canEditMeta}
                        onClick={() =>
                          toggleSubDetail(
                            doorDefectDetails,
                            setDoorDefectDetails,
                            'doorDefectDetails',
                            dd
                          )
                        }
                        className={`rounded-full border px-2.5 py-1 text-[11px] font-medium ${
                          active
                            ? 'border-rose-600 bg-rose-600 text-white'
                            : 'border-rose-200 bg-white text-rose-800'
                        }`}
                      >
                        {dd}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {flags.includes('no_window') && (
              <div className="rounded-xl border border-orange-200 bg-orange-50/50 p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-bold text-orange-800">
                    <AppWindow className="h-4 w-4" />
                    Детали по окну
                  </span>
                  <input
                    type="text"
                    disabled={!perms.canEditMeta}
                    value={windowSashes}
                    onChange={(e) => setWindowSashes(e.target.value)}
                    onBlur={handleSaveMeta}
                    placeholder="Кол-во створок"
                    className="w-28 rounded border border-orange-200 bg-white px-2 py-0.5 text-[11px]"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {WINDOW_DETAILS.map((wd) => {
                    const active = windowDetails.includes(wd);
                    return (
                      <button
                        key={wd}
                        type="button"
                        disabled={!perms.canEditMeta}
                        onClick={() =>
                          toggleSubDetail(windowDetails, setWindowDetails, 'windowDetails', wd)
                        }
                        className={`rounded-full border px-2.5 py-1 text-[11px] font-medium ${
                          active
                            ? 'border-orange-600 bg-orange-600 text-white'
                            : 'border-orange-200 bg-white text-orange-800'
                        }`}
                      >
                        {wd}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {flags.includes('foreign_storage') && (
              <div className="rounded-xl border border-purple-200 bg-purple-50/50 p-3 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-purple-800">
                  <Package className="h-4 w-4" />
                  Реестр «Чужой склад»
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <select
                    disabled={!perms.canEditMeta}
                    value={storageInfo.material}
                    onChange={(e) => {
                      const next = { ...storageInfo, material: e.target.value };
                      setStorageInfo(next);
                      patchApt({ storageInfo: next });
                    }}
                    className="rounded-lg border border-purple-200 bg-white px-2 py-1 text-xs"
                  >
                    <option value="">Что сложено...</option>
                    {STORAGE_MATERIALS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    disabled={!perms.canEditMeta}
                    value={storageInfo.owner}
                    onChange={(e) => setStorageInfo({ ...storageInfo, owner: e.target.value })}
                    onBlur={handleSaveMeta}
                    placeholder="Чей склад (бригада)"
                    className="rounded-lg border border-purple-200 bg-white px-2 py-1 text-xs"
                  />
                  <input
                    type="date"
                    disabled={!perms.canEditMeta}
                    value={storageInfo.deadline}
                    onChange={(e) => {
                      const next = { ...storageInfo, deadline: e.target.value };
                      setStorageInfo(next);
                      patchApt({ storageInfo: next });
                    }}
                    title="Срок освобождения"
                    className="rounded-lg border border-purple-200 bg-white px-2 py-1 text-xs"
                  />
                </div>
              </div>
            )}

            {(flags.includes('no_key') || keyInfo.holder) && (
              <div className="rounded-xl border border-slate-300 bg-slate-100/80 p-3 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                  <KeyRound className="h-4 w-4" />
                  Журнал выдачи ключа
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <input
                    type="text"
                    disabled={!perms.canEditMeta}
                    value={keyInfo.holder}
                    onChange={(e) => setKeyInfo({ ...keyInfo, holder: e.target.value })}
                    onBlur={handleSaveMeta}
                    placeholder="Ключ на руках у..."
                    className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs"
                  />
                  <input
                    type="date"
                    disabled={!perms.canEditMeta}
                    value={keyInfo.issuedAt}
                    onChange={(e) => {
                      const next = { ...keyInfo, issuedAt: e.target.value };
                      setKeyInfo(next);
                      patchApt({ keyInfo: next });
                    }}
                    className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs"
                  />
                  <input
                    type="text"
                    disabled={!perms.canEditMeta}
                    value={keyInfo.note}
                    onChange={(e) => setKeyInfo({ ...keyInfo, note: e.target.value })}
                    onBlur={handleSaveMeta}
                    placeholder="Примечание по ключу"
                    className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs"
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {/* Status, Inspector, Date & Note */}
        <div className="mt-4 grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 md:grid-cols-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-500">Статус</label>
            <select
              disabled={!perms.canEditMeta}
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                patchApt(
                  { status: e.target.value },
                  `Статус: ${STATUS_CONFIG[e.target.value]?.label}`
                );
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
              disabled={!perms.canEditMeta}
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
              disabled={!perms.canEditMeta}
              value={inspectedAt}
              onChange={(e) => {
                setInspectedAt(e.target.value);
                patchApt({ inspectedAt: e.target.value });
              }}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 disabled:bg-slate-50"
            />
          </div>

          {!demoMode && (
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
                disabled={!perms.canEditMeta}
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
          )}
        </div>

        {/* Checklist + Meters + Electronic Signature triggers */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {checklistItems.length > 0 && (
              <>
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
                      disabled={!perms.canEditMeta}
                      onClick={() => {
                        const next = { ...checklist, [item.id]: !checklist[item.id] };
                        setChecklist(next);
                        patchApt({ checklist: next });
                      }}
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                        checked
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {checked ? (
                        <Check className="h-3 w-3" />
                      ) : (
                        <span className="h-2.5 w-2.5 rounded-full border border-slate-300" />
                      )}
                      {item.label}
                    </button>
                  );
                })}
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowMeters((v) => !v)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              <Gauge className="h-3.5 w-3.5 text-blue-600" />
              Счётчики
            </button>

            {perms.canEditMeta && (
              <button
                type="button"
                onClick={() => setShowSignaturePad(true)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                  apartment.signatures?.inspectorSig || apartment.signatures?.receiverSig
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <PenLine className="h-3.5 w-3.5" />
                {apartment.signatures?.inspectorSig ? 'Подписи (есть)' : 'Подпись акта'}
              </button>
            )}
          </div>
        </div>

        {/* Utility Meters (#53) */}
        {showMeters && (
          <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-4">
            {[
              { key: 'coldWater', label: 'ХВС (№ / показание)' },
              { key: 'hotWater', label: 'ГВС (№ / показание)' },
              { key: 'electricity', label: 'Электросчётчик' },
              { key: 'heat', label: 'Теплосчётчик' },
            ].map((m) => (
              <div key={m.key}>
                <label className="mb-0.5 block text-[11px] font-medium text-slate-500">
                  {m.label}
                </label>
                <input
                  type="text"
                  disabled={!perms.canEditMeta}
                  value={meters[m.key] || ''}
                  onChange={(e) => setMeters({ ...meters, [m.key]: e.target.value })}
                  onBlur={handleSaveMeta}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Upload Dropzone, Camera, Burst Mode, Video, Audio Memo, Flashlight */}
      {(perms.canUploadAny || perms.canUploadAfter) && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
          {perms.isContractor && (
            <div className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
              Режим подрядчика: все загружаемые вами фотографии автоматически помечаются как «Стало (Устранено)».
            </div>
          )}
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
              dragActive ? 'border-blue-600 bg-blue-50' : 'border-slate-300 bg-slate-50/70'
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
            <input
              ref={burstInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={async (e) => {
                if (e.target.files?.length) {
                  await addFilesToStage(e.target.files, true);
                  e.target.value = '';
                  if (burstActive) {
                    setTimeout(() => burstInputRef.current?.click(), 350);
                  }
                } else {
                  setBurstActive(false);
                }
              }}
            />
            <input
              ref={videoInputRef}
              type="file"
              accept="video/*"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) {
                  addFilesToStage(e.target.files, true);
                  e.target.value = '';
                }
              }}
            />

            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-blue-700"
              >
                <Camera className="h-4 w-4" />
                Снять фото
              </button>
              <button
                type="button"
                onClick={() => {
                  setBurstActive(true);
                  burstInputRef.current?.click();
                }}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-sm font-semibold ${
                  burstActive
                    ? 'border-amber-500 bg-amber-500 text-white'
                    : 'border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100'
                }`}
                title="Серия кадров подряд сразу в папку квартиры"
              >
                <Zap className="h-4 w-4" />
                Поточная съёмка
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                <UploadCloud className="h-4 w-4 text-blue-600" />
                Файлы / галерея
              </button>
              <button
                type="button"
                onClick={() => videoInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                title="Прикрепить короткое видео (5–15 сек)"
              >
                <Video className="h-4 w-4 text-purple-600" />
                Видео
              </button>
              <button
                type="button"
                onClick={handleToggleAudioMemo}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-semibold ${
                  recordingAudio
                    ? 'animate-pulse border-red-600 bg-red-600 text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
                title="Записать голосовой аудиокомментарий"
              >
                <Mic className="h-4 w-4" />
                {recordingAudio ? 'Стоп запись' : 'Аудио'}
              </button>
              <button
                type="button"
                onClick={() => setShowFlashlight(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                title="Яркая подсветка экрана в тёмном помещении"
              >
                <Flashlight className="h-4 w-4" />
                Подсветка
              </button>
            </div>

            {burstActive && (
              <div className="mt-2 flex items-center justify-center gap-2 text-xs font-semibold text-amber-700">
                Поточная съёмка активна — каждый кадр сразу сохраняется в папку.
                <button
                  type="button"
                  onClick={() => setBurstActive(false)}
                  className="underline"
                >
                  Остановить поток
                </button>
              </div>
            )}

            <div className="mt-3 flex flex-wrap items-center justify-center gap-4 text-xs text-slate-500">
              <label className="inline-flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={compressOnUpload}
                  onChange={(e) => setCompressOnUpload(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600"
                />
                Автосжатие
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={watermarkOnUpload}
                  onChange={(e) => setWatermarkOnUpload(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600"
                />
                Штамп (Корпус / Кв. / Дата / GPS / ID)
              </label>
            </div>
          </div>

          {stagedFiles.length > 0 && (
            <div className="mt-4 space-y-4 rounded-xl border border-blue-200 bg-blue-50/40 p-4">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div className="text-sm font-semibold text-slate-900">
                  Подготовлено к загрузке: {stagedFiles.length} файл.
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
                    {uploading ? 'Сохранение...' : `Загрузить (${stagedFiles.length})`}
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
                        onClick={() => {
                          URL.revokeObjectURL(item.previewUrl);
                          setStagedFiles((prev) => prev.filter((x) => x.id !== item.id));
                        }}
                        className="absolute top-1.5 right-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-slate-900/75 text-white hover:bg-red-600"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                      {item.qualityFlags?.length > 0 && (
                        <span className="absolute bottom-1.5 left-1.5 rounded bg-amber-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                          {item.qualityFlags.includes('dark') ? 'Тёмное' : 'Размыто?'}
                        </span>
                      )}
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

      {/* Photo Gallery & Filters */}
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

            {perms.canEditMeta && photos.length > 0 && (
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

        {perms.canEditMeta && selectedIds.size > 0 && (
          <div className="flex flex-col gap-2 rounded-xl border border-blue-200 bg-blue-50 p-3 sm:flex-row sm:items-center sm:justify-between">
            <span className="text-xs font-semibold text-blue-900">
              Выбрано файлов: {selectedIds.size}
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
              ? 'В папке этой квартиры пока нет файлов.'
              : 'Нет файлов по выбранному фильтру.'}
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
                  perms={perms}
                  selected={selectedIds.has(photo.id)}
                  onToggleSelect={toggleSelect}
                  onOpenLightbox={onOpenLightbox}
                  onOpenAnnotator={onOpenAnnotator}
                  onMoveOrder={handleMoveOrder}
                  onAttachAfterPhoto={handleAttachAfterPhoto}
                  onSuggestFlagsFromCaption={(suggested) => {
                    const next = Array.from(new Set([...flags, ...suggested]));
                    setFlags(next);
                    patchApt({ flags: next }, 'Автоподсказка флага из подписи');
                  }}
                  onRefresh={onRefresh}
                />
              );
            })}
          </div>
        )}
      </div>

      {/* Discussion Chat inside Apartment (#47), hidden in Customer Demo Mode (#63) */}
      {!demoMode && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
            <MessageSquare className="h-4 w-4 text-blue-600" />
            Рабочий чат и комментарии по квартире ({apartment.comments?.length || 0})
          </h3>

          {(apartment.comments?.length || 0) > 0 && (
            <div className="mb-3 max-h-52 space-y-2 overflow-y-auto pr-1">
              {apartment.comments.map((c) => (
                <div key={c.id} className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-xs">
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span className="font-semibold text-slate-800">
                      {c.author} ({c.role})
                    </span>
                    <span>{new Date(c.createdAt).toLocaleString('ru-RU')}</span>
                  </div>
                  <p className="mt-0.5 text-slate-800">{c.text}</p>
                </div>
              ))}
            </div>
          )}

          {perms.canComment && (
            <form onSubmit={handleAddComment} className="flex gap-2">
              <input
                type="text"
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder="Написать сообщение прорабу, подрядчику или инспектору..."
                className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
              <button
                type="submit"
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                Отправить
              </button>
            </form>
          )}
        </div>
      )}

      {/* Sticky One-Hand / Glove Bottom Action Bar on Mobile (#3) */}
      <div className="no-print fixed right-0 bottom-0 left-0 z-30 flex items-center justify-around border-t border-slate-200 bg-white/95 px-3 py-2 shadow-lg backdrop-blur-xs sm:hidden">
        <button
          type="button"
          disabled={!hasPrev}
          onClick={() => onNavigateApartment(apartment.apartmentNumber - 1)}
          className="inline-flex items-center gap-1 rounded-xl border border-slate-300 px-3 py-2.5 text-xs font-bold text-slate-700 disabled:opacity-35"
        >
          <ChevronLeft className="h-4 w-4" />
          Пред
        </button>
        {perms.canUploadAny && (
          <button
            type="button"
            onClick={() => cameraInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-bold text-white shadow-sm"
          >
            <Camera className="h-4 w-4" />
            Снять фото
          </button>
        )}
        <button
          type="button"
          onClick={() => setShowFlashlight(true)}
          className="rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-amber-700"
          title="Подсветка"
        >
          <Flashlight className="h-4 w-4" />
        </button>
        <button
          type="button"
          disabled={!hasNext}
          onClick={() => onNavigateApartment(apartment.apartmentNumber + 1)}
          className="inline-flex items-center gap-1 rounded-xl border border-slate-300 px-3 py-2.5 text-xs font-bold text-slate-700 disabled:opacity-35"
        >
          След
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      {showFlashlight && <ScreenFlashlightModal onClose={() => setShowFlashlight(false)} />}

      {showSignaturePad && (
        <SignaturePadModal
          signatures={apartment.signatures}
          onClose={() => setShowSignaturePad(false)}
          onSave={async (sigs) => {
            await patchApt({ signatures: sigs }, 'Подписан акт осмотра');
          }}
        />
      )}
    </div>
  );
}
