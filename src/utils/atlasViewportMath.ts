export const ATLAS_MIN_ZOOM = 0.15;
export const ATLAS_MAX_ZOOM = 8;

export interface AtlasPan {
  x: number;
  y: number;
}

export function clampAtlasZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  return Math.max(ATLAS_MIN_ZOOM, Math.min(ATLAS_MAX_ZOOM, zoom));
}

export function computePanToCenterNorm(
  zoom: number,
  normX: number,
  normY: number,
  stageW: number,
  stageH: number,
  vpW: number,
  vpH: number
): AtlasPan {
  return {
    x: vpW * 0.5 - normX * stageW * zoom,
    y: vpH * 0.5 - normY * stageH * zoom,
  };
}

export function computeFitView(
  stageW: number,
  stageH: number,
  vpW: number,
  vpH: number
): { zoom: number; pan: AtlasPan } {
  const availW = Math.max(120, vpW - 96);
  const availH = Math.max(120, vpH - 136);
  const fitZoom = clampAtlasZoom(
    Math.min(2.5, Math.min(availW / Math.max(1, stageW), availH / Math.max(1, stageH)))
  );
  return {
    zoom: fitZoom,
    pan: computePanToCenterNorm(fitZoom, 0.5, 0.5, stageW, stageH, vpW, vpH),
  };
}

export function computeZoomAtPointer(
  prevZoom: number,
  prevPan: AtlasPan,
  factor: number,
  pointerX: number,
  pointerY: number
): { zoom: number; pan: AtlasPan } {
  const nextZoom = clampAtlasZoom(prevZoom * factor);
  if (Math.abs(nextZoom - prevZoom) < 0.0001) {
    return { zoom: prevZoom, pan: prevPan };
  }
  const stageX = (pointerX - prevPan.x) / prevZoom;
  const stageY = (pointerY - prevPan.y) / prevZoom;
  return {
    zoom: nextZoom,
    pan: {
      x: pointerX - stageX * nextZoom,
      y: pointerY - stageY * nextZoom,
    },
  };
}
