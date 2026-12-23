import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { RotateCcw, X } from 'lucide-react';
import { ViewerMediaItem } from '../../shared/mediaViewerTypes.js';
import { MediaViewerContent } from '../../shared/MediaViewerContent.js';
import { useDarkOverlayChrome } from '../../../hooks/useDarkOverlayChrome.js';
import { setDarkOverlayDismissing } from '../../../utils/overlayChrome.js';
import { MOBILE_ZOOMED_THRESHOLD } from './mobileViewerGestureMath.js';
import { useMobileMediaViewer } from './useMobileMediaViewer.js';

interface MobileMediaViewerProps {
  items: ViewerMediaItem[];
  initialIndex: number;
  onClose: () => void;
}

export const MobileMediaViewer: React.FC<MobileMediaViewerProps> = ({
  items,
  initialIndex,
  onClose,
}) => {
  const {
    activeIndex, scale, position, swipeOffsetX, dismissFeedback,
    isInteracting, showChrome, stageRef, dialogRef, resetZoom,
    handleTouchStart, handleTouchMove, handleTouchEnd, handleTouchCancel,
  } = useMobileMediaViewer(items.length, initialIndex, onClose);

  const hasMultiple = items.length > 1;
  const isDismissing = dismissFeedback.translateY < -4;
  const chromeVisible = showChrome && !isDismissing;
  const isZoomed = scale > MOBILE_ZOOMED_THRESHOLD;

  useDarkOverlayChrome(items.length > 0, { mode: 'opaque', opacity: 1, color: '#000000' });

  useEffect(() => {
    setDarkOverlayDismissing(isDismissing);
    return () => setDarkOverlayDismissing(false);
  }, [isDismissing]);

  if (items.length === 0) return null;

  const modalContent = (
    <dialog
      ref={dialogRef}
      tabIndex={-1}
      aria-label="Visor de imagen ampliada"
      data-no-card-nav="true"
      data-on-dark="true"
      data-viewer-surface="mobile"
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      style={{
        backgroundColor: `rgba(0, 0, 0, ${dismissFeedback.backdropOpacity})`,
        ['--media-backdrop-opacity' as string]: isDismissing ? '0' : '1',
      }}
      className="oomfy-media-dialog oomfy-media-dialog--mobile text-white select-none font-mono overflow-hidden outline-none"
    >
      <div
        className={`absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-2 px-3 pb-3 pt-[calc(0.5rem+env(safe-area-inset-top,0px))] bg-gradient-to-b from-black/80 to-transparent transition-opacity duration-200 ${
          chromeVisible ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
      >
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onClose(); }}
          aria-label="Cerrar vista ampliada"
          style={{ WebkitTapHighlightColor: 'transparent' }}
          className="min-w-[44px] min-h-[44px] flex items-center justify-center bg-black/70 border border-white/20 text-white active:scale-95 transition-transform touch-manipulation outline-none"
        >
          <X className="w-5 h-5" aria-hidden="true" />
        </button>

        {hasMultiple && (
          <span aria-live="polite" className="px-2.5 py-1 bg-black/70 border border-white/20 text-xs font-bold text-white tabular-nums">
            {activeIndex + 1} / {items.length}
          </span>
        )}

        {isZoomed ? (
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); resetZoom(); }}
            aria-label={`Restablecer zoom (${Math.round(scale * 100)}%)`}
            className="min-h-[44px] px-2.5 flex items-center gap-1 bg-black/70 border border-white/20 text-xs font-bold text-white tabular-nums touch-manipulation"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{Math.round(scale * 100)}%</span>
          </button>
        ) : (
          <span className="min-w-[44px]" aria-hidden="true" />
        )}
      </div>

      <div
        ref={stageRef}
        data-viewer-stage="mobile"
        data-interacting={isInteracting ? 'true' : 'false'}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchCancel}
        style={{
          touchAction: 'none',
          transform: `translate3d(0, ${dismissFeedback.translateY}px, 0) scale(${dismissFeedback.scale})`,
          transition: isInteracting ? 'none' : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
        className="flex-1 w-full h-full overflow-hidden touch-none"
      >
        <div
          data-testid="mobile-viewer-track"
          data-interacting={isInteracting ? 'true' : 'false'}
          style={{ transform: `translate3d(calc(${-activeIndex * 100}% + ${swipeOffsetX}px), 0, 0)` }}
          className="oomfy-media-track w-full h-full flex"
        >
          {items.map((item, idx) => {
            const isActive = idx === activeIndex;
            return (
              <div key={item.id} className="w-full h-full flex-shrink-0 flex items-center justify-center p-2">
                <MediaViewerContent
                  item={item}
                  transformStyle={{
                    transform: isActive ? `translate(${position.x}px, ${position.y}px) scale(${scale})` : 'scale(1)',
                    transition: isInteracting || !isActive ? 'none' : 'transform 160ms ease-out',
                    maxHeight: '100dvh',
                    maxWidth: '100vw',
                    imageRendering: 'auto',
                    touchAction: 'none',
                  }}
                />
              </div>
            );
          })}
        </div>
      </div>

      {hasMultiple && (
        <div
          className={`absolute inset-x-0 bottom-0 z-20 flex items-center justify-center gap-2 pt-3 pb-[max(1rem,env(safe-area-inset-bottom,0px))] bg-gradient-to-t from-black/75 to-transparent transition-opacity duration-200 pointer-events-none ${
            chromeVisible ? 'opacity-100' : 'opacity-0'
          }`}
          aria-hidden="true"
        >
          {items.map((item, idx) => (
            <span
              key={item.id}
              data-testid={idx === activeIndex ? 'mobile-viewer-dot-active' : 'mobile-viewer-dot'}
              className={`w-2 h-2 border transition-colors ${
                idx === activeIndex ? 'bg-brand-400 border-brand-400' : 'bg-white/30 border-white/40'
              }`}
            />
          ))}
        </div>
      )}
    </dialog>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};
