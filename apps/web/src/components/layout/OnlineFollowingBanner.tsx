import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { OnlineFollowedUser } from '@oomfy/shared';
import { ApiClient } from '../../services/api.js';
import { useAuthStore } from '../../stores/authStore.js';
import { usePresenceStore } from '../../stores/presenceStore.js';
import { useMediaQuery } from '../../hooks/useMediaQuery.js';
import { PixelAvatar } from '../common/PixelAvatar.js';

export const MAX_VISIBLE_ONLINE = 6;
export const ONLINE_ROTATION_INTERVAL_MS = 15_000;

const OnlineFollowingBannerBase: React.FC = () => {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const isDesktop = useMediaQuery('(min-width: 1024px)', true);
  const onlineFollowing = usePresenceStore((s) => s.onlineFollowing);
  const setOnlineFollowing = usePresenceStore((s) => s.setOnlineFollowing);
  const [rotationOffset, setRotationOffset] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const prevTopIdRef = useRef<string | null>(null);
  const prevCountRef = useRef<number>(0);

  const { data, isLoading } = useQuery<{ success: boolean; data: OnlineFollowedUser[] }>({
    queryKey: ['online-following'],
    queryFn: async () => {
      const res = await ApiClient.get<{ success: boolean; data: OnlineFollowedUser[] }>('/follows/online');
      if (res?.data) setOnlineFollowing(res.data);
      return res;
    },
    enabled: isDesktop && isAuthenticated,
    staleTime: 60_000,
    refetchInterval: isDesktop && isAuthenticated ? 90_000 : false,
  });

  useEffect(() => {
    if (data?.data) {
      setOnlineFollowing(data.data);
    }
  }, [data, setOnlineFollowing]);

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
    if (!isDesktop || !isAuthenticated || onlineFollowing.length <= MAX_VISIBLE_ONLINE || isPaused) {
      return;
    }
    const timer = window.setInterval(() => {
      setRotationOffset((prev) => (prev + 1) % onlineFollowing.length);
    }, ONLINE_ROTATION_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [isDesktop, isAuthenticated, onlineFollowing.length, isPaused]);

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
    <section
      aria-label="Seguidos conectados"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocus={() => setIsPaused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setIsPaused(false);
      }}
      className="flex flex-col border border-dark-border bg-dark-card/40"
    >
      <div className="flex items-center justify-between px-3 py-2 border-b border-dark-border bg-dark-card/60">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-2 h-2 bg-brand-400 inline-block flex-shrink-0" aria-hidden="true" />
          <h3 className="text-[11px] font-bold uppercase tracking-wider text-white truncate">
            Conectados
          </h3>
        </div>
        <span className="text-[10px] font-bold text-brand-400 px-1.5 py-0.5 border border-brand-500/40 bg-brand-500/10">
          {onlineFollowing.length}
        </span>
      </div>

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
    </section>
  );
};

export const OnlineFollowingBanner = React.memo(OnlineFollowingBannerBase);
