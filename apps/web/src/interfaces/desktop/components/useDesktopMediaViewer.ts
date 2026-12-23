import React, { useCallback, useEffect, useRef, useState } from 'react';
import { clampScale, computePinchPosition, Point2D } from '../../../utils/touchPinchMath.js';
import { clampViewerIndex } from '../../shared/mediaViewerTypes.js';
import { useNativeModalDialog } from '../../shared/useNativeModalDialog.js';

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable;
}

export function useDesktopMediaViewer(
  itemsLength: number,
  initialIndex: number,
  onClose: () => void
) {
  const [activeIndex, setActiveIndex] = useState(() => clampViewerIndex(initialIndex, itemsLength));
  const [scale, setScale] = useState(1);
  const [position, setPosition] = useState<Point2D>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);

  const scaleRef = useRef(1);
  const posRef = useRef<Point2D>({ x: 0, y: 0 });
  const isDraggingRef = useRef(false);
  const sawButtonsRef = useRef(false);
  const didDragRef = useRef(false);
  const dragStartRef = useRef<Point2D>({ x: 0, y: 0 });
  const downClientRef = useRef<Point2D>({ x: 0, y: 0 });
  const stageRef = useRef<HTMLDivElement | null>(null);
  const dialogRef = useNativeModalDialog(itemsLength > 0, onClose);

  const stopDragging = useCallback(() => {
    isDraggingRef.current = false;
    sawButtonsRef.current = false;
    setIsDragging(false);
  }, []);

  const resetZoom = useCallback(() => {
    scaleRef.current = 1;
    posRef.current = { x: 0, y: 0 };
    didDragRef.current = false;
    setScale(1);
    setPosition({ x: 0, y: 0 });
  }, []);

  const applyZoom = useCallback((nextRaw: number, anchorClient?: Point2D) => {
    const prevScale = scaleRef.current;
    const nextScale = clampScale(nextRaw);
    if (nextScale === prevScale) return;

    let nextPos = posRef.current;
    if (anchorClient) {
      const rect = stageRef.current?.getBoundingClientRect();
      if (rect && rect.width > 0 && rect.height > 0) {
        nextPos = computePinchPosition(rect, prevScale, nextScale, nextPos, anchorClient, anchorClient);
      }
    }
    scaleRef.current = nextScale;
    posRef.current = nextPos;
    setScale(nextScale);
    setPosition(nextPos);
  }, []);

  const handleZoom = useCallback(
    (delta: number, anchorClient?: Point2D) => applyZoom(scaleRef.current + delta, anchorClient),
    [applyZoom]
  );

  const goTo = useCallback(
    (index: number) => setActiveIndex(clampViewerIndex(index, itemsLength)),
    [itemsLength]
  );
  const goPrev = useCallback(() => setActiveIndex((prev) => clampViewerIndex(prev - 1, itemsLength)), [itemsLength]);
  const goNext = useCallback(() => setActiveIndex((prev) => clampViewerIndex(prev + 1, itemsLength)), [itemsLength]);

  useEffect(() => { setActiveIndex(clampViewerIndex(initialIndex, itemsLength)); }, [initialIndex, itemsLength]);
  useEffect(() => { resetZoom(); stopDragging(); }, [activeIndex, resetZoom, stopDragging]);

  useEffect(() => {
    if (itemsLength <= 0) return;
    const onKey = (e: KeyboardEvent) => {
      if (isEditableTarget(e.target)) return;
      if (e.key === 'ArrowLeft' && itemsLength > 1) { e.preventDefault(); goPrev(); }
      else if (e.key === 'ArrowRight' && itemsLength > 1) { e.preventDefault(); goNext(); }
      else if (e.key === '+' || e.key === '=') { e.preventDefault(); handleZoom(0.3); }
      else if (e.key === '-') { e.preventDefault(); handleZoom(-0.3); }
      else if (e.key === '0') { e.preventDefault(); resetZoom(); }
    };
    const onMove = (e: MouseEvent) => {
      if (!isDraggingRef.current) return;
      if (sawButtonsRef.current && (e.buttons & 1) === 0) { stopDragging(); return; }
      if (Math.hypot(e.clientX - downClientRef.current.x, e.clientY - downClientRef.current.y) > 4) {
        didDragRef.current = true;
      }
      const next = { x: e.clientX - dragStartRef.current.x, y: e.clientY - dragStartRef.current.y };
      posRef.current = next;
      setPosition(next);
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      handleZoom(e.deltaY < 0 ? 0.25 : -0.25, { x: e.clientX, y: e.clientY });
    };

    const dialogEl = dialogRef.current;
    dialogEl?.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', stopDragging, true);
    window.addEventListener('pointerup', stopDragging, true);
    window.addEventListener('blur', stopDragging);
    window.addEventListener('contextmenu', stopDragging, true);
    return () => {
      dialogEl?.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', stopDragging, true);
      window.removeEventListener('pointerup', stopDragging, true);
      window.removeEventListener('blur', stopDragging);
      window.removeEventListener('contextmenu', stopDragging, true);
    };
  }, [itemsLength, dialogRef, goPrev, goNext, handleZoom, resetZoom, stopDragging]);

  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    didDragRef.current = false;
    downClientRef.current = { x: e.clientX, y: e.clientY };
    sawButtonsRef.current = (e.buttons & 1) === 1;
    isDraggingRef.current = true;
    setIsDragging(true);
    dragStartRef.current = { x: e.clientX - posRef.current.x, y: e.clientY - posRef.current.y };
  };

  const handleStageClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    const dragged = didDragRef.current;
    didDragRef.current = false;
    if (!dragged && e.target === e.currentTarget) onClose();
  };

  const handleDoubleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (scaleRef.current > 1.05) resetZoom();
    else applyZoom(2, { x: e.clientX, y: e.clientY });
  };

  return {
    activeIndex, hasPrev: activeIndex > 0, hasNext: activeIndex < itemsLength - 1,
    scale, position, isDragging, stageRef, dialogRef,
    goPrev, goNext, goTo, handleZoom, resetZoom,
    handleMouseDown, handleStageClick, handleDoubleClick, stopDragging,
  };
}
