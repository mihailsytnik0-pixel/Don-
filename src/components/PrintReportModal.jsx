import React, { useState } from 'react';
import { Printer, X } from 'lucide-react';
import { SPECIAL_FLAGS, STATUS_CONFIG } from '../utils.js';

export default function PrintReportModal({
  title,
  subtitle,
  projectTitle,
  settings,
  defaultCols = 2,
  apartments,
  buildingName,
  onClose,
}) {
  const [cols, setCols] = useState(defaultCols || 2);
  const [showToc, setShowToc] = useState(apartments.length > 1);
  const [showSha, setShowSha] = useState(true);

  const totalPhotos = apartments.reduce((acc, a) => acc + (a.photos?.length || 0), 0);
  const demoMode = Boolean(settings?.customerDemoMode);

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
              Нажмите «Печать / Сохранить PDF», чтобы распечатать или выгрузить в PDF с оглавлением.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {apartments.length > 1 && (
              <label className="inline-flex cursor-pointer items-center gap-1 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={showToc}
                  onChange={(e) => setShowToc(e.target.checked)}
                />
                Оглавление
              </label>
            )}
            <label className="inline-flex cursor-pointer items-center gap-1 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={showSha}
                onChange={(e) => setShowSha(e.target.checked)}
              />
              SHA-256
            </label>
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

        {/* Official Header with Company Logo & Contract */}
        <div className="mb-6 flex flex-wrap items-start justify-between gap-4 border-b border-slate-300 pb-4">
          <div className="space-y-1">
            {(settings?.companyName || settings?.contractNumber) && (
              <div className="text-xs font-semibold text-slate-600">
                {[
                  settings.companyName,
                  settings.contractNumber ? `Договор: ${settings.contractNumber}` : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </div>
            )}
            {projectTitle && (
              <div className="text-xs font-semibold uppercase tracking-wider text-blue-700">
                {projectTitle}
              </div>
            )}
            <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
            <p className="text-sm text-slate-600">
              {subtitle} · Квартир в отчёте: {apartments.length} · Фотографий: {totalPhotos} · Дата:{' '}
              {new Date().toLocaleDateString('ru-RU')}
            </p>
          </div>
          {settings?.companyLogo && (
            <img
              src={settings.companyLogo}
              alt="Логотип"
              className="max-h-16 max-w-[180px] object-contain"
            />
          )}
        </div>

        {/* Interactive Table of Contents with anchor links */}
        {showToc && apartments.length > 1 && (
          <div className="mb-6 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-700">
              Оглавление отчёта (нажмите на квартиру для быстрого перехода)
            </h3>
            <div className="grid grid-cols-2 gap-1.5 text-xs sm:grid-cols-3 md:grid-cols-4">
              {apartments.map((apt) => {
                const st = STATUS_CONFIG[apt.status] || STATUS_CONFIG.not_started;
                return (
                  <a
                    key={`toc-${apt.buildingId}-${apt.apartmentNumber}`}
                    href={`#apt-${apt.buildingId}-${apt.apartmentNumber}`}
                    className="flex items-center justify-between rounded border border-slate-200 bg-white px-2.5 py-1.5 text-slate-800 hover:border-blue-400 hover:text-blue-700"
                  >
                    <span className="font-semibold">Кв. №{apt.apartmentNumber}</span>
                    <span className="text-[10px] text-slate-500">
                      {st.label} · {apt.photos?.length || 0}ф
                    </span>
                  </a>
                );
              })}
            </div>
          </div>
        )}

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
              const imagePhotos = (apt.photos || []).filter(
                (p) => (p.mediaType || 'image') === 'image'
              );
              return (
                <section
                  id={`apt-${apt.buildingId}-${apt.apartmentNumber}`}
                  key={`${apt.buildingId}-${apt.apartmentNumber}`}
                  className="space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
                    <h2 className="text-lg font-bold text-slate-900">
                      {apt.buildingName || buildingName} — Квартира №{apt.apartmentNumber}
                    </h2>
                    <span className="text-xs font-semibold text-slate-600">
                      Статус: {st.label} · Фото: {imagePhotos.length}
                      {apt.sealed ? ' · Опечатана' : ''}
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

                  {(apt.doorDefectDetails?.length > 0 ||
                    apt.windowDetails?.length > 0 ||
                    apt.storageInfo?.material ||
                    apt.keyInfo?.holder) && (
                    <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 space-y-0.5">
                      {apt.doorDefectDetails?.length > 0 && (
                        <div>
                          <strong>Дверь:</strong> {apt.doorDefectDetails.join(', ')}
                        </div>
                      )}
                      {apt.windowDetails?.length > 0 && (
                        <div>
                          <strong>Окно:</strong> {apt.windowDetails.join(', ')}
                          {apt.windowSashes ? ` (створок: ${apt.windowSashes})` : ''}
                        </div>
                      )}
                      {apt.storageInfo?.material && (
                        <div>
                          <strong>Чужой склад:</strong> {apt.storageInfo.material}
                          {apt.storageInfo.owner ? ` · ${apt.storageInfo.owner}` : ''}
                          {apt.storageInfo.deadline ? ` · до ${apt.storageInfo.deadline}` : ''}
                        </div>
                      )}
                      {apt.keyInfo?.holder && (
                        <div>
                          <strong>Ключ у:</strong> {apt.keyInfo.holder}
                          {apt.keyInfo.issuedAt ? ` (${apt.keyInfo.issuedAt})` : ''}
                        </div>
                      )}
                    </div>
                  )}

                  {apt.meters && Object.values(apt.meters).some(Boolean) && (
                    <div className="text-xs text-slate-600">
                      <strong>Счётчики:</strong>{' '}
                      {[
                        apt.meters.coldWater ? `ХВС: ${apt.meters.coldWater}` : '',
                        apt.meters.hotWater ? `ГВС: ${apt.meters.hotWater}` : '',
                        apt.meters.electricity ? `Электро: ${apt.meters.electricity}` : '',
                        apt.meters.heat ? `Тепло: ${apt.meters.heat}` : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                  )}

                  {!demoMode && apt.note && (
                    <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
                      <strong>Примечание:</strong> {apt.note}
                    </div>
                  )}

                  {imagePhotos.length > 0 ? (
                    <div className={`grid gap-3 ${gridColsClass}`}>
                      {imagePhotos.map((photo, idx) => (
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
                            {showSha && photo.sha256 && (
                              <p className="mt-1 truncate font-mono text-[9px] text-slate-400">
                                SHA-256: {photo.sha256}
                              </p>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm italic text-slate-400">Фотографии отсутствуют</p>
                  )}

                  {(apt.signatures?.inspectorSig || apt.signatures?.receiverSig) && (
                    <div className="mt-3 grid grid-cols-1 gap-4 rounded-xl border border-slate-200 p-3 sm:grid-cols-2">
                      <div>
                        <div className="text-[11px] font-semibold text-slate-500">
                          Подпись проверяющего:
                        </div>
                        {apt.signatures.inspectorSig ? (
                          <img
                            src={apt.signatures.inspectorSig}
                            alt="Подпись проверяющего"
                            className="mt-1 h-14 object-contain"
                          />
                        ) : (
                          <div className="mt-6 border-b border-slate-300" />
                        )}
                      </div>
                      <div>
                        <div className="text-[11px] font-semibold text-slate-500">
                          Подпись принимающего / подрядчика:
                        </div>
                        {apt.signatures.receiverSig ? (
                          <img
                            src={apt.signatures.receiverSig}
                            alt="Подпись принимающего"
                            className="mt-1 h-14 object-contain"
                          />
                        ) : (
                          <div className="mt-6 border-b border-slate-300" />
                        )}
                      </div>
                    </div>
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
