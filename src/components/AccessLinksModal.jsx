import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Eye,
  HardHat,
  KeyRound,
  Lock,
  QrCode,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import QRCode from 'qrcode';
import { SPECIAL_FLAGS, generateOwnerKey } from '../utils.js';
import { syncOwnerKeyToServer } from '../api.js';

export default function AccessLinksModal({
  settings,
  onSaveSettings,
  storageMode,
  onClose,
}) {
  const [contractorFlag, setContractorFlag] = useState('');
  const [customerDemo, setCustomerDemo] = useState(false);
  const [includeServerUrl, setIncludeServerUrl] = useState(Boolean(settings.apiBaseUrl));
  const [copiedId, setCopiedId] = useState('');
  const [qrFor, setQrFor] = useState('customer'); // 'customer' | 'contractor' | 'owner'
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [syncingKey, setSyncingKey] = useState(false);

  const basePageUrl = useMemo(() => {
    return `${window.location.origin}${window.location.pathname}`;
  }, []);

  const ownerKey = settings.ownerKey || '';

  const customerUrl = useMemo(() => {
    const params = new URLSearchParams();
    params.set('access', 'viewer');
    if (customerDemo) params.set('demo', '1');
    if (includeServerUrl && settings.apiBaseUrl) {
      params.set('srv', settings.apiBaseUrl.trim());
    }
    return `${basePageUrl}#${params.toString()}`;
  }, [basePageUrl, customerDemo, includeServerUrl, settings.apiBaseUrl]);

  const contractorUrl = useMemo(() => {
    const params = new URLSearchParams();
    params.set('access', 'contractor');
    if (contractorFlag) params.set('flag', contractorFlag);
    if (includeServerUrl && settings.apiBaseUrl) {
      params.set('srv', settings.apiBaseUrl.trim());
    }
    return `${basePageUrl}#${params.toString()}`;
  }, [basePageUrl, contractorFlag, includeServerUrl, settings.apiBaseUrl]);

  const ownerUrl = useMemo(() => {
    const params = new URLSearchParams();
    params.set('access', 'owner');
    params.set('k', ownerKey);
    if (includeServerUrl && settings.apiBaseUrl) {
      params.set('srv', settings.apiBaseUrl.trim());
    }
    return `${basePageUrl}#${params.toString()}`;
  }, [basePageUrl, ownerKey, includeServerUrl, settings.apiBaseUrl]);

  useEffect(() => {
    const url =
      qrFor === 'owner' ? ownerUrl : qrFor === 'contractor' ? contractorUrl : customerUrl;
    let active = true;
    QRCode.toDataURL(url, { width: 220, margin: 2 })
      .then((data) => {
        if (active) setQrDataUrl(data);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [qrFor, customerUrl, contractorUrl, ownerUrl]);

  const copyText = async (id, text) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(''), 2000);
    } catch {
      setStatusMsg('Скопируйте ссылку вручную из поля ниже');
    }
  };

  const handleRegenerateOwnerKey = async () => {
    if (
      !window.confirm(
        'Сгенерировать новый ключ владельца? Старая ссылка владельца перестанет открывать права владельца.'
      )
    ) {
      return;
    }
    const newKey = generateOwnerKey();
    setSyncingKey(true);
    setStatusMsg('');
    try {
      if (storageMode === 'server') {
        await syncOwnerKeyToServer(newKey);
      }
      onSaveSettings({ ...settings, ownerKey: newKey });
      setStatusMsg('Новый ключ владельца создан и активирован.');
    } catch (err) {
      setStatusMsg(err.message);
    } finally {
      setSyncingKey(false);
    }
  };

  const handleToggleStrict = (checked) => {
    onSaveSettings({ ...settings, strictOwnerLink: checked });
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-3">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <KeyRound className="w-5 h-5 text-blue-600" />
              Ссылки доступа: Заказчик, Подрядчик и Владелец
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Три уровня доступа: Заказчик (только просмотр), Подрядчик (загрузка фото «Стало» и чат) и Владелец (полный контроль + трекер изменений).
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {statusMsg && (
            <div className="rounded-xl bg-blue-50 border border-blue-200 px-3.5 py-2 text-xs text-blue-800">
              {statusMsg}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Link 1: Customer (Read-Only) */}
            <div className="rounded-2xl border-2 border-sky-200 bg-sky-50/40 dark:bg-sky-950/10 dark:border-sky-800/60 p-4 flex flex-col justify-between gap-3">
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-sky-100 text-sky-900">
                    <Eye className="w-3.5 h-3.5" />
                    1. Для заказчика (просмотр)
                  </span>
                  <button
                    onClick={() => setQrFor('customer')}
                    className={`inline-flex items-center gap-1 text-xs font-semibold px-2 py-1 rounded-lg border ${
                      qrFor === 'customer'
                        ? 'bg-sky-600 text-white border-sky-600'
                        : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    QR
                  </button>
                </div>

                <ul className="text-xs text-slate-700 dark:text-slate-300 space-y-1 mb-3">
                  <li>✅ Просмотр корпусов, квартир, фото «До/Стало» и аналитики</li>
                  <li>✅ Выгрузка PDF / Word / Excel / ZIP отчётов</li>
                  <li>⛔ Нельзя загружать фото, менять статусы, писать в чат или удалять</li>
                  <li>⛔ Скрыты: Настройки, Корзина, Ссылки и Трекер изменений</li>
                </ul>

                <label className="flex items-start gap-2 rounded-xl border border-sky-200 bg-white p-2.5 text-xs cursor-pointer mb-2">
                  <input
                    type="checkbox"
                    checked={customerDemo}
                    onChange={(e) => setCustomerDemo(e.target.checked)}
                    className="mt-0.5 rounded"
                  />
                  <span>
                    <strong className="text-slate-800">Демо-режим заказчика</strong>
                    <span className="text-[11px] text-slate-500 block">
                      Скрыть внутренние примечания и служебные комментарии инспекторов
                    </span>
                  </span>
                </label>
              </div>

              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  readOnly
                  value={customerUrl}
                  onClick={(e) => e.target.select()}
                  className="flex-1 rounded-lg border border-sky-200 bg-white px-2.5 py-1.5 text-xs font-mono text-slate-700"
                />
                <button
                  onClick={() => copyText('customer', customerUrl)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold shrink-0"
                >
                  {copiedId === 'customer' ? (
                    <>
                      <Check className="w-3.5 h-3.5" /> Скопировано
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" /> Копировать
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Link 2: Contractor */}
            <div className="rounded-2xl border-2 border-amber-200 bg-amber-50/40 dark:bg-amber-950/10 dark:border-amber-800/60 p-4 flex flex-col justify-between gap-3">
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-900">
                    <HardHat className="w-3.5 h-3.5" />
                    2. Для подрядчика
                  </span>
                  <button
                    onClick={() => setQrFor('contractor')}
                    className={`inline-flex items-center gap-1 text-xs font-semibold px-2 py-1 rounded-lg border ${
                      qrFor === 'contractor'
                        ? 'bg-amber-600 text-white border-amber-600'
                        : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    QR
                  </button>
                </div>

                <ul className="text-xs text-slate-700 dark:text-slate-300 space-y-1 mb-3">
                  <li>✅ Видят квартиры, дефекты, фото «До» и карту корпуса</li>
                  <li>✅ Могут загружать фото устранения («Стало») и писать в чат</li>
                  <li>✅ Могут выгрузить отчёт «Стало» для отправки владельцу</li>
                  <li>⛔ Скрыты: Трекер, Настройки, Корзина, Удаление и статусы/флаги</li>
                </ul>

                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Опциональный фильтр при открытии:
                </label>
                <select
                  value={contractorFlag}
                  onChange={(e) => setContractorFlag(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs mb-2.5"
                >
                  <option value="">Все квартиры</option>
                  {SPECIAL_FLAGS.map((f) => (
                    <option key={f.id} value={f.id}>
                      Только: {f.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  readOnly
                  value={contractorUrl}
                  onClick={(e) => e.target.select()}
                  className="flex-1 rounded-lg border border-amber-200 bg-white px-2.5 py-1.5 text-xs font-mono text-slate-700"
                />
                <button
                  onClick={() => copyText('contractor', contractorUrl)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold shrink-0"
                >
                  {copiedId === 'contractor' ? (
                    <>
                      <Check className="w-3.5 h-3.5" /> Скопировано
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" /> Копировать
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Link 3: Owner */}
            <div className="rounded-2xl border-2 border-indigo-200 bg-indigo-50/40 dark:bg-indigo-950/10 dark:border-indigo-800/60 p-4 flex flex-col justify-between gap-3">
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-indigo-100 text-indigo-900">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    3. Личная ссылка владельца
                  </span>
                  <button
                    onClick={() => setQrFor('owner')}
                    className={`inline-flex items-center gap-1 text-xs font-semibold px-2 py-1 rounded-lg border ${
                      qrFor === 'owner'
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    QR
                  </button>
                </div>

                <ul className="text-xs text-slate-700 dark:text-slate-300 space-y-1 mb-3">
                  <li>🔑 Полный доступ: редактирование, удаление, корзина, бэкапы и выгрузки</li>
                  <li>📊 Эксклюзивный «Трекер изменений» (кто, когда и что поменял: Было → Стало)</li>
                  <li>🔒 Защищена ключом <span className="font-mono font-semibold">{ownerKey.slice(0, 8)}…</span></li>
                </ul>

                <label className="flex items-start gap-2 rounded-xl border border-indigo-200 bg-white p-2.5 text-xs cursor-pointer mb-2">
                  <input
                    type="checkbox"
                    checked={Boolean(settings.strictOwnerLink)}
                    onChange={(e) => handleToggleStrict(e.target.checked)}
                    className="mt-0.5 rounded"
                  />
                  <span>
                    <strong className="text-slate-800 flex items-center gap-1">
                      <Lock className="w-3 h-3 text-indigo-600" />
                      Базовый URL без ключа = Подрядчик
                    </strong>
                    <span className="text-[11px] text-slate-500 block">
                      Вход без <code className="font-mono">?k=…</code> автоматически ограничивается правами подрядчика.
                    </span>
                  </span>
                </label>
              </div>

              <div className="space-y-2">
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    readOnly
                    value={ownerUrl}
                    onClick={(e) => e.target.select()}
                    className="flex-1 rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5 text-xs font-mono text-slate-700"
                  />
                  <button
                    onClick={() => copyText('owner', ownerUrl)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shrink-0"
                  >
                    {copiedId === 'owner' ? (
                      <>
                        <Check className="w-3.5 h-3.5" /> Скопировано
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" /> Копировать
                      </>
                    )}
                  </button>
                </div>
                <button
                  onClick={handleRegenerateOwnerKey}
                  disabled={syncingKey}
                  className="inline-flex items-center gap-1.5 text-xs text-indigo-700 hover:underline font-medium"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncingKey ? 'animate-spin' : ''}`} />
                  Сгенерировать новый ключ владельца
                </button>
              </div>
            </div>
          </div>

          {settings.apiBaseUrl && (
            <label className="flex items-center gap-2 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-xl p-3">
              <input
                type="checkbox"
                checked={includeServerUrl}
                onChange={(e) => setIncludeServerUrl(e.target.checked)}
                className="rounded"
              />
              Вшить адрес подключённого сервера (<code className="font-mono">{settings.apiBaseUrl}</code>) прямо в ссылки для синхронизации между устройствами
            </label>
          )}

          {/* QR preview */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 p-4 flex flex-col sm:flex-row items-center gap-4">
            {qrDataUrl && (
              <img
                src={qrDataUrl}
                alt="QR"
                className="w-36 h-36 rounded-xl border border-slate-200 bg-white p-1.5 shrink-0"
              />
            )}
            <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1.5">
              <div className="font-bold text-sm text-slate-800 dark:text-slate-100">
                QR-код:{' '}
                {qrFor === 'owner'
                  ? 'Ссылка владельца'
                  : qrFor === 'contractor'
                    ? 'Ссылка для подрядчика'
                    : 'Ссылка для заказчика (только просмотр)'}
              </div>
              <p>
                Отсканируйте камерой телефона или отправьте нужную ссылку в мессенджер: заказчик откроет только просмотр отчётов без возможности редактирования, подрядчик сможет загружать фото «Стало» и писать в чат, а владелец получит полный доступ и трекер изменений.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
