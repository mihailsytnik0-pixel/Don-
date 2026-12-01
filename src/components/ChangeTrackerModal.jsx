import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Download,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  clearChangelog,
  fetchChangelog,
  importContractorPackage,
} from '../api.js';
import { triggerBlobDownload } from '../imageTools.js';

const ACTION_LABELS = {
  update_meta: 'Карточка',
  batch_update: 'Массовое изм.',
  copy_template: 'Шаблон',
  upload_photo: 'Загрузка фото',
  update_photo: 'Правка фото',
  annotate_photo: 'Разметка фото',
  copy_photo: 'Копир. фото',
  delete_photo: 'Удаление',
  restore_photo: 'Восстановление',
  purge_photo: 'Очистка корзины',
  comment: 'Комментарий',
};

const CATEGORY_OPTIONS = [
  { id: 'meta', label: 'Карточка / Статус / Флаги' },
  { id: 'photo', label: 'Фото / Стало / Разметка' },
  { id: 'comment', label: 'Комментарии' },
  { id: 'delete', label: 'Удаление / Корзина' },
];

function resolveCategory(item) {
  if (item.category) {
    if (item.category === 'status' || item.category === 'flag') return 'meta';
    return item.category;
  }
  const a = item.action || '';
  if (a.includes('photo') && !a.includes('delete') && !a.includes('purge')) return 'photo';
  if (a === 'comment') return 'comment';
  if (a.includes('delete') || a.includes('purge')) return 'delete';
  return 'meta';
}

const ROLE_BADGES = {
  contractor: 'bg-amber-100 text-amber-900 border-amber-200',
  admin: 'bg-indigo-100 text-indigo-900 border-indigo-200',
  inspector: 'bg-blue-100 text-blue-900 border-blue-200',
  viewer: 'bg-slate-100 text-slate-700 border-slate-200',
};

const ROLE_LABELS = {
  contractor: 'Подрядчик',
  admin: 'Владелец',
  inspector: 'Проверяющий',
  viewer: 'Наблюдатель',
};

export default function ChangeTrackerModal({
  lastSeenChangeTs,
  onMarkSeen,
  onNavigateApartment,
  onDataUpdated,
  onClose,
}) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [actionFilter, setActionFilter] = useState('');
  const [buildingFilter, setBuildingFilter] = useState('');
  const [search, setSearch] = useState('');
  const importInputRef = useRef(null);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await fetchChangelog({ limit: 500 });
      setItems(data.items || []);
      if (data.items?.length && onMarkSeen) {
        onMarkSeen(data.items[0].timestamp);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (roleFilter && item.role !== roleFilter) return false;
      if (actionFilter && resolveCategory(item) !== actionFilter) return false;
      if (buildingFilter && String(item.buildingId) !== String(buildingFilter)) return false;
      if (q) {
        const hay = `${item.actor} ${item.field} ${item.before} ${item.after} ${item.action} кв ${item.apartmentNumber} ${item.deviceId}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, roleFilter, actionFilter, buildingFilter, search]);

  const stats = useMemo(() => {
    const contractorCount = items.filter((i) => i.role === 'contractor').length;
    const unreadCount = lastSeenChangeTs
      ? items.filter((i) => i.timestamp > lastSeenChangeTs).length
      : items.length;
    const devices = new Set(items.map((i) => i.deviceId).filter(Boolean)).size;
    return {
      total: items.length,
      contractorCount,
      unreadCount,
      devices,
    };
  }, [items, lastSeenChangeTs]);

  const handleExportCsv = () => {
    const esc = (v) => {
      const s = String(v ?? '');
      return /[;"\n\r,]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const headers = [
      'Время',
      'Кто',
      'Роль',
      'Устройство',
      'Корпус',
      'Квартира',
      'Действие',
      'Поле',
      'Было',
      'Стало',
    ];
    const lines = [
      headers.join(';'),
      ...filtered.map((i) =>
        [
          new Date(i.timestamp).toLocaleString('ru-RU'),
          i.actor,
          ROLE_LABELS[i.role] || i.role,
          i.deviceId,
          i.buildingId,
          i.apartmentNumber,
          ACTION_LABELS[i.action] || i.action,
          i.field,
          i.before,
          i.after,
        ]
          .map(esc)
          .join(';')
      ),
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], {
      type: 'text/csv;charset=utf-8',
    });
    triggerBlobDownload(blob, `don_changelog_${new Date().toISOString().slice(0, 10)}.csv`);
  };

  const handleClear = async () => {
    if (!window.confirm('Очистить весь журнал отслеживания изменений?')) return;
    try {
      await clearChangelog();
      setItems([]);
      setInfoMsg('Журнал изменений очищен.');
    } catch (err) {
      setError(err.message);
    }
  };

  const handleImportContractor = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    setInfoMsg('');
    try {
      const res = await importContractorPackage(file);
      setInfoMsg(
        `Принят отчёт от «${res.actor}»: фото «Стало» +${res.addedPhotos}, комментариев +${res.addedComments}.`
      );
      await load();
      if (onDataUpdated) await onDataUpdated();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-3">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Activity className="w-5 h-5 text-indigo-600" />
              Трекер изменений (только для владельца)
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                <ShieldCheck className="w-3 h-3" /> Приватно
              </span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Полный аудит: кто, с какого устройства, когда и какие поля или фото изменил («Было → Стало»).
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* KPI row */}
        <div className="px-5 py-3 bg-slate-50 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-2.5">
            <div className="text-[11px] text-slate-500">Всего записей</div>
            <div className="text-xl font-extrabold text-slate-900 dark:text-slate-100">{stats.total}</div>
          </div>
          <div className="rounded-xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 p-2.5">
            <div className="text-[11px] text-amber-800">От подрядчика</div>
            <div className="text-xl font-extrabold text-amber-700">{stats.contractorCount}</div>
          </div>
          <div className="rounded-xl bg-indigo-50/70 dark:bg-indigo-950/20 border border-indigo-200 p-2.5">
            <div className="text-[11px] text-indigo-800">Новых изменений</div>
            <div className="text-xl font-extrabold text-indigo-700">{stats.unreadCount}</div>
          </div>
          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-2.5">
            <div className="text-[11px] text-slate-500">Устройств</div>
            <div className="text-xl font-extrabold text-slate-900 dark:text-slate-100">{stats.devices}</div>
          </div>
        </div>

        {/* Toolbar & filters */}
        <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Поиск: кв, имя, поле, значение…"
              className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            />
          </div>

          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs"
          >
            <option value="">Все роли</option>
            <option value="contractor">Только подрядчик</option>
            <option value="admin">Владелец</option>
            <option value="inspector">Проверяющий</option>
          </select>

          <select
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs"
          >
            <option value="">Все действия</option>
            {CATEGORY_OPTIONS.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>

          <select
            value={buildingFilter}
            onChange={(e) => setBuildingFilter(e.target.value)}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs"
          >
            <option value="">Все корпуса</option>
            <option value="1">Корпус 1</option>
            <option value="2">Корпус 2</option>
            <option value="3">Корпус 3</option>
          </select>

          <input
            ref={importInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportContractor}
            className="hidden"
          />
          <button
            onClick={() => importInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold"
          >
            <Upload className="w-3.5 h-3.5" />
            Принять отчёт подрядчика (.json)
          </button>

          <button
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" />
            CSV
          </button>

          <button
            onClick={load}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>

          <button
            onClick={handleClear}
            disabled={items.length === 0}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-xs font-medium disabled:opacity-40"
            title="Очистить журнал"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-2.5">
          {error && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2 text-xs text-red-700">
              {error}
            </div>
          )}
          {infoMsg && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2 text-xs text-emerald-800">
              {infoMsg}
            </div>
          )}

          {loading ? (
            <div className="text-center py-12 text-sm text-slate-500">Загрузка журнала изменений…</div>
          ) : filtered.length === 0 ? (
            <div className="text-center py-12 text-sm text-slate-500">
              Изменений пока не зафиксировано. Любое редактирование квартиры, загрузка фото или ответ подрядчика автоматически появятся здесь.
            </div>
          ) : (
            filtered.map((item) => {
              const isNew = lastSeenChangeTs ? item.timestamp > lastSeenChangeTs : false;
              const isContractor = item.role === 'contractor';
              return (
                <div
                  key={item.id}
                  className={`rounded-xl border p-3 text-xs transition-colors ${
                    isContractor
                      ? 'border-amber-200 bg-amber-50/40 dark:bg-amber-950/10'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/40'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {isNew && (
                        <span className="px-1.5 py-0.5 rounded bg-indigo-600 text-white text-[10px] font-bold">
                          NEW
                        </span>
                      )}
                      <span
                        className={`px-2 py-0.5 rounded-full border text-[11px] font-semibold ${
                          ROLE_BADGES[item.role] || ROLE_BADGES.viewer
                        }`}
                      >
                        {ROLE_LABELS[item.role] || item.role}
                      </span>
                      <span className="font-bold text-slate-800 dark:text-slate-100">
                        {item.actor || 'Пользователь'}
                      </span>
                      {item.deviceId && (
                        <span className="text-[10px] font-mono text-slate-400">
                          [{item.deviceId}]
                        </span>
                      )}
                      <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 text-[11px]">
                        {ACTION_LABELS[item.action] || item.action}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      {item.buildingId && item.apartmentNumber ? (
                        <button
                          onClick={() => {
                            onNavigateApartment(item.buildingId, item.apartmentNumber);
                            onClose();
                          }}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 font-semibold border border-blue-200"
                        >
                          К{item.buildingId} · Кв. №{item.apartmentNumber}
                        </button>
                      ) : null}
                      <span className="text-[11px] text-slate-400">
                        {new Date(item.timestamp).toLocaleString('ru-RU')}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                      {item.field}:
                    </span>
                    {item.before ? (
                      <>
                        <span className="px-2 py-0.5 rounded bg-red-50 text-red-700 line-through max-w-xs truncate">
                          {item.before}
                        </span>
                        <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      </>
                    ) : null}
                    <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 font-medium max-w-md break-words">
                      {item.after || '—'}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
