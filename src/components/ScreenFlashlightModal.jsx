import React, { useState } from 'react';
import { Flashlight, X } from 'lucide-react';

export default function ScreenFlashlightModal({ onClose }) {
  const [warm, setWarm] = useState(false);

  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col items-center justify-between p-6 transition ${
        warm ? 'bg-amber-50' : 'bg-white'
      }`}
    >
      <div className="flex w-full max-w-md items-center justify-between rounded-2xl border border-slate-200 bg-white/90 px-4 py-3 text-slate-900 shadow-lg">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <Flashlight className="h-4 w-4 text-amber-500" />
          Экранная подсветка для тёмных помещений
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="max-w-sm rounded-2xl border border-slate-200/80 bg-white/90 p-5 text-center text-slate-700 shadow-lg">
        <p className="text-sm font-medium">
          Прибавьте яркость экрана смартфона на максимум, чтобы подсветить тёмный узел, щиток или счётчик.
        </p>
        <div className="mt-4 flex items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => setWarm(false)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
              !warm ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-700'
            }`}
          >
            Холодный белый
          </button>
          <button
            type="button"
            onClick={() => setWarm(true)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
              warm ? 'border-amber-600 bg-amber-500 text-white' : 'border-slate-300 bg-white text-slate-700'
            }`}
          >
            Тёплый свет
          </button>
        </div>
      </div>

      <button
        type="button"
        onClick={onClose}
        className="rounded-xl bg-slate-900 px-6 py-3 text-sm font-semibold text-white shadow-lg"
      >
        Выключить подсветку
      </button>
    </div>
  );
}
