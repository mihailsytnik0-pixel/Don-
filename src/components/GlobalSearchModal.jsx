import React, { useState } from 'react';
import { Search, X, FolderOpen, Image as ImageIcon } from 'lucide-react';
import { searchAll } from '../api.js';
import { SPECIAL_FLAGS, STATUS_CONFIG } from '../utils.js';

export default function GlobalSearchModal({ onClose, onJumpToApartment }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState(null);
  const [loading, setLoading] = useState(false);

  const handleSearch = async (e) => {
    e?.preventDefault();
    const q = query.trim();
    if (!q) return;
    setLoading(true);
    try {
      const data = await searchAll(q);
      setResults(data);
    } catch (err) {
      alert(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="no-print fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/70 p-4 pt-12">
      <div className="w-full max-w-3xl rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <h2 className="text-lg font-bold text-slate-900">Поиск по всем корпусам и подписям</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSearch} className="flex gap-2 border-b border-slate-100 p-4">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
            <input
              autoFocus
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Слово в подписи, примечании, проверяющий или № квартиры..."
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
        </form>

        <div className="max-h-[65vh] space-y-5 overflow-y-auto p-5">
          {!results ? (
            <p className="py-8 text-center text-sm text-slate-400">
              Введите запрос (например: «щиток», «дверь», «нет ключа», «225»)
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
                    Фотографии с подписями ({results.photos.length})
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
                          className="h-16 w-20 shrink-0 rounded-lg object-cover bg-slate-100"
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
