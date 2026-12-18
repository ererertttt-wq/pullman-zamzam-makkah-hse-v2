import { Eraser } from 'lucide-react';
import { type PointerEvent, useEffect, useRef, useState } from 'react';
import type { Language } from '../types';

interface SignaturePadProps {
  lang: Language;
  label: string;
  value?: string;
  onChange: (dataUrl: string) => void;
  size?: 'default' | 'large';
}

export function SignaturePad({
  lang,
  label,
  value,
  onChange,
  size = 'default',
}: SignaturePadProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const hasStrokeRef = useRef(Boolean(value));
  const [hasStroke, setHasStroke] = useState(Boolean(value));

  const canvasWidth = size === 'large' ? 680 : 480;
  const canvasHeight = size === 'large' ? 300 : 220;
  const heightClass =
    size === 'large' ? 'h-64 sm:h-72' : 'h-44 sm:h-48';

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = size === 'large' ? 2.6 : 2.2;
    ctx.strokeStyle = '#0f172a';

    if (!value) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      hasStrokeRef.current = false;
      setHasStroke(false);
    } else {
      hasStrokeRef.current = true;
      setHasStroke(true);
    }
  }, [value, size]);

  const getPoint = (ev: PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (ev.clientX - rect.left) * scaleX,
      y: (ev.clientY - rect.top) * scaleY,
    };
  };

  const handlePointerDown = (ev: PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    canvas.setPointerCapture(ev.pointerId);
    drawingRef.current = true;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = size === 'large' ? 2.6 : 2.2;
    ctx.strokeStyle = '#0f172a';
    const pt = getPoint(ev);
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
  };

  const handlePointerMove = (ev: PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const pt = getPoint(ev);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    if (!hasStrokeRef.current) {
      hasStrokeRef.current = true;
      setHasStroke(true);
    }
  };

  const handlePointerUp = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    const canvas = canvasRef.current;
    if (canvas && hasStrokeRef.current) {
      onChange(canvas.toDataURL('image/png'));
    }
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    hasStrokeRef.current = false;
    setHasStroke(false);
    onChange('');
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-extrabold text-slate-700">{label}</span>
        {hasStroke && (
          <button
            type="button"
            onClick={handleClear}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-xs font-bold text-rose-700 border border-rose-200 transition cursor-pointer"
          >
            <Eraser className="w-3.5 h-3.5" />
            <span>{lang === 'ar' ? 'مسح التوقيع' : 'Clear Signature'}</span>
          </button>
        )}
      </div>

      <div className="relative rounded-xl border-2 border-dashed border-slate-300 hover:border-emerald-500 bg-slate-50/80 overflow-hidden transition">
        {!hasStroke && (
          <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-slate-400 font-semibold px-3 text-center">
            {lang === 'ar'
              ? 'ارسم التوقيع اليدوي هنا باللمس أو الماوس'
              : 'Draw manual signature here using touch or mouse'}
          </span>
        )}
        <canvas
          ref={canvasRef}
          width={canvasWidth}
          height={canvasHeight}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={handlePointerUp}
          className={`w-full ${heightClass} touch-none cursor-crosshair block bg-white/70`}
        />
      </div>
    </div>
  );
}
