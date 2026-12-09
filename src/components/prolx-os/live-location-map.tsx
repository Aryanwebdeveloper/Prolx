"use client";

import { useMemo, useState } from "react";
import { Crosshair, Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";

const TILE_SIZE = 256;

function latLngToWorldPx(lat: number, lng: number, zoom: number) {
  const scale = TILE_SIZE * Math.pow(2, zoom);
  const x = ((lng + 180) / 360) * scale;
  const sinLat = Math.sin((lat * Math.PI) / 180);
  const y = (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * scale;
  return { x, y };
}

function worldPxToLatLng(x: number, y: number, zoom: number) {
  const scale = TILE_SIZE * Math.pow(2, zoom);
  const lng = (x / scale) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * y) / scale;
  const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  return { lat, lng };
}

function metersPerPixel(lat: number, zoom: number): number {
  return (156543.03392 * Math.cos((lat * Math.PI) / 180)) / Math.pow(2, zoom);
}

export function LiveLocationMap({
  officeLat,
  officeLng,
  officeName,
  entryRadiusM = 150,
  exitRadiusM = 400,
  employeeLat = null,
  employeeLng = null,
  employeeAccuracyM = null,
  distanceMeters = null,
  interactiveOfficePicker = false,
  onPickOfficeCoords,
  height = 280,
}: {
  officeLat: number;
  officeLng: number;
  officeName: string;
  entryRadiusM?: number;
  exitRadiusM?: number;
  employeeLat?: number | null;
  employeeLng?: number | null;
  employeeAccuracyM?: number | null;
  distanceMeters?: number | null;
  interactiveOfficePicker?: boolean;
  onPickOfficeCoords?: (lat: number, lng: number) => void;
  height?: number;
}) {
  const initialZoom = useMemo(() => {
    if (distanceMeters != null && distanceMeters > 5000) return 11;
    if (distanceMeters != null && distanceMeters > 1000) return 14;
    if (exitRadiusM >= 350) return 15;
    return 16;
  }, [distanceMeters, exitRadiusM]);

  const [zoom, setZoom] = useState(initialZoom);
  const viewWidth = 640;
  const viewHeight = height;

  const centerLat =
    employeeLat != null && distanceMeters != null && distanceMeters <= 2500
      ? (officeLat + employeeLat) / 2
      : officeLat;
  const centerLng =
    employeeLng != null && distanceMeters != null && distanceMeters <= 2500
      ? (officeLng + employeeLng) / 2
      : officeLng;

  const centerWorld = useMemo(
    () => latLngToWorldPx(centerLat, centerLng, zoom),
    [centerLat, centerLng, zoom]
  );

  const mpp = useMemo(() => metersPerPixel(centerLat, zoom), [centerLat, zoom]);

  const project = (lat: number, lng: number) => {
    const pt = latLngToWorldPx(lat, lng, zoom);
    return {
      x: viewWidth / 2 + (pt.x - centerWorld.x),
      y: viewHeight / 2 + (pt.y - centerWorld.y),
    };
  };

  const officePt = project(officeLat, officeLng);
  const employeePt =
    employeeLat != null && employeeLng != null ? project(employeeLat, employeeLng) : null;

  const entryPx = Math.max(4, entryRadiusM / mpp);
  const exitPx = Math.max(6, exitRadiusM / mpp);
  const accPx = employeeAccuracyM != null ? Math.max(4, employeeAccuracyM / mpp) : 0;

  // Compute only the OSM tiles visible in the current viewport (cached by browser, zero continuous reloads)
  const tiles = useMemo(() => {
    const maxTile = Math.pow(2, zoom);
    const minTileX = Math.floor((centerWorld.x - viewWidth / 2) / TILE_SIZE);
    const maxTileX = Math.floor((centerWorld.x + viewWidth / 2) / TILE_SIZE);
    const minTileY = Math.floor((centerWorld.y - viewHeight / 2) / TILE_SIZE);
    const maxTileY = Math.floor((centerWorld.y + viewHeight / 2) / TILE_SIZE);

    const list: Array<{ key: string; url: string; left: number; top: number }> = [];
    for (let tx = minTileX; tx <= maxTileX; tx++) {
      for (let ty = minTileY; ty <= maxTileY; ty++) {
        if (ty < 0 || ty >= maxTile) continue;
        const wrappedX = ((tx % maxTile) + maxTile) % maxTile;
        const left = viewWidth / 2 + (tx * TILE_SIZE - centerWorld.x);
        const top = viewHeight / 2 + (ty * TILE_SIZE - centerWorld.y);
        list.push({
          key: `${zoom}-${tx}-${ty}`,
          url: `https://tile.openstreetmap.org/${zoom}/${wrappedX}/${ty}.png`,
          left,
          top,
        });
      }
    }
    return list;
  }, [centerWorld.x, centerWorld.y, viewHeight, zoom]);

  function handleMapClick(e: React.MouseEvent<SVGSVGElement>) {
    if (!interactiveOfficePicker || !onPickOfficeCoords) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = ((e.clientX - rect.left) / rect.width) * viewWidth;
    const clickY = ((e.clientY - rect.top) / rect.height) * viewHeight;
    const worldX = centerWorld.x + (clickX - viewWidth / 2);
    const worldY = centerWorld.y + (clickY - viewHeight / 2);
    const picked = worldPxToLatLng(worldX, worldY, zoom);
    onPickOfficeCoords(
      Number(picked.lat.toFixed(6)),
      Number(picked.lng.toFixed(6))
    );
  }

  return (
    <div className="relative overflow-hidden rounded-xl border bg-slate-100 select-none">
      {/* Tile + SVG geospatial viewport */}
      <div
        className="relative w-full overflow-hidden"
        style={{ height: `${height}px` }}
      >
        <div
          className="relative mx-auto h-full w-full"
          style={{ maxWidth: `${viewWidth}px` }}
        >
          {tiles.map((t) => (
            <img
              key={t.key}
              src={t.url}
              alt=""
              loading="lazy"
              decoding="async"
              draggable={false}
              className="pointer-events-none absolute h-[256px] w-[256px] max-w-none"
              style={{ left: `${t.left}px`, top: `${t.top}px` }}
            />
          ))}

          <svg
            viewBox={`0 0 ${viewWidth} ${viewHeight}`}
            className={`absolute inset-0 h-full w-full ${interactiveOfficePicker ? "cursor-crosshair" : ""}`}
            onClick={handleMapClick}
            role="img"
            aria-label={`Location map for ${officeName}`}
          >
            {/* Exit geofence circle */}
            <circle
              cx={officePt.x}
              cy={officePt.y}
              r={exitPx}
              fill="rgba(245, 158, 11, 0.08)"
              stroke="#d97706"
              strokeWidth="1.5"
              strokeDasharray="6 4"
            />
            {/* Entry geofence circle */}
            <circle
              cx={officePt.x}
              cy={officePt.y}
              r={entryPx}
              fill="rgba(0, 140, 131, 0.14)"
              stroke="#008C83"
              strokeWidth="2"
            />

            {/* Employee GPS uncertainty circle */}
            {employeePt && accPx > 0 && (
              <circle
                cx={employeePt.x}
                cy={employeePt.y}
                r={accPx}
                fill="rgba(37, 99, 235, 0.12)"
                stroke="#2563eb"
                strokeWidth="1.5"
                strokeDasharray="4 3"
              />
            )}

            {/* Distance line between office and employee */}
            {employeePt && (
              <line
                x1={officePt.x}
                y1={officePt.y}
                x2={employeePt.x}
                y2={employeePt.y}
                stroke="#101828"
                strokeWidth="1.5"
                strokeDasharray="3 3"
                opacity="0.7"
              />
            )}

            {/* Official Office Marker */}
            <g transform={`translate(${officePt.x}, ${officePt.y})`}>
              <circle r="7" fill="#008C83" stroke="#ffffff" strokeWidth="2.5" />
              <text
                y="-11"
                textAnchor="middle"
                fontSize="11"
                fontWeight="700"
                fill="#101828"
                paintOrder="stroke"
                stroke="#ffffff"
                strokeWidth="3"
              >
                {officeName}
              </text>
            </g>

            {/* Employee Latest Observed Marker */}
            {employeePt && (
              <g transform={`translate(${employeePt.x}, ${employeePt.y})`}>
                <circle r="6" fill="#2563eb" stroke="#ffffff" strokeWidth="2.5" />
                <text
                  y="18"
                  textAnchor="middle"
                  fontSize="10"
                  fontWeight="700"
                  fill="#1d4ed8"
                  paintOrder="stroke"
                  stroke="#ffffff"
                  strokeWidth="3"
                >
                  You{employeeAccuracyM != null ? ` (±${employeeAccuracyM}m)` : ""}
                </text>
              </g>
            )}
          </svg>
        </div>
      </div>

      {/* Zoom Controls */}
      <div className="absolute right-2.5 top-2.5 flex flex-col gap-1">
        <Button
          type="button"
          size="icon"
          variant="secondary"
          className="h-7 w-7 bg-white/95 shadow-sm"
          onClick={() => setZoom((z) => Math.min(18, z + 1))}
          aria-label="Zoom in"
        >
          <Plus className="h-3.5 w-3.5" />
        </Button>
        <Button
          type="button"
          size="icon"
          variant="secondary"
          className="h-7 w-7 bg-white/95 shadow-sm"
          onClick={() => setZoom((z) => Math.max(10, z - 1))}
          aria-label="Zoom out"
        >
          <Minus className="h-3.5 w-3.5" />
        </Button>
        <Button
          type="button"
          size="icon"
          variant="secondary"
          className="h-7 w-7 bg-white/95 shadow-sm"
          onClick={() => setZoom(initialZoom)}
          aria-label="Reset zoom"
        >
          <Crosshair className="h-3.5 w-3.5" />
        </Button>
      </div>

      {/* Legend & Attribution */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t bg-card/95 px-3 py-1.5 text-[11px] text-muted-foreground">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-[#008C83]" />
            Office ({entryRadiusM}m entry / {exitRadiusM}m exit)
          </span>
          {employeePt && (
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full bg-blue-600" />
              Observed Position{employeeAccuracyM != null ? ` (±${employeeAccuracyM}m uncertainty)` : ""}
            </span>
          )}
          {interactiveOfficePicker && (
            <span className="font-medium text-[#008C83]">Click map to reposition office pin</span>
          )}
        </div>
        <a
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noopener noreferrer"
          className="text-[10px] underline hover:text-foreground"
        >
          © OpenStreetMap contributors
        </a>
      </div>
    </div>
  );
}
