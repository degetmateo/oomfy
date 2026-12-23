import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { OnlineFollowedUser } from '@oomfy/shared';
import { useAuthStore } from '../../stores/authStore.js';
import { useMediaQuery } from '../../hooks/useMediaQuery.js';
import { useOnlineFollowing } from '../../hooks/useOnlineFollowing.js';
import { PixelAvatar } from '../common/PixelAvatar.js';
import { useCollapsibleBanner } from '../../hooks/useCollapsibleBanner.js';
import { CollapsibleAsideBanner } from './CollapsibleAsideBanner.js';

export const MAX_VISIBLE_ONLINE = 6;
export const ONLINE_ROTATION_INTERVAL_MS = 15_000;

const OnlineFollowingBannerBase: React.FC = () => {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const isDesktop = useMediaQuery('(min-width: 1024px)', true);
  const { onlineFollowing, isLoading } = useOnlineFollowing(isDesktop);
  const { isOpen, toggle } = useCollapsibleBanner('online-following');
  const [rotationOffset, setRotationOffset] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const prevTopIdRef = useRef<string | null>(null);
  const prevCountRef = useRef<number>(0);

  useEffect(() => {
    const count = onlineFollowing.length;
    const topId = onlineFollowing[0]?.id ?? null;
    if (count <= MAX_VISIBLE_ONLINE) {
      setRotationOffset(0);
    } else if (topId && topId !== prevTopIdRef.current && count > prevCountRef.current) {
      setRotationOffset(0);
    } else if (rotationOffset >= count) {
      setRotationOffset(0);
    }
    prevTopIdRef.current = topId;
    prevCountRef.current = count;
  }, [onlineFollowing, rotationOffset]);

  useEffect(() => {
    if (!isDesktop || !isAuthenticated || !isOpen || onlineFollowing.length <= MAX_VISIBLE_ONLINE || isPaused) {
      return;
    }
    const timer = window.setInterval(() => {
      setRotationOffset((prev) => (prev + 1) % onlineFollowing.length);
    }, ONLINE_ROTATION_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [isDesktop, isAuthenticated, isOpen, onlineFollowing.length, isPaused]);

  const visibleUsers = useMemo(() => {
    const total = onlineFollowing.length;
    if (total <= MAX_VISIBLE_ONLINE) return onlineFollowing;
    const start = rotationOffset % total;
    const windowSlice: OnlineFollowedUser[] = [];
    for (let i = 0; i < MAX_VISIBLE_ONLINE; i++) {
      windowSlice.push(onlineFollowing[(start + i) % total]);
    }
    return windowSlice;
  }, [onlineFollowing, rotationOffset]);

  if (!isAuthenticated || !isDesktop) return null;

  return (
    <CollapsibleAsideBanner
      storageKey="online-following"
      isOpen={isOpen}
      onToggle={toggle}
      title="Conectados"
      ariaLabel="Seguidos conectados"
      icon={<span className="w-2 h-2 bg-brand-400 inline-block flex-shrink-0" aria-hidden="true" />}
      headerMeta={
        <span className="text-[10px] font-bold text-brand-400 px-1.5 py-0.5 border border-brand-500/40 bg-brand-500/10">
          {onlineFollowing.length}
        </span>
      }
      sectionProps={{
        onMouseEnter: () => setIsPaused(true),
        onMouseLeave: () => setIsPaused(false),
        onFocus: () => setIsPaused(true),
        onBlur: (e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setIsPaused(false);
        },
      }}
    >
      {isLoading && onlineFollowing.length === 0 ? (
        <p className="px-3 py-2.5 text-[11px] text-dark-muted font-sans">Buscando...</p>
      ) : onlineFollowing.length === 0 ? (
        <p className="px-3 py-2.5 text-[11px] text-dark-muted font-sans leading-relaxed">
          Ningún oomfie de los que sigues está conectado ahora.
        </p>
      ) : (
        <>
          <ul role="list" className="divide-y divide-dark-border/60">
            {visibleUsers.map((u) => (
              <li key={u.id}>
                <Link
                  to={`/${u.username}`}
                  className="flex items-center gap-2.5 px-3 py-2 hover:bg-dark-card transition-colors min-w-0"
                >
                  <div className="relative flex-shrink-0">
                    <PixelAvatar src={u.icon_url} username={u.username} sizeClass="w-7 h-7" />
                    <span
                      aria-hidden="true"
                      className="w-2 h-2 bg-brand-400 border border-dark-bg absolute -bottom-0.5 -right-0.5"
                    />
                  </div>
                  <div className="min-w-0 flex-1 text-xs">
                    <p className="font-bold text-white truncate leading-tight">{u.name}</p>
                    <p className="text-[11px] text-dark-muted truncate leading-tight">@{u.username}</p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
          {onlineFollowing.length > MAX_VISIBLE_ONLINE && (
            <p className="px-3 py-1.5 border-t border-dark-border/60 text-[10px] text-dark-muted text-right">
              Mostrando {MAX_VISIBLE_ONLINE} de {onlineFollowing.length}
            </p>
          )}
        </>
      )}
    </CollapsibleAsideBanner>
  );
};

export const OnlineFollowingBanner = React.memo(OnlineFollowingBannerBase);
