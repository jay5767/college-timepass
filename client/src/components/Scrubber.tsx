import { useRef, useState } from "react";

interface ScrubberProps {
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  disabled?: boolean;
  pixelsPerStep?: number;
  className?: string;
  title?: string;
  onChange: (next: number) => void;
  onCommit?: (next: number) => void;
}

export function Scrubber({
  value,
  min,
  max,
  step = 1,
  unit,
  disabled = false,
  pixelsPerStep = 6,
  className = "",
  title = "Drag left or right to scrub value",
  onChange,
  onCommit,
}: ScrubberProps) {
  const [scrubbing, setScrubbing] = useState(false);
  const latestRef = useRef(value);

  const decimals = String(step).includes(".") ? String(step).split(".")[1]!.length : 0;

  const clampStep = (raw: number) => {
    const stepped = min + Math.round((raw - min) / step) * step;
    const rounded = Number(stepped.toFixed(decimals));
    return Math.min(max, Math.max(min, rounded));
  };

  const onDown = (e: React.PointerEvent<HTMLSpanElement>) => {
    if (disabled) return;
    e.preventDefault();
    const x0 = e.clientX;
    const v0 = value;
    latestRef.current = v0;
    setScrubbing(true);

    const move = (m: PointerEvent) => {
      const deltaSteps = Math.round((m.clientX - x0) / pixelsPerStep);
      const next = clampStep(v0 + deltaSteps * step);
      if (next !== latestRef.current) {
        latestRef.current = next;
        onChange(next);
      }
    };

    const up = () => {
      setScrubbing(false);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      onCommit?.(latestRef.current);
    };

    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };

  const display = decimals > 0 ? value.toFixed(decimals) : String(value);

  return (
    <span
      title={disabled ? undefined : title}
      onPointerDown={onDown}
      className={`value ${scrubbing ? "scrubbing" : ""} ${disabled ? "cursor-default" : ""} ${className}`.trim()}
    >
      {display}
      {unit ? ` ${unit}` : ""}
    </span>
  );
}
