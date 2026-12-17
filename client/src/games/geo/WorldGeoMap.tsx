import { useMemo, useRef, useState, type PointerEvent, type WheelEvent } from "react";
import { geoGraticule10, geoNaturalEarth1, geoPath } from "d3-geo";
import { feature } from "topojson-client";
import type { Topology } from "topojson-specification";
import countriesAtlas from "world-atlas/countries-110m.json";
import { RotateCcw, ZoomIn, ZoomOut } from "lucide-react";

export interface GeoPinMarker {
  id: string;
  nickname: string;
  lat: number;
  lng: number;
  distanceKm?: number;
  isSelf?: boolean;
}

interface WorldGeoMapProps {
  interactive?: boolean;
  highlightIsoNumeric?: string | null;
  highlightCenter?: { lat: number; lng: number } | null;
  selectedPin?: { lat: number; lng: number } | null;
  onSelectPin?: (coords: { lat: number; lng: number }) => void;
  targetPin?: { lat: number; lng: number; label: string } | null;
  revealPins?: GeoPinMarker[];
  heightClass?: string;
}

const WIDTH = 900;
const HEIGHT = 460;

export function WorldGeoMap({
  interactive = false,
  highlightIsoNumeric = null,
  highlightCenter = null,
  selectedPin = null,
  onSelectPin,
  targetPin = null,
  revealPins = [],
  heightClass = "h-[280px] sm:h-[360px]",
}: WorldGeoMapProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragStartRef = useRef<{ x: number; y: number; tx: number; ty: number; moved: boolean } | null>(
    null
  );

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });

  const { countries, spherePath, graticulePath, projection, pathGen } = useMemo(() => {
    const topo = countriesAtlas as unknown as Topology;
    const fc = feature(topo, topo.objects.countries as Parameters<typeof feature>[1]) as unknown as GeoJSON.FeatureCollection;
    const proj = geoNaturalEarth1().fitExtent(
      [
        [16, 14],
        [WIDTH - 16, HEIGHT - 14],
      ],
      fc
    );
    const pg = geoPath(proj);
    const grat = pg(geoGraticule10()) ?? "";
    const sph = pg({ type: "Sphere" }) ?? "";
    return {
      countries: fc.features.map((f, idx) => ({
        id: String(f.id ?? idx),
        d: pg(f) ?? "",
      })),
      spherePath: sph,
      graticulePath: grat,
      projection: proj,
      pathGen: pg,
    };
  }, []);

  const clampPan = (nx: number, ny: number, scale: number) => {
    const maxOffsetX = (WIDTH * (scale - 1)) / 2 + 80;
    const maxOffsetY = (HEIGHT * (scale - 1)) / 2 + 60;
    return {
      x: Math.max(-maxOffsetX, Math.min(maxOffsetX, nx)),
      y: Math.max(-maxOffsetY, Math.min(maxOffsetY, ny)),
    };
  };

  const applyZoom = (nextZoom: number) => {
    const z = Math.max(1, Math.min(5, Number(nextZoom.toFixed(2))));
    setZoom(z);
    setPan((prev) => (z === 1 ? { x: 0, y: 0 } : clampPan(prev.x, prev.y, z)));
  };

  const handleWheel = (e: WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.25 : 0.8;
    applyZoom(zoom * factor);
  };

  const clientToGeo = (clientX: number, clientY: number): { lat: number; lng: number } | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    // Account for viewBox (900x460) and preserveAspectRatio xMidYMid meet
    const viewScale = Math.min(rect.width / WIDTH, rect.height / HEIGHT);
    const drawnW = WIDTH * viewScale;
    const drawnH = HEIGHT * viewScale;
    const offsetX = rect.left + (rect.width - drawnW) / 2;
    const offsetY = rect.top + (rect.height - drawnH) / 2;

    const svgX = (clientX - offsetX) / viewScale;
    const svgY = (clientY - offsetY) / viewScale;

    // Reverse zoom/pan transform anchored at map center
    const cx = WIDTH / 2;
    const cy = HEIGHT / 2;
    const mapX = (svgX - cx - pan.x) / zoom + cx;
    const mapY = (svgY - cy - pan.y) / zoom + cy;

    const coords = projection.invert?.([mapX, mapY]);
    if (!coords) return null;
    const [lng, lat] = coords;
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      return null;
    }
    return {
      lat: Number(lat.toFixed(3)),
      lng: Number(lng.toFixed(3)),
    };
  };

  const handlePointerDown = (e: PointerEvent<SVGSVGElement>) => {
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      tx: pan.x,
      ty: pan.y,
      moved: false,
    };
  };

  const handlePointerMove = (e: PointerEvent<SVGSVGElement>) => {
    const start = dragStartRef.current;
    if (!start) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (Math.hypot(dx, dy) > 5) {
      start.moved = true;
      if (zoom > 1) {
        setPan(clampPan(start.tx + dx, start.ty + dy, zoom));
      }
    }
  };

  const handlePointerUp = (e: PointerEvent<SVGSVGElement>) => {
    const start = dragStartRef.current;
    dragStartRef.current = null;
    if (!interactive || !onSelectPin) return;
    if (start?.moved) return;
    const geo = clientToGeo(e.clientX, e.clientY);
    if (geo) onSelectPin(geo);
  };

  const projPoint = (lat: number, lng: number): [number, number] | null => {
    return projection([lng, lat]) ?? null;
  };

  const highlightDot = highlightCenter ? projPoint(highlightCenter.lat, highlightCenter.lng) : null;
  const selDot = selectedPin ? projPoint(selectedPin.lat, selectedPin.lng) : null;
  const tgtDot = targetPin ? projPoint(targetPin.lat, targetPin.lng) : null;

  return (
    <div className="relative rounded-2xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden select-none">
      <div className="absolute top-2.5 right-2.5 z-10 flex items-center gap-1.5 bg-[var(--bg)]/90 border border-[var(--border)] rounded-xl p-1 backdrop-blur-sm">
        <button
          type="button"
          onClick={() => applyZoom(zoom * 1.4)}
          aria-label="Zoom in map"
          className="w-7 h-7 rounded-lg hover:bg-[var(--surface)] inline-flex items-center justify-center text-[var(--text)]"
        >
          <ZoomIn className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => applyZoom(zoom / 1.4)}
          aria-label="Zoom out map"
          className="w-7 h-7 rounded-lg hover:bg-[var(--surface)] inline-flex items-center justify-center text-[var(--text)]"
        >
          <ZoomOut className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => {
            setZoom(1);
            setPan({ x: 0, y: 0 });
          }}
          aria-label="Reset map zoom"
          className="w-7 h-7 rounded-lg hover:bg-[var(--surface)] inline-flex items-center justify-center text-[var(--text)]"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
      </div>

      <svg
        ref={svgRef}
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        data-testid="geo-world-map"
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        className={`w-full ${heightClass} ${interactive ? "cursor-crosshair" : zoom > 1 ? "cursor-grab" : "cursor-default"}`}
        aria-label="World map"
      >
        <g transform={`translate(${WIDTH / 2 + pan.x}, ${HEIGHT / 2 + pan.y}) scale(${zoom}) translate(${-WIDTH / 2}, ${-HEIGHT / 2})`}>
          {/* Ocean Sphere */}
          <path
            d={spherePath}
            className="fill-[var(--bg)] stroke-[var(--border)]"
            strokeWidth={1.2 / zoom}
          />
          {/* Graticule grid */}
          <path
            d={graticulePath}
            fill="none"
            className="stroke-[var(--border)]"
            strokeOpacity={0.45}
            strokeWidth={0.5 / zoom}
          />
          {/* Countries */}
          {countries.map((c) => {
            const highlighted = Boolean(highlightIsoNumeric && c.id === highlightIsoNumeric);
            return (
              <path
                key={c.id}
                d={c.d}
                className={
                  highlighted
                    ? "fill-emerald-500/80 stroke-emerald-300 dark:fill-emerald-400/80"
                    : "fill-zinc-300/80 dark:fill-zinc-700/85 stroke-[var(--bg)] hover:fill-zinc-400/90 dark:hover:fill-zinc-600 transition-colors"
                }
                strokeWidth={(highlighted ? 1.5 : 0.6) / zoom}
              />
            );
          })}

          {/* Capital microstate pulsing locator dot when highlighted */}
          {highlightDot && highlightIsoNumeric && (
            <circle
              cx={highlightDot[0]}
              cy={highlightDot[1]}
              r={5 / zoom}
              fill="none"
              stroke="#10b981"
              strokeWidth={1.8 / zoom}
            />
          )}

          {/* Geodesic dashed reveal lines */}
          {targetPin &&
            revealPins.map((pin) => {
              const linePath =
                pathGen({
                  type: "Feature",
                  properties: {},
                  geometry: {
                    type: "LineString",
                    coordinates: [
                      [pin.lng, pin.lat],
                      [targetPin.lng, targetPin.lat],
                    ],
                  },
                }) ?? "";
              return (
                <path
                  key={`line-${pin.id}`}
                  d={linePath}
                  fill="none"
                  stroke={pin.isSelf ? "#0ea5e9" : "#f59e0b"}
                  strokeWidth={1.8 / zoom}
                  strokeDasharray={`${4 / zoom} ${3 / zoom}`}
                  opacity={0.9}
                />
              );
            })}

          {/* Player pins on reveal */}
          {revealPins.map((pin) => {
            const pt = projPoint(pin.lat, pin.lng);
            if (!pt) return null;
            const fill = pin.isSelf ? "#0ea5e9" : "#f59e0b";
            return (
              <g key={`pin-${pin.id}`}>
                <circle
                  cx={pt[0]}
                  cy={pt[1]}
                  r={5.5 / zoom}
                  fill={fill}
                  stroke="#ffffff"
                  strokeWidth={1.4 / zoom}
                />
                <text
                  x={pt[0] + 7 / zoom}
                  y={pt[1] + 3 / zoom}
                  fontSize={10 / zoom}
                  fontWeight={700}
                  fill={fill}
                >
                  {pin.nickname}
                </text>
              </g>
            );
          })}

          {/* Pending / self selected pin during PLAY */}
          {!targetPin && selDot && (
            <g data-testid="geo-selected-pin">
              <circle
                cx={selDot[0]}
                cy={selDot[1]}
                r={10 / zoom}
                fill="rgba(14, 165, 233, 0.25)"
              />
              <circle
                cx={selDot[0]}
                cy={selDot[1]}
                r={5.5 / zoom}
                fill="#0ea5e9"
                stroke="#ffffff"
                strokeWidth={1.5 / zoom}
              />
            </g>
          )}

          {/* True target pin on Reveal */}
          {tgtDot && targetPin && (
            <g data-testid="geo-target-pin">
              <circle
                cx={tgtDot[0]}
                cy={tgtDot[1]}
                r={13 / zoom}
                fill="rgba(16, 185, 129, 0.25)"
              />
              <circle
                cx={tgtDot[0]}
                cy={tgtDot[1]}
                r={6.5 / zoom}
                fill="#10b981"
                stroke="#ffffff"
                strokeWidth={1.8 / zoom}
              />
              <text
                x={tgtDot[0] + 9 / zoom}
                y={tgtDot[1] - 6 / zoom}
                fontSize={11 / zoom}
                fontWeight={800}
                fill="#10b981"
              >
                {targetPin.label}
              </text>
            </g>
          )}
        </g>
      </svg>
    </div>
  );
}
