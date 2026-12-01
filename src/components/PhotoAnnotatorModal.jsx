import React, { useEffect, useRef, useState } from 'react';
import { X, Undo2, Trash2, Check, Pen, ArrowUpRight, Circle } from 'lucide-react';
import { loadImageElement } from '../imageTools.js';

const COLORS = ['#ef4444', '#eab308', '#22c55e', '#3b82f6'];

export default function PhotoAnnotatorModal({ photo, onClose, onSaveFile }) {
  const canvasRef = useRef(null);
  const baseImgRef = useRef(null);
  const [tool, setTool] = useState('pen'); // pen | arrow | circle
  const [color, setColor] = useState('#ef4444');
  const [lineWidth, setLineWidth] = useState(5);
  const [strokes, setStrokes] = useState([]);
  const [currentStroke, setCurrentStroke] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let mounted = true;
    loadImageElement(photo.url).then((img) => {
      if (!mounted) return;
      baseImgRef.current = img;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const maxW = 1400;
      let w = img.naturalWidth;
      let h = img.naturalHeight;
      if (w > maxW) {
        h = Math.round((h * maxW) / w);
        w = maxW;
      }
      canvas.width = w;
      canvas.height = h;
      redraw(canvas, img, []);
    });
    return () => {
      mounted = false;
    };
  }, [photo.url]);

  const redraw = (canvas, img, allStrokes, activeStroke = null) => {
    if (!canvas || !img) return;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    const list = activeStroke ? [...allStrokes, activeStroke] : allStrokes;
    for (const s of list) {
      ctx.strokeStyle = s.color;
      ctx.fillStyle = s.color;
      ctx.lineWidth = s.width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (s.tool === 'pen' && s.points.length > 0) {
        ctx.beginPath();
        ctx.moveTo(s.points[0].x, s.points[0].y);
        for (let i = 1; i < s.points.length; i++) {
          ctx.lineTo(s.points[i].x, s.points[i].y);
        }
        ctx.stroke();
      } else if (s.tool === 'arrow' && s.points.length >= 2) {
        const start = s.points[0];
        const end = s.points[s.points.length - 1];
        const angle = Math.atan2(end.y - start.y, end.x - start.x);
        const headLen = Math.max(18, s.width * 4);
        ctx.beginPath();
        ctx.moveTo(start.x, start.y);
        ctx.lineTo(end.x, end.y);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(end.x, end.y);
        ctx.lineTo(
          end.x - headLen * Math.cos(angle - Math.PI / 6),
          end.y - headLen * Math.sin(angle - Math.PI / 6)
        );
        ctx.lineTo(
          end.x - headLen * Math.cos(angle + Math.PI / 6),
          end.y - headLen * Math.sin(angle + Math.PI / 6)
        );
        ctx.closePath();
        ctx.fill();
      } else if (s.tool === 'circle' && s.points.length >= 2) {
        const start = s.points[0];
        const end = s.points[s.points.length - 1];
        const cx = (start.x + end.x) / 2;
        const cy = (start.y + end.y) / 2;
        const rx = Math.abs(end.x - start.x) / 2;
        const ry = Math.abs(end.y - start.y) / 2;
        ctx.beginPath();
        ctx.ellipse(cx, cy, Math.max(4, rx), Math.max(4, ry), 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  };

  useEffect(() => {
    redraw(canvasRef.current, baseImgRef.current, strokes, currentStroke);
  }, [strokes, currentStroke]);

  const getCoords = (e) => {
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
    const pt = getCoords(e);
    const scaleWidth = Math.max(3, Math.round((canvasRef.current.width / 800) * lineWidth));
    setCurrentStroke({ tool, color, width: scaleWidth, points: [pt] });
  };

  const handleMove = (e) => {
    if (!currentStroke) return;
    e.preventDefault();
    const pt = getCoords(e);
    setCurrentStroke((prev) => ({
      ...prev,
      points: prev.tool === 'pen' ? [...prev.points, pt] : [prev.points[0], pt],
    }));
  };

  const handleEnd = () => {
    if (!currentStroke) return;
    setStrokes((prev) => [...prev, currentStroke]);
    setCurrentStroke(null);
  };

  const handleSave = () => {
    const canvas = canvasRef.current;
    if (!canvas || saving) return;
    setSaving(true);
    canvas.toBlob(
      async (blob) => {
        try {
          if (!blob) throw new Error('Ошибка сохранения');
          const file = new File([blob], 'annotated.jpg', { type: 'image/jpeg' });
          await onSaveFile(file);
          onClose();
        } catch (err) {
          alert(err.message);
        } finally {
          setSaving(false);
        }
      },
      'image/jpeg',
      0.9
    );
  };

  return (
    <div className="no-print fixed inset-0 z-50 flex flex-col bg-slate-950/95 text-white">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-slate-900 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-2 text-sm font-semibold">Разметка дефекта</span>
          <button
            type="button"
            onClick={() => setTool('pen')}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium ${
              tool === 'pen' ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-300'
            }`}
          >
            <Pen className="h-3.5 w-3.5" /> Маркер
          </button>
          <button
            type="button"
            onClick={() => setTool('arrow')}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium ${
              tool === 'arrow' ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-300'
            }`}
          >
            <ArrowUpRight className="h-3.5 w-3.5" /> Стрелка
          </button>
          <button
            type="button"
            onClick={() => setTool('circle')}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium ${
              tool === 'circle' ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-300'
            }`}
          >
            <Circle className="h-3.5 w-3.5" /> Обвести
          </button>

          <div className="mx-1 flex items-center gap-1.5">
            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                className={`h-6 w-6 rounded-full border-2 ${
                  color === c ? 'border-white scale-110' : 'border-transparent'
                }`}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>

          <select
            value={lineWidth}
            onChange={(e) => setLineWidth(Number(e.target.value))}
            className="rounded-lg bg-slate-800 px-2 py-1 text-xs text-white"
          >
            <option value={3}>Тонко</option>
            <option value={5}>Средне</option>
            <option value={9}>Толсто</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setStrokes((prev) => prev.slice(0, -1))}
            disabled={strokes.length === 0}
            className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1.5 text-xs hover:bg-slate-700 disabled:opacity-40"
          >
            <Undo2 className="h-3.5 w-3.5" /> Отменить
          </button>
          <button
            type="button"
            onClick={() => setStrokes([])}
            disabled={strokes.length === 0}
            className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1.5 text-xs hover:bg-slate-700 disabled:opacity-40"
          >
            <Trash2 className="h-3.5 w-3.5" /> Сбросить
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            <Check className="h-3.5 w-3.5" /> {saving ? 'Сохранение...' : 'Сохранить фото'}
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

      <div className="flex flex-1 items-center justify-center overflow-hidden p-4">
        <canvas
          ref={canvasRef}
          onMouseDown={handleStart}
          onMouseMove={handleMove}
          onMouseUp={handleEnd}
          onMouseLeave={handleEnd}
          onTouchStart={handleStart}
          onTouchMove={handleMove}
          onTouchEnd={handleEnd}
          className="max-h-full max-w-full cursor-crosshair touch-none rounded-lg shadow-2xl"
        />
      </div>
    </div>
  );
}
