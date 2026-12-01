import React, { useState } from 'react';
import { Building2, Download, FolderOpen, Image as ImageIcon } from 'lucide-react';
import { downloadAllZip } from '../api.js';
import { pluralizePhotos } from '../utils.js';

export default function BuildingOverview({
  buildings,
  activeBuildingId,
  storageMode,
  onSelectBuilding,
}) {
  const [downloadingAll, setDownloadingAll] = useState(false);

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
  const totalPhotosAll = buildings.reduce((acc, b) => acc + (b.stats?.totalPhotos || 0), 0);
  const totalWithPhotosAll = buildings.reduce(
    (acc, b) => acc + (b.stats?.apartmentsWithPhotos || 0),
    0
  );
  const totalApartmentsAll = buildings.reduce(
    (acc, b) => acc + (b.stats?.totalApartments || 0),
    0
  );

  return (
    <header className="no-print border-b border-slate-200 bg-white">
      <div className="mx-auto max-w-7xl px-4 py-4 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm">
              <Building2 className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900 sm:text-xl">
                Фотоотчётность по квартирам
              </h1>
              <p className="text-xs text-slate-500 sm:text-sm">
                Всего: {totalApartmentsAll} папок · С фото: {totalWithPhotosAll} ·{' '}
                {pluralizePhotos(totalPhotosAll)}
                {storageMode === 'local' && (
                  <span className="ml-2 inline-block rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] font-medium text-emerald-700">
                    Сохранение в браузере
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={downloadingAll}
              onClick={handleDownloadAll}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-xs transition hover:bg-slate-50 disabled:opacity-50"
              title="Скачать ZIP-архив всех корпусов (папки, в которых есть фото)"
            >
              <Download className="h-4 w-4 text-blue-600" />
              {downloadingAll ? 'Подготовка ZIP...' : 'Выгрузить все корпуса (ZIP)'}
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {buildings.map((b) => {
            const isActive = b.id === activeBuildingId;
            const total = b.stats?.totalApartments || b.to - b.from + 1;
            const filled = b.stats?.apartmentsWithPhotos || 0;
            const photos = b.stats?.totalPhotos || 0;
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
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                      isActive ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    кв. {b.from}–{b.to}
                  </span>
                </div>

                <div className="mt-2.5 flex items-center justify-between text-xs text-slate-600">
                  <span>
                    Папок с фото: <strong>{filled}</strong> из {total}
                  </span>
                  <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                    <ImageIcon className="h-3.5 w-3.5 text-slate-400" />
                    {photos}
                  </span>
                </div>

                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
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
      </div>
    </header>
  );
}
