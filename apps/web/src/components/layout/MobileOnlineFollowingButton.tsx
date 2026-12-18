import React, { useState } from 'react';
import { useAuthStore } from '../../stores/authStore.js';
import { useViewActive } from '../../contexts/ViewActivityContext.js';
import { useMediaQuery } from '../../hooks/useMediaQuery.js';
import { useOnlineFollowing } from '../../hooks/useOnlineFollowing.js';
import { OnlineFollowingModal } from './OnlineFollowingModal.js';

export const MobileOnlineFollowingButton: React.FC = () => {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const isViewActive = useViewActive();
  const isCompactViewport = useMediaQuery('(max-width: 1023px)', false);
  const [isOpen, setIsOpen] = useState(false);

  const { onlineFollowing, isLoaded, isLoading, isError, refetch } = useOnlineFollowing(
    isCompactViewport && isViewActive
  );

  if (!isAuthenticated || !isCompactViewport) return null;

  const count = onlineFollowing.length;
  const label =
    count === 1
      ? '1 seguido conectado. Ver lista'
      : `${count} seguidos conectados. Ver lista`;

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-label={isLoading && !isLoaded ? 'Cargando seguidos conectados' : label}
        data-testid="mobile-online-following-btn"
        className="lg:hidden inline-flex items-center gap-1.5 min-h-[36px] px-2.5 py-1 border border-dark-border bg-dark-card/60 hover:border-brand-500 active:bg-dark-card transition-colors font-mono cursor-pointer touch-manipulation select-none"
      >
        <span
          aria-hidden="true"
          className={`w-2 h-2 flex-shrink-0 ${count > 0 ? 'bg-brand-400' : 'bg-dark-muted/60'}`}
        />
        <span className="text-[11px] font-bold uppercase tracking-wider text-white">Conectados</span>
        <span className="text-[10px] font-bold text-brand-400 px-1.5 py-0.5 border border-brand-500/40 bg-brand-500/10 tabular-nums">
          {isLoading && !isLoaded ? '…' : count}
        </span>
      </button>

      <OnlineFollowingModal
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        users={onlineFollowing}
        isLoading={isLoading}
        isLoaded={isLoaded}
        isError={isError}
        onRetry={() => { void refetch(); }}
      />
    </>
  );
};
