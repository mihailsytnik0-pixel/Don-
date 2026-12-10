import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  Download,
  FileArchive,
  FileSpreadsheet,
  KeyRound,
  TrendingDown,
  Users,
  X,
} from 'lucide-react';
import {
  downloadFeedFile,
  fetchAnalyticsData,
  fetchBuildingReportData,
  fetchIssuesFeed,
} from '../api.js';
import { SPECIAL_FLAGS, loadFlagHistory } from '../utils.js';

export default function AnalyticsModal({ activeBuildingId, settings, onClose }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState('overview'); // overview | heatmap | inspectors | exports

  const flagHistory = loadFlagHistory();

  useEffect(() => {
    fetchAnalyticsData(settings?.perFloor || 8)
      .then((res) => setData(res))
      .catch((err) => alert(err.message))
      .finally(() => setLoading(false));
  }, [settings?.perFloor]);

  const handleExportSecurity = async () => {
    setBusy(true);
    try {
      const [{ exportSecurityRegisterXlsx }, issues] = await Promise.all([
        import('../exporters.js'),
        fetchIssuesFeed(),
      ]);
      await exportSecurityRegisterXlsx(issues.flaggedApartments || []);
    } catch (err) {
      alert(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleBatchWordZip = async () => {
    setBusy(true);
    try {
      const [{ exportBatchWordActsZip }, rep] = await Promise.all([
        import('../exporters.js'),
        fetchBuildingReportData(activeBuildingId, { onlyWithPhotos: true }),
      ]);
      if (!rep.apartments.length) {
        alert('В текущем корпусе нет квартир с фото/замечаниями для генерации актов.');
        return;
      }
      await exportBatchWordActsZip({
        filename: `Пакет_актов_Корпус_${activeBuildingId}.zip`,
        projectTitle: settings?.projectTitle,
        apartments: rep.apartments,
      });
    } catch (err) {
      alert(err.message);
    } finally {
      setBusy(false);
    }
  };

  const buildingsStats = data?.buildingsStats || [];
  const totalApts = buildingsStats.reduce((s, b) => s + b.totalApartments, 0);
  const totalDone = buildingsStats.reduce((s, b) => s + (b.statusCounts?.done || 0), 0);
  const totalIssues = buildingsStats.reduce((s, b) => s + (b.statusCounts?.issues || 0), 0);
  const totalPhotos = buildingsStats.reduce((s, b) => s + b.totalPhotos, 0);
  const totalSealed = buildingsStats.reduce((s, b) => s + (b.sealedCount || 0), 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <div className="flex items-center gap-2 font-bold text-slate-900">
            <BarChart3 className="h-5 w-5 text-blue-600" />
            Аналитика, тепловая карта и массовые выгрузки
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-wrap gap-1 border-b border-slate-200 bg-slate-50 px-5 pt-2">
          {[
            { id: 'overview', label: 'Сводка и ТОП-10' },
            { id: 'heatmap', label: 'Тепловая карта этажей' },
            { id: 'inspectors', label: 'Профили инспекторов' },
            { id: 'exports', label: 'Пакетные выгрузки / 1С / Power BI' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`rounded-t-lg border-b-2 px-3.5 py-2 text-xs font-semibold ${
                tab === t.id
                  ? 'border-blue-600 bg-white text-blue-700'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {loading ? (
            <div className="py-12 text-center text-sm text-slate-500">
              Расчёт аналитики по 217 квартирам (Корпус 2.2)...
            </div>
          ) : (
            <>
              {tab === 'overview' && (
                <div className="space-y-6">
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                      <div className="text-[11px] text-slate-500">Всего квартир</div>
                      <div className="text-xl font-bold text-slate-900">{totalApts}</div>
                    </div>
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                      <div className="text-[11px] text-emerald-700">Готово</div>
                      <div className="text-xl font-bold text-emerald-800">{totalDone}</div>
                    </div>
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
                      <div className="text-[11px] text-amber-700">С замечаниями</div>
                      <div className="text-xl font-bold text-amber-800">{totalIssues}</div>
                    </div>
                    <div className="rounded-xl border border-blue-200 bg-blue-50 p-3">
                      <div className="text-[11px] text-blue-700">Всего файлов</div>
                      <div className="text-xl font-bold text-blue-800">{totalPhotos}</div>
                    </div>
                    <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-3">
                      <div className="text-[11px] text-indigo-700">Опечатано</div>
                      <div className="text-xl font-bold text-indigo-800">{totalSealed}</div>
                    </div>
                  </div>

                  {/* Building Progress Bars */}
                  <div className="space-y-3 rounded-xl border border-slate-200 p-4">
                    <h4 className="text-sm font-bold text-slate-900">Прогресс по корпусам</h4>
                    {buildingsStats.map((b) => {
                      const donePct = Math.round(((b.statusCounts?.done || 0) / b.totalApartments) * 100);
                      const issPct = Math.round(((b.statusCounts?.issues || 0) / b.totalApartments) * 100);
                      const progPct = Math.round(((b.statusCounts?.in_progress || 0) / b.totalApartments) * 100);
                      return (
                        <div key={b.buildingId} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-slate-800">
                              {b.buildingName} ({b.totalApartments} кв., {b.totalPhotos} фото)
                            </span>
                            <span className="text-slate-500">
                              Готово: {donePct}% · Замечания: {issPct}% · В работе: {progPct}%
                            </span>
                          </div>
                          <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-100">
                            <div style={{ width: `${donePct}%` }} className="bg-emerald-500" />
                            <div style={{ width: `${issPct}%` }} className="bg-amber-500" />
                            <div style={{ width: `${progPct}%` }} className="bg-blue-500" />
                          </div>
                          <div className="flex flex-wrap gap-2 pt-0.5 text-[11px] text-slate-600">
                            {SPECIAL_FLAGS.map((sf) => (
                              <span key={sf.id}>
                                {sf.label}: <strong>{b.flagCounts?.[sf.id] || 0}</strong>
                              </span>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    {/* TOP-10 Defects */}
                    <div className="rounded-xl border border-slate-200 p-4">
                      <h4 className="mb-3 text-sm font-bold text-slate-900">
                        ТОП-10 самых частых проблем
                      </h4>
                      {(!data?.topDefects || data.topDefects.length === 0) ? (
                        <p className="text-xs text-slate-500">Замечания пока не зафиксированы.</p>
                      ) : (
                        <div className="space-y-2">
                          {data.topDefects.map((item, idx) => {
                            const max = data.topDefects[0].count || 1;
                            const pct = Math.max(8, Math.round((item.count / max) * 100));
                            return (
                              <div key={item.label} className="space-y-0.5">
                                <div className="flex justify-between text-xs">
                                  <span className="font-medium text-slate-700">
                                    {idx + 1}. {item.label}
                                  </span>
                                  <span className="font-bold text-slate-900">{item.count}</span>
                                </div>
                                <div className="h-2 w-full rounded-full bg-slate-100">
                                  <div
                                    style={{ width: `${pct}%` }}
                                    className="h-2 rounded-full bg-rose-500"
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* 4 Flags History Trend & Daily Photos */}
                    <div className="space-y-4">
                      <div className="rounded-xl border border-slate-200 p-4">
                        <h4 className="mb-2 flex items-center gap-1.5 text-sm font-bold text-slate-900">
                          <TrendingDown className="h-4 w-4 text-blue-600" />
                          Динамика 4 критических флагов по дням
                        </h4>
                        {flagHistory.length === 0 ? (
                          <p className="text-xs text-slate-500">
                            Снимки динамики сохраняются ежедневно при открытии портала.
                          </p>
                        ) : (
                          <div className="max-h-40 overflow-y-auto text-xs">
                            <table className="w-full text-left">
                              <thead className="border-b border-slate-200 text-slate-500">
                                <tr>
                                  <th className="py-1">Дата</th>
                                  <th className="py-1">Дверь</th>
                                  <th className="py-1">Окно</th>
                                  <th className="py-1">Склад</th>
                                  <th className="py-1">Ключ</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {flagHistory.slice(-7).map((h) => (
                                  <tr key={h.date}>
                                    <td className="py-1 font-medium">{h.date}</td>
                                    <td className="py-1">{h.door_defect}</td>
                                    <td className="py-1">{h.no_window}</td>
                                    <td className="py-1">{h.foreign_storage}</td>
                                    <td className="py-1">{h.no_key}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>

                      <div className="rounded-xl border border-slate-200 p-4">
                        <h4 className="mb-2 text-sm font-bold text-slate-900">
                          Активность съёмки по дням
                        </h4>
                        {(!data?.dailySeries || data.dailySeries.length === 0) ? (
                          <p className="text-xs text-slate-500">Фото ещё не загружались.</p>
                        ) : (
                          <div className="flex h-24 items-end gap-1.5">
                            {data.dailySeries.map((d) => {
                              const max = Math.max(...data.dailySeries.map((x) => x.count), 1);
                              const hPct = Math.max(12, Math.round((d.count / max) * 100));
                              return (
                                <div
                                  key={d.date}
                                  title={`${d.date}: ${d.count} фото`}
                                  className="flex flex-1 flex-col items-center gap-1"
                                >
                                  <span className="text-[10px] font-semibold text-slate-600">
                                    {d.count}
                                  </span>
                                  <div
                                    style={{ height: `${hPct}%` }}
                                    className="w-full max-w-[28px] rounded-t bg-blue-500"
                                  />
                                  <span className="text-[9px] text-slate-400">
                                    {d.date.slice(5)}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {tab === 'heatmap' && (
                <div className="space-y-4">
                  <p className="text-xs text-slate-500">
                    Тепловая карта показывает концентрацию замечаний и особых отметок по этажам Корпуса 2.2 (3–18 эт. по 13 кв., 19 эт. — 9 кв.).
                  </p>
                  <div className="grid grid-cols-1 gap-4">
                    {(buildingsStats.length ? buildingsStats : [{ id: 3, name: 'Корпус 2.2' }]).map((b) => {
                      const bId = b.id || b.buildingId || 3;
                      const floors = (data?.heatmap || [])
                        .filter((h) => h.buildingId === bId)
                        .sort((a, bFloor) => bFloor.floor - a.floor);
                      return (
                        <div key={bId} className="rounded-xl border border-slate-200 p-4">
                          <h4 className="mb-3 text-sm font-bold text-slate-900">
                            {b.name || 'Корпус 2.2'}
                          </h4>
                          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                            {floors.map((f) => {
                              const risk = f.issues + f.flagged;
                              const colorClass =
                                risk === 0
                                  ? f.done === f.total
                                    ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                                    : 'bg-slate-50 text-slate-600 border-slate-200'
                                  : risk <= 2
                                    ? 'bg-amber-100 text-amber-900 border-amber-300'
                                    : 'bg-rose-200 text-rose-900 border-rose-300';
                              return (
                                <div
                                  key={f.floor}
                                  className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-xs ${colorClass}`}
                                >
                                  <span className="font-semibold">
                                    {f.floor} эт. ({f.total} кв.)
                                  </span>
                                  <span>
                                    Зам/флаг: <strong>{risk}</strong> · Готово: {f.done}/{f.total}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {tab === 'inspectors' && (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                    <Users className="h-4 w-4 text-blue-600" />
                    Статистика по проверяющим
                  </div>
                  {(!data?.inspectors || data.inspectors.length === 0) ? (
                    <p className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
                      Пока ни в одной квартире не указано поле «Проверяющий».
                    </p>
                  ) : (
                    <div className="overflow-x-auto rounded-xl border border-slate-200">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 text-slate-600">
                          <tr>
                            <th className="px-4 py-2.5">Проверяющий</th>
                            <th className="px-4 py-2.5">Квартир осмотрено</th>
                            <th className="px-4 py-2.5">Фотографий</th>
                            <th className="px-4 py-2.5">С замечаниями / флагами</th>
                            <th className="px-4 py-2.5">Готово</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {data.inspectors.map((ins) => (
                            <tr key={ins.name}>
                              <td className="px-4 py-2.5 font-semibold text-slate-900">{ins.name}</td>
                              <td className="px-4 py-2.5">{ins.apartments}</td>
                              <td className="px-4 py-2.5">{ins.photos}</td>
                              <td className="px-4 py-2.5 text-amber-700 font-medium">{ins.issues}</td>
                              <td className="px-4 py-2.5 text-emerald-700 font-medium">{ins.done}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {tab === 'exports' && (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="rounded-xl border border-slate-200 p-4 space-y-2">
                    <h4 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                      <KeyRound className="h-4 w-4 text-slate-700" />
                      Ведомость для СБ и ключницы (.xlsx)
                    </h4>
                    <p className="text-xs text-slate-500">
                      Отдельная таблица по всем квартирам с отметками «Нет ключа», «Чужой склад», держателем ключа и опечатыванием.
                    </p>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleExportSecurity}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                    >
                      <FileSpreadsheet className="h-4 w-4" />
                      Скачать ведомость СБ (.xlsx)
                    </button>
                  </div>

                  <div className="rounded-xl border border-slate-200 p-4 space-y-2">
                    <h4 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                      <FileArchive className="h-4 w-4 text-indigo-600" />
                      Пакет индивидуальных актов Word (.zip)
                    </h4>
                    <p className="text-xs text-slate-500">
                      Генерирует отдельный файл .docx с фото, подписями и логотипом на каждую квартиру Корпуса 2.2.
                    </p>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleBatchWordZip}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                    >
                      <Download className="h-4 w-4" />
                      Скачать пакет актов (.zip)
                    </button>
                  </div>

                  <div className="rounded-xl border border-slate-200 p-4 space-y-2 md:col-span-2">
                    <h4 className="text-sm font-bold text-slate-900">
                      Выгрузка для Power BI, Google Таблиц и 1С
                    </h4>
                    <p className="text-xs text-slate-500">
                      Плоская таблица по всем 217 квартирам (Корпус 2.2) со статусами, цветами, деталями дверей/окон/складов и счётчиками фото.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => downloadFeedFile('csv')}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <Download className="h-4 w-4 text-emerald-600" />
                        Скачать таблицу CSV (UTF-8 BOM для Excel/1С)
                      </button>
                      <button
                        type="button"
                        onClick={() => downloadFeedFile('json')}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <Download className="h-4 w-4 text-blue-600" />
                        Скачать JSON-фид (Power BI / API)
                      </button>
                    </div>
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
