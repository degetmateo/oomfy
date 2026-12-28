import React from 'react';
import { computeCoverScale, PanZoomState, Size2D } from '../../utils/panZoomCropMath.js';

interface Props {
  stageRef: React.RefObject<HTMLDivElement>;
  imgRef: React.RefObject<HTMLImageElement>;
  imageSrc: string;
  naturalSize: Size2D | null;
  frameSize: Size2D;
  transform: PanZoomState;
  isDragging: boolean;
  className?: string;
  pointerHandlers: {
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
    onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => void;
    onPointerUp: (e: React.PointerEvent<HTMLDivElement>) => void;
    onPointerCancel: (e: React.PointerEvent<HTMLDivElement>) => void;
  };
  onKeyDown: (e: React.KeyboardEvent<HTMLDivElement>) => void;
  onImageLoad: () => void;
  onImageError: () => void;
}

export const FixedFrameCropStage: React.FC<Props> = ({
  stageRef,
  imgRef,
  imageSrc,
  naturalSize,
  frameSize,
  transform,
  isDragging,
  className = '',
  pointerHandlers,
  onKeyDown,
  onImageLoad,
  onImageError,
}) => {
  const scale = naturalSize ? computeCoverScale(naturalSize, frameSize, transform.zoom) : 1;
  const imgStyle: React.CSSProperties = naturalSize
    ? {
        width: naturalSize.width * scale,
        height: naturalSize.height * scale,
        maxWidth: 'none',
        maxHeight: 'none',
        transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`,
      }
    : { maxWidth: 'none', maxHeight: 'none' };

  return (
    <div
      ref={stageRef}
      tabIndex={0}
      role="application"
      aria-label="Área de recorte. Arrastra o usa las flechas para mover la imagen y + o - para acercar"
      data-crop-stage="fixed-frame"
      onKeyDown={onKeyDown}
      {...pointerHandlers}
      className={`relative w-full h-full flex items-center justify-center overflow-hidden bg-[#0c0c0c] touch-none select-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-500 focus-visible:-outline-offset-2 ${
        isDragging ? 'cursor-grabbing' : 'cursor-grab'
      } ${className}`}
    >
      <img
        ref={imgRef}
        src={imageSrc}
        alt="Para recortar"
        onLoad={onImageLoad}
        onError={onImageError}
        draggable={false}
        style={imgStyle}
        className={`block flex-shrink-0 pointer-events-none select-none max-w-none max-h-none ${
          naturalSize ? 'opacity-100' : 'opacity-0'
        }`}
      />
      <div
        data-crop-frame="fixed"
        aria-hidden="true"
        style={{
          width: frameSize.width,
          height: frameSize.height,
          boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.72)',
        }}
        className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 border-2 border-brand-500"
      >
        <div className="absolute inset-0 grid grid-cols-3 grid-rows-3">
          {Array.from({ length: 9 }).map((_, idx) => (
            <div key={idx} className="border border-white/15" />
          ))}
        </div>
      </div>
    </div>
  );
};
