export const SINGLE_MEDIA_EXPAND_MAX_HEIGHT = 460;
export const SINGLE_MEDIA_EXPAND_MAX_HEIGHT_COMPACT = 240;

export interface SingleMediaDimensions {
  width?: number;
  height?: number;
  aspectRatio?: number;
}

export interface SingleMediaSizing {
  shouldExpand: boolean;
  targetWidthPx?: number;
  aspectRatio?: number;
}

function toPositiveFinite(value?: number): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined;
}

export function computeSingleMediaSizing(
  dims: SingleMediaDimensions,
  compact = false
): SingleMediaSizing {
  const width = toPositiveFinite(dims.width);
  const height = toPositiveFinite(dims.height);
  const aspectRatio =
    toPositiveFinite(dims.aspectRatio) ??
    (width && height ? Number((width / height).toFixed(4)) : undefined);

  if (!height || !aspectRatio) {
    return { shouldExpand: false, aspectRatio };
  }

  const expandMaxHeight = compact
    ? SINGLE_MEDIA_EXPAND_MAX_HEIGHT_COMPACT
    : SINGLE_MEDIA_EXPAND_MAX_HEIGHT;

  if (height >= expandMaxHeight) {
    return { shouldExpand: false, aspectRatio };
  }

  return {
    shouldExpand: true,
    targetWidthPx: Math.round(expandMaxHeight * aspectRatio),
    aspectRatio,
  };
}
