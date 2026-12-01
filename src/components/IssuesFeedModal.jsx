import React, { useEffect, useState } from 'react';
import { X, AlertTriangle, FileSpreadsheet, FolderOpen, KeyRound } from 'lucide-react';
import { fetchIssuesFeed } from '../api.js';
import { SPECIAL_FLAGS, STATUS_CONFIG } from '../utils.js';

export default function IssuesFeedModal({ onClose, onJumpToApartment }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [filterFlag, setFilterFlag] = useState('all');
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    fetchIssuesFeed()
      .then(setData)
      .catch((err) => alert(err.message))
      .finally(() => setLoading(false));
  }, []);

  const apartments = (data?.flaggedApartments || []).filter((a) => {
    if (filterFlag === 'all') return true;
    if (filterFlag === 'issues_only') return a.status === 'issues';
    return (a.flags || []).includes(filterFlag);
  });

  const photos = (data?.defectPhotos || []).filter((p) => {
    if (filterFlag === 'all') return true;
    const label = SPECIAL_FLAGS.find((f) => f.id === filterFlag)?.label;
    return label ? p.tag === label : p.tag === 'Замечание';
  });

  const handleExportIssuesExcel = async () => {
    if (!data) return;
    setExporting(true);
    try {
      const grouped = new Map();
      for (const a of apartments) {
        grouped.set(`${a.buildingId}:${a.apartmentNumber}`, { ...a, photos: [] });
      }
      for (const p of photos) {
        const k = `${p.buildingId}:${p.apartmentNumber}`;
        if (!grouped.has(k)) {
          grouped.set(k, {
            buildingId: p.buildingId,
            buildingName: p.buildingName,
            apartmentNumber: p.apartmentNumber,
            status: 'issues',
            flags: [],
            photos: [],
          });
        }
        grouped.get(k).photos.push(p);
      }
      const { exportToExcelXlsx } = await import('../exporters.js');
      await exportToExcelXlsx({
        filename: 'Сводка_дефектов_и_отметок.xlsx',
        sheetName: 'Замечания и отметки',
        apartments: Array.from(grouped.values()),
      });
    } catch (err) {
      alert(err.message);
    } finally {
      setExporting(false);
    }
  };

  const handleExportSecurityExcel = async () => {
    if (!data) return;
    setExporting(true);
    try {
      const { exportSecurityRegisterXlsx } = await import('../exporters.js');
      await exportSecurityRegisterXlsx(data.flaggedApartments || []);
    } catch (err) {
      alert(err.message);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/75 p-4">
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col rounded-2xl bg-white shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Сводка: дефекты, замечания и особые отметки
              </h2>
              <p className="text-xs text-slate-500">
                Дефект двери, отсутствие окна, чужой склад, нет ключа и все фото с замечаниями
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={loading || exporting}
              onClick={handleExportSecurityExcel}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
              title="Отдельная таблица по «Нет ключа» и «Чужой склад»"
            >
              <KeyRound className="h-4 w-4" />
              Ведомость СБ / ключницы
            </button>
            <button
              type="button"
              disabled={loading || exporting}
              onClick={handleExportIssuesExcel}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              <FileSpreadsheet className="h-4 w-4" />
              {exporting ? 'Формирование...' : 'Выгрузить в Excel'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5 border-b border-slate-100 px-5 py-3">
          <button
            type="button"
            onClick={() => setFilterFlag('all')}
            className={`rounded-lg px-2.5 py-1.5 text-xs font-medium ${
              filterFlag === 'all' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'
            }`}
          >
            Все ({data?.flaggedApartments?.length || 0} кв. / {data?.defectPhotos?.length || 0} фото)
          </button>
          {SPECIAL_FLAGS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilterFlag(f.id)}
              className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                filterFlag === f.id ? f.activeBtn : f.badgeClass
              }`}
            >
              {f.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setFilterFlag('issues_only')}
            className={`rounded-lg px-2.5 py-1.5 text-xs font-medium ${
              filterFlag === 'issues_only'
                ? 'bg-amber-600 text-white'
                : 'bg-amber-50 text-amber-800 border border-amber-200'
            }`}
          >
            Статус «Есть замечания»
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto p-5">
          {loading ? (
            <p className="py-10 text-center text-sm text-slate-500">Загрузка сводки...</p>
          ) : apartments.length === 0 && photos.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500">
              Замечаний и особых отметок по этому фильтру нет.
            </p>
          ) : (
            <>
              {apartments.length > 0 && (
                <div>
                  <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Квартиры с отметками и замечаниями ({apartments.length})
                  </h3>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                    {apartments.map((apt) => {
                      const st = STATUS_CONFIG[apt.status] || STATUS_CONFIG.not_started;
                      return (
                        <button
                          key={`${apt.buildingId}-${apt.apartmentNumber}`}
                          type="button"
                          onClick={() => {
                            onJumpToApartment(apt.buildingId, apt.apartmentNumber);
                            onClose();
                          }}
                          className="flex flex-col rounded-xl border border-slate-200 p-3 text-left hover:border-blue-400 hover:bg-blue-50/40"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900">
                              <FolderOpen className="h-4 w-4 text-amber-500" />
                              {apt.buildingName}, Кв. №{apt.apartmentNumber}
                            </span>
                            <span className={`rounded-full border px-2 py-0.5 text-[11px] ${st.bg}`}>
                              {st.label}
                            </span>
                          </div>
                          {apt.flags?.length > 0 && (
                            <div className="mt-2 flex flex-wrap gap-1">
                              {apt.flags.map((fid) => {
                                const f = SPECIAL_FLAGS.find((x) => x.id === fid);
                                return (
                                  <span
                                    key={fid}
                                    className={`rounded border px-2 py-0.5 text-[11px] font-medium ${f?.badgeClass || ''}`}
                                  >
                                    {f?.label || fid}
                                  </span>
                                );
                              })}
                            </div>
                          )}
                          {apt.doorDefectDetails?.length > 0 && (
                            <p className="mt-1 text-[11px] text-rose-700">
                              Дверь: {apt.doorDefectDetails.join(', ')}
                            </p>
                          )}
                          {apt.windowDetails?.length > 0 && (
                            <p className="mt-0.5 text-[11px] text-orange-700">
                              Окно: {apt.windowDetails.join(', ')}
                            </p>
                          )}
                          {apt.storageInfo?.material && (
                            <p className="mt-0.5 text-[11px] text-purple-700">
                              Склад: {apt.storageInfo.material}
                              {apt.storageInfo.owner ? ` (${apt.storageInfo.owner})` : ''}
                            </p>
                          )}
                          {apt.keyInfo?.holder && (
                            <p className="mt-0.5 text-[11px] text-slate-700">
                              Ключ у: {apt.keyInfo.holder}
                            </p>
                          )}
                          {apt.note && (
                            <p className="mt-1.5 line-clamp-2 text-xs text-slate-600">{apt.note}</p>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {photos.length > 0 && (
                <div>
                  <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Фотографии дефектов и отметок ({photos.length})
                  </h3>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
                    {photos.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          onJumpToApartment(p.buildingId, p.apartmentNumber);
                          onClose();
                        }}
                        className="flex flex-col overflow-hidden rounded-xl border border-slate-200 text-left hover:border-blue-400"
                      >
                        <div className="aspect-[4/3] bg-slate-100">
                          <img
                            src={p.url}
                            alt={p.caption || p.originalName}
                            className="h-full w-full object-cover"
                          />
                        </div>
                        <div className="p-2.5">
                          <div className="text-xs font-bold text-blue-700">
                            {p.buildingName} · Кв. №{p.apartmentNumber} · {p.tag}
                          </div>
                          <div className="mt-1 line-clamp-2 text-xs text-slate-800">
                            {p.caption || 'Без подписи'}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
