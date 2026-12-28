import { useCallback, useEffect, useRef, useState } from 'react';
import {
  clampPanOffset,
  clampZoom,
  PanZoomState,
  Point2D,
  Size2D,
  zoomAroundPoint,
} from '../utils/panZoomCropMath.js';

interface Options {
  naturalSize: Size2D | null;
  frameSize: Size2D;
  isReady: boolean;
  enableWheelZoom: boolean;
}

const DEFAULT_STATE: PanZoomState = { x: 0, y: 0, zoom: 1 };

function pointerDist(a: Point2D, b: Point2D): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function usePanZoomInteraction({ naturalSize, frameSize, isReady, enableWheelZoom }: Options) {
  const [transform, setTransform] = useState<PanZoomState>(DEFAULT_STATE);
  const [isDragging, setIsDragging] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const pointersRef = useRef<Map<number, Point2D>>(new Map());
  const stateRef = useRef<PanZoomState>(DEFAULT_STATE);
  const natRef = useRef<Size2D | null>(naturalSize);
  const frameRef = useRef<Size2D>(frameSize);
  stateRef.current = transform;
  natRef.current = naturalSize;
  frameRef.current = frameSize;

  useEffect(() => {
    if (!naturalSize) return;
    setTransform((prev) => {
      const clamped = clampPanOffset({ x: prev.x, y: prev.y }, naturalSize, frameSize, prev.zoom);
      return clamped.x === prev.x && clamped.y === prev.y ? prev : { ...prev, x: clamped.x, y: clamped.y };
    });
  }, [naturalSize, frameSize]);

  const setZoomCentered = useCallback((nextZoom: number) => {
    const nat = natRef.current;
    if (!nat) return;
    setTransform((prev) => zoomAroundPoint(prev, nextZoom, { x: 0, y: 0 }, nat, frameRef.current));
  }, []);

  const stepZoom = useCallback((delta: number) => {
    setZoomCentered(clampZoom(stateRef.current.zoom + delta));
  }, [setZoomCentered]);

  const reset = useCallback(() => {
    pointersRef.current.clear();
    setIsDragging(false);
    setTransform(DEFAULT_STATE);
  }, []);

  useEffect(() => {
    if (!enableWheelZoom || !isReady) return;
    const el = stageRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      const nat = natRef.current;
      if (!nat || e.deltaY === 0) return;
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const focal = { x: e.clientX - (rect.left + rect.width / 2), y: e.clientY - (rect.top + rect.height / 2) };
      const deltaY = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
      const clamped = Math.max(-150, Math.min(150, deltaY));
      const factor = Math.exp(-clamped * 0.0012);
      setTransform((prev) => zoomAroundPoint(prev, prev.zoom * factor, focal, nat, frameRef.current));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [enableWheelZoom, isReady, naturalSize]);

  const onPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (!natRef.current || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    setIsDragging(true);
  }, []);

  const onPointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const nat = natRef.current;
    const prevPt = pointersRef.current.get(e.pointerId);
    if (!nat || !prevPt) return;

    if (pointersRef.current.size === 1) {
      const dx = e.clientX - prevPt.x;
      const dy = e.clientY - prevPt.y;
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      setTransform((prev) => ({
        ...prev,
        ...clampPanOffset({ x: prev.x + dx, y: prev.y + dy }, nat, frameRef.current, prev.zoom),
      }));
      return;
    }

    const pts = Array.from(pointersRef.current.entries());
    const other = pts.find(([id]) => id !== e.pointerId);
    if (!other || !stageRef.current) return;
    const nextPt = { x: e.clientX, y: e.clientY };
    const oldDist = Math.max(1, pointerDist(prevPt, other[1]));
    const newDist = Math.max(1, pointerDist(nextPt, other[1]));
    const oldMid = { x: (prevPt.x + other[1].x) / 2, y: (prevPt.y + other[1].y) / 2 };
    const newMid = { x: (nextPt.x + other[1].x) / 2, y: (nextPt.y + other[1].y) / 2 };
    const rect = stageRef.current.getBoundingClientRect();
    const focal = { x: newMid.x - (rect.left + rect.width / 2), y: newMid.y - (rect.top + rect.height / 2) };
    pointersRef.current.set(e.pointerId, nextPt);
    setTransform((prev) => {
      const shifted = { ...prev, x: prev.x + (newMid.x - oldMid.x), y: prev.y + (newMid.y - oldMid.y) };
      return zoomAroundPoint(shifted, prev.zoom * (newDist / oldDist), focal, nat, frameRef.current);
    });
  }, []);

  const releasePointer = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(e.pointerId);
    e.currentTarget.releasePointerCapture?.(e.pointerId);
    if (pointersRef.current.size === 0) setIsDragging(false);
  }, []);

  const onKeyDown = useCallback((e: React.KeyboardEvent<HTMLDivElement>) => {
    const nat = natRef.current;
    if (!nat) return;
    const step = e.shiftKey ? 40 : 12;
    const pan = (dx: number, dy: number) => {
      e.preventDefault();
      setTransform((prev) => ({
        ...prev,
        ...clampPanOffset({ x: prev.x + dx, y: prev.y + dy }, nat, frameRef.current, prev.zoom),
      }));
    };
    if (e.key === 'ArrowLeft') pan(-step, 0);
    else if (e.key === 'ArrowRight') pan(step, 0);
    else if (e.key === 'ArrowUp') pan(0, -step);
    else if (e.key === 'ArrowDown') pan(0, step);
    else if (e.key === '+' || e.key === '=') { e.preventDefault(); stepZoom(0.15); }
    else if (e.key === '-' || e.key === '_') { e.preventDefault(); stepZoom(-0.15); }
    else if (e.key === '0') { e.preventDefault(); reset(); }
  }, [reset, stepZoom]);

  return {
    transform, isDragging, stageRef, setZoomCentered, stepZoom, reset, onKeyDown,
    pointerHandlers: { onPointerDown, onPointerMove, onPointerUp: releasePointer, onPointerCancel: releasePointer },
  };
}
