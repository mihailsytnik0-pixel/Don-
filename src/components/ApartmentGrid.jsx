import React, { useMemo, useState } from 'react';
import {
  Search,
  Folder,
  FolderCheck,
  Download,
  Printer,
  LayoutGrid,
  List,
  ArrowRight,
  Image as ImageIcon,
  MessageSquareText,
} from 'lucide-react';
import { downloadBuildingZip } from '../api.js';
import { STATUS_CONFIG, pluralizeApartments, pluralizePhotos } from '../utils.js';

const FILTER_OPTIONS = [
  { id: 'all', label: 'Все' },
  { id: 'with_photos', label: 'С фото' },
  { id: 'empty', label: 'Без фото' },
  { id: 'in_progress', label: 'В работе' },
  { id: 'issues', label: 'Есть замечания' },
  { id: 'done', label: 'Готово' },
];

export default function ApartmentGrid({
  building,
  apartments,
  stats,
  loading,
  onOpenApartment,
  onOpenBuildingPrintReport,
}) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [viewMode, setViewMode] = useState('grid');
  const [includeEmptyInZip, setIncludeEmptyInZip] = useState(false);
  const [downloadingZip, setDownloadingZip] = useState(false);

  const handleDownloadBuildingZip = async () => {
    setDownloadingZip(true);
    try {
      await downloadBuildingZip(building.id, !includeEmptyInZip);
    } catch (err) {
      alert(err.message);
    } finally {
      setDownloadingZip(false);
    }
  };

  const filteredApartments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return apartments.filter((apt) => {
      if (filter === 'with_photos' && apt.photoCount === 0) return false;
      if (filter === 'empty' && apt.photoCount > 0) return false;
      if (
        (filter === 'in_progress' || filter === 'issues' || filter === 'done') &&
        apt.status !== filter
      ) {
        return false;
      }

      if (!q) return true;
      const numStr = String(apt.apartmentNumber);
      return (
        numStr.includes(q) ||
        `кв ${numStr}`.includes(q) ||
        `кв.${numStr}`.includes(q) ||
        (apt.note && apt.note.toLowerCase().includes(q))
      );
    });
  }, [apartments, filter, search]);

  const handleQuickJump = (e) => {
    e.preventDefault();
    const num = Number(search.replace(/\D/g, ''));
    if (!num) return;
    const found = apartments.find((a) => a.apartmentNumber === num);
    if (found) {
      onOpenApartment(found.apartmentNumber);
    }
  };

  if (!building) return null;

  return (
    <div className="space-y-5">
      {/* Toolbar & Building Actions */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-xl font-bold text-slate-900">
                {building.name} — квартиры {building.from}–{building.to}
              </h2>
              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                {pluralizeApartments(stats?.totalApartments || apartments.length)}
              </span>
            </div>
            <p className="mt-1 text-sm text-slate-500">
              Папок с фото: <strong className="text-slate-700">{stats?.apartmentsWithPhotos || 0}</strong> ·{' '}
              Всего фото: <strong className="text-slate-700">{stats?.totalPhotos || 0}</strong> ·{' '}
              Готово: <strong className="text-emerald-700">{stats?.statusCounts?.done || 0}</strong> ·{' '}
              Замечания: <strong className="text-amber-700">{stats?.statusCounts?.issues || 0}</strong>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-600">
              <input
                type="checkbox"
                checked={includeEmptyInZip}
                onChange={(e) => setIncludeEmptyInZip(e.target.checked)}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              включая пустые папки
            </label>

            <button
              type="button"
              disabled={downloadingZip}
              onClick={handleDownloadBuildingZip}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3.5 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-blue-700 disabled:opacity-50"
            >
              <Download className="h-4 w-4" />
              {downloadingZip ? 'Подготовка ZIP...' : 'Выгрузить корпус (ZIP)'}
            </button>

            <button
              type="button"
              onClick={onOpenBuildingPrintReport}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-xs transition hover:bg-slate-50"
            >
              <Printer className="h-4 w-4 text-slate-500" />
              Печатный отчёт
            </button>
          </div>
        </div>

        {/* Search & Filter Row */}
        <div className="mt-4 flex flex-col gap-3 border-t border-slate-100 pt-4 md:flex-row md:items-center md:justify-between">
          <form onSubmit={handleQuickJump} className="relative flex w-full max-w-sm items-center">
            <Search className="pointer-events-none absolute left-3 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Поиск или номер кв. (${building.from}–${building.to})...`}
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-20 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
            />
            {search.trim() && apartments.some((a) => String(a.apartmentNumber) === search.trim()) && (
              <button
                type="submit"
                className="absolute right-1.5 inline-flex items-center gap-1 rounded-md bg-blue-600 px-2 py-1 text-xs font-medium text-white hover:bg-blue-700"
              >
                Открыть <ArrowRight className="h-3 w-3" />
              </button>
            )}
          </form>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {FILTER_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setFilter(opt.id)}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                    filter === opt.id
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className={`rounded-md p-1.5 transition ${
                  viewMode === 'grid'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
                title="Вид папок (сетка)"
              >
                <LayoutGrid className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`rounded-md p-1.5 transition ${
                  viewMode === 'list'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
                title="Табличный список"
              >
                <List className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Content */}
      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
          Загрузка папок квартир...
        </div>
      ) : filteredApartments.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center">
          <p className="text-base font-medium text-slate-700">Квартиры по фильтру не найдены</p>
          <p className="mt-1 text-sm text-slate-500">Попробуйте сбросить фильтр или изменить номер поиска.</p>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setFilter('all');
            }}
            className="mt-4 rounded-lg bg-slate-100 px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-200"
          >
            Сбросить фильтры
          </button>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
          {filteredApartments.map((apt) => {
            const st = STATUS_CONFIG[apt.status] || STATUS_CONFIG.not_started;
            const hasPhotos = apt.photoCount > 0;

            return (
              <button
                key={`${apt.buildingId}-${apt.apartmentNumber}`}
                type="button"
                onClick={() => onOpenApartment(apt.apartmentNumber)}
                className={`group flex flex-col overflow-hidden rounded-xl border text-left transition hover:-translate-y-0.5 hover:shadow-md ${
                  hasPhotos
                    ? 'border-blue-200 bg-white'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                {/* Thumbnail or Folder Icon Header */}
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100">
                  {apt.coverPhotoUrl ? (
                    <img
                      src={apt.coverPhotoUrl}
                      alt={`Квартира ${apt.apartmentNumber}`}
                      loading="lazy"
                      className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                    />
                  ) : (
                    <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-slate-300">
                      <Folder className="h-10 w-10 stroke-[1.5] text-amber-400/80" />
                      <span className="text-[11px] font-medium text-slate-400">Пустая папка</span>
                    </div>
                  )}

                  <div className="absolute top-2 left-2 rounded-md bg-slate-900/75 px-2 py-0.5 text-xs font-bold text-white backdrop-blur-xs">
                    Кв. {apt.apartmentNumber}
                  </div>

                  {hasPhotos && (
                    <div className="absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-md bg-white/90 px-1.5 py-0.5 text-[11px] font-semibold text-slate-800 shadow-xs">
                      <ImageIcon className="h-3 w-3 text-blue-600" />
                      {apt.photoCount}
                    </div>
                  )}
                </div>

                {/* Folder Card Footer */}
                <div className="flex flex-1 flex-col justify-between p-2.5">
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${st.bg}`}
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${st.dot}`} />
                      {st.label}
                    </span>
                  </div>

                  <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
                    <span>{hasPhotos ? pluralizePhotos(apt.photoCount) : 'Нет фото'}</span>
                    {hasPhotos && (
                      <span
                        className="inline-flex items-center gap-0.5 text-slate-500"
                        title="Подписано фото"
                      >
                        <MessageSquareText className="h-3 w-3" />
                        {apt.captionedCount}/{apt.photoCount}
                      </span>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Папка / Квартира</th>
                  <th className="px-4 py-3">Статус</th>
                  <th className="px-4 py-3">Фотографий</th>
                  <th className="px-4 py-3">Подписи</th>
                  <th className="px-4 py-3">Примечание</th>
                  <th className="px-4 py-3 text-right">Действие</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredApartments.map((apt) => {
                  const st = STATUS_CONFIG[apt.status] || STATUS_CONFIG.not_started;
                  return (
                    <tr
                      key={`${apt.buildingId}-${apt.apartmentNumber}`}
                      onClick={() => onOpenApartment(apt.apartmentNumber)}
                      className="cursor-pointer transition hover:bg-blue-50/40"
                    >
                      <td className="px-4 py-3 font-semibold text-slate-900">
                        <div className="flex items-center gap-2.5">
                          {apt.photoCount > 0 ? (
                            <FolderCheck className="h-4 w-4 text-blue-600" />
                          ) : (
                            <Folder className="h-4 w-4 text-amber-500" />
                          )}
                          <span>Квартира №{apt.apartmentNumber}</span>
                          <span className="text-xs font-normal text-slate-400">
                            ({apt.folderName})
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${st.bg}`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${st.dot}`} />
                          {st.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-700">{apt.photoCount}</td>
                      <td className="px-4 py-3 text-slate-600">
                        {apt.photoCount > 0 ? `${apt.captionedCount} из ${apt.photoCount}` : '—'}
                      </td>
                      <td className="max-w-xs truncate px-4 py-3 text-slate-500">
                        {apt.note || '—'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <span className="text-xs font-medium text-blue-600 hover:underline">
                          Открыть папку →
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
