import React, { useRef, useState } from 'react';
import { Search, X, FolderOpen, Calendar, QrCode, ArrowRight } from 'lucide-react';
import { searchAll } from '../api.js';
import { SPECIAL_FLAGS, STATUS_CONFIG } from '../utils.js';

function resolveBuildingByApt(aptNum) {
  if (aptNum >= 1 && aptNum <= 224) return 1;
  if (aptNum >= 225 && aptNum <= 397) return 2;
  if (aptNum >= 398 && aptNum <= 614) return 3;
  return null;
}

export default function GlobalSearchModal({ onClose, onJumpToApartment }) {
  const [query, setQuery] = useState('');
  const [dateRange, setDateRange] = useState('all'); // all | today | yesterday | week
  const [quickApt, setQuickApt] = useState('');
  const [results, setResults] = useState(null);
  const [loading, setLoading] = useState(false);
  const scanInputRef = useRef(null);

  const runSearch = async (qVal = query, dr = dateRange) => {
    const q = qVal.trim();
    if (!q && dr === 'all') return;
    setLoading(true);
    try {
      const data = await searchAll(q, dr);
      setResults(data);
    } catch (err) {
      alert(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleSearch = (e) => {
    e?.preventDefault();
    runSearch(query, dateRange);
  };

  const handleQuickJump = (e) => {
    e.preventDefault();
    const num = Number(quickApt.replace(/\D/g, ''));
    const bId = resolveBuildingByApt(num);
    if (!bId) {
      alert('Введите номер квартиры от 1 до 614');
      return;
    }
    onJumpToApartment(bId, num);
    onClose();
  };

  const handleScanPlatePhoto = async (file) => {
    if (!file) return;
    // Try native BarcodeDetector first for QR codes on door tags
    if ('BarcodeDetector' in window) {
      try {
        const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
        const bmp = await createImageBitmap(file);
        const codes = await detector.detect(bmp);
        if (codes.length > 0) {
          const val = codes[0].rawValue || '';
          const m = val.match(/korpus=(\d+).*?kv=(\d+)/i) || val.match(/(\d{1,3})/);
          if (m) {
            const apt = m.length >= 3 ? Number(m[2]) : Number(m[1]);
            const bId = m.length >= 3 ? Number(m[1]) : resolveBuildingByApt(apt);
            if (bId && apt) {
              onJumpToApartment(bId, apt);
              onClose();
              return;
            }
          }
        }
      } catch {
        // fallback below
      }
    }
    const digits = (file.name || '').match(/(\d{1,3})/);
    if (digits) {
      setQuickApt(digits[1]);
    } else {
      alert('QR-код не обнаружен на снимке. Введите номер квартиры вручную в поле быстрого перехода.');
    }
  };

  return (
    <div className="no-print fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/70 p-4 pt-10">
      <div className="w-full max-w-3xl rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <h2 className="text-lg font-bold text-slate-900">Поиск, фильтр по дате и быстрый переход</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Quick Apartment Jump & Door QR Scanner */}
        <form
          onSubmit={handleQuickJump}
          className="flex flex-wrap items-center gap-2 border-b border-slate-100 bg-slate-50 px-4 py-3"
        >
          <span className="text-xs font-semibold text-slate-600">Открыть Кв. №:</span>
          <input
            type="number"
            min={1}
            max={614}
            value={quickApt}
            onChange={(e) => setQuickApt(e.target.value)}
            placeholder="1–614"
            className="w-24 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-semibold text-slate-900"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
          >
            Перейти <ArrowRight className="h-3.5 w-3.5" />
          </button>

          <input
            ref={scanInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleScanPlatePhoto(f);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => scanInputRef.current?.click()}
            className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
            title="Навести камеру на QR-наклейку на двери квартиры"
          >
            <QrCode className="h-3.5 w-3.5 text-blue-600" />
            Сканер QR-бирки
          </button>
        </form>

        <form onSubmit={handleSearch} className="space-y-3 border-b border-slate-100 p-4">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
              <input
                autoFocus
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Слово в подписи, примечании, проверяющий, держатель ключа или №..."
                className="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-9 text-sm focus:border-blue-500 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {loading ? 'Поиск...' : 'Найти'}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Calendar className="h-3.5 w-3.5 text-slate-400" />
            <span className="text-xs text-slate-500">Период:</span>
            {[
              { id: 'all', label: 'За всё время' },
              { id: 'today', label: 'Сегодня' },
              { id: 'yesterday', label: 'Вчера' },
              { id: 'week', label: 'За 7 дней' },
            ].map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => {
                  setDateRange(d.id);
                  if (query.trim() || d.id !== 'all') runSearch(query, d.id);
                }}
                className={`rounded-full px-2.5 py-1 text-xs font-medium transition ${
                  dateRange === d.id
                    ? 'bg-blue-600 text-white'
                    : 'border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                }`}
              >
                {d.label}
              </button>
            ))}
          </div>
        </form>

        <div className="max-h-[60vh] space-y-5 overflow-y-auto p-5">
          {!results ? (
            <p className="py-8 text-center text-sm text-slate-400">
              Введите запрос или выберите период («Сегодня» / «За 7 дней»)
            </p>
          ) : results.apartments.length === 0 && results.photos.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">Ничего не найдено</p>
          ) : (
            <>
              {results.apartments.length > 0 && (
                <div>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Квартиры ({results.apartments.length})
                  </h3>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {results.apartments.map((apt) => {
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
                            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                              <FolderOpen className="h-4 w-4 text-amber-500" />
                              {apt.buildingName}, Кв. №{apt.apartmentNumber}
                            </span>
                            <span className={`rounded-full border px-2 py-0.5 text-[11px] ${st.bg}`}>
                              {st.label}
                            </span>
                          </div>
                          {apt.flags?.length > 0 && (
                            <div className="mt-1.5 flex flex-wrap gap-1">
                              {apt.flags.map((fid) => {
                                const f = SPECIAL_FLAGS.find((x) => x.id === fid);
                                return (
                                  <span
                                    key={fid}
                                    className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${f?.badgeClass || ''}`}
                                  >
                                    {f?.label || fid}
                                  </span>
                                );
                              })}
                            </div>
                          )}
                          {apt.note && (
                            <p className="mt-1 truncate text-xs text-slate-500">{apt.note}</p>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {results.photos.length > 0 && (
                <div>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Фотографии ({results.photos.length})
                  </h3>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {results.photos.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          onJumpToApartment(p.buildingId, p.apartmentNumber);
                          onClose();
                        }}
                        className="flex items-center gap-3 rounded-xl border border-slate-200 p-2.5 text-left hover:border-blue-400 hover:bg-blue-50/40"
                      >
                        <img
                          src={p.url}
                          alt={p.caption || p.originalName}
                          className="h-16 w-20 shrink-0 rounded-lg bg-slate-100 object-cover"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-blue-700">
                            {p.buildingName} · Кв. №{p.apartmentNumber}
                          </div>
                          <div className="mt-0.5 truncate text-xs text-slate-500">
                            {p.room || 'Общее'} · {p.tag}
                          </div>
                          <div className="mt-1 line-clamp-2 text-sm font-medium text-slate-900">
                            {p.caption || p.originalName}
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
