'use client';

import {
  Check,
  Eraser,
  Pen,
  Save,
  Trash2,
  Undo2,
} from 'lucide-react';
import React, { useCallback, useEffect, useRef, useState } from 'react';

import {
  getQuestionProgress,
  saveCanvasAnnotation,
} from '@/lib/progressStorage';
import { cn } from '@/lib/utils';

export interface WorksheetCanvasProps {
  questionId: string;
  worksheetImage: string;
  title?: string;
  onSaved?: (dataUrl: string | null) => void;
}

const PEN_COLORS = [
  { label: 'Blauw', value: '#1d4ed8' },
  { label: 'Rood', value: '#dc2626' },
  { label: 'Zwart', value: '#111827' },
] as const;

const STROKE_WIDTHS = [
  { label: 'Dun', value: 2 },
  { label: 'Normaal', value: 4 },
  { label: 'Dik', value: 7 },
] as const;

export function WorksheetCanvas({
  questionId,
  worksheetImage,
  title = 'Uitwerkbijlage (tekenveld)',
  onSaved,
}: WorksheetCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const isDrawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);

  const [penColor, setPenColor] = useState<string>('#1d4ed8');
  const [strokeWidth, setStrokeWidth] = useState<number>(4);
  const [tool, setTool] = useState<'pen' | 'eraser'>('pen');
  const [undoStack, setUndoStack] = useState<string[]>([]);
  const [savedNotice, setSavedNotice] = useState<boolean>(false);
  const [canvasSize, setCanvasSize] = useState<{ width: number; height: number }>({
    width: 1000,
    height: 700,
  });

  const drawDataUrlToCanvas = useCallback((dataUrl: string) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const overlay = new Image();
    overlay.onload = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(overlay, 0, 0, canvas.width, canvas.height);
    };
    overlay.src = dataUrl;
  }, []);

  // Load saved annotation when questionId or canvas size settles
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setUndoStack([]);

    const progress = getQuestionProgress(questionId);
    if (progress?.canvas_annotation_data_url) {
      drawDataUrlToCanvas(progress.canvas_annotation_data_url);
    }
  }, [questionId, canvasSize, drawDataUrlToCanvas]);

  const handleImageLoad = () => {
    const img = imgRef.current;
    if (!img) return;
    const naturalW = img.naturalWidth || 1000;
    const naturalH = img.naturalHeight || 700;
    // Cap logical canvas max dimension to 1600px to keep localStorage dataURLs compact
    const scale = naturalW > 1600 ? 1600 / naturalW : 1;
    setCanvasSize({
      width: Math.max(400, Math.round(naturalW * scale)),
      height: Math.max(300, Math.round(naturalH * scale)),
    });
  };

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / (rect.width || 1);
    const scaleY = canvas.height / (rect.height || 1);
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const pushUndoSnapshot = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const snapshot = canvas.toDataURL('image/png');
      setUndoStack((prev) => [...prev.slice(-19), snapshot]);
    } catch {
      // Ignore snapshot errors in constrained environments
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture unsupported
    }

    pushUndoSnapshot();
    const pt = getCanvasPoint(e);
    isDrawingRef.current = true;
    lastPointRef.current = pt;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (tool === 'eraser') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.strokeStyle = 'rgba(0,0,0,1)';
      ctx.lineWidth = strokeWidth * 3;
    } else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = penColor;
      ctx.lineWidth = strokeWidth;
    }
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    ctx.lineTo(pt.x + 0.01, pt.y + 0.01);
    ctx.stroke();
    ctx.restore();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    const canvas = canvasRef.current;
    const last = lastPointRef.current;
    if (!canvas || !last) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const pt = getCanvasPoint(e);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (tool === 'eraser') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.strokeStyle = 'rgba(0,0,0,1)';
      ctx.lineWidth = strokeWidth * 3;
    } else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = penColor;
      ctx.lineWidth = strokeWidth;
    }
    ctx.beginPath();
    ctx.moveTo(last.x, last.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    ctx.restore();

    lastPointRef.current = pt;
  };

  const endStroke = () => {
    isDrawingRef.current = false;
    lastPointRef.current = null;
  };

  const handleUndo = () => {
    const canvas = canvasRef.current;
    if (!canvas || undoStack.length === 0) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const previous = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    drawDataUrlToCanvas(previous);
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    pushUndoSnapshot();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    saveCanvasAnnotation(questionId, null);
    onSaved?.(null);
  };

  const handleSave = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/png');
    saveCanvasAnnotation(questionId, dataUrl);
    onSaved?.(dataUrl);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2000);
  };

  return (
    <div
      className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-3 sm:p-4 shadow-sm"
      data-testid="worksheet-canvas-container"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-color)] pb-3">
        <div>
          <h4 className="text-sm font-semibold text-[var(--text-primary)]">{title}</h4>
          <p className="text-xs text-[var(--text-secondary)]">
            Teken direct op de uitwerkbijlage en sla je aantekeningen lokaal op.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Pen / Eraser toggle */}
          <div className="flex items-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface-muted)] p-0.5">
            <button
              type="button"
              onClick={() => setTool('pen')}
              aria-label="Pen"
              className={cn(
                'flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition',
                tool === 'pen'
                  ? 'bg-[var(--accent-primary)] text-white shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              )}
            >
              <Pen className="h-3.5 w-3.5" />
              Pen
            </button>
            <button
              type="button"
              onClick={() => setTool('eraser')}
              aria-label="Gum"
              className={cn(
                'flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition',
                tool === 'eraser'
                  ? 'bg-[var(--accent-primary)] text-white shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              )}
            >
              <Eraser className="h-3.5 w-3.5" />
              Gum
            </button>
          </div>

          {/* Color swatches */}
          <div className="flex items-center gap-1.5" role="group" aria-label="Penkleur">
            {PEN_COLORS.map((c) => (
              <button
                key={c.value}
                type="button"
                aria-label={`Kleur ${c.label}`}
                title={c.label}
                onClick={() => {
                  setPenColor(c.value);
                  setTool('pen');
                }}
                className={cn(
                  'h-6 w-6 rounded-full border-2 transition-transform',
                  penColor === c.value && tool === 'pen'
                    ? 'scale-110 border-[var(--accent-primary)] ring-2 ring-[var(--accent-primary)]/40'
                    : 'border-white shadow'
                )}
                style={{ backgroundColor: c.value }}
              />
            ))}
          </div>

          {/* Stroke width */}
          <select
            aria-label="Lijndikte"
            value={strokeWidth}
            onChange={(e) => setStrokeWidth(Number(e.target.value))}
            className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2 py-1 text-xs text-[var(--text-primary)]"
          >
            {STROKE_WIDTHS.map((w) => (
              <option key={w.value} value={w.value}>
                {w.label} ({w.value}px)
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleUndo}
            disabled={undoStack.length === 0}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)] disabled:opacity-40"
          >
            <Undo2 className="h-3.5 w-3.5" />
            Ongedaan
          </button>

          <button
            type="button"
            onClick={handleClear}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Wis
          </button>

          <button
            type="button"
            onClick={handleSave}
            className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-primary)] px-3 py-1 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
          >
            {savedNotice ? (
              <>
                <Check className="h-3.5 w-3.5" />
                Opgeslagen
              </>
            ) : (
              <>
                <Save className="h-3.5 w-3.5" />
                Opslaan
              </>
            )}
          </button>
        </div>
      </div>

      {/* Layered image + synced canvas */}
      <div className="relative mx-auto w-full overflow-hidden rounded-lg border border-[var(--border-color)] bg-white">
        <img
          ref={imgRef}
          src={worksheetImage}
          alt={title}
          onLoad={handleImageLoad}
          className="block w-full h-auto select-none pointer-events-none"
          draggable={false}
        />
        <canvas
          ref={canvasRef}
          width={canvasSize.width}
          height={canvasSize.height}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={endStroke}
          onPointerCancel={endStroke}
          className={cn(
            'absolute inset-0 h-full w-full touch-none',
            tool === 'eraser' ? 'cursor-cell' : 'cursor-crosshair'
          )}
        />
      </div>
    </div>
  );
}

export default WorksheetCanvas;
