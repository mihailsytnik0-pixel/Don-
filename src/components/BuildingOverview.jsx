import React, { useState } from 'react';
import {
  Building2,
  Download,
  FolderOpen,
  Image as ImageIcon,
  Search,
  AlertTriangle,
  Settings,
  QrCode,
  Share2,
  Lock,
  Clock,
  BarChart3,
  Moon,
  Sun,
  RefreshCw,
  Eye,
  Activity,
  KeyRound,
  HardHat,
  Send,
} from 'lucide-react';
import { downloadAllZip, exportContractorPackage, getAllZipBlob } from '../api.js';
import { shareBlobOrFallback } from '../imageTools.js';
import { COLOR_HIGHLIGHT_LIST, SPECIAL_FLAGS, USER_ROLES, pluralizePhotos } from '../utils.js';
import VoiceNavButton from './VoiceNavButton.jsx';

export default function BuildingOverview({
  buildings,
  activeBuildingId,
  storageMode,
  settings,
  permissions,
  unreadChangesCount = 0,
  recentApartments,
  offlineQueueCount,
  showBackupReminder,
  onSyncOfflineQueue,
  onToggleDarkMode,
  onVoiceCommand,
  onSelectBuilding,
  onJumpToApartment,
  onOpenSearch,
  onOpenIssues,
  onOpenAnalytics,
  onOpenChangelog,
  onOpenAccessLinks,
  onOpenQr,
  onOpenSettings,
  onUnlockReadOnly,
}) {
  const [downloadingAll, setDownloadingAll] = useState(false);

  const totalPhotosAll = buildings.reduce((acc, b) => acc + (b.stats?.totalPhotos || 0), 0);
  const totalWithPhotosAll = buildings.reduce(
    (acc, b) => acc + (b.stats?.apartmentsWithPhotos || 0),
    0
  );
  const totalApartmentsAll = buildings.reduce(
    (acc, b) => acc + (b.stats?.totalApartments || 0),
    0
  );

  const totalSpecialCount = buildings.reduce((acc, b) => {
    const fc = b.stats?.flagCounts || {};
    const issues = b.stats?.statusCounts?.issues || 0;
    return (
      acc +
      issues +
      (fc.door_defect || 0) +
      (fc.no_window || 0) +
      (fc.foreign_storage || 0) +
      (fc.no_key || 0)
    );
  }, 0);

  const handleDownloadAll = async () => {
    setDownloadingAll(true);
    try {
      await downloadAllZip(true);
    } catch (err) {
      alert(err.message);
    } finally {
      setDownloadingAll(false);
    }
  };

  const handleShareAll = async () => {
    setDownloadingAll(true);
    try {
      const { blob, filename } = await getAllZipBlob(true);
      await shareBlobOrFallback({
        blob,
        filename,
        title: settings.projectTitle || 'Фотоотчёт по корпусу 2.2',
        text: 'Фотоотчёт по корпусу 2.2 (кв. 398–614)',
      });
    } catch (err) {
      alert(err.message);
    } finally {
      setDownloadingAll(false);
    }
  };

  const roleLabel = USER_ROLES.find((r) => r.id === settings.userRole)?.label;
  const isContractor = Boolean(permissions?.isContractor);
  const isViewer = Boolean(permissions?.isViewer);
  const isOwner = Boolean(permissions?.isOwner);

  const handleExportContractorReport = async () => {
    try {
      await exportContractorPackage();
    } catch (err) {
      alert(err.message);
    }
  };

  return (
    <header className="no-print border-b border-slate-200 bg-white">
      {isViewer && (
        <div className="border-b border-sky-200 bg-sky-50 px-4 py-2 text-xs text-sky-950 flex flex-wrap items-center justify-center gap-2">
          <span className="inline-flex items-center gap-1.5 font-bold">
            <Eye className="h-4 w-4 text-sky-700" />
            Режим заказчика (только просмотр):
          </span>
          <span>доступен просмотр папок, фотоотчётов, аналитики и выгрузка PDF / Excel / Word / ZIP.</span>
        </div>
      )}
      {isContractor && (
        <div className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-950 flex flex-wrap items-center justify-center gap-2">
          <span className="inline-flex items-center gap-1.5 font-bold">
            <HardHat className="h-4 w-4 text-amber-700" />
            Режим подрядчика (по гостевой ссылке):
          </span>
          <span>доступен просмотр квартир и дефектов, загрузка фото «Стало» и комментарии.</span>
          {storageMode === 'local' && (
            <button
              type="button"
              onClick={handleExportContractorReport}
              className="inline-flex items-center gap-1 rounded-lg bg-amber-600 hover:bg-amber-700 px-2.5 py-1 text-[11px] font-bold text-white"
            >
              <Send className="h-3 w-3" />
              Выгрузить отчёт «Стало» владельцу (.json)
            </button>
          )}
        </div>
      )}
      {!isContractor && !isViewer && showBackupReminder && (
        <div className="border-b border-amber-200 bg-amber-50 px-4 py-1.5 text-center text-xs font-medium text-amber-900">
          Напоминание: давно не делалась резервная копия (JSON).{' '}
          <button type="button" onClick={onOpenSettings} className="font-bold underline">
            Сохранить бэкап сейчас
          </button>
        </div>
      )}
      <div className="mx-auto max-w-7xl px-4 py-4 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm">
              <Building2 className="h-6 w-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-bold text-slate-900 sm:text-xl">
                  {settings.projectTitle || 'Фотоотчётность по квартирам'}
                </h1>
                {settings.userRole && settings.userRole !== 'admin' && (
                  <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                    {roleLabel}
                  </span>
                )}
                {settings.customerDemoMode && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-semibold text-sky-800">
                    <Eye className="h-3 w-3" />
                    Демо заказчика
                  </span>
                )}
                {settings.readOnlyMode && (
                  <button
                    type="button"
                    onClick={onUnlockReadOnly}
                    className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 hover:bg-amber-200"
                    title="Нажмите, чтобы разблокировать редактирование"
                  >
                    <Lock className="h-3 w-3" />
                    Только просмотр
                  </button>
                )}
                {offlineQueueCount > 0 && (
                  <button
                    type="button"
                    onClick={onSyncOfflineQueue}
                    className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-semibold text-rose-800 hover:bg-rose-200"
                    title="Нажмите для отправки офлайн-очереди на сервер"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Очередь: {offlineQueueCount}
                  </button>
                )}
              </div>
              <p className="text-xs text-slate-500 sm:text-sm">
                Всего: {totalApartmentsAll} папок · С фото: {totalWithPhotosAll} ·{' '}
                {pluralizePhotos(totalPhotosAll)}
                {storageMode === 'local' && (
                  <span className="ml-2 inline-block rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] font-medium text-emerald-700">
                    Автономно (в браузере)
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <VoiceNavButton onCommand={onVoiceCommand} />

            <button
              type="button"
              onClick={onToggleDarkMode}
              className="rounded-lg border border-slate-300 bg-white p-2 text-slate-700 hover:bg-slate-50"
              title={settings.darkMode ? 'Светлая тема' : 'Тёмная тема (для подвалов)'}
            >
              {settings.darkMode ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4 text-slate-600" />}
            </button>

            <button
              type="button"
              onClick={onOpenSearch}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 sm:text-sm"
            >
              <Search className="h-4 w-4 text-slate-500" />
              Поиск
            </button>

            {isOwner && (
              <>
                <button
                  type="button"
                  onClick={onOpenChangelog}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-300 bg-indigo-50 px-2.5 py-2 text-xs font-semibold text-indigo-800 hover:bg-indigo-100 sm:text-sm"
                  title="Трекер всех изменений (только владелец)"
                >
                  <Activity className="h-4 w-4 text-indigo-600" />
                  <span className="hidden sm:inline">Трекер</span>
                  {unreadChangesCount > 0 && (
                    <span className="rounded-full bg-indigo-600 px-1.5 py-0.2 text-[11px] font-bold text-white">
                      {unreadChangesCount}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={onOpenAccessLinks}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 sm:text-sm"
                  title="Ссылки доступа для подрядчика и владельца"
                >
                  <KeyRound className="h-4 w-4 text-emerald-600" />
                  <span className="hidden sm:inline">Ссылки</span>
                </button>
              </>
            )}

            {!isContractor && (
              <button
                type="button"
                onClick={onOpenAnalytics}
                className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-2 text-xs font-medium text-indigo-800 hover:bg-indigo-100 sm:text-sm"
              >
                <BarChart3 className="h-4 w-4 text-indigo-600" />
                <span className="hidden sm:inline">Аналитика</span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenIssues}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-2 text-xs font-medium text-amber-900 hover:bg-amber-100 sm:text-sm"
            >
              <AlertTriangle className="h-4 w-4 text-amber-600" />
              Дефекты
              {totalSpecialCount > 0 && (
                <span className="rounded-full bg-amber-600 px-1.5 py-0.2 text-[11px] font-bold text-white">
                  {totalSpecialCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={onOpenQr}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 sm:text-sm"
              title="QR-коды квартир"
            >
              <QrCode className="h-4 w-4 text-slate-500" />
              <span className="hidden md:inline">QR</span>
            </button>

            {!isContractor && !isViewer && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 sm:text-sm"
                title="Настройки, роли, синхронизация, корзина и бэкап"
              >
                <Settings className="h-4 w-4 text-slate-500" />
                <span className="hidden md:inline">Настройки</span>
              </button>
            )}

            <button
              type="button"
              disabled={downloadingAll}
              onClick={handleDownloadAll}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 sm:text-sm"
            >
              <Download className="h-4 w-4 text-blue-600" />
              {downloadingAll ? 'ZIP...' : 'ZIP'}
            </button>

            <button
              type="button"
              disabled={downloadingAll}
              onClick={handleShareAll}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              title="Поделиться ZIP-архивом (Telegram / WhatsApp)"
            >
              <Share2 className="h-4 w-4 text-slate-500" />
            </button>
          </div>
        </div>

        {/* Building Cards */}
        <div
          className={`mt-4 grid grid-cols-1 gap-3 ${
            buildings.length <= 1
              ? 'sm:grid-cols-1'
              : buildings.length === 2
                ? 'sm:grid-cols-2'
                : 'sm:grid-cols-3'
          }`}
        >
          {buildings.map((b) => {
            const isActive = b.id === activeBuildingId;
            const total = b.stats?.totalApartments || b.to - b.from + 1;
            const filled = b.stats?.apartmentsWithPhotos || 0;
            const photos = b.stats?.totalPhotos || 0;
            const fc = b.stats?.flagCounts || {};
            const cc = b.stats?.colorCounts || {};
            const pct = total > 0 ? Math.round((filled / total) * 100) : 0;

            return (
              <button
                key={b.id}
                type="button"
                onClick={() => onSelectBuilding(b.id)}
                className={`group flex flex-col rounded-xl border p-3.5 text-left transition ${
                  isActive
                    ? 'border-blue-600 bg-blue-50/70 ring-2 ring-blue-600/20'
                    : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/60'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <FolderOpen
                      className={`h-5 w-5 ${
                        isActive ? 'text-blue-600' : 'text-slate-400 group-hover:text-slate-600'
                      }`}
                    />
                    <span className="font-semibold text-slate-900">{b.name}</span>
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                      3–18 эт. по 13 кв., 19 эт. — 9 кв.
                    </span>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                      isActive ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    кв. {b.from}–{b.to}
                  </span>
                </div>

                <div className="mt-2 flex items-center justify-between text-xs text-slate-600">
                  <span>
                    Папок с фото: <strong>{filled}</strong> из {total}
                  </span>
                  <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                    <ImageIcon className="h-3.5 w-3.5 text-slate-400" />
                    {photos}
                  </span>
                </div>

                {(fc.door_defect > 0 ||
                  fc.no_window > 0 ||
                  fc.foreign_storage > 0 ||
                  fc.no_key > 0 ||
                  cc.red > 0 ||
                  cc.orange > 0 ||
                  cc.green > 0) && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {COLOR_HIGHLIGHT_LIST.map((ch) =>
                      cc[ch.id] > 0 ? (
                        <span
                          key={ch.id}
                          className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${ch.badgeClass}`}
                        >
                          <span className={`h-2 w-2 rounded-full ${ch.dot}`} />
                          {ch.label}: {cc[ch.id]}
                        </span>
                      ) : null
                    )}
                    {SPECIAL_FLAGS.map((sf) =>
                      fc[sf.id] > 0 ? (
                        <span
                          key={sf.id}
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${sf.badgeClass}`}
                        >
                          {sf.short}: {fc[sf.id]}
                        </span>
                      ) : null
                    )}
                  </div>
                )}

                <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                  <div
                    className={`h-full rounded-full transition-all ${
                      isActive ? 'bg-blue-600' : 'bg-slate-400'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </button>
            );
          })}
        </div>

        {/* Recent Apartments Strip */}
        {recentApartments.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs">
            <span className="inline-flex items-center gap-1 text-slate-400">
              <Clock className="h-3.5 w-3.5" />
              Недавние:
            </span>
            {recentApartments.map((item) => (
              <button
                key={`${item.buildingId}-${item.apartmentNumber}`}
                type="button"
                onClick={() => onJumpToApartment(item.buildingId, item.apartmentNumber)}
                className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-medium text-slate-700 hover:border-blue-400 hover:bg-blue-50"
              >
                К{item.buildingId} · Кв. {item.apartmentNumber}
              </button>
            ))}
          </div>
        )}
      </div>
    </header>
  );
}
