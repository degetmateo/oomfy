import { describe, it, expect } from 'vitest';
import {
  MIN_PAN_ZOOM,
  MAX_PAN_ZOOM,
  clampZoom,
  computeFixedFrameSize,
  computeCoverScale,
  clampPanOffset,
  zoomAroundPoint,
  computePanZoomSourceRect,
  computeForcedOutputSize,
} from './panZoomCropMath.js';

describe('panZoomCropMath', () => {
  it('computes exact 1:1 and 3:1 fixed frames for desktop and mobile stages', () => {
    expect(computeFixedFrameSize({ width: 620, height: 360 }, 1)).toEqual({ width: 312, height: 312 });
    const desktopBanner = computeFixedFrameSize({ width: 620, height: 360 }, 3);
    expect(desktopBanner).toEqual({ width: 572, height: 191 });
    expect(Math.abs(desktopBanner.width / desktopBanner.height - 3)).toBeLessThan(0.02);

    expect(computeFixedFrameSize({ width: 360, height: 420 }, 1)).toEqual({ width: 312, height: 312 });
    expect(computeFixedFrameSize({ width: 360, height: 420 }, 3)).toEqual({ width: 312, height: 104 });
  });

  it('clamps pan offset so the image always covers the fixed frame without gaps', () => {
    const natural = { width: 800, height: 600 };
    const frame = { width: 480, height: 360 };
    expect(computeCoverScale(natural, frame, 1)).toBeCloseTo(0.6, 5);
    expect(clampPanOffset({ x: 50, y: -40 }, natural, frame, 1)).toEqual({ x: 0, y: 0 });

    const zoomed = clampPanOffset({ x: 999, y: -999 }, natural, frame, 2);
    // At zoom=2, scale=1.2 => rendered=960x720 => maxX=240, maxY=180
    expect(zoomed).toEqual({ x: 240, y: -180 });
  });

  it('zooms around focal point within bounds and clamps zoom range', () => {
    const natural = { width: 800, height: 600 };
    const frame = { width: 400, height: 400 };
    const base = { x: 0, y: 0, zoom: 1 };

    expect(zoomAroundPoint(base, 0.2, { x: 50, y: 50 }, natural, frame).zoom).toBe(MIN_PAN_ZOOM);
    expect(zoomAroundPoint(base, 10, { x: 50, y: 50 }, natural, frame).zoom).toBe(MAX_PAN_ZOOM);

    const zoomed = zoomAroundPoint(base, 2, { x: 50, y: -25 }, natural, frame);
    expect(zoomed.zoom).toBe(2);
    // With focal (50,-25) and ratio 2, raw offset is (-50, 25), well inside bounds
    expect(zoomed.x).toBeCloseTo(-50, 5);
    expect(zoomed.y).toBeCloseTo(25, 5);
  });

  it('maps centered, panned, and zoomed states to natural image pixel rects', () => {
    const natural = { width: 1200, height: 600 };
    const frame = { width: 300, height: 300 };

    // Cover scale = 300/600 = 0.5 => rendered = 600x300, centered crop = x:300, y:0, w:600, h:600
    expect(computePanZoomSourceRect(natural, frame, { x: 0, y: 0 }, 1)).toEqual({
      x: 300, y: 0, width: 600, height: 600,
    });

    // Pan image right (+50px) => crop window moves left by 50/0.5 = 100 natural px
    expect(computePanZoomSourceRect(natural, frame, { x: 50, y: 0 }, 1)).toEqual({
      x: 200, y: 0, width: 600, height: 600,
    });

    // Zoom 2x => scale = 1.0 => crop = 300x300 centered => x:450, y:150
    expect(computePanZoomSourceRect(natural, frame, { x: 0, y: 0 }, 2)).toEqual({
      x: 450, y: 150, width: 300, height: 300,
    });
  });

  it('enforces exact forced output aspect ratios without upscaling', () => {
    expect(
      computeForcedOutputSize({ x: 0, y: 0, width: 1200, height: 1200 }, 1, { width: 800, height: 800 })
    ).toEqual({ width: 800, height: 800 });

    expect(
      computeForcedOutputSize({ x: 0, y: 0, width: 400, height: 400 }, 1, { width: 800, height: 800 })
    ).toEqual({ width: 400, height: 400 });

    expect(
      computeForcedOutputSize({ x: 0, y: 0, width: 2400, height: 800 }, 3, { width: 1500, height: 500 })
    ).toEqual({ width: 1500, height: 500 });

    expect(
      computeForcedOutputSize({ x: 0, y: 0, width: 900, height: 300 }, 3, { width: 1500, height: 500 })
    ).toEqual({ width: 900, height: 300 });
  });

  it('clamps zoom values to [MIN_PAN_ZOOM, MAX_PAN_ZOOM]', () => {
    expect(clampZoom(0)).toBe(MIN_PAN_ZOOM);
    expect(clampZoom(2.5)).toBe(2.5);
    expect(clampZoom(99)).toBe(MAX_PAN_ZOOM);
  });
});
