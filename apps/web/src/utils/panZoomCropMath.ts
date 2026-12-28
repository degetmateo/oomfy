export interface Size2D {
  width: number;
  height: number;
}

export interface Point2D {
  x: number;
  y: number;
}

export interface PanZoomState {
  x: number;
  y: number;
  zoom: number;
}

export interface NaturalCropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const MIN_PAN_ZOOM = 1;
export const MAX_PAN_ZOOM = 4;

export function clampZoom(zoom: number): number {
  return Math.max(MIN_PAN_ZOOM, Math.min(MAX_PAN_ZOOM, zoom));
}

export function computeFixedFrameSize(stage: Size2D, aspectRatio: number, padding = 24): Size2D {
  const safeRatio = aspectRatio > 0 ? aspectRatio : 1;
  const availW = Math.max(120, stage.width - padding * 2);
  const availH = Math.max(60, stage.height - padding * 2);
  let width = availW;
  let height = width / safeRatio;
  if (height > availH) {
    height = availH;
    width = height * safeRatio;
  }
  return {
    width: Math.max(1, Math.round(width)),
    height: Math.max(1, Math.round(height)),
  };
}

export function computeCoverScale(natural: Size2D, frame: Size2D, zoom: number): number {
  if (natural.width <= 0 || natural.height <= 0 || frame.width <= 0 || frame.height <= 0) {
    return 1;
  }
  const baseScale = Math.max(frame.width / natural.width, frame.height / natural.height);
  return baseScale * clampZoom(zoom);
}

export function clampPanOffset(
  offset: Point2D,
  natural: Size2D,
  frame: Size2D,
  zoom: number
): Point2D {
  const scale = computeCoverScale(natural, frame, zoom);
  const maxX = Math.max(0, (natural.width * scale - frame.width) / 2);
  const maxY = Math.max(0, (natural.height * scale - frame.height) / 2);
  return {
    x: Math.max(-maxX, Math.min(maxX, offset.x)) || 0,
    y: Math.max(-maxY, Math.min(maxY, offset.y)) || 0,
  };
}

export function zoomAroundPoint(
  state: PanZoomState,
  nextZoom: number,
  focalOffset: Point2D,
  natural: Size2D,
  frame: Size2D
): PanZoomState {
  const z = clampZoom(nextZoom);
  const currentZ = clampZoom(state.zoom);
  const ratio = z / currentZ;
  const rawX = focalOffset.x - (focalOffset.x - state.x) * ratio;
  const rawY = focalOffset.y - (focalOffset.y - state.y) * ratio;
  const clamped = clampPanOffset({ x: rawX, y: rawY }, natural, frame, z);
  return { x: clamped.x, y: clamped.y, zoom: z };
}

export function computePanZoomSourceRect(
  natural: Size2D,
  frame: Size2D,
  offset: Point2D,
  zoom: number
): NaturalCropRect {
  const scale = computeCoverScale(natural, frame, zoom);
  const imgW = natural.width * scale;
  const imgH = natural.height * scale;
  const cropLeftPx = (imgW - frame.width) / 2 - offset.x;
  const cropTopPx = (imgH - frame.height) / 2 - offset.y;

  const rawX = Math.round(cropLeftPx / scale);
  const rawY = Math.round(cropTopPx / scale);
  const x = Math.max(0, Math.min(natural.width - 1, rawX));
  const y = Math.max(0, Math.min(natural.height - 1, rawY));
  const width = Math.max(1, Math.min(natural.width - x, Math.round(frame.width / scale)));
  const height = Math.max(1, Math.min(natural.height - y, Math.round(frame.height / scale)));
  return { x, y, width, height };
}

export function computeForcedOutputSize(
  srcRect: NaturalCropRect,
  aspectRatio: number,
  maxOutput: Size2D
): Size2D {
  const safeRatio = aspectRatio > 0 ? aspectRatio : 1;
  let height = Math.max(1, Math.min(maxOutput.height, Math.round(srcRect.height)));
  let width = Math.max(1, Math.round(height * safeRatio));
  if (width > maxOutput.width) {
    width = Math.max(1, maxOutput.width);
    height = Math.max(1, Math.round(width / safeRatio));
  }
  return { width, height };
}
