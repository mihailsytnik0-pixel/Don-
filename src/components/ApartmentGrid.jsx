import React, { useMemo, useState } from 'react';
import {
  Search,
  Folder,
  FolderCheck,
  Download,
  Printer,
  LayoutGrid,
  List,
  Grid3X3,
  ArrowRight,
  Image as ImageIcon,
  Star,
  CheckSquare,
  Square,
  FileSpreadsheet,
  FileText,
  Paintbrush,
  Eraser,
  Check,
} from 'lucide-react';
import {
  batchUpdateApartments,
  downloadBuildingZip,
  fetchBuildingReportData,
  updateApartment,
} from '../api.js';
import {
  APARTMENT_DEFECTS,
  COLOR_HIGHLIGHTS,
  COLOR_HIGHLIGHT_LIST,
  SPECIAL_FLAGS,
  STATUS_CONFIG,
  addActivityLog,
  getApartmentFloor,
  getBuildingFloors,
  pluralizeApartments,
  pluralizePhotos,
} from '../utils.js';

const FILTER_OPTIONS = [
  { id: 'all', label: 'Все' },
  { id: 'favorite', label: '★ Избранное' },
  { id: 'with_photos', label: 'С фото' },
  { id: 'empty', label: 'Без фото' },
  { id: 'in_progress', label: 'В работе' },
  { id: 'issues', label: 'Есть замечания' },
  { id: 'done', label: 'Готово' },
  { id: 'sealed', label: 'Опечатано' },
  { id: 'key_held', label: 'Ключ на руках' },
];

export default function ApartmentGrid({
  building,
  apartments,
  stats,
  loading,
  settings,
  permissions,
  initialFlagFilter = '',
  onOpenApartment,
  onOpenBuildingPrintReport,
  onRefresh,
}) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState(initialFlagFilter || 'all');
  const [floorFilter, setFloorFilter] = useState('all');
  const [viewMode, setViewMode] = useState('grid'); // grid | list | chess
  const [includeEmptyInZip, setIncludeEmptyInZip] = useState(false);
  const [busyExport, setBusyExport] = useState(false);

  const [selectMode, setSelectMode] = useState(false);
  const [selectedApts, setSelectedApts] = useState(new Set());
  const [bulkStatus, setBulkStatus] = useState('');
  const [bulkFlag, setBulkFlag] = useState('');
  const [bulkDefect, setBulkDefect] = useState('');
  const [bulkColor, setBulkColor] = useState('');
  const [brushColor, setBrushColor] = useState(''); // '' | 'red' | 'orange' | 'green' | 'clear'

  const canEditMeta = permissions ? permissions.canEditMeta : !settings?.readOnlyMode;

  const buildingFloors = useMemo(() => getBuildingFloors(building), [building]);

  const filteredApartments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return apartments.filter((apt) => {
      if (floorFilter !== 'all') {
        if (getApartmentFloor(building, apt.apartmentNumber) !== Number(floorFilter)) {
          return false;
        }
      }
      if (filter === 'favorite' && !apt.favorite) return false;
      if (filter === 'with_photos' && apt.photoCount === 0) return false;
      if (filter === 'empty' && apt.photoCount > 0) return false;
      if (filter === 'sealed' && !apt.sealed) return false;
      if (filter === 'key_held' && !apt.keyInfo?.holder) return false;
      if (filter === 'color:any' && !apt.colorTag) return false;
      if (filter.startsWith('color:') && filter !== 'color:any') {
        if ((apt.colorTag || '') !== filter.slice(6)) return false;
      }
      if (filter.startsWith('defect:')) {
        if (!(apt.defects || []).includes(filter.slice(7))) return false;
      }
      if (
        (filter === 'in_progress' || filter === 'issues' || filter === 'done') &&
        apt.status !== filter
      ) {
        return false;
      }
      if (SPECIAL_FLAGS.some((f) => f.id === filter)) {
        if (!(apt.flags || []).includes(filter)) return false;
      }

      if (!q) return true;
      const numStr = String(apt.apartmentNumber);
      return (
        numStr.includes(q) ||
        `кв ${numStr}`.includes(q) ||
        `кв.${numStr}`.includes(q) ||
        (apt.note && apt.note.toLowerCase().includes(q)) ||
        (apt.keyInfo?.holder && apt.keyInfo.holder.toLowerCase().includes(q)) ||
        (apt.storageInfo?.owner && apt.storageInfo.owner.toLowerCase().includes(q))
      );
    });
  }, [apartments, building, filter, floorFilter, search]);

  const chessFloors = useMemo(() => {
    const map = new Map();
    for (const apt of filteredApartments) {
      const fl = getApartmentFloor(building, apt.apartmentNumber);
      if (!map.has(fl)) map.set(fl, []);
      map.get(fl).push(apt);
    }
    return Array.from(map.entries())
      .sort((a, b) => b[0] - a[0])
      .map(([floorNum, items]) => ({ floorNum, items }));
  }, [filteredApartments, building]);

  const handleQuickJump = (e) => {
    e.preventDefault();
    const num = Number(search.replace(/\D/g, ''));
    if (!num) return;
    const found = apartments.find((a) => a.apartmentNumber === num);
    if (found) onOpenApartment(found.apartmentNumber);
  };

  const getActiveExportOpts = () => {
    if (selectedApts.size > 0) {
      return { apartments: Array.from(selectedApts), onlyWithPhotos: false };
    }
    if (filter.startsWith('color:')) {
      return {
        apartments: filteredApartments.map((a) => a.apartmentNumber),
        onlyWithPhotos: false,
      };
    }
    if (filter.startsWith('defect:')) {
      return {
        apartments: filteredApartments.map((a) => a.apartmentNumber),
        onlyWithPhotos: false,
      };
    }
    if (SPECIAL_FLAGS.some((f) => f.id === filter)) {
      return { flag: filter, onlyWithPhotos: false };
    }
    if (filter === 'in_progress' || filter === 'issues' || filter === 'done') {
      return { status: filter, onlyWithPhotos: false };
    }
    return { onlyWithPhotos: !includeEmptyInZip };
  };

  const handleDownloadBuildingZip = async () => {
    setBusyExport(true);
    try {
      await downloadBuildingZip(building.id, getActiveExportOpts());
    } catch (err) {
      alert(err.message);
    } finally {
      setBusyExport(false);
    }
  };

  const handleExportBuildingExcel = async () => {
    setBusyExport(true);
    try {
      const [{ exportToExcelXlsx }, data] = await Promise.all([
        import('../exporters.js'),
        fetchBuildingReportData(building.id, getActiveExportOpts()),
      ]);
      await exportToExcelXlsx({
        filename: `Корпус_${building.id}_отчёт.xlsx`,
        sheetName: building.name,
        apartments: data.apartments,
      });
    } catch (err) {
      alert(err.message);
    } finally {
      setBusyExport(false);
    }
  };

  const handleExportBuildingWord = async () => {
    setBusyExport(true);
    try {
      const [{ exportToWordDocx }, data] = await Promise.all([
        import('../exporters.js'),
        fetchBuildingReportData(building.id, getActiveExportOpts()),
      ]);
      await exportToWordDocx({
        filename: `Корпус_${building.id}_акт.docx`,
        title: `Фотоотчёт — ${building.name}`,
        projectTitle: settings?.projectTitle,
        apartments: data.apartments,
      });
    } catch (err) {
      alert(err.message);
    } finally {
      setBusyExport(false);
    }
  };

  const toggleSelectApt = (aptNum) => {
    setSelectedApts((prev) => {
      const next = new Set(prev);
      if (next.has(aptNum)) next.delete(aptNum);
      else next.add(aptNum);
      return next;
    });
  };

  const handleBatchApply = async (mode = 'apply') => {
    if (selectedApts.size === 0) return;
    const patch = {};
    if (bulkStatus) patch.status = bulkStatus;
    if (bulkFlag && mode === 'apply') patch.addFlag = bulkFlag;
    if (bulkFlag && mode === 'remove') patch.removeFlag = bulkFlag;
    if (bulkDefect && mode === 'apply') patch.addDefect = bulkDefect;
    if (bulkDefect && mode === 'remove') patch.removeDefect = bulkDefect;
    if (bulkColor) patch.colorTag = bulkColor;
    if (
      !patch.status &&
      !patch.addFlag &&
      !patch.removeFlag &&
      !patch.addDefect &&
      !patch.removeDefect &&
      !patch.colorTag
    ) {
      return;
    }
    try {
      await batchUpdateApartments(building.id, Array.from(selectedApts), patch);
      addActivityLog('Массовое обновление', `${building.name}: ${selectedApts.size} кв.`);
      setSelectedApts(new Set());
      setSelectMode(false);
      await onRefresh();
    } catch (err) {
      alert(err.message);
    }
  };

  const handleQuickColor = async (e, apt, colorId) => {
    e.stopPropagation();
    if (!canEditMeta) return;
    const nextColor = apt.colorTag === colorId ? '' : colorId;
    try {
      await updateApartment(building.id, apt.apartmentNumber, { colorTag: nextColor });
      addActivityLog(
        nextColor
          ? `Цвет: ${COLOR_HIGHLIGHTS[nextColor]?.label}`
          : 'Снято выделение цветом',
        `${building.name}, Кв. №${apt.apartmentNumber}`
      );
      await onRefresh();
    } catch (err) {
      alert(err.message);
    }
  };

  const handleAptClick = async (apt) => {
    if (brushColor && canEditMeta) {
      const targetColor =
        brushColor === 'clear' || apt.colorTag === brushColor ? '' : brushColor;
      try {
        await updateApartment(building.id, apt.apartmentNumber, { colorTag: targetColor });
        addActivityLog(
          targetColor
            ? `Кисть цвета: ${COLOR_HIGHLIGHTS[targetColor]?.label}`
            : 'Снято выделение цветом',
          `${building.name}, Кв. №${apt.apartmentNumber}`
        );
        await onRefresh();
      } catch (err) {
        alert(err.message);
      }
      return;
    }
    if (selectMode) {
      toggleSelectApt(apt.apartmentNumber);
      return;
    }
    onOpenApartment(apt.apartmentNumber);
  };

  if (!building) return null;

  const fc = stats?.flagCounts || {};
  const dc = stats?.defectCounts || {};
  const cc = stats?.colorCounts || {
    red: apartments.filter((a) => a.colorTag === 'red').length,
    orange: apartments.filter((a) => a.colorTag === 'orange').length,
    green: apartments.filter((a) => a.colorTag === 'green').length,
  };

  return (
    <div className="space-y-4">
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
            {(cc.red > 0 || cc.orange > 0 || cc.green > 0) && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
                <span className="text-slate-400">Цвета:</span>
                {COLOR_HIGHLIGHT_LIST.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setFilter(filter === `color:${c.id}` ? 'all' : `color:${c.id}`)}
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold transition ${
                      filter === `color:${c.id}` ? c.activeBtn : c.filterBtn
                    }`}
                  >
                    <span className={`h-2 w-2 rounded-full ${filter === `color:${c.id}` ? 'bg-white' : c.dot}`} />
                    {c.label}: {cc[c.id] || 0}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-600">
              <input
                type="checkbox"
                checked={includeEmptyInZip}
                onChange={(e) => setIncludeEmptyInZip(e.target.checked)}
                className="rounded border-slate-300 text-blue-600"
              />
              включая пустые
            </label>

            <button
              type="button"
              disabled={busyExport}
              onClick={handleDownloadBuildingZip}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white shadow-xs hover:bg-blue-700 disabled:opacity-50 sm:text-sm"
            >
              <Download className="h-4 w-4" />
              {selectedApts.size > 0 ? `ZIP (${selectedApts.size})` : 'ZIP'}
            </button>

            <button
              type="button"
              disabled={busyExport}
              onClick={handleExportBuildingExcel}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-50 sm:text-sm"
            >
              <FileSpreadsheet className="h-4 w-4" />
              Excel
            </button>

            <button
              type="button"
              disabled={busyExport}
              onClick={handleExportBuildingWord}
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50 sm:text-sm"
            >
              <FileText className="h-4 w-4" />
              Word
            </button>

            <button
              type="button"
              onClick={() => onOpenBuildingPrintReport(getActiveExportOpts())}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 sm:text-sm"
            >
              <Printer className="h-4 w-4 text-slate-500" />
              PDF
            </button>
          </div>
        </div>

        {/* Search + View Switcher */}
        <div className="mt-4 flex flex-col gap-3 border-t border-slate-100 pt-4 md:flex-row md:items-center md:justify-between">
          <form onSubmit={handleQuickJump} className="relative flex w-full max-w-sm items-center">
            <Search className="pointer-events-none absolute left-3 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Номер кв. (${building.from}–${building.to}) или примечание...`}
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-20 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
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

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={floorFilter}
              onChange={(e) => setFloorFilter(e.target.value)}
              title="Фильтр по этажу"
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none"
            >
              <option value="all">Все этажи (3–19)</option>
              {buildingFloors.map((fl) => (
                <option key={fl.floorNum} value={String(fl.floorNum)}>
                  {fl.floorNum} эт. · {fl.count} кв. ({fl.from}–{fl.to})
                </option>
              ))}
            </select>

            {(permissions ? permissions.canEditMeta : !settings?.readOnlyMode) && (
              <button
                type="button"
                onClick={() => {
                  setSelectMode((v) => !v);
                  setSelectedApts(new Set());
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                  selectMode
                    ? 'border-blue-600 bg-blue-50 text-blue-700'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <CheckSquare className="h-3.5 w-3.5" />
                {selectMode ? 'Отмена выбора' : 'Выбрать квартиры'}
              </button>
            )}

            <div className="flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className={`rounded-md p-1.5 transition ${
                  viewMode === 'grid'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
                title="Папки (сетка)"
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
                title="Таблица"
              >
                <List className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('chess')}
                className={`rounded-md p-1.5 transition ${
                  viewMode === 'chess'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
                title="Шахматка по этажам"
              >
                <Grid3X3 className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Status & Special Flag Filters */}
        <div className="mt-3 flex flex-col gap-2">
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

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              Особые отметки:
            </span>
            {SPECIAL_FLAGS.map((sf) => (
              <button
                key={sf.id}
                type="button"
                onClick={() => setFilter(filter === sf.id ? 'all' : sf.id)}
                className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                  filter === sf.id ? sf.activeBtn : sf.badgeClass
                }`}
              >
                {sf.label} ({fc[sf.id] || 0})
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              Дефект:
            </span>
            {APARTMENT_DEFECTS.map((df) => {
              const fid = `defect:${df.id}`;
              const active = filter === fid;
              const cnt =
                dc[df.id] ?? apartments.filter((a) => (a.defects || []).includes(df.id)).length;
              return (
                <button
                  key={df.id}
                  type="button"
                  onClick={() => setFilter(active ? 'all' : fid)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                    active ? df.activeBtn : df.badgeClass
                  }`}
                >
                  {df.label} ({cnt})
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              Фильтр по цвету:
            </span>
            {COLOR_HIGHLIGHT_LIST.map((ch) => {
              const fid = `color:${ch.id}`;
              const active = filter === fid;
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => setFilter(active ? 'all' : fid)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                    active ? ch.activeBtn : ch.filterBtn
                  }`}
                >
                  <span
                    className={`h-2.5 w-2.5 rounded-full ${active ? 'bg-white' : ch.dot}`}
                  />
                  {ch.label} ({cc[ch.id] || 0})
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setFilter(filter === 'color:any' ? 'all' : 'color:any')}
              className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                filter === 'color:any'
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              Все выделенные ({(cc.red || 0) + (cc.orange || 0) + (cc.green || 0)})
            </button>
          </div>

          {canEditMeta && (
            <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50/90 px-3 py-2">
              <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-slate-600 mr-1">
                <Paintbrush className="h-3.5 w-3.5 text-blue-600" />
                Кисть (красить в 1 клик):
              </span>
              {COLOR_HIGHLIGHT_LIST.map((ch) => {
                const active = brushColor === ch.id;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => {
                      setBrushColor(active ? '' : ch.id);
                      if (!active) setSelectMode(false);
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
                      active
                        ? `${ch.activeBtn} ring-2 ring-offset-1 ring-slate-900/20`
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span
                      className={`h-3 w-3 rounded-full border border-white/60 ${
                        active ? 'bg-white' : ch.dot
                      }`}
                    />
                    {ch.label}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => {
                  setBrushColor(brushColor === 'clear' ? '' : 'clear');
                  if (brushColor !== 'clear') setSelectMode(false);
                }}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                  brushColor === 'clear'
                    ? 'border-slate-800 bg-slate-800 text-white'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Eraser className="h-3.5 w-3.5" />
                Стереть цвет
              </button>
              {brushColor && (
                <button
                  type="button"
                  onClick={() => setBrushColor('')}
                  className="ml-auto rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  Готово (выкл. кисть)
                </button>
              )}
            </div>
          )}

          {brushColor && (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-medium text-indigo-900">
              Режим кисти активен ({brushColor === 'clear' ? 'Снятие цвета' : COLOR_HIGHLIGHTS[brushColor]?.label}): нажимайте на любые квартиры в сетке, шахматке или таблице — цвет применится мгновенно, папка не откроется.
            </div>
          )}
        </div>

        {/* Mass Selection Toolbar */}
        {selectMode && (
          <div className="mt-3 flex flex-col gap-2 rounded-xl border border-blue-200 bg-blue-50 p-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3 text-xs font-semibold text-blue-900">
              <span>Выбрано: {selectedApts.size}</span>
              <button
                type="button"
                onClick={() =>
                  setSelectedApts(new Set(filteredApartments.map((a) => a.apartmentNumber)))
                }
                className="underline"
              >
                Выделить отфильтрованные ({filteredApartments.length})
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={bulkStatus}
                onChange={(e) => setBulkStatus(e.target.value)}
                className="rounded-lg border border-blue-200 bg-white px-2 py-1 text-xs"
              >
                <option value="">Статус (не менять)</option>
                <option value="not_started">Не начато</option>
                <option value="in_progress">В работе</option>
                <option value="issues">Есть замечания</option>
                <option value="done">Готово</option>
              </select>
              <select
                value={bulkColor}
                onChange={(e) => setBulkColor(e.target.value)}
                className="rounded-lg border border-blue-200 bg-white px-2 py-1 text-xs"
              >
                <option value="">Цвет (не менять)</option>
                <option value="red">🔴 Красный</option>
                <option value="orange">🟠 Оранжевый</option>
                <option value="green">🟢 Зелёный</option>
                <option value="clear">⚪ Снять цвет</option>
              </select>
              <select
                value={bulkFlag}
                onChange={(e) => setBulkFlag(e.target.value)}
                className="rounded-lg border border-blue-200 bg-white px-2 py-1 text-xs"
              >
                <option value="">Отметка (не менять)</option>
                {SPECIAL_FLAGS.map((sf) => (
                  <option key={sf.id} value={sf.id}>
                    {sf.label}
                  </option>
                ))}
              </select>
              <select
                value={bulkDefect}
                onChange={(e) => setBulkDefect(e.target.value)}
                className="rounded-lg border border-blue-200 bg-white px-2 py-1 text-xs"
              >
                <option value="">Дефект (не менять)</option>
                {APARTMENT_DEFECTS.map((df) => (
                  <option key={df.id} value={df.id}>
                    {df.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => handleBatchApply('apply')}
                className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
              >
                Применить
              </button>
              {(bulkFlag || bulkDefect) && (
                <button
                  type="button"
                  onClick={() => handleBatchApply('remove')}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700"
                >
                  Снять отметку/дефект
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Content */}
      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
          Загрузка папок квартир...
        </div>
      ) : filteredApartments.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center">
          <p className="text-base font-medium text-slate-700">Квартиры по фильтру не найдены</p>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setFilter('all');
              setFloorFilter('all');
            }}
            className="mt-3 rounded-lg bg-slate-100 px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-200"
          >
            Сбросить фильтры
          </button>
        </div>
      ) : viewMode === 'chess' ? (
        <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span>Шахматка по этажам (3–18 эт. по 13 кв., 19 эт. — 9 кв.)</span>
            <span>Нажмите на ячейку, чтобы открыть папку квартиры</span>
          </div>
          <div className="space-y-2 overflow-x-auto">
            {chessFloors.map((fl) => (
              <div key={fl.floorNum} className="flex items-center gap-2">
                <div className="w-20 shrink-0 text-right text-xs font-semibold text-slate-500">
                  <div>{fl.floorNum} эт.</div>
                  <div className="text-[10px] font-normal text-slate-400">{fl.items.length} кв.</div>
                </div>
                <div className="flex flex-1 flex-wrap gap-1.5">
                  {fl.items.map((apt) => {
                    const st = STATUS_CONFIG[apt.status] || STATUS_CONFIG.not_started;
                    const ch = COLOR_HIGHLIGHTS[apt.colorTag] || null;
                    const isSel = selectedApts.has(apt.apartmentNumber);
                    return (
                      <button
                        key={apt.apartmentNumber}
                        type="button"
                        onClick={() => handleAptClick(apt)}
                        className={`relative flex min-w-[76px] flex-col rounded-lg border px-2 py-1.5 text-left transition ${
                          brushColor ? 'cursor-crosshair hover:scale-[1.03]' : ''
                        } ${isSel ? 'ring-2 ring-blue-600' : ''} ${
                          ch ? ch.chessClass : st.cellBg
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1 text-xs font-bold">
                          <span className="inline-flex items-center gap-1">
                            {ch && <span className={`h-2.5 w-2.5 rounded-full ${ch.dot}`} />}
                            Кв.{apt.apartmentNumber}
                          </span>
                          {apt.photoCount > 0 && (
                            <span className="text-[10px] font-semibold opacity-75">
                              {apt.photoCount}ф
                            </span>
                          )}
                        </div>
                        {(apt.flags || []).length > 0 && (
                          <div className="mt-1 flex flex-wrap gap-0.5">
                            {apt.flags.map((fid) => {
                              const sf = SPECIAL_FLAGS.find((x) => x.id === fid);
                              return (
                                <span
                                  key={fid}
                                  className="rounded bg-white/80 px-1 text-[9px] font-semibold text-slate-800"
                                >
                                  {sf?.short || fid}
                                </span>
                              );
                            })}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
          {filteredApartments.map((apt) => {
            const st = STATUS_CONFIG[apt.status] || STATUS_CONFIG.not_started;
            const ch = COLOR_HIGHLIGHTS[apt.colorTag] || null;
            const hasPhotos = apt.photoCount > 0;
            const isSel = selectedApts.has(apt.apartmentNumber);

            return (
              <div
                key={`${apt.buildingId}-${apt.apartmentNumber}`}
                role="button"
                tabIndex={0}
                onClick={() => handleAptClick(apt)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleAptClick(apt);
                  }
                }}
                className={`group flex flex-col overflow-hidden rounded-xl border text-left transition hover:-translate-y-0.5 hover:shadow-md ${
                  brushColor ? 'cursor-crosshair' : 'cursor-pointer'
                } ${
                  isSel
                    ? 'border-blue-600 ring-2 ring-blue-600/30 bg-white'
                    : ch
                      ? ch.cardClass
                      : hasPhotos
                        ? 'border-blue-200 bg-white'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                {ch && <div className={`h-1.5 w-full ${ch.dot}`} />}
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

                  <div className="absolute top-2 left-2 flex items-center gap-1">
                    {selectMode && (
                      <span className="rounded bg-white/95 p-0.5 text-blue-600">
                        {isSel ? <CheckSquare className="h-3.5 w-3.5" /> : <Square className="h-3.5 w-3.5" />}
                      </span>
                    )}
                    <span className="rounded-md bg-slate-900/80 px-2 py-0.5 text-xs font-bold text-white backdrop-blur-xs">
                      Кв. {apt.apartmentNumber}
                    </span>
                    {ch && (
                      <span
                        className={`rounded-md border border-white/80 px-1.5 py-0.5 text-[10px] font-bold text-white shadow ${ch.dot}`}
                      >
                        {ch.label}
                      </span>
                    )}
                  </div>

                  {apt.favorite && (
                    <Star className="absolute top-2 right-2 h-4 w-4 fill-amber-400 text-amber-400 drop-shadow" />
                  )}

                  {hasPhotos && (
                    <div className="absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-md bg-white/90 px-1.5 py-0.5 text-[11px] font-semibold text-slate-800 shadow-xs">
                      <ImageIcon className="h-3 w-3 text-blue-600" />
                      {apt.photoCount}
                    </div>
                  )}
                </div>

                <div className="flex flex-1 flex-col justify-between p-2.5">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${st.bg}`}
                      >
                        <span className={`h-1.5 w-1.5 rounded-full ${st.dot}`} />
                        {st.label}
                      </span>

                      {canEditMeta && (
                        <div className="flex items-center gap-1" title="Быстро выделить цветом">
                          {COLOR_HIGHLIGHT_LIST.map((c) => {
                            const active = apt.colorTag === c.id;
                            return (
                              <button
                                key={c.id}
                                type="button"
                                onClick={(e) => handleQuickColor(e, apt, c.id)}
                                title={active ? `Снять: ${c.label}` : c.label}
                                className={`flex h-5 w-5 items-center justify-center rounded-full border transition ${c.dot} ${
                                  active
                                    ? 'scale-110 border-slate-900 text-white ring-2 ring-slate-900/25'
                                    : 'border-white/90 text-transparent opacity-50 hover:scale-105 hover:opacity-100'
                                }`}
                              >
                                {active && <Check className="h-3 w-3 stroke-[3]" />}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {(apt.flags || []).length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {apt.flags.map((fid) => {
                          const sf = SPECIAL_FLAGS.find((x) => x.id === fid);
                          return (
                            <span
                              key={fid}
                              className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${sf?.badgeClass || ''}`}
                            >
                              {sf?.label || fid}
                            </span>
                          );
                        })}
                      </div>
                    )}
                    {(apt.defects || []).length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {apt.defects.map((did) => {
                          const df = APARTMENT_DEFECTS.find((x) => x.id === did);
                          return (
                            <span
                              key={did}
                              className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${df?.badgeClass || ''}`}
                            >
                              {df?.short || df?.label || did}
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
                    <span>
                      {getApartmentFloor(building, apt.apartmentNumber)} эт. ·{' '}
                      {hasPhotos ? pluralizePhotos(apt.photoCount) : 'Нет фото'}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  {selectMode && <th className="px-3 py-3">✓</th>}
                  <th className="px-4 py-3">Квартира</th>
                  <th className="px-4 py-3">Цвет</th>
                  <th className="px-4 py-3">Статус</th>
                  <th className="px-4 py-3">Особые отметки</th>
                  <th className="px-4 py-3">Дефект</th>
                  <th className="px-4 py-3">Фото</th>
                  <th className="px-4 py-3">Примечание</th>
                  <th className="px-4 py-3 text-right">Действие</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredApartments.map((apt) => {
                  const st = STATUS_CONFIG[apt.status] || STATUS_CONFIG.not_started;
                  const ch = COLOR_HIGHLIGHTS[apt.colorTag] || null;
                  const isSel = selectedApts.has(apt.apartmentNumber);
                  return (
                    <tr
                      key={`${apt.buildingId}-${apt.apartmentNumber}`}
                      onClick={() => handleAptClick(apt)}
                      className={`transition ${brushColor ? 'cursor-crosshair' : 'cursor-pointer'} ${
                        ch ? ch.rowClass : 'hover:bg-blue-50/40'
                      }`}
                    >
                      {selectMode && (
                        <td className="px-3 py-3 text-blue-600">
                          {isSel ? <CheckSquare className="h-4 w-4" /> : <Square className="h-4 w-4" />}
                        </td>
                      )}
                      <td className="px-4 py-3 font-semibold text-slate-900">
                        <div className="flex items-center gap-2">
                          {apt.photoCount > 0 ? (
                            <FolderCheck className="h-4 w-4 text-blue-600" />
                          ) : (
                            <Folder className="h-4 w-4 text-amber-500" />
                          )}
                          <span>Кв. №{apt.apartmentNumber}</span>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                            {getApartmentFloor(building, apt.apartmentNumber)} эт.
                          </span>
                          {apt.favorite && <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        {canEditMeta ? (
                          <div className="flex items-center gap-1.5">
                            {COLOR_HIGHLIGHT_LIST.map((c) => {
                              const active = apt.colorTag === c.id;
                              return (
                                <button
                                  key={c.id}
                                  type="button"
                                  onClick={(e) => handleQuickColor(e, apt, c.id)}
                                  title={active ? `Снять: ${c.label}` : c.label}
                                  className={`flex h-5 w-5 items-center justify-center rounded-full border transition ${c.dot} ${
                                    active
                                      ? 'scale-110 border-slate-900 text-white ring-2 ring-slate-900/25'
                                      : 'border-slate-200 text-transparent opacity-40 hover:opacity-100'
                                  }`}
                                >
                                  {active && <Check className="h-3 w-3 stroke-[3]" />}
                                </button>
                              );
                            })}
                          </div>
                        ) : ch ? (
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium ${ch.badgeClass}`}
                          >
                            <span className={`h-2 w-2 rounded-full ${ch.dot}`} />
                            {ch.label}
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${st.bg}`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${st.dot}`} />
                          {st.label}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          {(apt.flags || []).map((fid) => {
                            const sf = SPECIAL_FLAGS.find((x) => x.id === fid);
                            return (
                              <span
                                key={fid}
                                className={`rounded border px-1.5 py-0.5 text-[11px] font-medium ${sf?.badgeClass || ''}`}
                              >
                                {sf?.label || fid}
                              </span>
                            );
                          })}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          {(apt.defects || []).map((did) => {
                            const df = APARTMENT_DEFECTS.find((x) => x.id === did);
                            return (
                              <span
                                key={did}
                                className={`rounded border px-1.5 py-0.5 text-[11px] font-medium ${df?.badgeClass || ''}`}
                              >
                                {df?.label || did}
                              </span>
                            );
                          })}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-700">{apt.photoCount}</td>
                      <td className="max-w-xs truncate px-4 py-3 text-slate-500">
                        {apt.note || '—'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <span className="text-xs font-medium text-blue-600 hover:underline">
                          Открыть →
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
