import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  Download,
  Upload,
  Trash2,
  Settings,
  Shield,
  History,
  HardDrive,
  Server,
  Save,
  RotateCcw,
  Cloud,
  RefreshCw,
  GitMerge,
} from 'lucide-react';
import {
  clearLocalPhotos,
  exportBackup,
  fetchTrashItems,
  getOfflineQueueCount,
  importBackup,
  mergeBackup,
  purgeTrashedPhoto,
  pushCloudBackup,
  resetAllData,
  resetApiModeDetection,
  restoreTrashedPhoto,
  syncOfflineQueue,
} from '../api.js';
import { blobToDataUrl } from '../imageTools.js';
import {
  USER_ROLES,
  addActivityLog,
  clearActivityLog,
  formatBytes,
  loadActivityLog,
} from '../utils.js';

export default function SettingsBackupModal({ settings, onSaveSettings, onRefreshAll, onClose }) {
  const [form, setForm] = useState({ ...settings });
  const [tab, setTab] = useState('general'); // general | access | sync | backup | trash | logs
  const [tagsText, setTagsText] = useState((settings.customTags || []).join('\n'));
  const [captionsText, setCaptionsText] = useState((settings.quickCaptions || []).join('\n'));
  const [checklistText, setChecklistText] = useState(
    (settings.checklistItems || []).map((c) => c.label).join('\n')
  );

  const [storageUsage, setStorageUsage] = useState(null);
  const [logs, setLogs] = useState(() => loadActivityLog());
  const [logFilter, setLogFilter] = useState('');
  const [trashItems, setTrashItems] = useState([]);
  const [queueCount, setQueueCount] = useState(0);
  const [busy, setBusy] = useState(false);

  const importRef = useRef(null);
  const mergeRef = useRef(null);
  const logoRef = useRef(null);

  useEffect(() => {
    if (navigator.storage?.estimate) {
      navigator.storage.estimate().then((est) => setStorageUsage(est)).catch(() => {});
    }
    getOfflineQueueCount().then(setQueueCount).catch(() => {});
  }, []);

  useEffect(() => {
    if (tab === 'trash') {
      fetchTrashItems().then(setTrashItems).catch(() => {});
    }
  }, [tab]);

  const handleSave = () => {
    const customTags = tagsText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    const quickCaptions = captionsText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    const checklistItems = checklistText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((label, idx) => ({ id: `chk_${idx}_${label.slice(0, 6)}`, label }));

    const next = {
      ...form,
      customTags: customTags.length ? customTags : settings.customTags,
      quickCaptions: quickCaptions.length ? quickCaptions : settings.quickCaptions,
      checklistItems,
    };

    const serverChanged = (form.apiBaseUrl || '') !== (settings.apiBaseUrl || '');
    onSaveSettings(next);
    addActivityLog('Обновлены настройки', `Роль: ${next.userRole}`);
    if (serverChanged) {
      resetApiModeDetection();
      onRefreshAll();
    }
    onClose();
  };

  const handleExportBackup = async () => {
    setBusy(true);
    try {
      await exportBackup();
      const updated = { ...form, lastBackupAt: new Date().toISOString() };
      setForm(updated);
      onSaveSettings(updated);
      addActivityLog('Экспорт резервной копии JSON');
    } catch (err) {
      alert(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleImportBackup = async (file, isMerge = false) => {
    if (!file) return;
    setBusy(true);
    try {
      const res = isMerge ? await mergeBackup(file) : await importBackup(file);
      addActivityLog(
        isMerge ? 'Слияние базы (Merge)' : 'Восстановление из бэкапа',
        `Квартир: ${res.apartmentsCount}, фото: ${res.photosCount}`
      );
      alert(
        `${isMerge ? 'Объединено' : 'Восстановлено'}: ${res.apartmentsCount} квартир и ${res.photosCount} новых фото.`
      );
      await onRefreshAll();
    } catch (err) {
      alert(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleClearPhotos = async () => {
    if (!window.confirm('Удалить все сохранённые в браузере фото и корзину? Сделайте бэкап!')) {
      return;
    }
    setBusy(true);
    try {
      await clearLocalPhotos();
      addActivityLog('Очищено хранилище фото браузера');
      await onRefreshAll();
      if (navigator.storage?.estimate) {
        setStorageUsage(await navigator.storage.estimate());
      }
      alert('Фотографии очищены.');
    } catch (err) {
      alert(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleResetAllData = async () => {
    if (
      !window.confirm(
        'ВНИМАНИЕ! Удалить ВСЕ данные: фото, статусы, дефекты, заметки, комментарии, корзину и трекер изменений? Это действие необратимо.'
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      await resetAllData();
      setLogs([]);
      setTrashItems([]);
      await onRefreshAll();
      if (navigator.storage?.estimate) {
        setStorageUsage(await navigator.storage.estimate());
      }
      alert('Все данные сайта полностью очищены.');
    } catch (err) {
      alert(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleSyncQueue = async () => {
    setBusy(true);
    try {
      const res = await syncOfflineQueue();
      setQueueCount(res.remaining);
      alert(`Синхронизировано: ${res.synced}, осталось в очереди: ${res.remaining}`);
      await onRefreshAll();
    } catch (err) {
      alert(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleCloudPush = async () => {
    setBusy(true);
    try {
      await pushCloudBackup(form.cloudConfig);
      addActivityLog('Отправка бэкапа в облако', form.cloudConfig?.endpoint || '');
      alert('Резервная копия успешно отправлена в облачное хранилище!');
    } catch (err) {
      alert(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleLogoUpload = async (file) => {
    if (!file) return;
    const dataUrl = await blobToDataUrl(file);
    setForm((prev) => ({ ...prev, companyLogo: dataUrl }));
  };

  const filteredLogs = logs.filter((l) => {
    const q = logFilter.trim().toLowerCase();
    if (!q) return true;
    return [l.action, l.detail, l.actor, l.role, l.deviceId].join(' ').toLowerCase().includes(q);
  });

  const usedMb = storageUsage?.usage || 0;
  const quotaMb = storageUsage?.quota || 0;
  const usedPct = quotaMb > 0 ? Math.min(100, Math.round((usedMb / quotaMb) * 100)) : 0;

  return (
    <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/75 p-4">
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2">
            <Settings className="h-5 w-5 text-blue-600" />
            <h2 className="text-lg font-bold text-slate-900">Настройки, Роли, Синхронизация и Бэкап</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-wrap gap-1 border-b border-slate-200 bg-slate-50 px-5 pt-2">
          {[
            { id: 'general', label: 'Общие и отчёты' },
            { id: 'access', label: 'Роли и PIN' },
            { id: 'sync', label: `Синхронизация${queueCount ? ` (${queueCount})` : ''}` },
            { id: 'backup', label: 'Бэкап и слияние' },
            { id: 'trash', label: 'Корзина (30 дн.)' },
            { id: 'logs', label: `Аудит (${logs.length})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`rounded-t-lg border-b-2 px-3 py-2 text-xs font-semibold ${
                tab === t.id
                  ? 'border-blue-600 bg-white text-blue-700'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {tab === 'general' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">
                    Заголовок объекта / ЖК
                  </label>
                  <input
                    type="text"
                    value={form.projectTitle}
                    onChange={(e) => setForm({ ...form, projectTitle: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">
                    Проверяющий по умолчанию
                  </label>
                  <input
                    type="text"
                    value={form.inspectorName}
                    onChange={(e) => setForm({ ...form, inspectorName: e.target.value })}
                    placeholder="Например: Иванов И.И."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">
                    Компания (в шапке актов Word/PDF)
                  </label>
                  <input
                    type="text"
                    value={form.companyName || ''}
                    onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                    placeholder="ООО «СтройКонтроль»"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">
                    № договора / объекта
                  </label>
                  <input
                    type="text"
                    value={form.contractNumber || ''}
                    onChange={(e) => setForm({ ...form, contractNumber: e.target.value })}
                    placeholder="Договор №124/2026"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 p-3">
                <span className="text-xs font-semibold text-slate-700">Логотип компании:</span>
                {form.companyLogo && (
                  <img
                    src={form.companyLogo}
                    alt="Logo"
                    className="h-10 rounded border border-slate-200 object-contain"
                  />
                )}
                <input
                  ref={logoRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleLogoUpload(f);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => logoRef.current?.click()}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Загрузить логотип
                </button>
                {form.companyLogo && (
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, companyLogo: '' })}
                    className="text-xs text-red-600 hover:underline"
                  >
                    Удалить
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {[
                  { key: 'darkMode', label: 'Тёмная тема (для подвалов и темноты)' },
                  { key: 'gloveMode', label: 'Режим «В перчатках» (крупные кнопки)' },
                  { key: 'customerDemoMode', label: 'Демо для заказчика (скрыть внутренние заметки)' },
                  { key: 'autoCompress', label: 'Автоматически сжимать фото перед сохранением' },
                  { key: 'autoWatermark', label: 'Наносить штамп (Корпус/Кв/Дата/GPS/ID) на фото' },
                  { key: 'structuredFilenames', label: 'Имена файлов по стандарту (К1_Кв015_01_…)' },
                  { key: 'softDeleteMode', label: 'Перемещать удалённые фото в «Корзину»' },
                ].map((opt) => (
                  <label
                    key={opt.key}
                    className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 p-2.5 text-xs font-medium text-slate-700"
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(form[opt.key])}
                      onChange={(e) => setForm({ ...form, [opt.key]: e.target.checked })}
                      className="rounded border-slate-300 text-blue-600"
                    />
                    {opt.label}
                  </label>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">
                    Фото в строке PDF
                  </label>
                  <select
                    value={form.pdfCols}
                    onChange={(e) => setForm({ ...form, pdfCols: Number(e.target.value) })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value={2}>2 фото в ряд</option>
                    <option value={3}>3 фото в ряд</option>
                    <option value={4}>4 фото в ряд</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">
                    Квартир на этаже (по умолчанию 13, на 19 эт. — 9)
                  </label>
                  <input
                    type="number"
                    min={2}
                    max={24}
                    value={form.perFloor}
                    onChange={(e) => setForm({ ...form, perFloor: Number(e.target.value) || 13 })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">
                    Теги фото (по строке)
                  </label>
                  <textarea
                    rows={5}
                    value={tagsText}
                    onChange={(e) => setTagsText(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 p-2 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">
                    Быстрые подписи (по строке)
                  </label>
                  <textarea
                    rows={5}
                    value={captionsText}
                    onChange={(e) => setCaptionsText(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 p-2 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">
                    Чек-лист квартиры (по строке)
                  </label>
                  <textarea
                    rows={5}
                    value={checklistText}
                    onChange={(e) => setChecklistText(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 p-2 text-xs"
                  />
                </div>
              </div>
            </div>
          )}

          {tab === 'access' && (
            <div className="space-y-4">
              <div>
                <h4 className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                  <Shield className="h-4 w-4 text-blue-600" />
                  Роль текущего пользователя
                </h4>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {USER_ROLES.map((r) => (
                    <label
                      key={r.id}
                      className={`flex cursor-pointer flex-col rounded-xl border p-3 ${
                        form.userRole === r.id
                          ? 'border-blue-600 bg-blue-50/50'
                          : 'border-slate-200'
                      }`}
                    >
                      <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                        <input
                          type="radio"
                          name="userRole"
                          checked={form.userRole === r.id}
                          onChange={() => setForm({ ...form, userRole: r.id })}
                        />
                        {r.label}
                      </div>
                      <span className="mt-1 text-[11px] text-slate-500">{r.desc}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="space-y-2 rounded-xl border border-slate-200 p-4">
                <label className="flex items-center gap-2 text-sm font-medium text-slate-800">
                  <input
                    type="checkbox"
                    checked={form.readOnlyMode}
                    onChange={(e) => setForm({ ...form, readOnlyMode: e.target.checked })}
                    className="rounded border-slate-300 text-blue-600"
                  />
                  Включить режим «Только просмотр» (блокирует правки и удаление)
                </label>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">
                    PIN-код для выхода из режима просмотра (необязательно)
                  </label>
                  <input
                    type="password"
                    value={form.pinCode}
                    onChange={(e) => setForm({ ...form, pinCode: e.target.value })}
                    placeholder="Например: 1234"
                    className="w-48 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
            </div>
          )}

          {tab === 'sync' && (
            <div className="space-y-4">
              <div className="space-y-2 rounded-xl border border-slate-200 p-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Server className="h-4 w-4 text-blue-600" />
                  Синхронизация с общим сервером
                </div>
                <input
                  type="url"
                  value={form.apiBaseUrl}
                  onChange={(e) => setForm({ ...form, apiBaseUrl: e.target.value })}
                  placeholder="https://my-server.onrender.com"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <p className="text-xs text-slate-500">
                  Оставьте пустым для локального хранения в браузере (IndexedDB). При работе с сервером несохранённые в подвале данные попадают в офлайн-очередь.
                </p>

                <div className="flex items-center justify-between rounded-lg bg-slate-50 p-3 text-xs">
                  <span>
                    Операций в офлайн-очереди: <strong>{queueCount}</strong>
                  </span>
                  <button
                    type="button"
                    disabled={busy || queueCount === 0}
                    onClick={handleSyncQueue}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 font-semibold text-white disabled:opacity-40"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Отправить очередь на сервер
                  </button>
                </div>
              </div>

              <div className="space-y-3 rounded-xl border border-slate-200 p-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Cloud className="h-4 w-4 text-sky-600" />
                  Выгрузка резервной копии в облако (WebDAV / S3 Presigned / Webhook)
                </div>
                <input
                  type="url"
                  value={form.cloudConfig?.endpoint || ''}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      cloudConfig: { ...form.cloudConfig, endpoint: e.target.value },
                    })
                  }
                  placeholder="https://webdav.yandex.ru/don_backup.json или Presigned S3 URL"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  type="password"
                  value={form.cloudConfig?.token || ''}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      cloudConfig: { ...form.cloudConfig, token: e.target.value },
                    })
                  }
                  placeholder="Bearer / OAuth токен (если требуется)"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <button
                  type="button"
                  disabled={busy || !form.cloudConfig?.endpoint}
                  onClick={handleCloudPush}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
                >
                  <Cloud className="h-4 w-4" />
                  Отправить бэкап в облако сейчас
                </button>
              </div>
            </div>
          )}

          {tab === 'backup' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleExportBackup}
                  className="flex flex-col items-start gap-1 rounded-xl border border-blue-200 bg-blue-50 p-4 text-left hover:bg-blue-100"
                >
                  <Download className="h-5 w-5 text-blue-600" />
                  <span className="text-sm font-bold text-slate-900">Скачать бэкап (.json)</span>
                  <span className="text-xs text-slate-600">Все 217 папок и фото в 1 файле.</span>
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => mergeRef.current?.click()}
                  className="flex flex-col items-start gap-1 rounded-xl border border-indigo-200 bg-indigo-50 p-4 text-left hover:bg-indigo-100"
                >
                  <GitMerge className="h-5 w-5 text-indigo-600" />
                  <span className="text-sm font-bold text-slate-900">Объединить базы (Merge)</span>
                  <span className="text-xs text-slate-600">
                    Добавить фото и отметки другого инспектора без потери своих.
                  </span>
                </button>
                <input
                  ref={mergeRef}
                  type="file"
                  accept=".json,application/json"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleImportBackup(f, true);
                    e.target.value = '';
                  }}
                />

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => importRef.current?.click()}
                  className="flex flex-col items-start gap-1 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-left hover:bg-emerald-100"
                >
                  <Upload className="h-5 w-5 text-emerald-600" />
                  <span className="text-sm font-bold text-slate-900">Заменить из файла</span>
                  <span className="text-xs text-slate-600">Полное восстановление из JSON.</span>
                </button>
                <input
                  ref={importRef}
                  type="file"
                  accept=".json,application/json"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleImportBackup(f, false);
                    e.target.value = '';
                  }}
                />
              </div>

              <div className="rounded-xl border border-slate-200 p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-700">
                    Напоминание о бэкапе каждые (часов):
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={168}
                    value={form.backupReminderHours ?? 8}
                    onChange={(e) =>
                      setForm({ ...form, backupReminderHours: Number(e.target.value) || 0 })
                    }
                    className="w-20 rounded-lg border border-slate-300 px-2 py-1 text-xs"
                  />
                </div>
                {form.lastBackupAt && (
                  <p className="text-[11px] text-slate-500">
                    Последний бэкап: {new Date(form.lastBackupAt).toLocaleString('ru-RU')}
                  </p>
                )}
              </div>

              <div className="space-y-3 rounded-xl border border-slate-200 p-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                    <HardDrive className="h-4 w-4 text-slate-500" />
                    Память устройства (IndexedDB)
                  </div>
                  <span className="text-xs text-slate-500">
                    {formatBytes(usedMb)} {quotaMb ? `из ${formatBytes(quotaMb)} (${usedPct}%)` : ''}
                  </span>
                </div>
                {quotaMb > 0 && (
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div style={{ width: `${usedPct}%` }} className="h-full bg-blue-600" />
                  </div>
                )}

                {form.userRole === 'admin' && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                    <p className="text-xs text-slate-500">
                      Перед очисткой обязательно сохраните JSON-бэкап или скачайте общий ZIP.
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleClearPhotos}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Очистить фото
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleResetAllData}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Очистить ВСЕ данные
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'trash' && (
            <div className="space-y-3">
              <p className="text-xs text-slate-500">
                Удалённые при включённой опции «Корзина» файлы можно восстановить в папку квартиры или удалить окончательно.
              </p>
              {trashItems.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-8 text-center text-sm text-slate-500">
                  Корзина пуста.
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {trashItems.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center gap-3 rounded-xl border border-slate-200 p-2.5"
                    >
                      <img
                        src={item.url}
                        alt={item.originalName}
                        className="h-16 w-20 rounded-lg bg-slate-100 object-cover"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold text-slate-900">
                          {item.buildingName}, Кв. №{item.apartmentNumber}
                        </div>
                        <div className="truncate text-[11px] text-slate-500">
                          {item.caption || item.originalName}
                        </div>
                        <div className="mt-1.5 flex gap-1.5">
                          <button
                            type="button"
                            onClick={async () => {
                              await restoreTrashedPhoto(item);
                              setTrashItems((prev) => prev.filter((x) => x.id !== item.id));
                              await onRefreshAll();
                            }}
                            className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2 py-1 text-[11px] font-medium text-white"
                          >
                            <RotateCcw className="h-3 w-3" />
                            Восстановить
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await purgeTrashedPhoto(item);
                              setTrashItems((prev) => prev.filter((x) => x.id !== item.id));
                            }}
                            className="rounded border border-red-200 px-2 py-1 text-[11px] font-medium text-red-700"
                          >
                            Удалить навсегда
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'logs' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                  <History className="h-4 w-4 text-slate-500" />
                  Аудит-лог (пользователь, роль, устройство)
                </span>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={logFilter}
                    onChange={(e) => setLogFilter(e.target.value)}
                    placeholder="Фильтр по действию / автору..."
                    className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs"
                  />
                  {logs.length > 0 && form.userRole === 'admin' && (
                    <button
                      type="button"
                      onClick={() => {
                        clearActivityLog();
                        setLogs([]);
                      }}
                      className="text-xs text-red-600 hover:underline"
                    >
                      Очистить
                    </button>
                  )}
                </div>
              </div>
              {filteredLogs.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-400">Журнал пока пуст</p>
              ) : (
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                  {filteredLogs.map((l) => (
                    <div key={l.id} className="flex items-center justify-between gap-3 px-3 py-2 text-xs">
                      <div>
                        <span className="font-semibold text-slate-900">{l.action}</span>
                        {l.detail && <span className="ml-1.5 text-slate-600">· {l.detail}</span>}
                        <div className="text-[10px] text-slate-400">
                          {l.actor} ({l.role || 'admin'}) · Устройство: {l.deviceId || 'local'}
                        </div>
                      </div>
                      <span className="shrink-0 text-[11px] text-slate-400">
                        {new Date(l.ts).toLocaleString('ru-RU')}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-200 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
          >
            Отмена
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
          >
            <Save className="h-4 w-4" />
            Сохранить настройки
          </button>
        </div>
      </div>
    </div>
  );
}
