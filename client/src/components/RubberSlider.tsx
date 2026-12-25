import { useEffect, useRef, useState } from "react";

interface RubberSliderProps {
  min: number;
  max: number;
  step?: number;
  value: number;
  disabled?: boolean;
  ariaLabel?: string;
  onDraftChange?: (next: number) => void;
  onCommit: (next: number) => void;
}

export function RubberSlider({
  min,
  max,
  step = 1,
  value,
  disabled = false,
  ariaLabel,
  onDraftChange,
  onCommit,
}: RubberSliderProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);
  const lastValRef = useRef(value);
  const snapTimerRef = useRef<number | null>(null);
  const [rubberPct, setRubberPct] = useState<number | null>(null);
  const [snap, setSnap] = useState(false);

  useEffect(() => {
    return () => {
      if (snapTimerRef.current !== null) window.clearTimeout(snapTimerRef.current);
    };
  }, []);

  const triggerSnap = () => {
    setSnap(true);
    if (snapTimerRef.current !== null) window.clearTimeout(snapTimerRef.current);
    snapTimerRef.current = window.setTimeout(() => {
      setSnap(false);
      snapTimerRef.current = null;
    }, 520);
  };

  const span = Math.max(1e-6, max - min);
  const basePct = Math.min(1, Math.max(0, (value - min) / span));
  const pct = rubberPct !== null ? rubberPct : basePct;
  const fillPct = Math.min(1, Math.max(0, pct));

  const quantize = (clampedPct: number) => {
    const rawVal = min + clampedPct * span;
    const stepped = min + Math.round((rawVal - min) / step) * step;
    // Avoid floating point drift for fractional steps
    const decimals = String(step).includes(".") ? String(step).split(".")[1]!.length : 0;
    const rounded = Number(stepped.toFixed(decimals));
    return Math.min(max, Math.max(min, rounded));
  };

  const computeAt = (clientX: number, rubber: boolean) => {
    const el = trackRef.current;
    if (!el) return { pct: basePct, val: value };
    const r = el.getBoundingClientRect();
    const raw = (clientX - r.left) / Math.max(1, r.width);
    const clamped = Math.min(Math.max(raw, 0), 1);
    const nextPct = rubber ? clamped + (raw - clamped) * 0.32 : clamped;
    return { pct: nextPct, val: quantize(clamped) };
  };

  return (
    <div
      className={`rubber-slider ${disabled ? "opacity-50 pointer-events-none" : ""}`}
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label={ariaLabel}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-disabled={disabled}
      onKeyDown={(e) => {
        if (disabled) return;
        let next: number | null = null;
        if (e.key === "ArrowRight" || e.key === "ArrowUp") next = Math.min(max, value + step);
        else if (e.key === "ArrowLeft" || e.key === "ArrowDown") next = Math.max(min, value - step);
        else if (e.key === "Home") next = min;
        else if (e.key === "End") next = max;
        if (next !== null) {
          e.preventDefault();
          triggerSnap();
          setRubberPct(null);
          onCommit(next);
        }
      }}
      onPointerDown={(e) => {
        if (disabled) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        draggingRef.current = true;
        lastValRef.current = value;
        if (snapTimerRef.current !== null) {
          window.clearTimeout(snapTimerRef.current);
          snapTimerRef.current = null;
        }
        setSnap(false);
        const { pct: p, val } = computeAt(e.clientX, true);
        setRubberPct(p);
        if (val !== lastValRef.current) {
          lastValRef.current = val;
          onDraftChange?.(val);
        }
      }}
      onPointerMove={(e) => {
        if (!draggingRef.current || disabled) return;
        const { pct: p, val } = computeAt(e.clientX, true);
        setRubberPct(p);
        if (val !== lastValRef.current) {
          lastValRef.current = val;
          onDraftChange?.(val);
        }
      }}
      onPointerUp={(e) => {
        if (!draggingRef.current) return;
        draggingRef.current = false;
        const { val } = computeAt(e.clientX, false);
        lastValRef.current = val;
        triggerSnap();
        setRubberPct(null);
        onCommit(val);
      }}
      onPointerCancel={() => {
        if (!draggingRef.current) return;
        draggingRef.current = false;
        triggerSnap();
        setRubberPct(null);
        onCommit(lastValRef.current);
      }}
    >
      <div ref={trackRef} className="rubber-track">
        <div
          className={snap ? "rubber-fill snap" : "rubber-fill"}
          style={{ width: `${fillPct * 100}%` }}
        />
        <span
          className={snap ? "rubber-thumb snap" : "rubber-thumb"}
          style={{ left: `${pct * 100}%` }}
        />
      </div>
    </div>
  );
}
