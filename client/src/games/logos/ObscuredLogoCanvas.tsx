import { useEffect, useRef } from "react";

export type ConcreteObscuringStyle = "none" | "blur" | "pixelate" | "zoom_out" | "partial_reveal";

interface ObscuredLogoCanvasProps {
  svgPath: string;
  brandColor: string;
  obscuring: ConcreteObscuringStyle;
  /** Progress from 0.0 (heavily obscured) to 1.0 (completely sharp). */
  clarity: number;
  focalPoint: { x: number; y: number };
  revealed: boolean;
  label?: string;
}

function getSafeBrandInk(hex: string): string {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return "#111111";
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  // Ensure contrast on crisp white logo stage
  if (lum > 0.82) return "#18181b";
  return `#${clean}`;
}

export function ObscuredLogoCanvas({
  svgPath,
  brandColor,
  obscuring,
  clarity,
  focalPoint,
  revealed,
  label = "Mystery Brand Logo",
}: ObscuredLogoCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const clampedClarity = revealed ? 1 : Math.max(0, Math.min(1, clarity));
  const ink = getSafeBrandInk(brandColor);

  // Pixelate renders SVG path onto an offscreen canvas at low resolution, then scales crisply
  useEffect(() => {
    if (obscuring !== "pixelate" || revealed) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const size = 240;
    const sampleSize = Math.max(5, Math.min(140, Math.round(5 + Math.pow(clampedClarity, 1.9) * 115)));

    const offscreen = document.createElement("canvas");
    offscreen.width = sampleSize;
    offscreen.height = sampleSize;
    const octx = offscreen.getContext("2d");
    if (!octx) return;

    octx.fillStyle = "#ffffff";
    octx.fillRect(0, 0, sampleSize, sampleSize);

    const pad = sampleSize * 0.16;
    const scale = (sampleSize - pad * 2) / 24;
    octx.save();
    octx.translate(pad, pad);
    octx.scale(scale, scale);
    octx.fillStyle = ink;
    try {
      const path2d = new Path2D(svgPath);
      octx.fill(path2d);
    } catch {
      // Fallback block if Path2D fails in unusual runtimes
      octx.fillRect(4, 4, 16, 16);
    }
    octx.restore();

    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(offscreen, 0, 0, size, size);
  }, [obscuring, revealed, clampedClarity, svgPath, ink]);

  if (
    revealed ||
    obscuring === "none" ||
    (obscuring === "pixelate" && clampedClarity >= 0.98)
  ) {
    return (
      <div
        className="relative w-44 h-44 sm:w-52 sm:h-52 rounded-2xl border-2 border-zinc-200 dark:border-zinc-700 bg-white flex items-center justify-center p-7 shadow-inner overflow-hidden"
        aria-label={label}
      >
        <svg viewBox="0 0 24 24" className="w-full h-full" role="img" aria-label={label}>
          <path d={svgPath} fill={ink} />
        </svg>
      </div>
    );
  }

  if (obscuring === "pixelate") {
    return (
      <div
        className="relative w-44 h-44 sm:w-52 sm:h-52 rounded-2xl border-2 border-zinc-200 dark:border-zinc-700 bg-white flex items-center justify-center overflow-hidden shadow-inner"
        aria-label="Obscured logo"
      >
        <canvas
          ref={canvasRef}
          width={240}
          height={240}
          className="w-full h-full"
          style={{ imageRendering: "pixelated" }}
        />
      </div>
    );
  }

  if (obscuring === "blur") {
    const blurPx = Math.max(0, (1 - Math.pow(clampedClarity, 0.85)) * 22);
    const scale = 1 + (1 - clampedClarity) * 0.14;
    return (
      <div
        className="relative w-44 h-44 sm:w-52 sm:h-52 rounded-2xl border-2 border-zinc-200 dark:border-zinc-700 bg-white flex items-center justify-center p-7 overflow-hidden shadow-inner"
        aria-label="Obscured logo"
      >
        <svg
          viewBox="0 0 24 24"
          className="w-full h-full transition-[filter] duration-75"
          style={{
            filter: `blur(${blurPx.toFixed(1)}px)`,
            transform: `scale(${scale.toFixed(3)})`,
          }}
        >
          <path d={svgPath} fill={ink} />
        </svg>
      </div>
    );
  }

  if (obscuring === "zoom_out") {
    const zoomScale = 1 + Math.pow(1 - clampedClarity, 1.35) * 4.8;
    return (
      <div
        className="relative w-44 h-44 sm:w-52 sm:h-52 rounded-2xl border-2 border-zinc-200 dark:border-zinc-700 bg-white flex items-center justify-center p-7 overflow-hidden shadow-inner"
        aria-label="Obscured logo"
      >
        <svg
          viewBox="0 0 24 24"
          className="w-full h-full"
          style={{
            transform: `scale(${zoomScale.toFixed(3)})`,
            transformOrigin: `${focalPoint.x}% ${focalPoint.y}%`,
          }}
        >
          <path d={svgPath} fill={ink} />
        </svg>
      </div>
    );
  }

  // partial_reveal: expanding iris spotlight mask over subtle patterned curtain
  const cx = (focalPoint.x / 100) * 24;
  const cy = (focalPoint.y / 100) * 24;
  const radius = 3.2 + Math.pow(clampedClarity, 1.25) * 21.5;

  return (
    <div
      className="relative w-44 h-44 sm:w-52 sm:h-52 rounded-2xl border-2 border-zinc-200 dark:border-zinc-700 bg-white flex items-center justify-center p-7 overflow-hidden shadow-inner"
      aria-label="Obscured logo"
    >
      <svg viewBox="0 0 24 24" className="w-full h-full">
        <defs>
          <clipPath id="logo-spotlight-clip">
            <circle cx={cx} cy={cy} r={radius} />
          </clipPath>
        </defs>
        <g clipPath="url(#logo-spotlight-clip)">
          <path d={svgPath} fill={ink} />
        </g>
        <circle
          cx={cx}
          cy={cy}
          r={radius}
          fill="none"
          stroke="#f59e0b"
          strokeWidth="0.45"
          strokeDasharray="1.2 1.2"
          opacity={clampedClarity < 0.92 ? 0.85 : 0}
        />
      </svg>
    </div>
  );
}
