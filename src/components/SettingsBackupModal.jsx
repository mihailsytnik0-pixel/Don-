import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  Settings,
  HardDrive,
  History,
  Lock,
  Download,
  Upload,
  Trash2,
  Plus,
  Check,
  Cloud,
} from 'lucide-react';
import {
  DEFAULT_SETTINGS,
  loadActivityLog,
  clearActivityLog,
  formatBytes,
} from '../utils.js';
import {
  exportBackup,
  importBackup,
  clearLocalPhotos,
  resetApiModeDetection,
} from '../api.js';

export default function SettingsBackupModal({
  settings,
  onSaveSettings,
  onRefreshAll,
  onClose,
}) {
  const [tab, setTab] = useState('general'); // general | lists | backup | security | log
  const [form, setForm] = useState({ ...settings });
  const [newTag, setNewTag] = useState('');
  const [newQuickCaption, setNewQuickCaption] = useState('');
  const [newChecklistLabel, setNewChecklistLabel] = useState('');

  const [storageInfo, setStorageInfo] = useState(null);
  const [logs, setLogs] = useState([]);
  const [busy, setBusy] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const importInputRef = useRef(null);

  useEffect(() => {
    setLogs(loadActivityLog());
    if (navigator.storage?.estimate) {
      navigator.storage.estimate().then(setStorageInfo).catch(() => {});
    }
  }, []);

  const handleSave = () => {
    const serverChanged = (form.apiBaseUrl || '') !== (settings.apiBaseUrl || '');
    onSaveSettings(form);
    if (serverChanged) {
      resetApiModeDetection();
      onRefreshAll();
    }
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 1500);
  };

  const handleExportBackup = async () => {
    setBusy(true);
    try {
      await exportBackup();
    } catch (err) {
      alert(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleImportBackup = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      const res = await importBackup(file);
      alert(`Восстановлено квартир: ${res.apartmentsCount}, фото: ${res.photosCount}`);
      await onRefreshAll();
    } catch (err) {
      alert(err.message);
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  const handleClearPhotos = async () => {
    if (
      !window.confirm(
        'Удалить все локально сохранённые фотографии из браузера? Рекомендуется сначала скачать ZIP-архив или бэкап.'
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      await clearLocalPhotos();
      await onRefreshAll();
      if (navigator.storage?.estimate) {
        navigator.storage.estimate().then(setStorageInfo).catch(() => {});
      }
      alert('Фотографии очищены.');
    } catch (err) {
      alert(err.message);
    } finally {
      setBusy(false);
    }
  };

  const usedPct =
    storageInfo?.quota && storageInfo?.usage
      ? Math.min(100, Math.round((storageInfo.usage / storageInfo.quota) * 100))
      : 0;

  return (
    <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/75 p-4">
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2">
            <Settings className="h-5 w-5 text-blue-600" />
            <h2 className="text-lg font-bold text-slate-900">Настройки, память и бэкап</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-wrap gap-1 border-b border-slate-200 bg-slate-50 px-5 py-2.5 text-xs font-medium">
          {[
            { id: 'general', label: 'Общие и PDF', icon: Settings },
            { id: 'lists', label: 'Теги и шаблоны', icon: Plus },
            { id: 'backup', label: 'Память и Бэкап', icon: HardDrive },
            { id: 'security', label: 'PIN и Синхронизация', icon: Lock },
            { id: 'log', label: 'История действий', icon: History },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
                  tab === t.id
                    ? 'bg-white text-blue-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5 text-sm">
          {tab === 'general' && (
            <div className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  Название объекта / шапка отчётов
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
                  ФИО проверяющего по умолчанию (для новых осмотров и журнала)
                </label>
                <input
                  type="text"
                  value={form.inspectorName}
                  onChange={(e) => setForm({ ...form, inspectorName: e.target.value })}
                  placeholder="Например: Иванов И.И."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 p-3">
                  <input
                    type="checkbox"
                    checked={form.autoCompress}
                    onChange={(e) => setForm({ ...form, autoCompress: e.target.checked })}
                    className="mt-0.5 rounded border-slate-300 text-blue-600"
                  />
                  <div>
                    <div className="font-medium text-slate-900">Автосжатие фото</div>
                    <div className="text-xs text-slate-500">
                      Уменьшает вес фото (до 1600px) для экономии памяти и быстрого ZIP
                    </div>
                  </div>
                </label>

                <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 p-3">
                  <input
                    type="checkbox"
                    checked={form.autoWatermark}
                    onChange={(e) => setForm({ ...form, autoWatermark: e.target.checked })}
                    className="mt-0.5 rounded border-slate-300 text-blue-600"
                  />
                  <div>
                    <div className="font-medium text-slate-900">Штамп на фото по умолчанию</div>
                    <div className="text-xs text-slate-500">
                      Автоматически печатать в угол: Корпус, Квартира, Дата и Подпись
                    </div>
                  </div>
                </label>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">
                    Фото в ряд в печатном отчёте / PDF
                  </label>
                  <select
                    value={form.pdfCols}
                    onChange={(e) => setForm({ ...form, pdfCols: Number(e.target.value) })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value={2}>Крупно (2 фото в ряд)</option>
                    <option value={3}>Средне (3 фото в ряд)</option>
                    <option value={4}>Компактно (4 фото в ряд)</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">
                    Квартир на этаже в режиме «Шахматка»
                  </label>
                  <input
                    type="number"
                    min={2}
                    max={20}
                    value={form.perFloor}
                    onChange={(e) =>
                      setForm({ ...form, perFloor: Math.max(2, Number(e.target.value) || 8) })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
            </div>
          )}

          {tab === 'lists' && (
            <div className="space-y-5">
              <div>
                <h3 className="mb-2 font-semibold text-slate-900">Категории (теги) фотографий</h3>
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {form.customTags.map((t) => (
                    <span
                      key={t}
                      className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs"
                    >
                      {t}
                      <button
                        type="button"
                        onClick={() =>
                          setForm({
                            ...form,
                            customTags: form.customTags.filter((x) => x !== t),
                          })
                        }
                        className="text-slate-400 hover:text-red-600"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newTag}
                    onChange={(e) => setNewTag(e.target.value)}
                    placeholder="Новый тег (например: Вентиляция)"
                    className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const val = newTag.trim();
                      if (val && !form.customTags.includes(val)) {
                        setForm({ ...form, customTags: [...form.customTags, val] });
                        setNewTag('');
                      }
                    }}
                    className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white"
                  >
                    Добавить
                  </button>
                </div>
              </div>

              <div>
                <h3 className="mb-2 font-semibold text-slate-900">
                  Быстрые шаблоны подписей (1 клик)
                </h3>
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {form.quickCaptions.map((c) => (
                    <span
                      key={c}
                      className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs text-blue-800"
                    >
                      {c}
                      <button
                        type="button"
                        onClick={() =>
                          setForm({
                            ...form,
                            quickCaptions: form.quickCaptions.filter((x) => x !== c),
                          })
                        }
                        className="text-blue-400 hover:text-red-600"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newQuickCaption}
                    onChange={(e) => setNewQuickCaption(e.target.value)}
                    placeholder="Новая быстрая фраза..."
                    className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const val = newQuickCaption.trim();
                      if (val && !form.quickCaptions.includes(val)) {
                        setForm({ ...form, quickCaptions: [...form.quickCaptions, val] });
                        setNewQuickCaption('');
                      }
                    }}
                    className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white"
                  >
                    Добавить
                  </button>
                </div>
              </div>

              <div>
                <h3 className="mb-2 font-semibold text-slate-900">
                  Чек-лист обязательных пунктов в квартире
                </h3>
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {form.checklistItems.map((item) => (
                    <span
                      key={item.id}
                      className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs text-emerald-800"
                    >
                      {item.label}
                      <button
                        type="button"
                        onClick={() =>
                          setForm({
                            ...form,
                            checklistItems: form.checklistItems.filter((x) => x.id !== item.id),
                          })
                        }
                        className="text-emerald-500 hover:text-red-600"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newChecklistLabel}
                    onChange={(e) => setNewChecklistLabel(e.target.value)}
                    placeholder="Новый пункт чек-листа..."
                    className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const val = newChecklistLabel.trim();
                      if (val) {
                        setForm({
                          ...form,
                          checklistItems: [
                            ...form.checklistItems,
                            { id: `chk_${Date.now()}`, label: val },
                          ],
                        });
                        setNewChecklistLabel('');
                      }
                    }}
                    className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white"
                  >
                    Добавить
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={() =>
                  setForm({
                    ...form,
                    customTags: DEFAULT_SETTINGS.customTags,
                    quickCaptions: DEFAULT_SETTINGS.quickCaptions,
                    checklistItems: DEFAULT_SETTINGS.checklistItems,
                  })
                }
                className="text-xs text-slate-500 underline"
              >
                Сбросить списки к стандартным
              </button>
            </div>
          )}

          {tab === 'backup' && (
            <div className="space-y-4">
              {storageInfo && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                    <span>Занято памяти в браузере</span>
                    <span>
                      {formatBytes(storageInfo.usage)} из {formatBytes(storageInfo.quota)} ({usedPct}%)
                    </span>
                  </div>
                  <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                    <div className="h-full bg-blue-600" style={{ width: `${usedPct}%` }} />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleExportBackup}
                  className="flex items-center justify-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-50"
                >
                  <Download className="h-4 w-4" />
                  Скачать полный бэкап (.json)
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => importInputRef.current?.click()}
                  className="flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  <Upload className="h-4 w-4" />
                  Восстановить из бэкапа
                </button>
                <input
                  ref={importInputRef}
                  type="file"
                  accept=".json,application/json"
                  className="hidden"
                  onChange={handleImportBackup}
                />
              </div>

              <div className="rounded-xl border border-red-200 bg-red-50/50 p-4">
                <div className="font-semibold text-red-900">Безопасная очистка памяти</div>
                <p className="mt-1 text-xs text-red-700">
                  Удаляет фотографии из памяти этого устройства, чтобы освободить место. Перед очисткой обязательно скачайте ZIP-архив или полный бэкап.
                </p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleClearPhotos}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Очистить загруженные фото
                </button>
              </div>
            </div>
          )}

          {tab === 'security' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-200 p-4">
                <label className="flex items-start gap-2.5">
                  <input
                    type="checkbox"
                    checked={form.readOnlyMode}
                    onChange={(e) => setForm({ ...form, readOnlyMode: e.target.checked })}
                    className="mt-0.5 rounded border-slate-300 text-blue-600"
                  />
                  <div>
                    <div className="font-semibold text-slate-900">
                      Режим «Только просмотр» (для заказчика)
                    </div>
                    <div className="text-xs text-slate-500">
                      Скрывает кнопки загрузки, редактирования и удаления фото, оставляя просмотр и выгрузку отчётов.
                    </div>
                  </div>
                </label>

                <div className="mt-3">
                  <label className="mb-1 block text-xs font-medium text-slate-600">
                    PIN-код для выхода из режима просмотра (необязательно)
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    value={form.pinCode}
                    onChange={(e) => setForm({ ...form, pinCode: e.target.value })}
                    placeholder="Например: 1234"
                    className="w-48 rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 p-4">
                <div className="flex items-center gap-2 font-semibold text-slate-900">
                  <Cloud className="h-4 w-4 text-blue-600" />
                  Адрес общего сервера команды (необязательно)
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Если у вас запущен общий Node.js-сервер проекта (на VPS или Render), укажите его адрес, чтобы все устройства синхронизировались в общую базу. Оставьте пустым для работы на устройстве.
                </p>
                <input
                  type="url"
                  value={form.apiBaseUrl}
                  onChange={(e) => setForm({ ...form, apiBaseUrl: e.target.value })}
                  placeholder="https://your-server.onrender.com"
                  className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
          )}

          {tab === 'log' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-500">
                  Последние действия на устройстве ({logs.length})
                </span>
                {logs.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      clearActivityLog();
                      setLogs([]);
                    }}
                    className="text-xs text-red-600 hover:underline"
                  >
                    Очистить журнал
                  </button>
                )}
              </div>

              {logs.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-400">История пока пуста</p>
              ) : (
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                  {logs.map((entry) => (
                    <div key={entry.id} className="flex items-start justify-between gap-3 px-3.5 py-2.5 text-xs">
                      <div>
                        <span className="font-semibold text-slate-900">{entry.action}</span>
                        {entry.detail && <span className="ml-1.5 text-slate-600">{entry.detail}</span>}
                        <div className="text-[11px] text-slate-400">{entry.actor}</div>
                      </div>
                      <span className="shrink-0 text-[11px] text-slate-400">
                        {new Date(entry.ts).toLocaleString('ru-RU')}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 px-5 py-3.5">
          <div>
            {savedNotice && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                <Check className="h-4 w-4" /> Настройки сохранены
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Закрыть
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
            >
              Сохранить настройки
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
