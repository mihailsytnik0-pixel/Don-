import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Printer, X, QrCode } from 'lucide-react';

export default function QrCodeModal({ building, initialApt = null, onClose }) {
  const [fromApt, setFromApt] = useState(initialApt || building.from);
  const [toApt, setToApt] = useState(
    initialApt || Math.min(building.to, building.from + 23)
  );
  const [qrItems, setQrItems] = useState([]);

  useEffect(() => {
    let active = true;
    const f = Math.max(building.from, Math.min(building.to, Number(fromApt) || building.from));
    const t = Math.max(f, Math.min(building.to, Number(toApt) || f));
    const limit = Math.min(t, f + 47); // up to 48 labels per print sheet

    const base = `${window.location.origin}${window.location.pathname}`;
    (async () => {
      const list = [];
      for (let apt = f; apt <= limit; apt++) {
        const url = `${base}#korpus=${building.id}&kv=${apt}`;
        const dataUrl = await QRCode.toDataURL(url, { width: 220, margin: 1 });
        list.push({ apt, url, dataUrl });
      }
      if (active) setQrItems(list);
    })();
    return () => {
      active = false;
    };
  }, [building.id, building.from, building.to, fromApt, toApt]);

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/75 p-4 sm:p-6">
      <div className="print-only-area mx-auto max-w-5xl rounded-2xl bg-white p-6 shadow-2xl">
        <div className="no-print mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div className="flex items-center gap-2.5">
            <QrCode className="h-5 w-5 text-blue-600" />
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                QR-коды квартир — {building.name}
              </h2>
              <p className="text-xs text-slate-500">
                Наведите камеру телефона на QR-код, чтобы сразу открыть папку нужной квартиры
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="text-xs text-slate-600">
              С кв.
              <input
                type="number"
                min={building.from}
                max={building.to}
                value={fromApt}
                onChange={(e) => setFromApt(Number(e.target.value))}
                className="ml-1 w-20 rounded border border-slate-300 px-2 py-1 text-xs"
              />
            </label>
            <label className="text-xs text-slate-600">
              по кв.
              <input
                type="number"
                min={building.from}
                max={building.to}
                value={toApt}
                onChange={(e) => setToApt(Number(e.target.value))}
                className="ml-1 w-20 rounded border border-slate-300 px-2 py-1 text-xs"
              />
            </label>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <Printer className="h-4 w-4" />
              Печать QR-наклеек
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
          {qrItems.map((item) => (
            <div
              key={item.apt}
              className="break-inside-avoid flex flex-col items-center rounded-xl border border-slate-300 p-3 text-center"
            >
              <div className="text-xs font-semibold text-slate-500">{building.name}</div>
              <div className="text-lg font-extrabold text-slate-900">Кв. №{item.apt}</div>
              <img src={item.dataUrl} alt={`QR Кв ${item.apt}`} className="my-2 h-36 w-36" />
              <div className="text-[10px] text-slate-400">Фотоотчёт</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
