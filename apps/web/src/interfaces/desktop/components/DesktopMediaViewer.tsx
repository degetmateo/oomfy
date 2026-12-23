import React from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react';
import { ViewerMediaItem } from '../../shared/mediaViewerTypes.js';
import { MediaViewerContent } from '../../shared/MediaViewerContent.js';
import { useDarkOverlayChrome } from '../../../hooks/useDarkOverlayChrome.js';
import { useDesktopMediaViewer } from './useDesktopMediaViewer.js';

interface DesktopMediaViewerProps {
  items: ViewerMediaItem[];
  initialIndex: number;
  onClose: () => void;
}

export const DesktopMediaViewer: React.FC<DesktopMediaViewerProps> = ({
  items,
  initialIndex,
  onClose,
}) => {
  const {
    activeIndex, hasPrev, hasNext, scale, position, isDragging, stageRef, dialogRef,
    goPrev, goNext, goTo, handleZoom, resetZoom,
    handleMouseDown, handleStageClick, handleDoubleClick, stopDragging,
  } = useDesktopMediaViewer(items.length, initialIndex, onClose);

  const currentItem = items[activeIndex];
  useDarkOverlayChrome(Boolean(currentItem), { mode: 'opaque', opacity: 0.95, color: '#0c0c0c' });
  if (!currentItem) return null;

  const hasMultiple = items.length > 1;
  const stopAndClose = (e: React.MouseEvent) => { e.stopPropagation(); onClose(); };
  const navBtnClass =
    'absolute top-1/2 -translate-y-1/2 z-30 min-w-[44px] min-h-[44px] p-2.5 flex items-center justify-center bg-dark-card/90 border border-dark-border text-white hover:text-brand-400 hover:border-brand-500 disabled:opacity-30 disabled:pointer-events-none pixel-button cursor-pointer';

  const modalContent = (
    <dialog
      ref={dialogRef}
      aria-label="Visor de imagen ampliada"
      data-no-card-nav="true"
      data-on-dark="true"
      data-viewer-surface="desktop"
      onMouseDown={(e) => e.stopPropagation()}
      onMouseUp={(e) => { e.stopPropagation(); stopDragging(); }}
      onPointerUp={stopDragging}
      onClick={stopAndClose}
      className="oomfy-media-dialog oomfy-media-dialog--desktop bg-black/95 text-white justify-between items-center select-none font-mono overflow-hidden"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full flex items-center justify-between gap-3 p-3 sm:p-4 z-20 bg-gradient-to-b from-black/90 to-transparent"
      >
        <div className="flex items-center gap-2">
          <button type="button" onClick={(e) => { e.stopPropagation(); handleZoom(0.3); }} aria-label="Acercar imagen" title="Acercar (Rueda hacia arriba)" className="p-2 bg-dark-card border border-dark-border text-white hover:text-brand-400 pixel-button cursor-pointer">
            <ZoomIn className="w-5 h-5" aria-hidden="true" />
          </button>
          <button type="button" onClick={(e) => { e.stopPropagation(); handleZoom(-0.3); }} aria-label="Alejar imagen" title="Alejar (Rueda hacia abajo)" className="p-2 bg-dark-card border border-dark-border text-white hover:text-brand-400 pixel-button cursor-pointer">
            <ZoomOut className="w-5 h-5" aria-hidden="true" />
          </button>
          <button type="button" onClick={(e) => { e.stopPropagation(); resetZoom(); }} aria-label={`Restablecer zoom (${Math.round(scale * 100)}%)`} title="Restablecer (0)" className="p-2 bg-dark-card border border-dark-border text-white hover:text-brand-400 pixel-button text-xs font-bold flex items-center gap-1.5 cursor-pointer tabular-nums">
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
            <span>{Math.round(scale * 100)}%</span>
          </button>
        </div>

        {hasMultiple && (
          <span aria-live="polite" className="px-2.5 py-1 bg-dark-card/90 border border-dark-border text-xs font-bold text-white tabular-nums">
            {activeIndex + 1} / {items.length}
          </span>
        )}

        <button type="button" autoFocus onClick={stopAndClose} aria-label="Cerrar vista ampliada" title="Cerrar (Esc)" className="p-2 bg-dark-card border border-dark-border text-white hover:text-red-400 pixel-button cursor-pointer">
          <X className="w-5 h-5" aria-hidden="true" />
        </button>
      </div>

      <div className="relative flex-1 w-full min-h-0 flex items-center justify-center overflow-hidden">
        {hasMultiple && (
          <button type="button" data-testid="desktop-viewer-prev" disabled={!hasPrev} onMouseDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); goPrev(); }} aria-label="Multimedia anterior" title="Anterior (←)" className={`${navBtnClass} left-3 sm:left-5`}>
            <ChevronLeft className="w-6 h-6" aria-hidden="true" />
          </button>
        )}

        <div
          ref={stageRef}
          data-viewer-stage="desktop"
          onClick={handleStageClick}
          onMouseDown={handleMouseDown}
          onMouseUp={(e) => { e.stopPropagation(); stopDragging(); }}
          onPointerUp={stopDragging}
          className={`flex-1 flex items-center justify-center overflow-hidden w-full h-full p-4 touch-none ${isDragging ? 'cursor-grabbing' : 'cursor-grab'}`}
        >
          <MediaViewerContent
            key={currentItem.id}
            item={currentItem}
            stopClickPropagation
            onDoubleClick={handleDoubleClick}
            transformStyle={{
              transform: `translate(${position.x}px, ${position.y}px) scale(${scale})`,
              transition: isDragging ? 'none' : 'transform 0.1s ease-out',
              maxHeight: '84vh',
              maxWidth: '86vw',
              imageRendering: 'auto',
              touchAction: 'none',
            }}
          />
        </div>

        {hasMultiple && (
          <button type="button" data-testid="desktop-viewer-next" disabled={!hasNext} onMouseDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); goNext(); }} aria-label="Siguiente multimedia" title="Siguiente (→)" className={`${navBtnClass} right-3 sm:right-5`}>
            <ChevronRight className="w-6 h-6" aria-hidden="true" />
          </button>
        )}
      </div>

      <div onClick={(e) => e.stopPropagation()} className="w-full flex flex-col items-center gap-2 p-3 text-[11px] text-neutral-300 z-20 text-center bg-gradient-to-t from-black/80 to-transparent">
        {hasMultiple && (
          <div className="flex items-center gap-2" role="group" aria-label="Indicadores de multimedia">
            {items.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onClick={(e) => { e.stopPropagation(); goTo(idx); }}
                aria-label={`Ir al archivo ${idx + 1} de ${items.length}`}
                aria-current={idx === activeIndex ? 'true' : undefined}
                className={`w-2.5 h-2.5 border transition-colors cursor-pointer ${idx === activeIndex ? 'bg-brand-400 border-brand-400' : 'bg-white/25 border-white/40 hover:bg-white/60'}`}
              />
            ))}
          </div>
        )}
        <span>{hasMultiple ? 'Rueda del mouse para hacer zoom · Arrastra para mover · ← / → para navegar' : 'Rueda del mouse para hacer zoom · Arrastra para mover'}</span>
      </div>
    </dialog>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};
