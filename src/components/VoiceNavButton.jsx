import React, { useRef, useState } from 'react';
import { Mic, MicOff } from 'lucide-react';

export default function VoiceNavButton({ onCommand }) {
  const [listening, setListening] = useState(false);
  const [heard, setHeard] = useState('');
  const recRef = useRef(null);

  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) return null;

  const toggle = () => {
    if (listening && recRef.current) {
      recRef.current.stop();
      setListening(false);
      return;
    }
    const rec = new SpeechRec();
    rec.lang = 'ru-RU';
    rec.interimResults = false;
    rec.maxAlternatives = 1;

    rec.onresult = (e) => {
      const text = e.results?.[0]?.[0]?.transcript?.trim() || '';
      if (text) {
        setHeard(text);
        onCommand?.(text);
        setTimeout(() => setHeard(''), 3000);
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);

    recRef.current = rec;
    setListening(true);
    rec.start();
  };

  return (
    <div className="relative inline-flex items-center">
      <button
        type="button"
        onClick={toggle}
        title="Голосовые команды: «Следующая», «Предыдущая», «Открыть 405», «Нет ключа», «Дефект двери», «Тёмная тема»"
        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-medium transition ${
          listening
            ? 'animate-pulse border-red-300 bg-red-600 text-white'
            : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
        }`}
      >
        {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4 text-blue-600" />}
        <span className="hidden md:inline">{listening ? 'Слушаю...' : 'Голос'}</span>
      </button>
      {heard && (
        <span className="absolute top-full right-0 z-30 mt-1 whitespace-nowrap rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white shadow-lg">
          «{heard}»
        </span>
      )}
    </div>
  );
}
