import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

export const RADIO_MINIBAR_STORAGE_KEY = 'oomfy_radio_minibar_pos';
export const DRAG_THRESHOLD_PX = 5;

export interface FloatingPosition {
  x: number;
  y: number;
}

export interface Size {
  width: number;
  height: number;
}

const DEFAULT_ELEMENT_SIZE: Size = { width: 288, height: 54 };
const VIEWPORT_MARGIN_PX = 8;
const KEYBOARD_STEP_PX = 24;

export function clampFloatingPosition(
  pos: FloatingPosition,
  size: Size,
  viewport: Size,
  margin = VIEWPORT_MARGIN_PX
): FloatingPosition {
  const maxX = Math.max(margin, viewport.width - size.width - margin);
  const maxY = Math.max(margin, viewport.height - size.height - margin);
  return {
    x: Math.round(Math.min(maxX, Math.max(margin, pos.x))),
    y: Math.round(Math.min(maxY, Math.max(margin, pos.y))),
  };
}

export function getDefaultMiniBarPosition(size: Size, viewport: Size): FloatingPosition {
  return clampFloatingPosition(
    { x: viewport.width - size.width - 12, y: 72 },
    size,
    viewport,
    VIEWPORT_MARGIN_PX
  );
}

function getViewportSize(): Size {
  if (typeof window === 'undefined') return { width: 1280, height: 720 };
  return {
    width: window.innerWidth || 1280,
    height: window.innerHeight || 720,
  };
}

function measureElementSize(el: HTMLElement | null): Size {
  if (!el || typeof el.getBoundingClientRect !== 'function') return DEFAULT_ELEMENT_SIZE;
  const rect = el.getBoundingClientRect();
  if (rect.width > 0 && rect.height > 0) {
    return { width: rect.width, height: rect.height };
  }
  return DEFAULT_ELEMENT_SIZE;
}

function readStoredPosition(viewport: Size): FloatingPosition | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(RADIO_MINIBAR_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<FloatingPosition> | null;
    if (
      parsed &&
      typeof parsed.x === 'number' &&
      Number.isFinite(parsed.x) &&
      typeof parsed.y === 'number' &&
      Number.isFinite(parsed.y)
    ) {
      return clampFloatingPosition({ x: parsed.x, y: parsed.y }, DEFAULT_ELEMENT_SIZE, viewport);
    }
  } catch {
    /* ignore storage errors */
  }
  return null;
}

function persistPosition(pos: FloatingPosition): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(RADIO_MINIBAR_STORAGE_KEY, JSON.stringify(pos));
  } catch {
    /* ignore storage errors */
  }
}

export function useDraggableFloatingPosition(barRef: React.RefObject<HTMLElement | null>) {
  const [position, setPosition] = useState<FloatingPosition>(() => {
    const viewport = getViewportSize();
    return readStoredPosition(viewport) ?? getDefaultMiniBarPosition(DEFAULT_ELEMENT_SIZE, viewport);
  });
  const [isDragging, setIsDragging] = useState(false);

  const positionRef = useRef(position);
  positionRef.current = position;

  const wasDraggedRef = useRef(false);
  const activeCleanupRef = useRef<(() => void) | null>(null);

  const syncClampedToViewport = useCallback(() => {
    const size = measureElementSize(barRef.current);
    const viewport = getViewportSize();
    setPosition((prev) => {
      const next = clampFloatingPosition(prev, size, viewport);
      if (next.x === prev.x && next.y === prev.y) return prev;
      positionRef.current = next;
      return next;
    });
  }, [barRef]);

  useLayoutEffect(() => {
    syncClampedToViewport();
  }, [syncClampedToViewport]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => syncClampedToViewport();
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
      activeCleanupRef.current?.();
      activeCleanupRef.current = null;
    };
  }, [syncClampedToViewport]);

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (!Number.isFinite(e.clientX) || !Number.isFinite(e.clientY)) return;

      const target = e.target as HTMLElement | null;
      if (target?.closest('button:not([data-radio-drag-handle="true"]), input')) {
        return;
      }

      activeCleanupRef.current?.();
      wasDraggedRef.current = false;

      const startX = e.clientX;
      const startY = e.clientY;
      const originX = positionRef.current.x;
      const originY = positionRef.current.y;
      let moved = false;
      let latestPos = positionRef.current;

      const onPointerMove = (moveEv: PointerEvent) => {
        if (!Number.isFinite(moveEv.clientX) || !Number.isFinite(moveEv.clientY)) return;
        const dx = moveEv.clientX - startX;
        const dy = moveEv.clientY - startY;
        if (!moved && Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;

        if (!moved) {
          moved = true;
          wasDraggedRef.current = true;
          setIsDragging(true);
        }

        const size = measureElementSize(barRef.current);
        const viewport = getViewportSize();
        latestPos = clampFloatingPosition({ x: originX + dx, y: originY + dy }, size, viewport);
        positionRef.current = latestPos;
        setPosition(latestPos);
      };

      const cleanup = () => {
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerEnd);
        window.removeEventListener('pointercancel', onPointerEnd);
        activeCleanupRef.current = null;
      };

      const onPointerEnd = () => {
        cleanup();
        setIsDragging(false);
        if (moved) {
          persistPosition(latestPos);
        }
      };

      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerEnd);
      window.addEventListener('pointercancel', onPointerEnd);
      activeCleanupRef.current = cleanup;
    },
    [barRef]
  );

  const onHandleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLElement>) => {
      const size = measureElementSize(barRef.current);
      const viewport = getViewportSize();
      let candidate: FloatingPosition | null = null;

      if (e.key === 'ArrowLeft') {
        candidate = { x: positionRef.current.x - KEYBOARD_STEP_PX, y: positionRef.current.y };
      } else if (e.key === 'ArrowRight') {
        candidate = { x: positionRef.current.x + KEYBOARD_STEP_PX, y: positionRef.current.y };
      } else if (e.key === 'ArrowUp') {
        candidate = { x: positionRef.current.x, y: positionRef.current.y - KEYBOARD_STEP_PX };
      } else if (e.key === 'ArrowDown') {
        candidate = { x: positionRef.current.x, y: positionRef.current.y + KEYBOARD_STEP_PX };
      } else if (e.key === 'Home') {
        candidate = getDefaultMiniBarPosition(size, viewport);
      }

      if (!candidate) return;
      e.preventDefault();
      const clamped = clampFloatingPosition(candidate, size, viewport);
      positionRef.current = clamped;
      setPosition(clamped);
      persistPosition(clamped);
    },
    [barRef]
  );

  const consumeDragClick = useCallback(() => {
    if (!wasDraggedRef.current) return false;
    wasDraggedRef.current = false;
    return true;
  }, []);

  return {
    position,
    isDragging,
    onPointerDown,
    onHandleKeyDown,
    consumeDragClick,
  };
}
