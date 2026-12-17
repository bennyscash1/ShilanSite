"use client";

import { cn } from "@shilan/ui/lib/cn";
import { EraserIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import SignaturePad from "signature_pad";

const PEN = "#0b2a6b";
const TRIM_PADDING = 12;

/**
 * Crops the drawing to its strokes, so the signature fills its spot on the PDF. Works on the
 * canvas pixels (device pixels), then exports a PNG data URL.
 */
function trimmedPng(canvas: HTMLCanvasElement): string {
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas.toDataURL("image/png");
  const { width, height } = canvas;
  const pixels = ctx.getImageData(0, 0, width, height).data;
  let top = height;
  let left = width;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if ((pixels[(y * width + x) * 4 + 3] ?? 0) > 0) {
        if (x < left) left = x;
        if (x > right) right = x;
        if (y < top) top = y;
        if (y > bottom) bottom = y;
      }
    }
  }
  if (right < 0) return "";
  left = Math.max(0, left - TRIM_PADDING);
  top = Math.max(0, top - TRIM_PADDING);
  right = Math.min(width - 1, right + TRIM_PADDING);
  bottom = Math.min(height - 1, bottom + TRIM_PADDING);
  const out = document.createElement("canvas");
  out.width = right - left + 1;
  out.height = bottom - top + 1;
  out
    .getContext("2d")
    ?.drawImage(canvas, left, top, out.width, out.height, 0, 0, out.width, out.height);
  return out.toDataURL("image/png");
}

export function SignatureField({
  id,
  label,
  error,
  onChange,
}: {
  id: string;
  label: string;
  error?: string;
  onChange: (dataUrl: string) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const padRef = useRef<SignaturePad | null>(null);
  const onChangeRef = useRef(onChange);
  const [empty, setEmpty] = useState(true);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const pad = new SignaturePad(canvas, {
      penColor: PEN,
      minWidth: 0.9,
      maxWidth: 2.6,
      backgroundColor: "rgba(0,0,0,0)",
    });
    padRef.current = pad;

    const emit = () => {
      const isEmpty = pad.isEmpty();
      setEmpty(isEmpty);
      onChangeRef.current(isEmpty ? "" : trimmedPng(canvas));
    };
    pad.addEventListener("endStroke", emit);

    // Match the canvas to its CSS size and the screen's pixel density; keep strokes on resize.
    let lastWidth = 0;
    const resize = () => {
      const ratio = Math.min(Math.max(window.devicePixelRatio || 1, 1), 3);
      const cssWidth = canvas.offsetWidth;
      const cssHeight = canvas.offsetHeight;
      if (!cssWidth || (cssWidth === lastWidth && canvas.width === Math.round(cssWidth * ratio)))
        return;
      lastWidth = cssWidth;
      const data = pad.toData();
      canvas.width = Math.round(cssWidth * ratio);
      canvas.height = Math.round(cssHeight * ratio);
      canvas.getContext("2d")?.scale(ratio, ratio);
      pad.clear();
      if (data.length) {
        pad.fromData(data);
        onChangeRef.current(trimmedPng(canvas));
      }
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);

    return () => {
      observer.disconnect();
      pad.removeEventListener("endStroke", emit);
      pad.off();
      padRef.current = null;
    };
  }, []);

  function clear() {
    padRef.current?.clear();
    setEmpty(true);
    onChange("");
    canvasRef.current?.focus();
  }

  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;

  return (
    <div>
      <p id={`${id}-label`} className="text-body font-bold text-green-900">
        {label}
      </p>
      <p id={hintId} className="mt-1 text-caption text-green-900/75">
        חתמו בתוך המסגרת עם האצבע או עם העכבר.
      </p>
      <div
        className={cn(
          "relative mt-3 overflow-hidden rounded-control border-2 border-dashed bg-white",
          error ? "border-red-600" : "border-gold-500",
        )}
      >
        <canvas
          ref={canvasRef}
          id={id}
          tabIndex={0}
          role="img"
          aria-labelledby={`${id}-label`}
          aria-describedby={error ? `${hintId} ${errorId}` : hintId}
          className="block h-44 w-full cursor-crosshair touch-none select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-500 md:h-48"
        />
        {empty ? (
          <span
            aria-hidden
            className="pointer-events-none absolute inset-x-6 bottom-8 border-b border-green-900/30 pb-1 text-caption text-green-900/40"
          >
            חתימה
          </span>
        ) : null}
      </div>
      <div className="mt-2 flex items-center justify-between gap-3">
        {error ? (
          <p id={errorId} className="text-caption font-bold text-red-700">
            {error}
          </p>
        ) : (
          <span />
        )}
        <button
          type="button"
          onClick={clear}
          disabled={empty}
          className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-control px-3 text-caption font-bold text-gold-700 hover:bg-cream-50 focus-visible:outline-2 focus-visible:outline-gold-500 disabled:cursor-default disabled:opacity-50"
        >
          <EraserIcon className="size-4" aria-hidden />
          ניקוי
        </button>
      </div>
    </div>
  );
}
