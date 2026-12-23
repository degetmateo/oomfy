import React from 'react';
import { CropRect, HandleType } from '../../hooks/useCropBox.js';

interface Props {
  crop: CropRect;
  onDragStart: (handle: HandleType, clientX: number, clientY: number) => void;
  onDragMove: (clientX: number, clientY: number) => void;
  onDragEnd: () => void;
}

const HANDLES: { type: HandleType; className: string }[] = [
  { type: 'nw', className: 'top-0 left-0 -translate-x-1/2 -translate-y-1/2 cursor-nwse-resize' },
  { type: 'ne', className: 'top-0 right-0 translate-x-1/2 -translate-y-1/2 cursor-nesw-resize' },
  { type: 'se', className: 'bottom-0 right-0 translate-x-1/2 translate-y-1/2 cursor-nwse-resize' },
  { type: 'sw', className: 'bottom-0 left-0 -translate-x-1/2 translate-y-1/2 cursor-nesw-resize' },
  { type: 'n', className: 'top-0 left-1/2 -translate-x-1/2 -translate-y-1/2 cursor-ns-resize' },
  { type: 's', className: 'bottom-0 left-1/2 -translate-x-1/2 translate-y-1/2 cursor-ns-resize' },
  { type: 'w', className: 'top-1/2 left-0 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize' },
  { type: 'e', className: 'top-1/2 right-0 translate-x-1/2 -translate-y-1/2 cursor-ew-resize' },
];

export const CropBoxView: React.FC<Props> = ({ crop, onDragStart, onDragMove, onDragEnd }) => {
  const startPointerDrag = (handle: HandleType, e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    try { e.currentTarget.setPointerCapture?.(e.pointerId); } catch { /* synthetic events */ }
    onDragStart(handle, e.clientX, e.clientY);
  };

  const movePointerDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    onDragMove(e.clientX, e.clientY);
  };

  const endPointerDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    onDragEnd();
  };

  return (
    <div
      style={{ left: crop.x, top: crop.y, width: crop.width, height: crop.height }}
      className="absolute border-2 border-dashed border-brand-400 shadow-[0_0_0_9999px_rgba(0,0,0,0.65)] touch-none [-webkit-user-select:none] select-none cursor-move"
      onPointerDown={(e) => startPointerDrag('inside', e)}
      onPointerMove={movePointerDrag}
      onPointerUp={endPointerDrag}
      onPointerCancel={endPointerDrag}
      onLostPointerCapture={endPointerDrag}
    >
      <div className="absolute inset-0 pointer-events-none grid grid-cols-3 grid-rows-3 opacity-30">
        <div className="border-r border-b border-brand-400" />
        <div className="border-r border-b border-brand-400" />
        <div className="border-b border-brand-400" />
        <div className="border-r border-b border-brand-400" />
        <div className="border-r border-b border-brand-400" />
        <div className="border-b border-brand-400" />
      </div>

      {HANDLES.map(({ type, className }) => (
        <div
          key={type}
          onPointerDown={(e) => startPointerDrag(type, e)}
          onPointerMove={movePointerDrag}
          onPointerUp={endPointerDrag}
          onPointerCancel={endPointerDrag}
          onLostPointerCapture={endPointerDrag}
          className={`absolute w-3.5 h-3.5 bg-brand-400 border border-black shadow-pixel touch-none [-webkit-user-select:none] select-none before:content-[''] before:absolute before:-inset-3 ${className}`}
        />
      ))}
    </div>
  );
};
