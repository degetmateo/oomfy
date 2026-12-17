import React, { useState } from 'react';
import { Search } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { LIMITS, PublicUser } from '@oomfy/shared';
import { ApiClient } from '../../services/api.js';
import { useAuthStore } from '../../stores/authStore.js';
import { userIdentityMap } from '../../models/UserIdentityMap.js';
import { AsideUsersCard } from './AsideUsersCard.js';
import { OnlineFollowingBanner } from './OnlineFollowingBanner.js';
import { WeeklyTopPublicationBanner } from './WeeklyTopPublicationBanner.js';
import { RadioAsideBanner } from '../radio/RadioAsideBanner.js';
import { useMediaQuery } from '../../hooks/useMediaQuery.js';
import { useStableNavigate } from '../../hooks/useStableNavigate.js';

const AsideBase: React.FC = () => {
  const isDesktop = useMediaQuery('(min-width: 1024px)', true);
  const navigate = useStableNavigate();
  const location = useLocation();
  const isRadioRoute = location.pathname.startsWith('/radio');
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const currentUser = useAuthStore((s) => s.user);
  const [search, setSearch] = useState('');

  const { data: suggestedData } = useQuery<{ success: boolean; data: PublicUser[] }>({
    queryKey: ['suggested-members'],
    queryFn: async () => {
      const res = await ApiClient.get<{ success: boolean; data: PublicUser[] }>(
        `/aux/suggested-members?limit=${LIMITS.SUGGESTED_MEMBERS_ASIDE_LIMIT}`
      );
      if (res?.data?.length) userIdentityMap.ingest(res.data, Date.now());
      return res;
    },
    enabled: isDesktop && isAuthenticated,
    staleTime: 2 * 60 * 1000,
  });

  if (!isDesktop) return null;

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (search.trim()) navigate(`/explore?q=${encodeURIComponent(search.trim())}`);
  };

  const suggestedMembers = (suggestedData?.data || []).filter((m) => !currentUser || m.id !== currentUser.id);

  return (
    <aside aria-label="Miembros y búsqueda" className="w-80 hidden lg:flex flex-col gap-4 p-4 sticky top-0 h-screen border-l border-dark-border font-mono overflow-y-auto">
      {isAuthenticated && (
        <form role="search" onSubmit={handleSearchSubmit} className="relative">
          <label htmlFor="aside-search" className="sr-only">Buscar en oomfy</label>
          <Search className="w-4 h-4 absolute left-3 top-2.5 text-dark-muted" aria-hidden="true" />
          <input
            id="aside-search" name="q" type="search" enterKeyHint="search" spellCheck={false}
            value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar en oomfy..."
            className="w-full pl-9 pr-3 py-2 bg-dark-card border border-dark-border text-xs text-white focus:outline-none focus:border-brand-500"
          />
        </form>
      )}

      {isAuthenticated && <OnlineFollowingBanner />}

      {isAuthenticated && !isRadioRoute && <RadioAsideBanner />}

      {isAuthenticated && <WeeklyTopPublicationBanner />}

      {isAuthenticated && (
        <AsideUsersCard
          suggestedMembers={suggestedMembers}
          isAuthenticated={isAuthenticated}
        />
      )}

      {!isAuthenticated && (
        <div className="p-3 border border-dark-border bg-dark-card/30 flex flex-col gap-2">
          <h4 className="font-bold text-xs text-white uppercase">¿Nuevo en oomfy?</h4>
          <p className="text-[11px] text-dark-muted">Únete para publicar, interactuar y debatir en hilos en tiempo real.</p>
          <div className="flex gap-2 mt-1">
            <Link to="/signup" className="flex-1 py-1.5 text-center text-xs font-bold bg-brand-500 text-black uppercase pixel-button">Registro</Link>
            <Link to="/signin" className="flex-1 py-1.5 text-center text-xs font-bold border border-dark-border text-white hover:bg-dark-card uppercase">Entrar</Link>
          </div>
        </div>
      )}
    </aside>
  );
};

export const Aside = React.memo(AsideBase);
