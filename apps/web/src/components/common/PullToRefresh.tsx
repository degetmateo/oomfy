import React, { useRef } from 'react';
import { ArrowDown, RefreshCw } from 'lucide-react';
import { usePullToRefresh } from '../../hooks/usePullToRefresh.js';
import { useViewActive } from '../../contexts/ViewActivityContext.js';

interface Props {
  onRefresh?: () => Promise<any> | void;
  children: React.ReactNode;
  disabled?: boolean;
}

export const PullToRefresh: React.FC<Props> = ({ onRefresh, children, disabled = false }) => {
  const isViewActive = useViewActive();
  const containerRef = useRef<HTMLDivElement>(null);
  const { pullDistance, progress, status, isPulling, isRefreshing, isReadyToRefresh } =
    usePullToRefresh({
      onRefresh,
      disabled: disabled || !isViewActive,
      targetRef: containerRef,
    });

  const isHiddenTarget = status === 'settling';
  const visualY = isHiddenTarget ? -48 : Math.round(-44 + pullDistance * 1.62);
  const opacity = isHiddenTarget ? 0 : Math.min(1, pullDistance / 24);
  const scale = isHiddenTarget ? 0.92 : Number((0.92 + progress * 0.08).toFixed(3));
  const transform = isHiddenTarget
    ? 'translate3d(0, -100%, 0) scale(0.92)'
    : `translate3d(0, calc(env(safe-area-inset-top, 0px) + ${visualY}px), 0) scale(${scale})`;

  return (
    <div ref={containerRef} className="relative min-h-screen">
      <div role="status" aria-live="polite" className="sr-only">
        {isRefreshing ? 'Actualizando contenido...' : ''}
      </div>

      {status !== 'idle' && (
        <div
          aria-hidden="true"
          data-ptr-status={status}
          className="pointer-events-none absolute top-0 inset-x-0 z-[35] flex justify-center overflow-visible"
        >
          <div
            style={{ transform, opacity }}
            className={`relative overflow-hidden flex items-center gap-2 px-3.5 py-2 bg-dark-card/95 backdrop-blur-sm border-2 font-mono text-xs select-none ${
              !isPulling ? 'ptr-pill-transition' : ''
            } ${
              isReadyToRefresh || isRefreshing
                ? 'border-brand-500 text-brand-400 shadow-pixel-brand'
                : 'border-dark-border text-dark-muted shadow-pixel'
            }`}
          >
            {isRefreshing ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 animate-spin text-brand-400 flex-shrink-0" />
                <span className="font-bold">Actualizando...</span>
              </>
            ) : isReadyToRefresh ? (
              <>
                <ArrowDown className="w-3.5 h-3.5 text-brand-400 rotate-180 transition-transform duration-150 flex-shrink-0" />
                <span className="font-bold">Suelta para actualizar</span>
              </>
            ) : (
              <>
                <ArrowDown className="w-3.5 h-3.5 text-dark-muted transition-transform duration-150 flex-shrink-0" />
                <span>Desliza para actualizar</span>
              </>
            )}

            <div
              className="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-500 origin-left"
              style={{ transform: `scaleX(${isRefreshing ? 1 : progress})` }}
            />
          </div>
        </div>
      )}

      {children}
    </div>
  );
};
