import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  Undo2,
  Save,
  ArrowUpRight,
  Square,
  Pen,
  Type,
  Hash,
  Ruler,
  EyeOff,
  Crop,
  RotateCcw,
} from 'lucide-react';
import { cropImageFile } from '../imageTools.js';

const COLORS = ['#ef4444', '#f59e0b', '#10b981', '#3b82f6', '#ffffff'];

export default function PhotoAnnotatorModal({ photo, onClose, onSaveFile }) {
  const canvasRef = useRef(null);
  const [tool, setTool] = useState('arrow'); // arrow | rect | pen | pin | text | blur | ruler | crop
  const [color, setColor] = useState('#ef4444');
  const [lineWidth, setLineWidth] = useState(5);
  const [actions, setActions] = useState([]);
  const [draft, setDraft] = useState(null);
  const [pinCounter, setPinCounter] = useState(1);
  const [cropRect, setCropRect] = useState(null);
  const [croppedSource, setCroppedSource] = useState(null);
  const [imgObj, setImgObj] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      setImgObj(img);
    };
    img.src = croppedSource || photo.url;
  }, [photo.url, croppedSource]);

  const drawShape = (ctx, act, canvasW, canvasH) => {
    ctx.save();
    ctx.strokeStyle = act.color;
    ctx.fillStyle = act.color;
    ctx.lineWidth = act.width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (act.tool === 'pen' && act.points.length > 1) {
      ctx.beginPath();
      ctx.moveTo(act.points[0].x, act.points[0].y);
      for (let i = 1; i < act.points.length; i++) {
        ctx.lineTo(act.points[i].x, act.points[i].y);
      }
      ctx.stroke();
    } else if (act.tool === 'rect') {
      const w = act.end.x - act.start.x;
      const h = act.end.y - act.start.y;
      ctx.strokeRect(act.start.x, act.start.y, w, h);
    } else if (act.tool === 'arrow') {
      const { x: x1, y: y1 } = act.start;
      const { x: x2, y: y2 } = act.end;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      const headLen = Math.max(16, act.width * 4);
      const angle = Math.atan2(y2 - y1, x2 - x1);
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(
        x2 - headLen * Math.cos(angle - Math.PI / 6),
        y2 - headLen * Math.sin(angle - Math.PI / 6)
      );
      ctx.moveTo(x2, y2);
      ctx.lineTo(
        x2 - headLen * Math.cos(angle + Math.PI / 6),
        y2 - headLen * Math.sin(angle + Math.PI / 6)
      );
      ctx.stroke();
    } else if (act.tool === 'pin') {
      const r = Math.max(16, Math.round(Math.min(canvasW, canvasH) * 0.025));
      ctx.beginPath();
      ctx.arc(act.pos.x, act.pos.y, r, 0, Math.PI * 2);
      ctx.fillStyle = act.color;
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();

      ctx.fillStyle = act.color === '#ffffff' ? '#0f172a' : '#ffffff';
      ctx.font = `bold ${Math.round(r * 1.15)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(act.num), act.pos.x, act.pos.y + 1);
    } else if (act.tool === 'text' && act.label) {
      const fs = Math.max(18, Math.round(Math.min(canvasW, canvasH) * 0.03));
      ctx.font = `bold ${fs}px sans-serif`;
      const tw = ctx.measureText(act.label).width;
      const pad = 8;
      ctx.fillStyle = 'rgba(15,23,42,0.78)';
      ctx.fillRect(act.pos.x - pad, act.pos.y - fs, tw + pad * 2, fs + pad * 1.2);
      ctx.fillStyle = act.color;
      ctx.fillText(act.label, act.pos.x, act.pos.y);
    } else if (act.tool === 'ruler') {
      const { x: x1, y: y1 } = act.start;
      const { x: x2, y: y2 } = act.end;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      const pxDist = Math.round(Math.hypot(x2 - x1, y2 - y1));
      const label = act.label || `${pxDist} px`;
      const mx = (x1 + x2) / 2;
      const my = (y1 + y2) / 2;
      const fs = Math.max(14, Math.round(Math.min(canvasW, canvasH) * 0.022));
      ctx.font = `bold ${fs}px sans-serif`;
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = 'rgba(15,23,42,0.82)';
      ctx.fillRect(mx - tw / 2 - 6, my - fs, tw + 12, fs + 8);
      ctx.fillStyle = '#fde047';
      ctx.fillText(label, mx - tw / 2, my - 2);
    } else if (act.tool === 'blur') {
      const rx = Math.min(act.start.x, act.end.x);
      const ry = Math.min(act.start.y, act.end.y);
      const rw = Math.abs(act.end.x - act.start.x);
      const rh = Math.abs(act.end.y - act.start.y);
      if (rw > 4 && rh > 4 && imgObj) {
        const block = Math.max(10, Math.round(Math.min(canvasW, canvasH) * 0.02));
        const temp = document.createElement('canvas');
        temp.width = Math.max(2, Math.round(rw / block));
        temp.height = Math.max(2, Math.round(rh / block));
        const tctx = temp.getContext('2d');
        tctx.drawImage(imgObj, rx, ry, rw, rh, 0, 0, temp.width, temp.height);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(temp, 0, 0, temp.width, temp.height, rx, ry, rw, rh);
        ctx.strokeStyle = 'rgba(255,255,255,0.5)';
        ctx.lineWidth = 2;
        ctx.strokeRect(rx, ry, rw, rh);
      }
    }
    ctx.restore();
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !imgObj) return;
    canvas.width = imgObj.naturalWidth;
    canvas.height = imgObj.naturalHeight;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(imgObj, 0, 0);

    for (const act of actions) {
      drawShape(ctx, act, canvas.width, canvas.height);
    }
    if (draft) {
      drawShape(ctx, draft, canvas.width, canvas.height);
    }
    if (cropRect) {
      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      const rx = Math.min(cropRect.start.x, cropRect.end.x);
      const ry = Math.min(cropRect.start.y, cropRect.end.y);
      const rw = Math.abs(cropRect.end.x - cropRect.start.x);
      const rh = Math.abs(cropRect.end.y - cropRect.start.y);
      ctx.drawImage(imgObj, rx, ry, rw, rh, rx, ry, rw, rh);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = Math.max(3, Math.round(canvas.width * 0.004));
      ctx.setLineDash([12, 8]);
      ctx.strokeRect(rx, ry, rw, rh);
      ctx.restore();
    }
  }, [imgObj, actions, draft, cropRect]);

  const getPos = (e) => {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return {
      x: ((clientX - rect.left) / rect.width) * canvas.width,
      y: ((clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handleStart = (e) => {
    e.preventDefault();
    const pos = getPos(e);
    const scale = Math.max(1, (canvasRef.current?.width || 1000) / 800);

    if (tool === 'pin') {
      setActions((prev) => [
        ...prev,
        { tool: 'pin', pos, num: pinCounter, color, width: lineWidth * scale },
      ]);
      setPinCounter((c) => c + 1);
      return;
    }

    if (tool === 'text') {
      const label = window.prompt('Введите текст выноски:');
      if (label && label.trim()) {
        setActions((prev) => [
          ...prev,
          { tool: 'text', pos, label: label.trim(), color, width: lineWidth * scale },
        ]);
      }
      return;
    }

    if (tool === 'crop') {
      setCropRect({ start: pos, end: pos });
      return;
    }

    if (tool === 'pen') {
      setDraft({ tool: 'pen', color, width: lineWidth * scale, points: [pos] });
    } else {
      setDraft({ tool, color, width: lineWidth * scale, start: pos, end: pos });
    }
  };

  const handleMove = (e) => {
    if (tool === 'crop' && cropRect) {
      e.preventDefault();
      const pos = getPos(e);
      setCropRect((prev) => (prev ? { ...prev, end: pos } : null));
      return;
    }
    if (!draft) return;
    e.preventDefault();
    const pos = getPos(e);
    if (draft.tool === 'pen') {
      setDraft((prev) => ({ ...prev, points: [...prev.points, pos] }));
    } else {
      setDraft((prev) => ({ ...prev, end: pos }));
    }
  };

  const handleEnd = () => {
    if (tool === 'crop' && cropRect) {
      return;
    }
    if (!draft) return;
    if (draft.tool === 'ruler') {
      const pxDist = Math.round(
        Math.hypot(draft.end.x - draft.start.x, draft.end.y - draft.start.y)
      );
      const custom = window.prompt('Подпись замера (например: 45 мм, 120 см):', `${pxDist} px`);
      if (custom !== null) {
        setActions((prev) => [...prev, { ...draft, label: custom }]);
      }
    } else {
      setActions((prev) => [...prev, draft]);
    }
    setDraft(null);
  };

  const applyCrop = async () => {
    if (!cropRect || !imgObj) return;
    const x = Math.min(cropRect.start.x, cropRect.end.x);
    const y = Math.min(cropRect.start.y, cropRect.end.y);
    const width = Math.abs(cropRect.end.x - cropRect.start.x);
    const height = Math.abs(cropRect.end.y - cropRect.start.y);
    if (width < 20 || height < 20) return;

    const file = await cropImageFile(croppedSource || photo.url, { x, y, width, height });
    const nextUrl = URL.createObjectURL(file);
    setCroppedSource(nextUrl);
    setCropRect(null);
    setActions([]);
    setTool('arrow');
  };

  const handleSave = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setSaving(true);
    try {
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
      const file = new File([blob], photo.originalName || 'annotated.jpg', {
        type: 'image/jpeg',
      });
      await onSaveFile(file);
      onClose();
    } catch (err) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="no-print fixed inset-0 z-50 flex flex-col bg-slate-950/95 text-white">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-slate-900 px-4 py-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'arrow', icon: ArrowUpRight, label: 'Стрелка' },
            { id: 'rect', icon: Square, label: 'Рамка' },
            { id: 'pen', icon: Pen, label: 'Кисть' },
            { id: 'pin', icon: Hash, label: 'Метка №' },
            { id: 'text', icon: Type, label: 'Текст' },
            { id: 'blur', icon: EyeOff, label: 'Размытие' },
            { id: 'ruler', icon: Ruler, label: 'Замер' },
            { id: 'crop', icon: Crop, label: 'Обрезать' },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setTool(t.id);
                  setCropRect(null);
                }}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium ${
                  tool === t.id ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-300'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}

          <span className="mx-1 text-slate-700">|</span>

          {COLORS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setColor(c)}
              className={`h-6 w-6 rounded-full border-2 ${
                color === c ? 'scale-110 border-white' : 'border-slate-600'
              }`}
              style={{ backgroundColor: c }}
            />
          ))}

          <select
            value={lineWidth}
            onChange={(e) => setLineWidth(Number(e.target.value))}
            className="ml-1 rounded-lg border border-slate-700 bg-slate-800 px-2 py-1 text-xs text-white"
          >
            <option value={3}>Тонкая</option>
            <option value={5}>Средняя</option>
            <option value={9}>Толстая</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          {cropRect && (
            <button
              type="button"
              onClick={applyCrop}
              className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700"
            >
              Применить обрезку
            </button>
          )}
          <button
            type="button"
            onClick={() => setActions((prev) => prev.slice(0, -1))}
            disabled={actions.length === 0}
            className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1.5 text-xs text-slate-200 disabled:opacity-40"
          >
            <Undo2 className="h-3.5 w-3.5" />
            Отменить
          </button>
          <button
            type="button"
            onClick={() => {
              setActions([]);
              setPinCounter(1);
              setCropRect(null);
              setCroppedSource(null);
            }}
            className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1.5 text-xs text-slate-200"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Сброс
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? 'Сохранение...' : 'Сохранить'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-slate-800 p-1.5 text-slate-300 hover:bg-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="flex flex-1 items-center justify-center overflow-auto p-4">
        <canvas
          ref={canvasRef}
          onMouseDown={handleStart}
          onMouseMove={handleMove}
          onMouseUp={handleEnd}
          onMouseLeave={handleEnd}
          onTouchStart={handleStart}
          onTouchMove={handleMove}
          onTouchEnd={handleEnd}
          className="max-h-[82vh] max-w-full touch-none rounded-lg border border-slate-700 shadow-2xl cursor-crosshair"
        />
      </div>
    </div>
  );
}
