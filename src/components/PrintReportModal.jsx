import React, { useState } from 'react';
import { Printer, X } from 'lucide-react';
import { SPECIAL_FLAGS, STATUS_CONFIG } from '../utils.js';

export default function PrintReportModal({
  title,
  subtitle,
  projectTitle,
  defaultCols = 2,
  apartments,
  buildingName,
  onClose,
}) {
  const [cols, setCols] = useState(defaultCols || 2);
  const totalPhotos = apartments.reduce((acc, a) => acc + (a.photos?.length || 0), 0);

  const gridColsClass =
    cols === 4
      ? 'grid-cols-2 sm:grid-cols-4'
      : cols === 3
        ? 'grid-cols-2 sm:grid-cols-3'
        : 'grid-cols-1 sm:grid-cols-2';

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/75 p-4 sm:p-6">
      <div className="print-only-area mx-auto max-w-5xl rounded-2xl bg-white p-6 shadow-2xl sm:p-8">
        <div className="no-print mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Предпросмотр печатного отчёта</h2>
            <p className="text-xs text-slate-500">
              Нажмите «Печать / Сохранить PDF», чтобы распечатать или выгрузить в PDF.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={cols}
              onChange={(e) => setCols(Number(e.target.value))}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-700"
            >
              <option value={2}>2 фото в ряд</option>
              <option value={3}>3 фото в ряд</option>
              <option value={4}>4 фото в ряд</option>
            </select>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
            >
              <Printer className="h-4 w-4" />
              Печать / Сохранить PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <X className="h-4 w-4" />
              Закрыть
            </button>
          </div>
        </div>

        <div className="mb-6 border-b border-slate-300 pb-4">
          {projectTitle && (
            <div className="text-xs font-semibold uppercase tracking-wider text-blue-700">
              {projectTitle}
            </div>
          )}
          <h1 className="mt-1 text-2xl font-bold text-slate-900">{title}</h1>
          <p className="mt-1 text-sm text-slate-600">
            {subtitle} · Квартир в отчёте: {apartments.length} · Фотографий: {totalPhotos} · Дата:{' '}
            {new Date().toLocaleDateString('ru-RU')}
          </p>
        </div>

        {apartments.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-8 text-center text-sm text-slate-500">
            Нет квартир с фотографиями для формирования отчёта.
          </div>
        ) : (
          <div className="space-y-8">
            {apartments.map((apt) => {
              const st = STATUS_CONFIG[apt.status] || STATUS_CONFIG.not_started;
              const flags = (apt.flags || []).map(
                (fid) => SPECIAL_FLAGS.find((f) => f.id === fid)?.label || fid
              );
              return (
                <section key={`${apt.buildingId}-${apt.apartmentNumber}`} className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
                    <h2 className="text-lg font-bold text-slate-900">
                      {apt.buildingName || buildingName} — Квартира №{apt.apartmentNumber}
                    </h2>
                    <span className="text-xs font-semibold text-slate-600">
                      Статус: {st.label} · Фото: {apt.photos?.length || 0}
                      {apt.inspector ? ` · Проверяющий: ${apt.inspector}` : ''}
                      {apt.inspectedAt ? ` · ${apt.inspectedAt}` : ''}
                    </span>
                  </div>

                  {flags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {flags.map((label) => (
                        <span
                          key={label}
                          className="rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700"
                        >
                          {label}
                        </span>
                      ))}
                    </div>
                  )}

                  {apt.note && (
                    <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
                      <strong>Примечание:</strong> {apt.note}
                    </div>
                  )}

                  {apt.photos && apt.photos.length > 0 ? (
                    <div className={`grid gap-3 ${gridColsClass}`}>
                      {apt.photos.map((photo, idx) => (
                        <div
                          key={photo.id}
                          className="break-inside-avoid overflow-hidden rounded-xl border border-slate-200 bg-white"
                        >
                          <div className="aspect-[4/3] bg-slate-100">
                            <img
                              src={photo.url}
                              alt={photo.caption || photo.originalName}
                              className="h-full w-full object-cover"
                            />
                          </div>
                          <div className="p-2.5">
                            <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wide text-blue-700">
                              <span>
                                #{idx + 1} · {photo.room || 'Общее'} · {photo.tag || 'Общий вид'}
                              </span>
                              <span className="font-normal text-slate-400">
                                {new Date(photo.createdAt).toLocaleDateString('ru-RU')}
                              </span>
                            </div>
                            <p className="mt-1 text-xs font-medium text-slate-900">
                              {photo.caption ? (
                                photo.caption
                              ) : (
                                <span className="italic text-slate-400">Без подписи</span>
                              )}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm italic text-slate-400">Фотографии отсутствуют</p>
                  )}
                </section>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
